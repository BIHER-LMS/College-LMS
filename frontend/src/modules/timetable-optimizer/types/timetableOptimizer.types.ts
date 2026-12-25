export type RoomType = 'LECTURE' | 'LAB' | 'SEMINAR';

export type RunStatus = 'DRAFT' | 'INFEASIBLE' | 'VALIDATED' | 'PUBLISHED' | 'SUPERSEDED';

export type SubstitutionStatus = 'ASSIGNED' | 'COMPLETED' | 'CANCELLED';

export interface AcademicRoom {
  id: string;
  collegeId: string;
  departmentId?: string | null;
  roomCode: string;
  building: string;
  roomType: RoomType;
  capacity: number;
  equipmentTags: string[];
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateRoomPayload {
  departmentId?: string | null;
  roomCode: string;
  building: string;
  roomType: RoomType;
  capacity: number;
  equipmentTags: string[];
  isActive?: boolean;
}

export interface UpdateRoomPayload {
  roomCode?: string;
  building?: string;
  roomType?: RoomType;
  capacity?: number;
  equipmentTags?: string[];
  isActive?: boolean;
}

export interface DayPeriodCoord {
  dayOfWeek: number; // 1 = Monday .. 7 = Sunday
  periodNumber: number; // 1..12
}

export interface FacultyAvailability {
  id?: string;
  collegeId?: string;
  departmentId?: string;
  facultyUid: string;
  facultyName?: string;
  facultyEmail?: string;
  designation?: string;
  maxPeriodsPerDay: number;
  maxPeriodsPerWeek: number;
  maxConsecutive: number;
  unavailableSlots: DayPeriodCoord[];
  preferredSlots: DayPeriodCoord[];
  isConfigured?: boolean;
  updatedAt?: string;
}

export interface UpsertAvailabilityPayload {
  departmentId?: string;
  facultyUid?: string;
  maxPeriodsPerDay: number;
  maxPeriodsPerWeek: number;
  maxConsecutive: number;
  unavailableSlots: DayPeriodCoord[];
  preferredSlots: DayPeriodCoord[];
}

export interface LockedSlotSeed {
  classId: string;
  subjectId: string;
  facultyUid: string;
  roomId: string;
  dayOfWeek: number;
  periodNumber: number;
}

export interface SoftWeightsConfig {
  minimizeGaps: number;
  balanceDailyLoad: number;
  respectPreferredSlots: number;
}

export interface SolverRunConfig {
  departmentId: string;
  semesterNumber: number;
  workingDays: number;
  periodsPerDay: number;
  labBlockLength: number;
  lockedSlots: LockedSlotSeed[];
  softWeights?: SoftWeightsConfig;
}

export type CreateTimetableRunPayload = SolverRunConfig;

export interface ConflictDiagnosticReason {
  code: string;
  message: string;
  severity?: 'HARD' | 'SOFT';
  entityType?: string;
  entityId?: string;
  details?: string;
}

export interface ConflictSuggestion {
  label: string;
  description: string;
  actionType?: string;
}

export interface ConflictDiagnostics {
  summary?: string;
  reasons?: ConflictDiagnosticReason[];
  suggestions?: ConflictSuggestion[];
  rawErrors?: string[];
}

export interface TimetableVersionSlot {
  id: string;
  runId: string;
  classId: string;
  className?: string;
  classSubjectId?: string;
  subjectId: string;
  subjectName?: string;
  subjectCode?: string;
  facultyUid: string;
  facultyName?: string;
  roomId: string;
  roomCode?: string;
  roomType?: RoomType;
  dayOfWeek: number;
  periodNumber: number;
  isLocked: boolean;
  isLabBlock: boolean;
}

export interface TimetableGenerationRun {
  id: string;
  collegeId: string;
  departmentId: string;
  academicYearId?: string | null;
  semesterNumber: number;
  versionNumber: number;
  status: RunStatus;
  fitnessScore?: number | null;
  hardConflictCount: number;
  softPenaltyScore: number;
  conflictDiagnostics?: ConflictDiagnostics | null;
  solverConfig: SolverRunConfig;
  createdByUid: string;
  approvedByUid?: string | null;
  publishedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
  slots?: TimetableVersionSlot[];
}

export interface ClashDetail {
  code: string;
  type: 'HARD' | 'SOFT';
  message: string;
  entityType?: 'FACULTY' | 'ROOM' | 'CLASS' | 'AVAILABILITY' | 'LOCKED_SLOT';
}

export interface ValidateMovePayload {
  slotId: string;
  targetDayOfWeek: number;
  targetPeriodNumber: number;
  targetRoomId?: string;
  targetFacultyUid?: string;
}

export interface ValidateMoveResult {
  valid: boolean;
  hardConflicts: ClashDetail[];
  softWarnings: ClashDetail[];
  deltaSoftPenalty?: number;
  projectedFitnessScore?: number;
}

export interface UpdateSlotPayload {
  dayOfWeek?: number;
  periodNumber?: number;
  roomId?: string;
  facultyUid?: string;
  isLocked?: boolean;
}

export interface UpdateSlotResult {
  slot: TimetableVersionSlot;
  run?: Partial<TimetableGenerationRun>;
  slots?: TimetableVersionSlot[];
}

export interface AlternativeSlotOption {
  dayOfWeek: number;
  periodNumber: number;
  roomId: string;
  roomCode?: string;
  roomType?: RoomType;
  softPenaltyDelta: number;
  fitnessImpact?: number;
  reason?: string;
  isConflictFree: boolean;
}

export interface AlternativesResponse {
  slotId: string;
  alternatives: AlternativeSlotOption[];
}

export interface FacultySubstitution {
  id: string;
  collegeId: string;
  departmentId: string;
  classId: string;
  className?: string;
  subjectId: string;
  subjectName?: string;
  subjectCode?: string;
  substitutionDate: string;
  periodNumber: number;
  absentFacultyUid: string;
  absentFacultyName?: string;
  substituteFacultyUid: string;
  substituteFacultyName?: string;
  status: SubstitutionStatus;
  createdByUid?: string;
  createdAt?: string;
}

export interface SubstituteCandidate {
  facultyUid: string;
  facultyName: string;
  email?: string;
  designation?: string;
  weeklyPeriodsAssigned: number;
  maxPeriodsPerWeek: number;
  dayPeriodsAssigned: number;
  maxPeriodsPerDay: number;
  teachesSubject: boolean;
  isFreeAtPeriod: boolean;
  score: number;
  reason?: string;
}

export interface CreateSubstitutionPayload {
  departmentId?: string;
  classId: string;
  subjectId: string;
  substitutionDate: string;
  periodNumber: number;
  absentFacultyUid: string;
  substituteFacultyUid: string;
}

export interface DepartmentReferenceData {
  departmentId: string;
  departmentName?: string;
  classes: Array<{
    id: string;
    name: string;
    currentSemester?: number;
    studentCount?: number;
  }>;
  subjects: Array<{
    id: string;
    name: string;
    code: string;
    credits: number;
    semesterNumber: number;
  }>;
  faculty: Array<{
    uid: string;
    name: string;
    email: string;
    designation?: string;
  }>;
}

export const DAY_LABELS: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};

export const DAY_SHORT_LABELS: Record<number, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
  7: 'Sun',
};
