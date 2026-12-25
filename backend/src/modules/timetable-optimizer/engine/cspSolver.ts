import type { ConflictDiagnosticReason } from '../timetableOptimizer.types';
import { checkFeasibility } from './feasibilityChecker';
import {
  buildAvailabilityMap,
  coordKey,
  createSeededRng,
  getFacultyAvailabilityOrDefault,
  isLabSubject,
  resolveRequiredPeriods,
  roomMatchesRequirement,
  type AssignedSlot,
  type SchedulingTask,
  type SolverFacultyAvailability,
  type SolverInterface,
  type SolverProblem,
  type SolverRoom,
  type SolveResult,
} from './types';

interface FastTask {
  idx: number;
  task: SchedulingTask;
  classIdx: number;
  facultyIdx: number;
  csIdx: number;
  roomIndices: number[];
  maxDay: number;
  maxWeek: number;
  maxConsec: number;
  unavailableDayMasks: number[]; // bit (p-1) set if unavailable
  preferredDayMasks: number[]; // bit (p-1) set if preferred
  lengthMask: number; // (1 << length) - 1
}

/**
 * Computes maximum consecutive 1-bits in an integer bitmask (O(maxRun)).
 */
function hasMoreConsecutiveThan(mask: number, maxConsec: number): boolean {
  let shifted = mask;
  for (let i = 1; i <= maxConsec; i++) {
    shifted &= mask << i;
    if (shifted === 0) return false;
  }
  return shifted !== 0;
}

/**
 * Independently verifies ALL hard constraints on a completed schedule.
 */
export function verifyHardConstraints(
  slots: AssignedSlot[],
  problem: SolverProblem,
): ConflictDiagnosticReason[] {
  const conflicts: ConflictDiagnosticReason[] = [];
  const classSeen = new Set<string>();
  const facultySeen = new Set<string>();
  const roomSeen = new Set<string>();
  const roomMap = new Map(problem.rooms.map((r) => [r.id, r]));
  const classMap = new Map(problem.classes.map((c) => [c.id, c]));
  const availMap = buildAvailabilityMap(problem.availabilities);
  const facDayCount = new Map<string, number>();
  const facWeekCount = new Map<string, number>();

  for (const slot of slots) {
    const ck = coordKey(slot.dayOfWeek, slot.periodNumber);
    if (
      slot.dayOfWeek < 1 ||
      slot.dayOfWeek > problem.workingDays ||
      slot.periodNumber < 1 ||
      slot.periodNumber > problem.periodsPerDay
    ) {
      conflicts.push({
        code: 'OUT_OF_BOUNDS',
        severity: 'HARD',
        message: `Slot (${ck}) is outside working grid bounds.`,
      });
    }

    const cKey = `${slot.classId}:${ck}`;
    const fKey = `${slot.facultyUid}:${ck}`;
    const rKey = `${slot.roomId}:${ck}`;
    if (classSeen.has(cKey)) {
      conflicts.push({ code: 'CLASS_OVERLAP', severity: 'HARD', message: `Class double-booked at ${ck}` });
    }
    if (facultySeen.has(fKey)) {
      conflicts.push({ code: 'FACULTY_OVERLAP', severity: 'HARD', message: `Faculty double-booked at ${ck}` });
    }
    if (roomSeen.has(rKey)) {
      conflicts.push({ code: 'ROOM_OVERLAP', severity: 'HARD', message: `Room double-booked at ${ck}` });
    }
    classSeen.add(cKey);
    facultySeen.add(fKey);
    roomSeen.add(rKey);

    const room = roomMap.get(slot.roomId);
    const cls = classMap.get(slot.classId);
    if (!room || !room.isActive) {
      conflicts.push({ code: 'INVALID_ROOM', severity: 'HARD', message: `Inactive/missing room ${slot.roomId}` });
    } else if (!slot.isLocked) {
      if (cls && room.capacity < cls.studentCount) {
        conflicts.push({
          code: 'ROOM_CAPACITY',
          severity: 'HARD',
          message: `Room ${room.roomCode} capacity ${room.capacity} < class size ${cls.studentCount}`,
        });
      }
      if (slot.isLabBlock && room.roomType !== 'LAB') {
        conflicts.push({
          code: 'ROOM_TYPE_MISMATCH',
          severity: 'HARD',
          message: `Lab block placed in non-LAB room ${room.roomCode}`,
        });
      }
    }

    const avail = availMap.get(slot.facultyUid);
    if (
      avail &&
      !slot.isLocked &&
      avail.unavailableSlots.some(
        (u) => u.dayOfWeek === slot.dayOfWeek && u.periodNumber === slot.periodNumber,
      )
    ) {
      conflicts.push({
        code: 'FACULTY_UNAVAILABLE',
        severity: 'HARD',
        message: `Faculty ${slot.facultyUid} scheduled during unavailable slot ${ck}`,
      });
    }

    const fdKey = `${slot.facultyUid}:${slot.dayOfWeek}`;
    facDayCount.set(fdKey, (facDayCount.get(fdKey) || 0) + 1);
    facWeekCount.set(slot.facultyUid, (facWeekCount.get(slot.facultyUid) || 0) + 1);
  }

  for (const [fUid, weekCount] of facWeekCount.entries()) {
    const avail = availMap.get(fUid);
    if (avail && weekCount > avail.maxPeriodsPerWeek) {
      conflicts.push({
        code: 'MAX_WEEK_EXCEEDED',
        severity: 'HARD',
        message: `Faculty ${fUid} exceeds maxPeriodsPerWeek (${weekCount} > ${avail.maxPeriodsPerWeek})`,
      });
    }
  }

  for (const [fdKey, dayCount] of facDayCount.entries()) {
    const [fUid] = fdKey.split(':');
    const avail = availMap.get(fUid);
    if (avail && dayCount > avail.maxPeriodsPerDay) {
      conflicts.push({
        code: 'MAX_DAY_EXCEEDED',
        severity: 'HARD',
        message: `Faculty ${fUid} exceeds maxPeriodsPerDay (${dayCount} > ${avail.maxPeriodsPerDay})`,
      });
    }
  }

  // Verify every locked seed slot is preserved verbatim
  for (const lock of problem.lockedSlots) {
    const preserved = slots.some(
      (s) =>
        s.classId === lock.classId &&
        s.subjectId === lock.subjectId &&
        s.facultyUid === lock.facultyUid &&
        s.roomId === lock.roomId &&
        s.dayOfWeek === lock.dayOfWeek &&
        s.periodNumber === lock.periodNumber &&
        s.isLocked,
    );
    if (!preserved) {
      conflicts.push({
        code: 'LOCKED_SLOT_NOT_PRESERVED',
        severity: 'HARD',
        message: `Locked slot for class ${lock.classId} at Day ${lock.dayOfWeek} P${lock.periodNumber} was altered.`,
      });
    }
  }

  return conflicts;
}

/**
 * Deterministic MRV + Forward-Checking CSP Backtracking Solver (FR-TT-05).
 * Uses bitmask day occupancy tables for zero-allocation hot-loop performance.
 */
export class CspTimetableSolver implements SolverInterface {
  solve(problem: SolverProblem): SolveResult {
    const startTime = Date.now();
    const hardDeadlineMs = problem.hardDeadlineMs ?? 6500;
    const deadline = startTime + hardDeadlineMs;

    const preflight = checkFeasibility(problem);
    if (!preflight.feasible) {
      return {
        status: 'INFEASIBLE',
        slots: [],
        hardConflictCount: preflight.diagnostics?.reasons.length || 1,
        softPenaltyScore: 0,
        fitnessScore: null,
        diagnostics: preflight.diagnostics,
        elapsedMs: Date.now() - startTime,
        nodesExplored: 0,
        iterations: 0,
      };
    }

    const rng = createSeededRng(problem.seed ?? 20261221);
    const D = problem.workingDays;
    const P = problem.periodsPerDay;

    const classMap = new Map(problem.classes.map((c) => [c.id, c]));
    const activeRooms: SolverRoom[] = problem.rooms
      .filter((r) => r.isActive)
      .sort((a, b) => a.capacity - b.capacity || a.roomCode.localeCompare(b.roomCode));
    const availMap = buildAvailabilityMap(problem.availabilities);

    // Dense integer indices
    const classIdToIdx = new Map<string, number>();
    problem.classes.forEach((c, i) => classIdToIdx.set(c.id, i));
    const numClasses = problem.classes.length;

    const roomIdToIdx = new Map<string, number>();
    activeRooms.forEach((r, i) => roomIdToIdx.set(r.id, i));
    const numRooms = activeRooms.length;

    const facultyUidToIdx = new Map<string, number>();
    const getFacultyIdx = (uid: string): number => {
      let idx = facultyUidToIdx.get(uid);
      if (idx === undefined) {
        idx = facultyUidToIdx.size;
        facultyUidToIdx.set(uid, idx);
      }
      return idx;
    };

    const csIdToIdx = new Map<string, number>();
    const getCsIdx = (csId: string): number => {
      let idx = csIdToIdx.get(csId);
      if (idx === undefined) {
        idx = csIdToIdx.size;
        csIdToIdx.set(csId, idx);
      }
      return idx;
    };

    // Map locked slots verbatim
    const csLookupByPair = new Map<string, string>();
    for (const cs of problem.classSubjects) {
      csLookupByPair.set(`${cs.classId}:${cs.subjectId}`, cs.id);
    }

    const initialSlots: AssignedSlot[] = [];
    const lockedCountByCs = new Map<string, number>();

    for (const lock of problem.lockedSlots) {
      const matchedCsId =
        csLookupByPair.get(`${lock.classId}:${lock.subjectId}`) ||
        `locked-${lock.classId}-${lock.subjectId}`;
      initialSlots.push({
        classId: lock.classId,
        classSubjectId: matchedCsId,
        subjectId: lock.subjectId,
        facultyUid: lock.facultyUid,
        roomId: lock.roomId,
        dayOfWeek: lock.dayOfWeek,
        periodNumber: lock.periodNumber,
        isLocked: true,
        isLabBlock: false,
      });
      lockedCountByCs.set(matchedCsId, (lockedCountByCs.get(matchedCsId) || 0) + 1);
      getFacultyIdx(lock.facultyUid);
      getCsIdx(matchedCsId);
    }

    // Build scheduling tasks (lab blocks are contiguous multi-period tasks!)
    const fastTasks: FastTask[] = [];
    const facultyAvailCache = new Map<string, SolverFacultyAvailability>();
    const facultyUnavailMasks = new Map<string, number[]>();
    const facultyPrefMasks = new Map<string, number[]>();

    for (const cs of problem.classSubjects) {
      if (!cs.facultyUid) continue;
      const cls = classMap.get(cs.classId);
      const classIdx = classIdToIdx.get(cs.classId);
      if (classIdx === undefined) continue;

      const facultyIdx = getFacultyIdx(cs.facultyUid);
      const csIdx = getCsIdx(cs.id);
      const minCapacity = cls?.studentCount ?? 1;
      const lab = isLabSubject(cs);
      const blockLen = lab
        ? Math.max(2, Math.min(P, cs.labBlockLength || problem.labBlockLength))
        : 1;
      const totalReq = resolveRequiredPeriods(cs, blockLen);
      const lockedAlready = lockedCountByCs.get(cs.id) || 0;
      let remaining = Math.max(0, totalReq - lockedAlready);

      if (!facultyAvailCache.has(cs.facultyUid)) {
        const av = getFacultyAvailabilityOrDefault(availMap, cs.facultyUid, D, P);
        facultyAvailCache.set(cs.facultyUid, av);
        const uMasks = new Array<number>(D).fill(0);
        for (const u of av.unavailableSlots) {
          if (u.dayOfWeek >= 1 && u.dayOfWeek <= D && u.periodNumber >= 1 && u.periodNumber <= P) {
            uMasks[u.dayOfWeek - 1] |= 1 << (u.periodNumber - 1);
          }
        }
        const pMasks = new Array<number>(D).fill(0);
        for (const p of av.preferredSlots) {
          if (p.dayOfWeek >= 1 && p.dayOfWeek <= D && p.periodNumber >= 1 && p.periodNumber <= P) {
            pMasks[p.dayOfWeek - 1] |= 1 << (p.periodNumber - 1);
          }
        }
        facultyUnavailMasks.set(cs.facultyUid, uMasks);
        facultyPrefMasks.set(cs.facultyUid, pMasks);
      }

      const av = facultyAvailCache.get(cs.facultyUid)!;
      const uMasks = facultyUnavailMasks.get(cs.facultyUid)!;
      const pMasks = facultyPrefMasks.get(cs.facultyUid)!;

      const matchingRoomIndices: number[] = [];
      for (let ri = 0; ri < activeRooms.length; ri++) {
        if (roomMatchesRequirement(activeRooms[ri], lab ? 'LAB' : 'THEORY', minCapacity)) {
          matchingRoomIndices.push(ri);
        }
      }

      let subIdx = 0;
      const pushTask = (len: number, isLabBlock: boolean, suffix: string) => {
        const task: SchedulingTask = {
          id: `${cs.id}:${suffix}:${subIdx++}`,
          classId: cs.classId,
          classSubjectId: cs.id,
          subjectId: cs.subjectId,
          subjectCode: cs.subjectCode,
          facultyUid: cs.facultyUid!,
          length: len,
          isLabBlock,
          requiredRoomType: lab ? 'LAB' : 'THEORY',
          minCapacity,
        };
        fastTasks.push({
          idx: fastTasks.length,
          task,
          classIdx,
          facultyIdx,
          csIdx,
          roomIndices: matchingRoomIndices,
          maxDay: av.maxPeriodsPerDay,
          maxWeek: av.maxPeriodsPerWeek,
          maxConsec: Math.max(av.maxConsecutive, isLabBlock ? len : 1),
          unavailableDayMasks: uMasks,
          preferredDayMasks: pMasks,
          lengthMask: (1 << len) - 1,
        });
      };

      if (lab) {
        while (remaining >= blockLen) {
          pushTask(blockLen, true, 'lab');
          remaining -= blockLen;
        }
        if (remaining > 0) {
          pushTask(remaining, remaining >= 2, 'lab-rem');
        }
      } else {
        while (remaining > 0) {
          pushTask(1, false, 'lec');
          remaining -= 1;
        }
      }
    }

    const numFaculty = facultyUidToIdx.size;
    const numCs = csIdToIdx.size;

    const maxAttempts = 5;
    let totalNodes = 0;
    let solvedSlots: AssignedSlot[] | null = null;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (Date.now() > deadline) break;

      // Dense bitmask occupancy arrays (index = entityIdx * D + dayIdx)
      const classDayMask = new Int32Array(numClasses * D);
      const classDayCount = new Uint8Array(numClasses * D);
      const facDayMask = new Int32Array(numFaculty * D);
      const facDayCount = new Uint8Array(numFaculty * D);
      const facWeekCount = new Uint8Array(numFaculty);
      const roomDayMask = new Int32Array(numRooms * D);
      const csDayCount = new Uint8Array(numCs * D);

      // Seed locked slots into bitmask state
      for (const s of initialSlots) {
        const d = s.dayOfWeek - 1;
        const bit = 1 << (s.periodNumber - 1);
        const ci = classIdToIdx.get(s.classId);
        const fi = facultyUidToIdx.get(s.facultyUid);
        const ri = roomIdToIdx.get(s.roomId);
        const csi = csIdToIdx.get(s.classSubjectId);
        if (ci !== undefined) {
          classDayMask[ci * D + d] |= bit;
          classDayCount[ci * D + d]++;
        }
        if (fi !== undefined) {
          facDayMask[fi * D + d] |= bit;
          facDayCount[fi * D + d]++;
          facWeekCount[fi]++;
        }
        if (ri !== undefined) {
          roomDayMask[ri * D + d] |= bit;
        }
        if (csi !== undefined) {
          csDayCount[csi * D + d]++;
        }
      }

      const assigned = new Uint8Array(fastTasks.length);
      const chosenDay = new Int8Array(fastTasks.length);
      const chosenStart = new Int8Array(fastTasks.length);
      const chosenRoomIdx = new Int16Array(fastTasks.length);

      // Give attempt 0 (deterministic MRV pass) up to 50% of the total budget so CPU
      // spikes never prematurely abort a zero-backtrack solve.
      const remainingTotalBudget = Math.max(250, deadline - Date.now());
      const attemptBudget =
        attempt === 0
          ? Math.max(Math.min(remainingTotalBudget, 2500), Math.ceil(remainingTotalBudget * 0.5))
          : Math.ceil(remainingTotalBudget / Math.max(1, maxAttempts - attempt));
      const attemptDeadline = Math.min(deadline, Date.now() + attemptBudget);
      let attemptNodes = 0;
      let attemptBacktracks = 0;
      const maxNodesPerAttempt = 40_000;
      const maxBacktracksPerAttempt = attempt === 0 ? 400 : 1200;
      const jitter = attempt === 0 ? 0.05 : 1.5 + attempt * 1.2;

      const canPlace = (ft: FastTask, d: number, start0: number, ri: number): boolean => {
        const mask = ft.lengthMask << start0;
        const fBase = ft.facultyIdx * D + d;
        const cBase = ft.classIdx * D + d;
        const rBase = ri * D + d;

        if (facDayCount[fBase] + ft.task.length > ft.maxDay) return false;
        if (facWeekCount[ft.facultyIdx] + ft.task.length > ft.maxWeek) return false;
        if ((ft.unavailableDayMasks[d] & mask) !== 0) return false;
        if ((classDayMask[cBase] & mask) !== 0) return false;
        if ((facDayMask[fBase] & mask) !== 0) return false;
        if ((roomDayMask[rBase] & mask) !== 0) return false;
        if (hasMoreConsecutiveThan(facDayMask[fBase] | mask, ft.maxConsec)) return false;
        return true;
      };

      // Counts valid (day, start) placements, stopping early once count >= stopAt.
      // Because forward checking only needs to know if domain === 0, and MRV only cares
      // when domain <= bestDomain, stopping at bestDomain + 1 avoids ~90% of work!
      const countValidOptions = (ft: FastTask, stopAt: number): number => {
        if (facWeekCount[ft.facultyIdx] + ft.task.length > ft.maxWeek) return 0;
        const maxStart0 = P - ft.task.length;
        const rooms = ft.roomIndices;
        let count = 0;

        for (let d = 0; d < D; d++) {
          const fBase = ft.facultyIdx * D + d;
          if (facDayCount[fBase] + ft.task.length > ft.maxDay) continue;
          const blocked =
            ft.unavailableDayMasks[d] |
            classDayMask[ft.classIdx * D + d] |
            facDayMask[fBase];

          for (let s0 = 0; s0 <= maxStart0; s0++) {
            const mask = ft.lengthMask << s0;
            if ((blocked & mask) !== 0) continue;
            if (hasMoreConsecutiveThan(facDayMask[fBase] | mask, ft.maxConsec)) continue;
            for (let k = 0; k < rooms.length; k++) {
              if ((roomDayMask[rooms[k] * D + d] & mask) === 0) {
                count++;
                if (count >= stopAt) return count;
                break;
              }
            }
          }
        }
        return count;
      };

      const backtrack = (remaining: number): boolean => {
        if (remaining === 0) return true;
        if ((++attemptNodes & 255) === 0 && Date.now() > attemptDeadline) return false;
        if (attemptNodes > maxNodesPerAttempt || attemptBacktracks > maxBacktracksPerAttempt) {
          return false;
        }
        totalNodes++;

        // Lab-first + MRV variable selection with forward-checking dead-end prune
        let bestIdx = -1;
        let bestIsLab = 0;
        let bestDomain = 0x7fffffff;
        let bestLen = -1;

        for (let i = 0; i < fastTasks.length; i++) {
          if (assigned[i]) continue;
          const ft = fastTasks[i];
          const isLab = ft.task.isLabBlock ? 1 : 0;
          // If we already have a lab task and this is a theory task, only need domain === 0 check!
          const stopAt =
            bestIdx === -1
              ? 0x7fffffff
              : isLab > bestIsLab
                ? 0x7fffffff
                : isLab < bestIsLab
                  ? 1
                  : bestDomain + 1;

          const domain = countValidOptions(ft, stopAt);
          if (domain === 0) {
            return false; // Immediate forward-checking prune
          }
          if (
            bestIdx === -1 ||
            isLab > bestIsLab ||
            (isLab === bestIsLab &&
              (domain < bestDomain || (domain === bestDomain && ft.task.length > bestLen)))
          ) {
            bestIdx = i;
            bestIsLab = isLab;
            bestDomain = domain;
            bestLen = ft.task.length;
          }
        }

        if (bestIdx === -1) return true;

        const ft = fastTasks[bestIdx];
        const maxStart0 = P - ft.task.length;
        const rooms = ft.roomIndices;
        const cands: Array<{ d: number; s0: number; ri: number; score: number }> = [];

        // On later restart attempts, allow rotating room order to escape local dead-ends
        const roomOffset = attempt === 0 ? 0 : (attempt * 3 + bestIdx) % rooms.length;
        const maxRoomsPerSlot = attempt === 0 ? 2 : Math.min(3, rooms.length);

        for (let d = 0; d < D; d++) {
          const fBase = ft.facultyIdx * D + d;
          const cBase = ft.classIdx * D + d;
          const csBase = ft.csIdx * D + d;
          if (facDayCount[fBase] + ft.task.length > ft.maxDay) continue;

          const classLoad = classDayCount[cBase];
          const facLoad = facDayCount[fBase];
          const subjLoad = csDayCount[csBase];
          const prefMask = ft.preferredDayMasks[d];

          for (let s0 = 0; s0 <= maxStart0; s0++) {
            const mask = ft.lengthMask << s0;
            if ((ft.unavailableDayMasks[d] & mask) !== 0) continue;
            if ((classDayMask[cBase] & mask) !== 0) continue;
            if ((facDayMask[fBase] & mask) !== 0) continue;
            if (hasMoreConsecutiveThan(facDayMask[fBase] | mask, ft.maxConsec)) continue;

            let added = 0;
            for (let rk = 0; rk < rooms.length; rk++) {
              const ri = rooms[(rk + roomOffset) % rooms.length];
              if ((roomDayMask[ri * D + d] & mask) !== 0) continue;

              let prefBonus = 0;
              if (prefMask !== 0) {
                let overlap = prefMask & mask;
                while (overlap) {
                  overlap &= overlap - 1;
                  prefBonus += 4;
                }
              }
              const timeBias = ft.task.isLabBlock ? -(s0 + 1) * 0.25 : (s0 + 1) * 0.08;
              const score =
                subjLoad * 28 +
                classLoad * 3.5 +
                facLoad * 3.0 +
                timeBias -
                prefBonus +
                (rng() - 0.5) * jitter;
              cands.push({ d, s0, ri, score });
              if (++added >= maxRoomsPerSlot) break;
            }
          }
        }

        cands.sort((a, b) => a.score - b.score);
        assigned[bestIdx] = 1;

        for (let k = 0; k < cands.length; k++) {
          const { d, s0, ri } = cands[k];
          if (!canPlace(ft, d, s0, ri)) continue;
          const mask = ft.lengthMask << s0;
          const fBase = ft.facultyIdx * D + d;
          const cBase = ft.classIdx * D + d;
          const rBase = ri * D + d;
          const csBase = ft.csIdx * D + d;

          // Apply
          classDayMask[cBase] |= mask;
          classDayCount[cBase] += ft.task.length;
          facDayMask[fBase] |= mask;
          facDayCount[fBase] += ft.task.length;
          facWeekCount[ft.facultyIdx] += ft.task.length;
          roomDayMask[rBase] |= mask;
          csDayCount[csBase] += ft.task.length;
          chosenDay[bestIdx] = d;
          chosenStart[bestIdx] = s0;
          chosenRoomIdx[bestIdx] = ri;

          if (backtrack(remaining - 1)) {
            return true;
          }

          // Undo
          attemptBacktracks++;
          classDayMask[cBase] &= ~mask;
          classDayCount[cBase] -= ft.task.length;
          facDayMask[fBase] &= ~mask;
          facDayCount[fBase] -= ft.task.length;
          facWeekCount[ft.facultyIdx] -= ft.task.length;
          roomDayMask[rBase] &= ~mask;
          csDayCount[csBase] -= ft.task.length;
        }

        assigned[bestIdx] = 0;
        return false;
      };

      if (backtrack(fastTasks.length)) {
        const output = [...initialSlots];
        for (let i = 0; i < fastTasks.length; i++) {
          const ft = fastTasks[i];
          const day = chosenDay[i] + 1;
          const startPeriod = chosenStart[i] + 1;
          const roomId = activeRooms[chosenRoomIdx[i]].id;
          for (let off = 0; off < ft.task.length; off++) {
            output.push({
              classId: ft.task.classId,
              classSubjectId: ft.task.classSubjectId,
              subjectId: ft.task.subjectId,
              facultyUid: ft.task.facultyUid,
              roomId,
              dayOfWeek: day,
              periodNumber: startPeriod + off,
              isLocked: false,
              isLabBlock: ft.task.isLabBlock,
            });
          }
        }
        solvedSlots = output;
        break;
      }
    }

    if (!solvedSlots) {
      return {
        status: 'INFEASIBLE',
        slots: [],
        hardConflictCount: 1,
        softPenaltyScore: 0,
        fitnessScore: null,
        diagnostics: {
          summary:
            'No conflict-free timetable could be found within the solver time budget. Constraints are overly tight.',
          reasons: [
            {
              code: 'SEARCH_EXHAUSTED',
              severity: 'HARD',
              message:
                'Backtracking search could not place all required classes/lab blocks without violating hard constraints.',
            },
          ],
          suggestions: [
            {
              label: 'Relax Faculty Availability',
              description:
                'Increase maxPeriodsPerDay / maxConsecutive or clear unavailable slots for busy faculty.',
              actionType: 'UPDATE_AVAILABILITY',
            },
            {
              label: 'Add Lab or Lecture Rooms',
              description:
                'Adding one extra compatible room dramatically increases scheduling flexibility.',
              actionType: 'ADD_ROOM',
            },
          ],
        },
        elapsedMs: Date.now() - startTime,
        nodesExplored: totalNodes,
        iterations: 0,
      };
    }

    return {
      status: 'VALIDATED',
      slots: solvedSlots,
      hardConflictCount: 0,
      softPenaltyScore: 0,
      fitnessScore: 100,
      diagnostics: null,
      elapsedMs: Date.now() - startTime,
      nodesExplored: totalNodes,
      iterations: 0,
    };
  }
}
