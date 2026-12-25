export type RoomType = 'LECTURE' | 'LAB' | 'SEMINAR';

export type RunStatus = 'DRAFT' | 'INFEASIBLE' | 'VALIDATED' | 'PUBLISHED' | 'SUPERSEDED';

export type SubstitutionStatus = 'ASSIGNED' | 'COMPLETED' | 'CANCELLED';

export interface DayPeriodCoord {
  dayOfWeek: number;
  periodNumber: number;
}

export interface SoftWeightsConfig {
  minimizeGaps: number;
  balanceDailyLoad: number;
  respectPreferredSlots: number;
}

export interface LockedSlotSeed {
  classId: string;
  subjectId: string;
  facultyUid: string;
  roomId: string;
  dayOfWeek: number;
  periodNumber: number;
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

export interface AcademicRoomDto {
  id: string;
  collegeId: string;
  departmentId: string | null;
  roomCode: string;
  building: string;
  roomType: RoomType;
  capacity: number;
  equipmentTags: string[];
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateRoomInput {
  departmentId?: string | null;
  roomCode: string;
  building: string;
  roomType: RoomType;
  capacity: number;
  equipmentTags: string[];
  isActive: boolean;
}

export interface UpdateRoomInput {
  roomCode?: string;
  building?: string;
  roomType?: RoomType;
  capacity?: number;
  equipmentTags?: string[];
  isActive?: boolean;
}

export interface FacultyAvailabilityDto {
  id?: string;
  collegeId: string;
  departmentId: string;
  facultyUid: string;
  facultyName?: string;
  facultyEmail?: string;
  designation?: string;
  maxPeriodsPerDay: number;
  maxPeriodsPerWeek: number;
  maxConsecutive: number;
  unavailableSlots: DayPeriodCoord[];
  preferredSlots: DayPeriodCoord[];
  isConfigured: boolean;
  updatedAt?: string;
}

export interface UpsertFacultyAvailabilityInput {
  departmentId?: string;
  maxPeriodsPerDay: number;
  maxPeriodsPerWeek: number;
  maxConsecutive: number;
  unavailableSlots: DayPeriodCoord[];
  preferredSlots: DayPeriodCoord[];
}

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
  summary: string;
  reasons: ConflictDiagnosticReason[];
  suggestions: ConflictSuggestion[];
}

export interface TimetableVersionSlotDto {
  id: string;
  runId: string;
  classId: string;
  className?: string;
  classSubjectId: string;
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

export interface TimetableGenerationRunDto {
  id: string;
  collegeId: string;
  departmentId: string;
  academicYearId: string | null;
  semesterNumber: number;
  versionNumber: number;
  status: RunStatus;
  fitnessScore: number | null;
  hardConflictCount: number;
  softPenaltyScore: number;
  conflictDiagnostics: ConflictDiagnostics | null;
  solverConfig: SolverRunConfig;
  createdByUid: string;
  approvedByUid: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt?: string;
  slots?: TimetableVersionSlotDto[];
}

export interface ClashDetail {
  code: string;
  type: 'HARD' | 'SOFT';
  message: string;
  entityType?: 'FACULTY' | 'ROOM' | 'CLASS' | 'AVAILABILITY' | 'LOCKED_SLOT';
}

export interface ValidateMoveInput {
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
  deltaSoftPenalty: number;
  projectedFitnessScore: number;
}

export interface UpdateSlotInput {
  dayOfWeek?: number;
  periodNumber?: number;
  roomId?: string;
  facultyUid?: string;
  isLocked?: boolean;
}

export interface UpdateSlotResult {
  slot: TimetableVersionSlotDto;
  run: Partial<TimetableGenerationRunDto>;
  slots: TimetableVersionSlotDto[];
}

export interface AlternativeSlotOption {
  dayOfWeek: number;
  periodNumber: number;
  roomId: string;
  roomCode?: string;
  roomType?: RoomType;
  softPenaltyDelta: number;
  fitnessImpact: number;
  reason?: string;
  isConflictFree: boolean;
}

export interface AlternativesResponse {
  slotId: string;
  alternatives: AlternativeSlotOption[];
}

export interface FacultySubstitutionDto {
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

export interface SubstituteCandidateDto {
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

export interface CreateSubstitutionInput {
  departmentId?: string;
  classId: string;
  subjectId: string;
  substitutionDate: string;
  periodNumber: number;
  absentFacultyUid: string;
  substituteFacultyUid: string;
}

export interface RawFacultyAvailabilityRow {
  id?: string | null;
  college_id: string;
  department_id: string;
  faculty_uid: string;
  faculty_name?: string | null;
  faculty_email?: string | null;
  max_periods_per_day: number | null;
  max_periods_per_week: number | null;
  max_consecutive: number | null;
  unavailable_slots: unknown;
  preferred_slots: unknown;
  updated_at?: Date | string | null;
}

export interface RawAcademicRoomRow {
  id: string;
  college_id: string;
  department_id: string | null;
  room_code: string;
  building: string;
  room_type: string;
  capacity: number;
  equipment_tags: string[] | null;
  is_active: boolean;
  created_at?: Date | string | null;
  updated_at?: Date | string | null;
}

export interface RawRunRow {
  id: string;
  college_id: string;
  department_id: string;
  academic_year_id: string | null;
  semester_number: number;
  version_number: number;
  status: string;
  fitness_score: number | null;
  hard_conflict_count: number;
  soft_penalty_score: number;
  conflict_diagnostics: unknown;
  solver_config: unknown;
  created_by_uid: string;
  approved_by_uid: string | null;
  published_at: Date | string | null;
  created_at: Date | string;
  updated_at?: Date | string | null;
}

export interface RawSlotRow {
  id: string;
  run_id: string;
  class_id: string;
  class_name?: string | null;
  class_subject_id: string;
  subject_id: string;
  subject_name?: string | null;
  subject_code?: string | null;
  faculty_uid: string;
  faculty_name?: string | null;
  room_id: string;
  room_code?: string | null;
  room_type?: string | null;
  day_of_week: number;
  period_number: number;
  is_locked: boolean;
  is_lab_block: boolean;
}

export interface RawSubstitutionRow {
  id: string;
  college_id: string;
  department_id: string;
  class_id: string;
  class_name?: string | null;
  subject_id: string;
  subject_name?: string | null;
  subject_code?: string | null;
  substitution_date: Date | string;
  period_number: number;
  absent_faculty_uid: string;
  absent_faculty_name?: string | null;
  substitute_faculty_uid: string;
  substitute_faculty_name?: string | null;
  status: string;
  created_by_uid?: string | null;
  created_at?: Date | string | null;
}

export interface ActorAuthedProfile {
  uid: string;
  email: string;
  display_name: string | null;
  role: string | null;
  college_id: string | null;
  department_id: string | null;
  approval_status: string | null;
}
