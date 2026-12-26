import type {
  ConflictDiagnostics,
  DayPeriodCoord,
  LockedSlotSeed,
  RoomType,
  SoftWeightsConfig,
} from '../timetableOptimizer.types';

export interface SolverClass {
  id: string;
  name: string;
  studentCount: number;
}

export interface SolverClassSubject {
  id: string; // class_subject_id
  classId: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  credits: number;
  facultyUid: string | null; // Nullable in Prisma schema!
  facultyName?: string;
  isLab?: boolean;
  requiredPeriods?: number;
  labBlockLength?: number;
}

export interface SolverRoom {
  id: string;
  roomCode: string;
  building: string;
  roomType: RoomType;
  capacity: number;
  equipmentTags: string[];
  isActive: boolean;
}

export interface SolverFacultyAvailability {
  facultyUid: string;
  facultyName?: string;
  maxPeriodsPerDay: number;
  maxPeriodsPerWeek: number;
  maxConsecutive: number;
  unavailableSlots: DayPeriodCoord[];
  preferredSlots: DayPeriodCoord[];
}

export interface SolverProblem {
  workingDays: number;
  periodsPerDay: number;
  labBlockLength: number;
  classes: SolverClass[];
  classSubjects: SolverClassSubject[];
  rooms: SolverRoom[];
  availabilities: SolverFacultyAvailability[];
  lockedSlots: LockedSlotSeed[];
  softWeights: SoftWeightsConfig;
  seed?: number;
  hardDeadlineMs?: number;
  softBudgetMs?: number;
}

export interface AssignedSlot {
  classId: string;
  classSubjectId: string;
  subjectId: string;
  facultyUid: string;
  roomId: string;
  dayOfWeek: number;
  periodNumber: number;
  isLocked: boolean;
  isLabBlock: boolean;
}

export interface SchedulingTask {
  id: string;
  classId: string;
  classSubjectId: string;
  subjectId: string;
  subjectCode: string;
  facultyUid: string;
  length: number; // 1 for lecture, labBlockLength for contiguous lab block
  isLabBlock: boolean;
  requiredRoomType: 'LAB' | 'THEORY';
  minCapacity: number;
}

export interface FeasibilityResult {
  feasible: boolean;
  diagnostics: ConflictDiagnostics | null;
}

export interface SolveResult {
  status: 'VALIDATED' | 'INFEASIBLE';
  slots: AssignedSlot[];
  hardConflictCount: number;
  softPenaltyScore: number;
  fitnessScore: number | null;
  diagnostics: ConflictDiagnostics | null;
  elapsedMs: number;
  nodesExplored: number;
  iterations: number;
}

export interface SolverInterface {
  solve(problem: SolverProblem): SolveResult;
}

export const DEFAULT_SOFT_WEIGHTS: SoftWeightsConfig = {
  minimizeGaps: 5,
  balanceDailyLoad: 4,
  respectPreferredSlots: 3,
};

export function coordKey(day: number, period: number): string {
  return `${day}:${period}`;
}

export function isLabSubject(cs: SolverClassSubject): boolean {
  if (typeof cs.isLab === 'boolean') return cs.isLab;
  const name = cs.subjectName.toLowerCase();
  const code = cs.subjectCode.toLowerCase();
  return (
    name.includes('lab') ||
    name.includes('laboratory') ||
    name.includes('practical') ||
    code.endsWith('l') ||
    code.includes('lab')
  );
}

export function resolveRequiredPeriods(cs: SolverClassSubject, labBlockLength: number): number {
  if (typeof cs.requiredPeriods === 'number' && cs.requiredPeriods > 0) {
    return cs.requiredPeriods;
  }
  const credits = Math.max(1, Math.min(10, Math.trunc(cs.credits || 3)));
  if (isLabSubject(cs)) {
    return Math.max(labBlockLength, Math.min(labBlockLength * 2, credits >= 4 ? labBlockLength * 2 : labBlockLength));
  }
  return credits;
}

export function buildAvailabilityMap(
  availabilities: SolverFacultyAvailability[],
): Map<string, SolverFacultyAvailability> {
  const map = new Map<string, SolverFacultyAvailability>();
  for (const av of availabilities) {
    map.set(av.facultyUid, av);
  }
  return map;
}

export function getFacultyAvailabilityOrDefault(
  map: Map<string, SolverFacultyAvailability>,
  facultyUid: string,
  workingDays: number,
  periodsPerDay: number,
): SolverFacultyAvailability {
  const found = map.get(facultyUid);
  if (found) return found;
  return {
    facultyUid,
    maxPeriodsPerDay: Math.min(periodsPerDay, 5),
    maxPeriodsPerWeek: Math.min(workingDays * periodsPerDay, 20),
    maxConsecutive: Math.min(periodsPerDay, 3),
    unavailableSlots: [],
    preferredSlots: [],
  };
}

export function roomMatchesRequirement(
  room: SolverRoom,
  requiredType: 'LAB' | 'THEORY',
  minCapacity: number,
): boolean {
  if (!room.isActive) return false;
  if (room.capacity < minCapacity) return false;
  if (requiredType === 'LAB') {
    return room.roomType === 'LAB';
  }
  return room.roomType === 'LECTURE' || room.roomType === 'SEMINAR';
}

export function createSeededRng(seed = 20261221): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
