import { CspTimetableSolver } from './cspSolver';
import {
  buildAvailabilityMap,
  coordKey,
  createSeededRng,
  DEFAULT_SOFT_WEIGHTS,
  getFacultyAvailabilityOrDefault,
  roomMatchesRequirement,
  type AssignedSlot,
  type SolverProblem,
  type SolveResult,
} from './types';

export interface SoftScoreBreakdown {
  totalPenalty: number;
  gapPenalty: number;
  balancePenalty: number;
  preferencePenalty: number;
  duplicateDayPenalty: number;
  fitnessScore: number;
}

/**
 * Computes weighted soft penalty and normalized fitness score (0..100).
 * Lower penalty => higher fitness score.
 */
export function evaluateSoftScore(
  slots: AssignedSlot[],
  problem: SolverProblem,
): SoftScoreBreakdown {
  const weights = problem.softWeights ?? DEFAULT_SOFT_WEIGHTS;
  const availMap = buildAvailabilityMap(problem.availabilities);

  const classDayPeriods = new Map<string, number[]>();
  const facultyDayPeriods = new Map<string, number[]>();
  const classSubjectDayCount = new Map<string, number>();

  let missedPreferred = 0;

  for (const s of slots) {
    const cdKey = `${s.classId}:${s.dayOfWeek}`;
    const cList = classDayPeriods.get(cdKey) || [];
    cList.push(s.periodNumber);
    classDayPeriods.set(cdKey, cList);

    const fdKey = `${s.facultyUid}:${s.dayOfWeek}`;
    const fList = facultyDayPeriods.get(fdKey) || [];
    fList.push(s.periodNumber);
    facultyDayPeriods.set(fdKey, fList);

    if (!s.isLabBlock) {
      const csdKey = `${s.classSubjectId}:${s.dayOfWeek}`;
      classSubjectDayCount.set(csdKey, (classSubjectDayCount.get(csdKey) || 0) + 1);
    }

    const avail = availMap.get(s.facultyUid);
    if (avail && avail.preferredSlots.length > 0) {
      const preferred = avail.preferredSlots.some(
        (p) => p.dayOfWeek === s.dayOfWeek && p.periodNumber === s.periodNumber,
      );
      if (!preferred) missedPreferred += 1;
    }
  }

  const countGaps = (periods: number[]): number => {
    if (periods.length <= 1) return 0;
    const sorted = [...periods].sort((a, b) => a - b);
    let gaps = 0;
    for (let i = 1; i < sorted.length; i++) {
      const diff = sorted[i] - sorted[i - 1] - 1;
      if (diff > 0) gaps += diff;
    }
    return gaps;
  };

  let rawClassGaps = 0;
  let rawFacultyGaps = 0;
  const classDayLoads = new Map<string, number[]>();
  const facultyDayLoads = new Map<string, number[]>();

  for (const [cdKey, periods] of classDayPeriods.entries()) {
    rawClassGaps += countGaps(periods);
    const [classId] = cdKey.split(':');
    const loads = classDayLoads.get(classId) || [];
    loads.push(periods.length);
    classDayLoads.set(classId, loads);
  }

  for (const [fdKey, periods] of facultyDayPeriods.entries()) {
    rawFacultyGaps += countGaps(periods);
    const [facultyUid] = fdKey.split(':');
    const loads = facultyDayLoads.get(facultyUid) || [];
    loads.push(periods.length);
    facultyDayLoads.set(facultyUid, loads);
  }

  const computeSpreadPenalty = (loadsByEntity: Map<string, number[]>): number => {
    let spread = 0;
    for (const loads of loadsByEntity.values()) {
      const full = [...loads];
      while (full.length < problem.workingDays) full.push(0);
      const mean = full.reduce((a, b) => a + b, 0) / problem.workingDays;
      for (const l of full) {
        const diff = Math.abs(l - mean);
        if (diff > 1) spread += Math.round((diff - 1) * 2);
      }
    }
    return spread;
  };

  let duplicateTheory = 0;
  for (const cnt of classSubjectDayCount.values()) {
    if (cnt > 1) duplicateTheory += cnt - 1;
  }

  const gapPenalty = Math.round((rawClassGaps * 2 + rawFacultyGaps) * weights.minimizeGaps);
  const balancePenalty = Math.round(
    (computeSpreadPenalty(classDayLoads) + computeSpreadPenalty(facultyDayLoads)) *
      weights.balanceDailyLoad,
  );
  const preferencePenalty = Math.round(missedPreferred * weights.respectPreferredSlots);
  const duplicateDayPenalty = duplicateTheory * 4;

  const totalPenalty = gapPenalty + balancePenalty + preferencePenalty + duplicateDayPenalty;
  // Smooth bounded fitness score in [40, 100] (never drops below 0)
  const scale = Math.max(100, slots.length * 12);
  const fitnessScore = Number(Math.max(0, Math.min(100, 100 - (totalPenalty / scale) * 55)).toFixed(2));

  return {
    totalPenalty,
    gapPenalty,
    balancePenalty,
    preferencePenalty,
    duplicateDayPenalty,
    fitnessScore,
  };
}

function maxConsecutive(periods: number[]): number {
  if (periods.length === 0) return 0;
  const sorted = [...periods].sort((a, b) => a - b);
  let best = 1;
  let curr = 1;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === sorted[i - 1] + 1) {
      curr++;
      if (curr > best) best = curr;
    } else if (sorted[i] !== sorted[i - 1]) {
      curr = 1;
    }
  }
  return best;
}

/**
 * Simulated Annealing + hill-climbing soft optimizer.
 * Preserves ALL hard constraints and locked slots strictly.
 */
export function optimizeSoftConstraints(
  initialSlots: AssignedSlot[],
  problem: SolverProblem,
): { slots: AssignedSlot[]; breakdown: SoftScoreBreakdown; iterations: number } {
  const startTime = Date.now();
  const softBudgetMs = problem.softBudgetMs ?? 1800;
  const deadline = startTime + softBudgetMs;
  const rng = createSeededRng((problem.seed ?? 20261221) + 997);

  const slots = initialSlots.map((s) => ({ ...s }));
  const availMap = buildAvailabilityMap(problem.availabilities);
  const classMap = new Map(problem.classes.map((c) => [c.id, c]));
  const activeRooms = problem.rooms.filter((r) => r.isActive);

  // Track mutable single-period theory slots only (keep contiguous lab blocks & locked slots intact!)
  const movableIndices: number[] = [];
  for (let i = 0; i < slots.length; i++) {
    if (!slots[i].isLocked && !slots[i].isLabBlock) {
      movableIndices.push(i);
    }
  }

  let currentBreakdown = evaluateSoftScore(slots, problem);
  let bestSlots = slots.map((s) => ({ ...s }));
  let bestBreakdown = currentBreakdown;

  if (movableIndices.length < 2) {
    return { slots: bestSlots, breakdown: bestBreakdown, iterations: 0 };
  }

  const classOcc = new Set<string>();
  const facultyOcc = new Set<string>();
  const roomOcc = new Set<string>();
  const facDayCount = new Map<string, number>();

  for (const s of slots) {
    const ck = coordKey(s.dayOfWeek, s.periodNumber);
    classOcc.add(`${s.classId}:${ck}`);
    facultyOcc.add(`${s.facultyUid}:${ck}`);
    roomOcc.add(`${s.roomId}:${ck}`);
    const fdKey = `${s.facultyUid}:${s.dayOfWeek}`;
    facDayCount.set(fdKey, (facDayCount.get(fdKey) || 0) + 1);
  }

  const isMoveHardValid = (slot: AssignedSlot, newDay: number, newPeriod: number, newRoomId: string): boolean => {
    const avail = getFacultyAvailabilityOrDefault(
      availMap,
      slot.facultyUid,
      problem.workingDays,
      problem.periodsPerDay,
    );
    if (
      avail.unavailableSlots.some((u) => u.dayOfWeek === newDay && u.periodNumber === newPeriod)
    ) {
      return false;
    }

    const cls = classMap.get(slot.classId);
    const room = activeRooms.find((r) => r.id === newRoomId);
    if (!room || !roomMatchesRequirement(room, 'THEORY', cls?.studentCount ?? 1)) {
      return false;
    }

    const newCk = coordKey(newDay, newPeriod);
    if (classOcc.has(`${slot.classId}:${newCk}`)) return false;
    if (facultyOcc.has(`${slot.facultyUid}:${newCk}`)) return false;
    if (roomOcc.has(`${newRoomId}:${newCk}`)) return false;

    if (newDay !== slot.dayOfWeek) {
      const targetDayCount = facDayCount.get(`${slot.facultyUid}:${newDay}`) || 0;
      if (targetDayCount + 1 > avail.maxPeriodsPerDay) return false;
    }

    // Check maxConsecutive for faculty on target day
    const dayPeriods = slots
      .filter((s) => s !== slot && s.facultyUid === slot.facultyUid && s.dayOfWeek === newDay)
      .map((s) => s.periodNumber);
    dayPeriods.push(newPeriod);
    if (maxConsecutive(dayPeriods) > avail.maxConsecutive) return false;

    return true;
  };

  let temperature = 30.0;
  const cooling = 0.992;
  let iterations = 0;
  const maxIterations = 800;

  while (iterations < maxIterations && Date.now() < deadline && temperature > 0.25) {
    iterations++;
    const slotIdx = movableIndices[Math.floor(rng() * movableIndices.length)];
    const slot = slots[slotIdx];
    const oldDay = slot.dayOfWeek;
    const oldPeriod = slot.periodNumber;
    const oldRoomId = slot.roomId;
    const oldCk = coordKey(oldDay, oldPeriod);

    const newDay = 1 + Math.floor(rng() * problem.workingDays);
    const newPeriod = 1 + Math.floor(rng() * problem.periodsPerDay);
    if (newDay === oldDay && newPeriod === oldPeriod) continue;

    // Temporarily vacate old slot occupancy
    classOcc.delete(`${slot.classId}:${oldCk}`);
    facultyOcc.delete(`${slot.facultyUid}:${oldCk}`);
    roomOcc.delete(`${oldRoomId}:${oldCk}`);

    const candidateRoomId = isMoveHardValid(slot, newDay, newPeriod, oldRoomId) ? oldRoomId : null;
    if (!candidateRoomId) {
      classOcc.add(`${slot.classId}:${oldCk}`);
      facultyOcc.add(`${slot.facultyUid}:${oldCk}`);
      roomOcc.add(`${oldRoomId}:${oldCk}`);
      temperature *= cooling;
      continue;
    }

    // Apply tentative move
    slot.dayOfWeek = newDay;
    slot.periodNumber = newPeriod;
    const newCk = coordKey(newDay, newPeriod);
    classOcc.add(`${slot.classId}:${newCk}`);
    facultyOcc.add(`${slot.facultyUid}:${newCk}`);
    roomOcc.add(`${candidateRoomId}:${newCk}`);

    const oldFdKey = `${slot.facultyUid}:${oldDay}`;
    const newFdKey = `${slot.facultyUid}:${newDay}`;
    if (oldDay !== newDay) {
      facDayCount.set(oldFdKey, (facDayCount.get(oldFdKey) || 1) - 1);
      facDayCount.set(newFdKey, (facDayCount.get(newFdKey) || 0) + 1);
    }

    const nextBreakdown = evaluateSoftScore(slots, problem);
    const delta = nextBreakdown.totalPenalty - currentBreakdown.totalPenalty;

    if (delta <= 0 || rng() < Math.exp(-delta / temperature)) {
      currentBreakdown = nextBreakdown;
      if (nextBreakdown.totalPenalty < bestBreakdown.totalPenalty) {
        bestBreakdown = nextBreakdown;
        bestSlots = slots.map((s) => ({ ...s }));
      }
    } else {
      // Revert move
      classOcc.delete(`${slot.classId}:${newCk}`);
      facultyOcc.delete(`${slot.facultyUid}:${newCk}`);
      roomOcc.delete(`${candidateRoomId}:${newCk}`);
      slot.dayOfWeek = oldDay;
      slot.periodNumber = oldPeriod;
      classOcc.add(`${slot.classId}:${oldCk}`);
      facultyOcc.add(`${slot.facultyUid}:${oldCk}`);
      roomOcc.add(`${oldRoomId}:${oldCk}`);
      if (oldDay !== newDay) {
        facDayCount.set(oldFdKey, (facDayCount.get(oldFdKey) || 0) + 1);
        facDayCount.set(newFdKey, (facDayCount.get(newFdKey) || 1) - 1);
      }
    }

    temperature *= cooling;
  }

  return { slots: bestSlots, breakdown: bestBreakdown, iterations };
}

/**
 * Full deterministic timetable optimization pipeline:
 *   1. Pigeonhole Pre-flight Feasibility Check
 *   2. MRV + Forward-Checking CSP Backtracking Solver
 *   3. Simulated Annealing Soft-Constraint Optimizer (hard cutoff <= 8.5s total)
 */
export function runTimetableOptimization(problem: SolverProblem): SolveResult {
  const startTime = Date.now();
  const totalBudgetMs = Math.min(problem.hardDeadlineMs ?? 8500, 9500);
  const cspBudgetMs = Math.min(totalBudgetMs - 1000, 6500);

  const solver = new CspTimetableSolver();
  const cspResult = solver.solve({
    ...problem,
    hardDeadlineMs: Math.max(1500, cspBudgetMs),
  });

  if (cspResult.status === 'INFEASIBLE') {
    return cspResult;
  }

  const remainingMs = Math.max(0, totalBudgetMs - (Date.now() - startTime));
  const softBudgetMs = Math.min(problem.softBudgetMs ?? 1800, remainingMs);

  const { slots, breakdown, iterations } =
    softBudgetMs >= 100
      ? optimizeSoftConstraints(cspResult.slots, { ...problem, softBudgetMs })
      : { slots: cspResult.slots, breakdown: evaluateSoftScore(cspResult.slots, problem), iterations: 0 };

  return {
    status: 'VALIDATED',
    slots,
    hardConflictCount: 0,
    softPenaltyScore: breakdown.totalPenalty,
    fitnessScore: breakdown.fitnessScore,
    diagnostics: null,
    elapsedMs: Date.now() - startTime,
    nodesExplored: cspResult.nodesExplored,
    iterations,
  };
}
