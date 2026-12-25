import type { ConflictDiagnosticReason, ConflictSuggestion } from '../timetableOptimizer.types';
import {
  buildAvailabilityMap,
  coordKey,
  getFacultyAvailabilityOrDefault,
  isLabSubject,
  resolveRequiredPeriods,
  roomMatchesRequirement,
  type FeasibilityResult,
  type SolverProblem,
} from './types';

/**
 * Deterministic Pre-Flight Pigeonhole Feasibility Checker (FR-TT-04).
 * Detects mathematical impossibilities before CSP backtracking begins and
 * returns structured conflict explanations + actionable suggestions.
 */
export function checkFeasibility(problem: SolverProblem): FeasibilityResult {
  const reasons: ConflictDiagnosticReason[] = [];
  const suggestions: ConflictSuggestion[] = [];
  const addedSuggestionLabels = new Set<string>();

  const addSuggestion = (label: string, description: string, actionType?: string) => {
    if (!addedSuggestionLabels.has(label)) {
      addedSuggestionLabels.add(label);
      suggestions.push({ label, description, actionType });
    }
  };

  const totalWeeklySlots = problem.workingDays * problem.periodsPerDay;
  const activeRooms = problem.rooms.filter((r) => r.isActive);
  const classMap = new Map(problem.classes.map((c) => [c.id, c]));
  const roomMap = new Map(problem.rooms.map((r) => [r.id, r]));
  const availabilityMap = buildAvailabilityMap(problem.availabilities);

  // 1. Empty baseline checks
  if (problem.classes.length === 0) {
    reasons.push({
      code: 'NO_CLASSES',
      severity: 'HARD',
      entityType: 'CLASS',
      message: 'No active classes found for the selected department and semester.',
    });
    addSuggestion(
      'Verify Semester Classes',
      'Ensure at least one active class is assigned to this semester before generating a timetable.',
      'CHECK_CLASSES',
    );
  }

  if (problem.classSubjects.length === 0) {
    reasons.push({
      code: 'NO_CLASS_SUBJECTS',
      severity: 'HARD',
      entityType: 'SUBJECT',
      message: 'No subject assignments (class_subjects) exist for the selected classes.',
    });
    addSuggestion(
      'Assign Class Subjects',
      'Map subjects and faculty to classes in the department curriculum before running the optimizer.',
      'CHECK_SUBJECTS',
    );
  }

  if (activeRooms.length === 0) {
    reasons.push({
      code: 'NO_ACTIVE_ROOMS',
      severity: 'HARD',
      entityType: 'ROOM',
      message: 'No active classrooms or laboratories are registered in this scope.',
    });
    addSuggestion(
      'Add Academic Rooms',
      'Register active LECTURE and LAB rooms in Rooms & Availability before generating.',
      'ADD_ROOM',
    );
  }

  // Return early if foundational entities are missing
  if (reasons.length > 0) {
    return {
      feasible: false,
      diagnostics: {
        summary: reasons[0].message,
        reasons,
        suggestions,
      },
    };
  }

  // 2. Nullable ClassSubject.faculty_uid check (Edge case Section 23!)
  for (const cs of problem.classSubjects) {
    if (!cs.facultyUid || cs.facultyUid.trim() === '') {
      const cls = classMap.get(cs.classId);
      reasons.push({
        code: 'UNASSIGNED_FACULTY',
        severity: 'HARD',
        entityType: 'CLASS_SUBJECT',
        entityId: cs.id,
        message: `Assign faculty to ${cs.subjectCode} (${cs.subjectName}) for ${cls?.name || cs.classId} before scheduling.`,
      });
      addSuggestion(
        'Assign Missing Faculty',
        'Every subject mapped to a class must have a valid faculty_uid assigned prior to optimization.',
        'ASSIGN_FACULTY',
      );
    }
  }

  // 3. Locked slot validation & collision checks
  const lockedClassKey = new Map<string, string>();
  const lockedFacultyKey = new Map<string, string>();
  const lockedRoomKey = new Map<string, string>();
  const lockedCountByClassSubject = new Map<string, number>();

  for (let i = 0; i < problem.lockedSlots.length; i++) {
    const lock = problem.lockedSlots[i];
    const slotTag = `Day ${lock.dayOfWeek} Period ${lock.periodNumber}`;

    if (
      lock.dayOfWeek < 1 ||
      lock.dayOfWeek > problem.workingDays ||
      lock.periodNumber < 1 ||
      lock.periodNumber > problem.periodsPerDay
    ) {
      reasons.push({
        code: 'LOCKED_SLOT_OUT_OF_BOUNDS',
        severity: 'HARD',
        entityType: 'LOCKED_SLOT',
        message: `Locked slot #${i + 1} (${slotTag}) falls outside the configured ${problem.workingDays}-day × ${problem.periodsPerDay}-period grid.`,
      });
      addSuggestion(
        'Adjust Grid or Locked Slot',
        'Expand workingDays/periodsPerDay or move the locked slot inside valid schedule bounds.',
        'FIX_LOCKED_SLOT',
      );
      continue;
    }

    const room = roomMap.get(lock.roomId);
    if (!room || !room.isActive) {
      reasons.push({
        code: 'LOCKED_SLOT_ROOM_INVALID',
        severity: 'HARD',
        entityType: 'ROOM',
        entityId: lock.roomId,
        message: `Locked slot #${i + 1} (${slotTag}) references a missing or inactive room.`,
      });
      addSuggestion(
        'Select Active Room',
        'Replace the inactive/missing room on the locked seed slot with an active room.',
        'FIX_LOCKED_SLOT',
      );
    }

    const cKey = `${lock.classId}:${coordKey(lock.dayOfWeek, lock.periodNumber)}`;
    const fKey = `${lock.facultyUid}:${coordKey(lock.dayOfWeek, lock.periodNumber)}`;
    const rKey = `${lock.roomId}:${coordKey(lock.dayOfWeek, lock.periodNumber)}`;

    if (lockedClassKey.has(cKey)) {
      reasons.push({
        code: 'LOCKED_CLASS_CONFLICT',
        severity: 'HARD',
        entityType: 'CLASS',
        entityId: lock.classId,
        message: `Locked slot conflict: class ${classMap.get(lock.classId)?.name || lock.classId} is double-booked at ${slotTag}.`,
      });
    } else {
      lockedClassKey.set(cKey, `${i}`);
    }

    if (lockedFacultyKey.has(fKey)) {
      reasons.push({
        code: 'LOCKED_FACULTY_CONFLICT',
        severity: 'HARD',
        entityType: 'FACULTY',
        entityId: lock.facultyUid,
        message: `Locked slot conflict: faculty ${lock.facultyUid} is double-booked at ${slotTag}.`,
      });
    } else {
      lockedFacultyKey.set(fKey, `${i}`);
    }

    if (lockedRoomKey.has(rKey)) {
      reasons.push({
        code: 'LOCKED_ROOM_CONFLICT',
        severity: 'HARD',
        entityType: 'ROOM',
        entityId: lock.roomId,
        message: `Locked slot conflict: room ${room?.roomCode || lock.roomId} is double-booked at ${slotTag}.`,
      });
    } else {
      lockedRoomKey.set(rKey, `${i}`);
    }

    const avail = availabilityMap.get(lock.facultyUid);
    if (
      avail &&
      avail.unavailableSlots.some(
        (u) => u.dayOfWeek === lock.dayOfWeek && u.periodNumber === lock.periodNumber,
      )
    ) {
      reasons.push({
        code: 'LOCKED_FACULTY_UNAVAILABLE',
        severity: 'HARD',
        entityType: 'AVAILABILITY',
        entityId: lock.facultyUid,
        message: `Locked slot conflict: faculty ${avail.facultyName || lock.facultyUid} is marked unavailable at ${slotTag}.`,
      });
      addSuggestion(
        'Resolve Faculty Unavailability',
        'Either unlock the conflicting seed slot or remove the unavailable marker for that faculty.',
        'UPDATE_AVAILABILITY',
      );
    }

    const csKey = `${lock.classId}:${lock.subjectId}`;
    lockedCountByClassSubject.set(csKey, (lockedCountByClassSubject.get(csKey) || 0) + 1);
  }

  if (
    reasons.some(
      (r) =>
        r.code === 'LOCKED_CLASS_CONFLICT' ||
        r.code === 'LOCKED_FACULTY_CONFLICT' ||
        r.code === 'LOCKED_ROOM_CONFLICT',
    )
  ) {
    addSuggestion(
      'Remove Duplicate Locked Slots',
      'Ensure no two locked seed slots share the same class, faculty, or room at the same day and period.',
      'FIX_LOCKED_SLOT',
    );
  }

  // 4. Per-class, per-faculty, and Pigeonhole room/lab capacity checks
  const requiredByClass = new Map<string, number>();
  const requiredByFaculty = new Map<string, number>();
  let totalTheoryPeriods = 0;
  let totalLabPeriods = 0;
  let totalLabBlocks = 0;

  for (const cs of problem.classSubjects) {
    if (!cs.facultyUid) continue;
    const cls = classMap.get(cs.classId);
    const minCapacity = cls?.studentCount ?? 1;
    const lab = isLabSubject(cs);
    const blockLen = lab
      ? Math.max(2, Math.min(problem.periodsPerDay, cs.labBlockLength || problem.labBlockLength))
      : 1;
    const reqPeriods = Math.max(
      resolveRequiredPeriods(cs, blockLen),
      lockedCountByClassSubject.get(`${cs.classId}:${cs.subjectId}`) || 0,
    );

    requiredByClass.set(cs.classId, (requiredByClass.get(cs.classId) || 0) + reqPeriods);
    requiredByFaculty.set(cs.facultyUid, (requiredByFaculty.get(cs.facultyUid) || 0) + reqPeriods);

    if (lab) {
      totalLabPeriods += reqPeriods;
      totalLabBlocks += Math.ceil(reqPeriods / blockLen);
      const matchingLabs = activeRooms.filter((r) => roomMatchesRequirement(r, 'LAB', minCapacity));
      if (matchingLabs.length === 0) {
        reasons.push({
          code: 'NO_COMPATIBLE_LAB_ROOM',
          severity: 'HARD',
          entityType: 'ROOM',
          entityId: cs.id,
          message: `No active LAB room with capacity >= ${minCapacity} is available for ${cs.subjectCode} (${cls?.name || cs.classId}).`,
        });
        addSuggestion(
          'Add or Expand Lab Rooms',
          `Register an active LAB room with capacity at least ${minCapacity}.`,
          'ADD_ROOM',
        );
      }
    } else {
      totalTheoryPeriods += reqPeriods;
      const matchingRooms = activeRooms.filter((r) =>
        roomMatchesRequirement(r, 'THEORY', minCapacity),
      );
      if (matchingRooms.length === 0) {
        reasons.push({
          code: 'NO_COMPATIBLE_LECTURE_ROOM',
          severity: 'HARD',
          entityType: 'ROOM',
          entityId: cs.id,
          message: `No active LECTURE/SEMINAR room with capacity >= ${minCapacity} is available for ${cs.subjectCode} (${cls?.name || cs.classId}).`,
        });
        addSuggestion(
          'Add or Expand Classrooms',
          `Register an active LECTURE or SEMINAR room with capacity at least ${minCapacity}.`,
          'ADD_ROOM',
        );
      }
    }
  }

  // Class total period capacity check
  for (const [classId, req] of requiredByClass.entries()) {
    if (req > totalWeeklySlots) {
      const clsName = classMap.get(classId)?.name || classId;
      reasons.push({
        code: 'CLASS_SLOT_OVERFLOW',
        severity: 'HARD',
        entityType: 'CLASS',
        entityId: classId,
        message: `Class ${clsName} requires ${req} weekly periods, exceeding the grid capacity of ${totalWeeklySlots} slots (${problem.workingDays} × ${problem.periodsPerDay}).`,
      });
      addSuggestion(
        'Increase Weekly Periods',
        'Increase workingDays (e.g., to 6) or periodsPerDay, or reduce required subject hours.',
        'INCREASE_GRID',
      );
    }
  }

  // Faculty workload & availability Pigeonhole check
  for (const [facultyUid, req] of requiredByFaculty.entries()) {
    const avail = getFacultyAvailabilityOrDefault(
      availabilityMap,
      facultyUid,
      problem.workingDays,
      problem.periodsPerDay,
    );

    const unavailableSet = new Set(
      avail.unavailableSlots
        .filter(
          (s) =>
            s.dayOfWeek >= 1 &&
            s.dayOfWeek <= problem.workingDays &&
            s.periodNumber >= 1 &&
            s.periodNumber <= problem.periodsPerDay,
        )
        .map((s) => coordKey(s.dayOfWeek, s.periodNumber)),
    );

    const usableByDay = Math.max(0, totalWeeklySlots - unavailableSet.size);
    const maxByDailyCap = problem.workingDays * avail.maxPeriodsPerDay;
    const effectiveMax = Math.min(avail.maxPeriodsPerWeek, usableByDay, maxByDailyCap);

    if (req > effectiveMax) {
      const facLabel = avail.facultyName || facultyUid;
      reasons.push({
        code: 'FACULTY_CAPACITY_EXCEEDED',
        severity: 'HARD',
        entityType: 'FACULTY',
        entityId: facultyUid,
        message: `Faculty ${facLabel} is assigned ${req} weekly periods, exceeding effective capacity of ${effectiveMax} (weekly cap: ${avail.maxPeriodsPerWeek}, daily cap total: ${maxByDailyCap}, available slots: ${usableByDay}).`,
      });
      addSuggestion(
        'Rebalance Faculty Load or Caps',
        `Increase maxPeriodsPerWeek/maxPeriodsPerDay, free unavailable slots for ${facLabel}, or reassign a subject.`,
        'UPDATE_AVAILABILITY',
      );
    }
  }

  // Pigeonhole check: total theory room-period supply
  const theoryRooms = activeRooms.filter(
    (r) => r.roomType === 'LECTURE' || r.roomType === 'SEMINAR',
  );
  const theorySupply = theoryRooms.length * totalWeeklySlots;
  if (theoryRooms.length > 0 && totalTheoryPeriods > theorySupply) {
    reasons.push({
      code: 'THEORY_ROOM_PIGEONHOLE',
      severity: 'HARD',
      entityType: 'ROOM',
      message: `Lecture room supply exhausted: ${totalTheoryPeriods} lecture periods required, but ${theoryRooms.length} classroom(s) only provide ${theorySupply} weekly room-periods.`,
    });
    addSuggestion(
      'Add More Lecture Rooms',
      'Register additional LECTURE/SEMINAR rooms or extend periodsPerDay / workingDays.',
      'ADD_ROOM',
    );
  }

  // Pigeonhole check: contiguous lab block supply
  const labRooms = activeRooms.filter((r) => r.roomType === 'LAB');
  const blockLen = Math.max(2, problem.labBlockLength);
  const nonOverlappingBlocksPerDay = Math.floor(problem.periodsPerDay / blockLen);
  const labBlockSupply = labRooms.length * problem.workingDays * nonOverlappingBlocksPerDay;
  if (labRooms.length > 0 && totalLabBlocks > labBlockSupply) {
    reasons.push({
      code: 'LAB_BLOCK_PIGEONHOLE',
      severity: 'HARD',
      entityType: 'ROOM',
      message: `Infeasible: ${labRooms.length} lab room(s) only offer ${labBlockSupply} non-overlapping ${blockLen}-period blocks/week, but ${totalLabBlocks} lab blocks (${totalLabPeriods} lab periods) are required.`,
    });
    addSuggestion(
      'Add Lab Room or Reduce Lab Block Length',
      `Add another active LAB room, shorten labBlockLength, or extend periodsPerDay to fit more contiguous lab blocks.`,
      'ADD_LAB_ROOM',
    );
  }

  // General Pigeonhole check: total periods across all rooms
  const totalRoomSupply = activeRooms.length * totalWeeklySlots;
  const totalPeriods = totalTheoryPeriods + totalLabPeriods;
  if (totalPeriods > totalRoomSupply) {
    reasons.push({
      code: 'TOTAL_ROOM_SUPPLY_EXCEEDED',
      severity: 'HARD',
      entityType: 'ROOM',
      message: `Total required periods (${totalPeriods}) exceed total available room-periods (${totalRoomSupply}).`,
    });
    addSuggestion(
      'Expand Room Inventory',
      'Add more rooms or reduce scheduled hours across classes.',
      'ADD_ROOM',
    );
  }

  if (reasons.length > 0) {
    const summary =
      reasons.length === 1
        ? reasons[0].message
        : `${reasons.length} hard constraint conflicts detected: ${reasons[0].message}`;
    return {
      feasible: false,
      diagnostics: {
        summary,
        reasons,
        suggestions,
      },
    };
  }

  return { feasible: true, diagnostics: null };
}
