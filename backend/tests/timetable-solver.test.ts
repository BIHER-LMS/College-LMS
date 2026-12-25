import { describe, expect, it } from 'vitest';
import {
  suggestAlternatives,
  validateSlotMove,
  type ClashContext,
} from '../src/modules/timetable-optimizer/engine/clashDetector';
import { CspTimetableSolver, verifyHardConstraints } from '../src/modules/timetable-optimizer/engine/cspSolver';
import { checkFeasibility } from '../src/modules/timetable-optimizer/engine/feasibilityChecker';
import {
  evaluateSoftScore,
  optimizeSoftConstraints,
  runTimetableOptimization,
} from '../src/modules/timetable-optimizer/engine/softOptimizer';
import {
  DEFAULT_SOFT_WEIGHTS,
  type SolverClass,
  type SolverClassSubject,
  type SolverFacultyAvailability,
  type SolverProblem,
  type SolverRoom,
} from '../src/modules/timetable-optimizer/engine/types';
import type { TimetableVersionSlotDto } from '../src/modules/timetable-optimizer/timetableOptimizer.types';

function buildSyntheticDepartmentProblem(opts?: {
  classCount?: number;
  facultyCount?: number;
  seed?: number;
  withLabs?: boolean;
}): SolverProblem {
  const classCount = opts?.classCount ?? 12;
  const facultyCount = opts?.facultyCount ?? 30;
  const withLabs = opts?.withLabs ?? true;

  const classes: SolverClass[] = Array.from({ length: classCount }, (_, i) => ({
    id: `cls-${i + 1}`,
    name: `CSE-SEM3-${String.fromCharCode(65 + i)}`,
    studentCount: 55,
  }));

  const rooms: SolverRoom[] = [
    ...Array.from({ length: Math.max(classCount, 12) }, (_, i) => ({
      id: `room-lec-${i + 1}`,
      roomCode: `CR-${101 + i}`,
      building: 'Academic Block A',
      roomType: 'LECTURE' as const,
      capacity: 65,
      equipmentTags: ['projector'],
      isActive: true,
    })),
    ...Array.from({ length: 6 }, (_, i) => ({
      id: `room-lab-${i + 1}`,
      roomCode: `LAB-${i + 1}`,
      building: 'Computing Block',
      roomType: 'LAB' as const,
      capacity: 65,
      equipmentTags: ['pcs'],
      isActive: true,
    })),
  ];

  const availabilities: SolverFacultyAvailability[] = Array.from(
    { length: facultyCount },
    (_, i) => ({
      facultyUid: `fac-${i + 1}`,
      facultyName: `Prof ${i + 1}`,
      maxPeriodsPerDay: 4,
      maxPeriodsPerWeek: 18,
      maxConsecutive: 3,
      unavailableSlots: i % 5 === 0 ? [{ dayOfWeek: 1, periodNumber: 1 }] : [],
      preferredSlots: [{ dayOfWeek: 2, periodNumber: 2 }],
    }),
  );

  const classSubjects: SolverClassSubject[] = [];
  for (let c = 0; c < classCount; c++) {
    // 5 theory subjects × 3 periods = 15 periods + 1 lab × 3 periods = 18 periods per class
    for (let s = 0; s < 5; s++) {
      const facIdx = (c * 5 + s) % facultyCount;
      classSubjects.push({
        id: `cs-${c + 1}-t${s + 1}`,
        classId: `cls-${c + 1}`,
        subjectId: `sub-t${s + 1}`,
        subjectName: `Theory Subject ${s + 1}`,
        subjectCode: `CS30${s + 1}`,
        credits: 3,
        facultyUid: `fac-${facIdx + 1}`,
        isLab: false,
      });
    }
    if (withLabs) {
      const labFacIdx = (c * 3 + 2) % facultyCount;
      classSubjects.push({
        id: `cs-${c + 1}-lab1`,
        classId: `cls-${c + 1}`,
        subjectId: 'sub-lab1',
        subjectName: 'Programming Lab',
        subjectCode: 'CS309L',
        credits: 3,
        facultyUid: `fac-${labFacIdx + 1}`,
        isLab: true,
        requiredPeriods: 3,
        labBlockLength: 3,
      });
    }
  }

  return {
    workingDays: 5,
    periodsPerDay: 7,
    labBlockLength: 3,
    classes,
    classSubjects,
    rooms,
    availabilities,
    lockedSlots: [],
    softWeights: DEFAULT_SOFT_WEIGHTS,
    seed: opts?.seed ?? 101,
    hardDeadlineMs: 6500,
    softBudgetMs: 600,
  };
}

describe('Timetable Optimizer — Pre-flight Feasibility Checker', () => {
  it('flags nullable/unassigned ClassSubject.faculty_uid cleanly without throwing', () => {
    const problem = buildSyntheticDepartmentProblem({ classCount: 2, facultyCount: 10 });
    problem.classSubjects[0].facultyUid = null;

    const result = checkFeasibility(problem);
    expect(result.feasible).toBe(false);
    expect(result.diagnostics?.reasons.some((r) => r.code === 'UNASSIGNED_FACULTY')).toBe(true);
    expect(result.diagnostics?.reasons[0].message).toContain('Assign faculty');
  });

  it('detects locked-slot collisions immediately before backtracking', () => {
    const problem = buildSyntheticDepartmentProblem({ classCount: 2, facultyCount: 10 });
    problem.lockedSlots = [
      {
        classId: 'cls-1',
        subjectId: 'sub-t1',
        facultyUid: 'fac-1',
        roomId: 'room-lec-1',
        dayOfWeek: 1,
        periodNumber: 2,
      },
      {
        classId: 'cls-2',
        subjectId: 'sub-t2',
        facultyUid: 'fac-1', // Same faculty at same slot!
        roomId: 'room-lec-2',
        dayOfWeek: 1,
        periodNumber: 2,
      },
    ];

    const result = checkFeasibility(problem);
    expect(result.feasible).toBe(false);
    expect(result.diagnostics?.reasons.some((r) => r.code === 'LOCKED_FACULTY_CONFLICT')).toBe(true);
  });

  it('detects Pigeonhole lab block capacity impossibility with actionable suggestions', () => {
    const problem = buildSyntheticDepartmentProblem({ classCount: 6, facultyCount: 20, withLabs: true });
    // Shrink to a single LAB room and only 1 block/day (5 periods/day, blockLength 3 => 5 blocks/wk < 6 classes)
    problem.rooms = problem.rooms.filter((r) => r.roomType !== 'LAB');
    problem.rooms.push({
      id: 'only-lab',
      roomCode: 'LAB-ONLY',
      building: 'B1',
      roomType: 'LAB',
      capacity: 65,
      equipmentTags: [],
      isActive: true,
    });
    problem.periodsPerDay = 5;
    problem.labBlockLength = 3;

    const result = checkFeasibility(problem);
    expect(result.feasible).toBe(false);
    expect(result.diagnostics?.reasons.some((r) => r.code === 'LAB_BLOCK_PIGEONHOLE')).toBe(true);
    expect((result.diagnostics?.suggestions || []).length).toBeGreaterThan(0);
  });

  it('detects empty rooms and faculty weekly capacity overflow', () => {
    const noRooms = buildSyntheticDepartmentProblem({ classCount: 1, facultyCount: 6 });
    noRooms.rooms = [];
    expect(checkFeasibility(noRooms).feasible).toBe(false);

    const overloaded = buildSyntheticDepartmentProblem({ classCount: 2, facultyCount: 6 });
    overloaded.classSubjects.forEach((cs) => {
      cs.facultyUid = 'fac-1';
    });
    const res = checkFeasibility(overloaded);
    expect(res.feasible).toBe(false);
    expect(res.diagnostics?.reasons.some((r) => r.code === 'FACULTY_CAPACITY_EXCEEDED')).toBe(true);
  });
});

describe('Timetable Optimizer — CSP Solver & Benchmark', () => {
  it('solves 12-class × 30-faculty synthetic department in < 6.5s with 0 hard clashes', () => {
    const problem = buildSyntheticDepartmentProblem({ classCount: 12, facultyCount: 30, withLabs: true });
    const result = runTimetableOptimization(problem);

    expect(result.status).toBe('VALIDATED');
    expect(result.hardConflictCount).toBe(0);
    expect(result.elapsedMs).toBeLessThan(6500);
    expect(result.fitnessScore).not.toBeNull();
    expect((result.fitnessScore as number)).toBeGreaterThanOrEqual(0);
    expect((result.fitnessScore as number)).toBeLessThanOrEqual(100);

    // 12 classes * (5*3 + 3) = 216 total slots
    expect(result.slots).toHaveLength(216);

    const violations = verifyHardConstraints(result.slots, problem);
    expect(violations).toEqual([]);

    // Verify lab blocks are contiguous 3-period blocks on the same day in LAB rooms
    const labRoomIds = new Set(problem.rooms.filter((r) => r.roomType === 'LAB').map((r) => r.id));
    for (const cls of problem.classes) {
      const labSlots = result.slots
        .filter((s) => s.classId === cls.id && s.isLabBlock)
        .sort((a, b) => a.periodNumber - b.periodNumber);
      expect(labSlots).toHaveLength(3);
      expect(labSlots.every((s) => labRoomIds.has(s.roomId))).toBe(true);
      expect(new Set(labSlots.map((s) => s.dayOfWeek)).size).toBe(1);
      expect(labSlots[1].periodNumber).toBe(labSlots[0].periodNumber + 1);
      expect(labSlots[2].periodNumber).toBe(labSlots[1].periodNumber + 1);
    }
  });

  it('preserves locked seed slots verbatim', () => {
    const problem = buildSyntheticDepartmentProblem({ classCount: 4, facultyCount: 15, withLabs: true });
    problem.lockedSlots = [
      {
        classId: 'cls-1',
        subjectId: 'sub-t1',
        facultyUid: 'fac-2', // Note: fac-2 is NOT unavailable on Fri P5
        roomId: 'room-lec-1',
        dayOfWeek: 5,
        periodNumber: 5,
      },
    ];
    // Align matching classSubject faculty so feasibility & lock match cleanly
    const cs = problem.classSubjects.find((x) => x.classId === 'cls-1' && x.subjectId === 'sub-t1')!;
    cs.facultyUid = 'fac-2';

    const result = runTimetableOptimization(problem);
    expect(result.status).toBe('VALIDATED');

    const lockedFound = result.slots.find(
      (s) =>
        s.classId === 'cls-1' &&
        s.subjectId === 'sub-t1' &&
        s.facultyUid === 'fac-2' &&
        s.roomId === 'room-lec-1' &&
        s.dayOfWeek === 5 &&
        s.periodNumber === 5 &&
        s.isLocked,
    );
    expect(lockedFound).toBeDefined();
    expect(verifyHardConstraints(result.slots, problem)).toEqual([]);
  });

  it('satisfies 0 hard overlaps across 20 randomized seeds (property test)', () => {
    const solver = new CspTimetableSolver();
    for (let seed = 1; seed <= 20; seed++) {
      const problem = buildSyntheticDepartmentProblem({
        classCount: 6,
        facultyCount: 18,
        seed: seed * 1337,
        withLabs: true,
      });
      problem.hardDeadlineMs = 4000;
      const res = solver.solve(problem);
      expect(res.status).toBe('VALIDATED');
      expect(verifyHardConstraints(res.slots, problem)).toEqual([]);
    }
  });

  it('soft optimizer never worsens penalty and preserves all hard constraints', () => {
    const problem = buildSyntheticDepartmentProblem({ classCount: 4, facultyCount: 14, seed: 42 });
    const csp = new CspTimetableSolver().solve(problem);
    expect(csp.status).toBe('VALIDATED');

    const before = evaluateSoftScore(csp.slots, problem);
    const improved = optimizeSoftConstraints(csp.slots, { ...problem, softBudgetMs: 400 });

    expect(improved.breakdown.totalPenalty).toBeLessThanOrEqual(before.totalPenalty);
    expect(verifyHardConstraints(improved.slots, problem)).toEqual([]);
  });
});

describe('Timetable Optimizer — Real-Time Clash Detector & Alternatives', () => {
  it('validates moves in < 80ms, catches clashes, and suggests top-3 conflict-free alternatives', () => {
    const slots: TimetableVersionSlotDto[] = [
      {
        id: 'slot-1',
        runId: 'run-1',
        classId: 'cls-1',
        className: 'CSE-A',
        classSubjectId: 'cs-1',
        subjectId: 'sub-1',
        subjectName: 'DSA',
        subjectCode: 'CS301',
        facultyUid: 'fac-1',
        facultyName: 'Dr. A',
        roomId: 'room-1',
        roomCode: 'CR-101',
        roomType: 'LECTURE',
        dayOfWeek: 1,
        periodNumber: 1,
        isLocked: false,
        isLabBlock: false,
      },
      {
        id: 'slot-2',
        runId: 'run-1',
        classId: 'cls-2',
        className: 'CSE-B',
        classSubjectId: 'cs-2',
        subjectId: 'sub-1',
        subjectName: 'DSA',
        subjectCode: 'CS301',
        facultyUid: 'fac-1',
        facultyName: 'Dr. A',
        roomId: 'room-2',
        roomCode: 'CR-102',
        roomType: 'LECTURE',
        dayOfWeek: 1,
        periodNumber: 2,
        isLocked: true,
        isLabBlock: false,
      },
    ];

    const ctx: ClashContext = {
      workingDays: 5,
      periodsPerDay: 5,
      labBlockLength: 3,
      slots,
      rooms: [
        { id: 'room-1', roomCode: 'CR-101', building: 'A', roomType: 'LECTURE', capacity: 60, equipmentTags: [], isActive: true },
        { id: 'room-2', roomCode: 'CR-102', building: 'A', roomType: 'LECTURE', capacity: 60, equipmentTags: [], isActive: true },
      ],
      classes: [
        { id: 'cls-1', name: 'CSE-A', studentCount: 50 },
        { id: 'cls-2', name: 'CSE-B', studentCount: 50 },
      ],
      availabilities: [
        {
          facultyUid: 'fac-1',
          facultyName: 'Dr. A',
          maxPeriodsPerDay: 4,
          maxPeriodsPerWeek: 18,
          maxConsecutive: 3,
          unavailableSlots: [{ dayOfWeek: 2, periodNumber: 1 }],
          preferredSlots: [{ dayOfWeek: 3, periodNumber: 2 }],
        },
      ],
      softWeights: DEFAULT_SOFT_WEIGHTS,
    };

    const t0 = performance.now();
    const clashRes = validateSlotMove(ctx, {
      slotId: 'slot-1',
      targetDayOfWeek: 1,
      targetPeriodNumber: 2,
    });
    const elapsed = performance.now() - t0;

    expect(elapsed).toBeLessThan(80);
    expect(clashRes.valid).toBe(false);
    expect(clashRes.hardConflicts.some((c) => c.code === 'FACULTY_OVERLAP')).toBe(true);

    const lockedMove = validateSlotMove(ctx, {
      slotId: 'slot-2',
      targetDayOfWeek: 3,
      targetPeriodNumber: 3,
    });
    expect(lockedMove.valid).toBe(false);
    expect(lockedMove.hardConflicts.some((c) => c.code === 'SLOT_LOCKED')).toBe(true);

    const unavailableMove = validateSlotMove(ctx, {
      slotId: 'slot-1',
      targetDayOfWeek: 2,
      targetPeriodNumber: 1,
    });
    expect(unavailableMove.valid).toBe(false);
    expect(unavailableMove.hardConflicts.some((c) => c.code === 'FACULTY_UNAVAILABLE')).toBe(true);

    const alternatives = suggestAlternatives(ctx, 'slot-1', 3);
    expect(alternatives).toHaveLength(3);
    expect(alternatives.every((a) => a.isConflictFree)).toBe(true);
    expect(
      alternatives.some((a) => a.dayOfWeek === 2 && a.periodNumber === 1),
    ).toBe(false);
  });
});
