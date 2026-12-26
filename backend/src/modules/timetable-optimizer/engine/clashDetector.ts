import type {
  AlternativeSlotOption,
  ClashDetail,
  TimetableVersionSlotDto,
  ValidateMoveInput,
  ValidateMoveResult,
} from '../timetableOptimizer.types';
import { evaluateSoftScore } from './softOptimizer';
import {
  buildAvailabilityMap,
  DEFAULT_SOFT_WEIGHTS,
  getFacultyAvailabilityOrDefault,
  roomMatchesRequirement,
  type AssignedSlot,
  type SolverClass,
  type SolverFacultyAvailability,
  type SolverProblem,
  type SolverRoom,
} from './types';

export interface ClashContext {
  workingDays: number;
  periodsPerDay: number;
  labBlockLength: number;
  slots: TimetableVersionSlotDto[];
  rooms: SolverRoom[];
  classes: SolverClass[];
  availabilities: SolverFacultyAvailability[];
  softWeights?: SolverProblem['softWeights'];
}

function toAssignedSlots(slots: TimetableVersionSlotDto[]): AssignedSlot[] {
  return slots.map((s) => ({
    classId: s.classId,
    classSubjectId: s.classSubjectId,
    subjectId: s.subjectId,
    facultyUid: s.facultyUid,
    roomId: s.roomId,
    dayOfWeek: s.dayOfWeek,
    periodNumber: s.periodNumber,
    isLocked: s.isLocked,
    isLabBlock: s.isLabBlock,
  }));
}

function buildMiniProblem(ctx: ClashContext): SolverProblem {
  return {
    workingDays: ctx.workingDays,
    periodsPerDay: ctx.periodsPerDay,
    labBlockLength: ctx.labBlockLength,
    classes: ctx.classes,
    classSubjects: [],
    rooms: ctx.rooms,
    availabilities: ctx.availabilities,
    lockedSlots: [],
    softWeights: ctx.softWeights ?? DEFAULT_SOFT_WEIGHTS,
  };
}

function countConsecutive(periods: number[]): number {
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
 * Stateless real-time move validator (< 5ms typical for departmental runs).
 */
export function validateSlotMove(ctx: ClashContext, input: ValidateMoveInput): ValidateMoveResult {
  const hardConflicts: ClashDetail[] = [];
  const softWarnings: ClashDetail[] = [];

  const targetSlot = ctx.slots.find((s) => s.id === input.slotId);
  if (!targetSlot) {
    return {
      valid: false,
      hardConflicts: [
        {
          code: 'SLOT_NOT_FOUND',
          type: 'HARD',
          message: 'Target slot does not exist in this timetable run.',
        },
      ],
      softWarnings: [],
      deltaSoftPenalty: 0,
      projectedFitnessScore: 0,
    };
  }

  const nextDay = input.targetDayOfWeek;
  const nextPeriod = input.targetPeriodNumber;
  const nextRoomId = input.targetRoomId || targetSlot.roomId;
  const nextFacultyUid = input.targetFacultyUid || targetSlot.facultyUid;

  const roomMap = new Map(ctx.rooms.map((r) => [r.id, r]));
  const classMap = new Map(ctx.classes.map((c) => [c.id, c]));
  const availMap = buildAvailabilityMap(ctx.availabilities);

  // 1. Locked slot protection
  if (
    targetSlot.isLocked &&
    (nextDay !== targetSlot.dayOfWeek ||
      nextPeriod !== targetSlot.periodNumber ||
      nextRoomId !== targetSlot.roomId ||
      nextFacultyUid !== targetSlot.facultyUid)
  ) {
    hardConflicts.push({
      code: 'SLOT_LOCKED',
      type: 'HARD',
      entityType: 'LOCKED_SLOT',
      message: 'This slot is locked. Unlock it before moving or reassigning.',
    });
  }

  // 2. Grid bounds
  if (nextDay < 1 || nextDay > ctx.workingDays || nextPeriod < 1 || nextPeriod > ctx.periodsPerDay) {
    hardConflicts.push({
      code: 'OUT_OF_BOUNDS',
      type: 'HARD',
      message: `Target position (Day ${nextDay}, Period ${nextPeriod}) exceeds grid bounds (${ctx.workingDays} × ${ctx.periodsPerDay}).`,
    });
  }

  // 3. Room existence, type & capacity
  const room = roomMap.get(nextRoomId);
  const cls = classMap.get(targetSlot.classId);
  if (!room || !room.isActive) {
    hardConflicts.push({
      code: 'ROOM_INVALID',
      type: 'HARD',
      entityType: 'ROOM',
      message: 'Selected room is missing or inactive.',
    });
  } else {
    if (cls && room.capacity < cls.studentCount) {
      hardConflicts.push({
        code: 'ROOM_CAPACITY',
        type: 'HARD',
        entityType: 'ROOM',
        message: `Room ${room.roomCode} capacity (${room.capacity}) is smaller than class size (${cls.studentCount}).`,
      });
    }
    if (targetSlot.isLabBlock && room.roomType !== 'LAB') {
      hardConflicts.push({
        code: 'ROOM_TYPE_MISMATCH',
        type: 'HARD',
        entityType: 'ROOM',
        message: `Lab session cannot be moved into non-LAB room ${room.roomCode}.`,
      });
    }
    if (!targetSlot.isLabBlock && room.roomType === 'LAB') {
      softWarnings.push({
        code: 'THEORY_IN_LAB_ROOM',
        type: 'SOFT',
        entityType: 'ROOM',
        message: `Placing a lecture inside LAB room ${room.roomCode} reduces lab availability.`,
      });
    }
  }

  // 4. Overlaps with other slots in the same run
  const others = ctx.slots.filter((s) => s.id !== targetSlot.id);
  const classClash = others.find(
    (s) => s.classId === targetSlot.classId && s.dayOfWeek === nextDay && s.periodNumber === nextPeriod,
  );
  if (classClash) {
    hardConflicts.push({
      code: 'CLASS_OVERLAP',
      type: 'HARD',
      entityType: 'CLASS',
      message: `Class is already scheduled for ${classClash.subjectCode || classClash.subjectName || 'another subject'} at Day ${nextDay} Period ${nextPeriod}.`,
    });
  }

  const facultyClash = others.find(
    (s) => s.facultyUid === nextFacultyUid && s.dayOfWeek === nextDay && s.periodNumber === nextPeriod,
  );
  if (facultyClash) {
    hardConflicts.push({
      code: 'FACULTY_OVERLAP',
      type: 'HARD',
      entityType: 'FACULTY',
      message: `Faculty ${facultyClash.facultyName || nextFacultyUid} is already teaching ${facultyClash.className || 'another class'} at Day ${nextDay} Period ${nextPeriod}.`,
    });
  }

  const roomClash = others.find(
    (s) => s.roomId === nextRoomId && s.dayOfWeek === nextDay && s.periodNumber === nextPeriod,
  );
  if (roomClash) {
    hardConflicts.push({
      code: 'ROOM_OVERLAP',
      type: 'HARD',
      entityType: 'ROOM',
      message: `Room ${room?.roomCode || nextRoomId} is already occupied by ${roomClash.className || 'another class'} at Day ${nextDay} Period ${nextPeriod}.`,
    });
  }

  // 5. Faculty availability & workload caps
  const avail = getFacultyAvailabilityOrDefault(
    availMap,
    nextFacultyUid,
    ctx.workingDays,
    ctx.periodsPerDay,
  );
  if (avail.unavailableSlots.some((u) => u.dayOfWeek === nextDay && u.periodNumber === nextPeriod)) {
    hardConflicts.push({
      code: 'FACULTY_UNAVAILABLE',
      type: 'HARD',
      entityType: 'AVAILABILITY',
      message: `Faculty ${avail.facultyName || nextFacultyUid} is marked unavailable on Day ${nextDay} Period ${nextPeriod}.`,
    });
  }

  const facDaySlots = others.filter((s) => s.facultyUid === nextFacultyUid && s.dayOfWeek === nextDay);
  if (facDaySlots.length + 1 > avail.maxPeriodsPerDay) {
    hardConflicts.push({
      code: 'FACULTY_DAILY_CAP',
      type: 'HARD',
      entityType: 'AVAILABILITY',
      message: `Moving here exceeds faculty daily limit (${facDaySlots.length + 1} > ${avail.maxPeriodsPerDay}).`,
    });
  }

  const facWeekSlots = others.filter((s) => s.facultyUid === nextFacultyUid);
  if (facWeekSlots.length + 1 > avail.maxPeriodsPerWeek) {
    hardConflicts.push({
      code: 'FACULTY_WEEKLY_CAP',
      type: 'HARD',
      entityType: 'AVAILABILITY',
      message: `Moving here exceeds faculty weekly limit (${facWeekSlots.length + 1} > ${avail.maxPeriodsPerWeek}).`,
    });
  }

  const nextDayPeriods = [...facDaySlots.map((s) => s.periodNumber), nextPeriod];
  const consec = countConsecutive(nextDayPeriods);
  const effectiveMaxConsec = Math.max(avail.maxConsecutive, targetSlot.isLabBlock ? 2 : 1);
  if (consec > effectiveMaxConsec) {
    softWarnings.push({
      code: 'CONSECUTIVE_LIMIT',
      type: 'SOFT',
      entityType: 'AVAILABILITY',
      message: `Faculty would teach ${consec} consecutive periods (preferred max: ${avail.maxConsecutive}).`,
    });
  }

  if (
    avail.preferredSlots.length > 0 &&
    !avail.preferredSlots.some((p) => p.dayOfWeek === nextDay && p.periodNumber === nextPeriod)
  ) {
    softWarnings.push({
      code: 'OUTSIDE_PREFERRED_SLOT',
      type: 'SOFT',
      entityType: 'AVAILABILITY',
      message: `Day ${nextDay} Period ${nextPeriod} is outside this faculty's preferred teaching slots.`,
    });
  }

  // 6. Project soft penalty delta
  const problem = buildMiniProblem(ctx);
  const baseAssigned = toAssignedSlots(ctx.slots);
  const baseScore = evaluateSoftScore(baseAssigned, problem);

  const projectedAssigned = baseAssigned.map((s, idx) =>
    ctx.slots[idx].id === targetSlot.id
      ? {
          ...s,
          dayOfWeek: nextDay,
          periodNumber: nextPeriod,
          roomId: nextRoomId,
          facultyUid: nextFacultyUid,
        }
      : s,
  );
  const projectedScore = evaluateSoftScore(projectedAssigned, problem);

  return {
    valid: hardConflicts.length === 0,
    hardConflicts,
    softWarnings,
    deltaSoftPenalty: projectedScore.totalPenalty - baseScore.totalPenalty,
    projectedFitnessScore: projectedScore.fitnessScore,
  };
}

/**
 * Generates top-K conflict-free alternative (day, period, room) placements
 * for a given slot, ranked by best soft penalty delta.
 */
export function suggestAlternatives(
  ctx: ClashContext,
  slotId: string,
  limit = 3,
): AlternativeSlotOption[] {
  const targetSlot = ctx.slots.find((s) => s.id === slotId);
  if (!targetSlot) return [];

  const cls = ctx.classes.find((c) => c.id === targetSlot.classId);
  const minCap = cls?.studentCount ?? 1;
  const reqType = targetSlot.isLabBlock ? 'LAB' : 'THEORY';
  const compatibleRooms = ctx.rooms.filter((r) => roomMatchesRequirement(r, reqType, minCap));
  const candidateRooms = compatibleRooms.length > 0 ? compatibleRooms : ctx.rooms.filter((r) => r.isActive);

  const problem = buildMiniProblem(ctx);
  const baseAssigned = toAssignedSlots(ctx.slots);
  const baseScore = evaluateSoftScore(baseAssigned, problem);

  const options: AlternativeSlotOption[] = [];

  for (let day = 1; day <= ctx.workingDays; day++) {
    for (let period = 1; period <= ctx.periodsPerDay; period++) {
      if (day === targetSlot.dayOfWeek && period === targetSlot.periodNumber) {
        continue;
      }

      // Quick occupancy check across others for class and faculty before trying rooms
      const others = ctx.slots.filter((s) => s.id !== targetSlot.id);
      if (
        others.some(
          (s) =>
            (s.classId === targetSlot.classId || s.facultyUid === targetSlot.facultyUid) &&
            s.dayOfWeek === day &&
            s.periodNumber === period,
        )
      ) {
        continue;
      }

      // Prefer keeping the same room first if free, else pick first free compatible room
      const orderedRooms = [
        ...candidateRooms.filter((r) => r.id === targetSlot.roomId),
        ...candidateRooms.filter((r) => r.id !== targetSlot.roomId),
      ];

      for (const room of orderedRooms) {
        const result = validateSlotMove(ctx, {
          slotId,
          targetDayOfWeek: day,
          targetPeriodNumber: period,
          targetRoomId: room.id,
        });

        if (result.valid) {
          const delta = result.deltaSoftPenalty;
          const fitnessImpact = Number((result.projectedFitnessScore - baseScore.fitnessScore).toFixed(2));
          const sameRoomNote = room.id === targetSlot.roomId ? 'Same room' : `Room ${room.roomCode}`;
          const qualityNote =
            delta < 0 ? 'improves balance/gaps' : delta === 0 ? 'neutral soft impact' : 'minor soft penalty';
          options.push({
            dayOfWeek: day,
            periodNumber: period,
            roomId: room.id,
            roomCode: room.roomCode,
            roomType: room.roomType,
            softPenaltyDelta: delta,
            fitnessImpact,
            reason: `${sameRoomNote} · ${qualityNote}`,
            isConflictFree: true,
          });
          break; // One best room per (day, period) keeps suggestions diverse
        }
      }
    }
  }

  options.sort((a, b) => a.softPenaltyDelta - b.softPenaltyDelta || a.dayOfWeek - b.dayOfWeek || a.periodNumber - b.periodNumber);
  return options.slice(0, Math.max(1, limit));
}

/**
 * Recalculates run-level hard conflict count, soft penalty score, and fitness score
 * after manual slot edits.
 */
export function recalculateRunMetrics(ctx: ClashContext): {
  hardConflictCount: number;
  softPenaltyScore: number;
  fitnessScore: number;
} {
  const classSeen = new Set<string>();
  const facultySeen = new Set<string>();
  const roomSeen = new Set<string>();
  let hardConflicts = 0;

  for (const s of ctx.slots) {
    const ck = `${s.dayOfWeek}:${s.periodNumber}`;
    if (classSeen.has(`${s.classId}:${ck}`)) hardConflicts++;
    else classSeen.add(`${s.classId}:${ck}`);

    if (facultySeen.has(`${s.facultyUid}:${ck}`)) hardConflicts++;
    else facultySeen.add(`${s.facultyUid}:${ck}`);

    if (roomSeen.has(`${s.roomId}:${ck}`)) hardConflicts++;
    else roomSeen.add(`${s.roomId}:${ck}`);
  }

  const problem = buildMiniProblem(ctx);
  const breakdown = evaluateSoftScore(toAssignedSlots(ctx.slots), problem);

  return {
    hardConflictCount: hardConflicts,
    softPenaltyScore: breakdown.totalPenalty,
    fitnessScore: breakdown.fitnessScore,
  };
}
