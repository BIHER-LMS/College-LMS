import prisma from '../../config/database';
import type {
  AssignedSlot,
  SolverClass,
  SolverClassSubject,
  SolverFacultyAvailability,
  SolverRoom,
} from './engine/types';
import { DAY_NUMBER_TO_NAME } from './engine/publisher';
import type {
  AcademicRoomDto,
  ActorAuthedProfile,
  ConflictDiagnostics,
  CreateRoomInput,
  CreateSubstitutionInput,
  DayPeriodCoord,
  FacultyAvailabilityDto,
  FacultySubstitutionDto,
  RawAcademicRoomRow,
  RawFacultyAvailabilityRow,
  RawRunRow,
  RawSlotRow,
  RawSubstitutionRow,
  RoomType,
  RunStatus,
  SolverRunConfig,
  SubstitutionStatus,
  TimetableGenerationRunDto,
  TimetableVersionSlotDto,
  UpdateRoomInput,
  UpdateSlotInput,
  UpsertFacultyAvailabilityInput,
} from './timetableOptimizer.types';

function toIso(val: Date | string | null | undefined): string | undefined {
  if (!val) return undefined;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function toDateOnly(val: Date | string): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function parseJsonObject<T>(raw: unknown, fallback: T): T {
  if (!raw) return fallback;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  if (typeof raw === 'object') return raw as T;
  return fallback;
}

function parseCoordArray(raw: unknown): DayPeriodCoord[] {
  const list = parseJsonObject<unknown>(raw, []);
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      (item): item is DayPeriodCoord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as DayPeriodCoord).dayOfWeek === 'number' &&
        typeof (item as DayPeriodCoord).periodNumber === 'number',
    )
    .map((item) => ({
      dayOfWeek: Math.trunc(item.dayOfWeek),
      periodNumber: Math.trunc(item.periodNumber),
    }));
}

function mapRoomRow(row: RawAcademicRoomRow): AcademicRoomDto {
  return {
    id: row.id,
    collegeId: row.college_id,
    departmentId: row.department_id || null,
    roomCode: row.room_code,
    building: row.building,
    roomType: row.room_type as RoomType,
    capacity: Number(row.capacity),
    equipmentTags: Array.isArray(row.equipment_tags) ? row.equipment_tags : [],
    isActive: Boolean(row.is_active),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapAvailabilityRow(row: RawFacultyAvailabilityRow): FacultyAvailabilityDto {
  const updatedAt = toIso(row.updated_at);
  return {
    ...(row.id ? { id: row.id } : {}),
    collegeId: row.college_id,
    departmentId: row.department_id,
    facultyUid: row.faculty_uid,
    facultyName: row.faculty_name || undefined,
    facultyEmail: row.faculty_email || undefined,
    maxPeriodsPerDay: Number(row.max_periods_per_day ?? 4),
    maxPeriodsPerWeek: Number(row.max_periods_per_week ?? 18),
    maxConsecutive: Number(row.max_consecutive ?? 2),
    unavailableSlots: parseCoordArray(row.unavailable_slots),
    preferredSlots: parseCoordArray(row.preferred_slots),
    isConfigured: Boolean(row.id),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

export function mapRunRow(row: RawRunRow): TimetableGenerationRunDto {
  return {
    id: row.id,
    collegeId: row.college_id,
    departmentId: row.department_id,
    academicYearId: row.academic_year_id || null,
    semesterNumber: Number(row.semester_number),
    versionNumber: Number(row.version_number),
    status: row.status as RunStatus,
    fitnessScore:
      row.fitness_score !== null && row.fitness_score !== undefined
        ? Number(row.fitness_score)
        : null,
    hardConflictCount: Number(row.hard_conflict_count ?? 0),
    softPenaltyScore: Number(row.soft_penalty_score ?? 0),
    conflictDiagnostics: row.conflict_diagnostics
      ? parseJsonObject<ConflictDiagnostics | null>(row.conflict_diagnostics, null)
      : null,
    solverConfig: parseJsonObject<SolverRunConfig>(row.solver_config, {
      departmentId: row.department_id,
      semesterNumber: Number(row.semester_number),
      workingDays: 5,
      periodsPerDay: 7,
      labBlockLength: 3,
      lockedSlots: [],
    }),
    createdByUid: row.created_by_uid,
    approvedByUid: row.approved_by_uid || null,
    publishedAt: toIso(row.published_at) || null,
    createdAt: toIso(row.created_at) || new Date().toISOString(),
    updatedAt: toIso(row.updated_at),
  };
}

function mapSlotRow(row: RawSlotRow): TimetableVersionSlotDto {
  return {
    id: row.id,
    runId: row.run_id,
    classId: row.class_id,
    className: row.class_name || undefined,
    classSubjectId: row.class_subject_id,
    subjectId: row.subject_id,
    subjectName: row.subject_name || undefined,
    subjectCode: row.subject_code || undefined,
    facultyUid: row.faculty_uid,
    facultyName: row.faculty_name || undefined,
    roomId: row.room_id,
    roomCode: row.room_code || undefined,
    roomType: (row.room_type as RoomType) || undefined,
    dayOfWeek: Number(row.day_of_week),
    periodNumber: Number(row.period_number),
    isLocked: Boolean(row.is_locked),
    isLabBlock: Boolean(row.is_lab_block),
  };
}

function mapSubstitutionRow(row: RawSubstitutionRow): FacultySubstitutionDto {
  return {
    id: row.id,
    collegeId: row.college_id,
    departmentId: row.department_id,
    classId: row.class_id,
    className: row.class_name || undefined,
    subjectId: row.subject_id,
    subjectName: row.subject_name || undefined,
    subjectCode: row.subject_code || undefined,
    substitutionDate: toDateOnly(row.substitution_date),
    periodNumber: Number(row.period_number),
    absentFacultyUid: row.absent_faculty_uid,
    absentFacultyName: row.absent_faculty_name || undefined,
    substituteFacultyUid: row.substitute_faculty_uid,
    substituteFacultyName: row.substitute_faculty_name || undefined,
    status: row.status as SubstitutionStatus,
    createdByUid: row.created_by_uid || undefined,
    createdAt: toIso(row.created_at),
  };
}

export class TimetableOptimizerRepository {
  async getActorProfile(uid: string): Promise<ActorAuthedProfile | null> {
    const user = await prisma.authedUser.findUnique({
      where: { uid },
      select: {
        uid: true,
        email: true,
        display_name: true,
        role: true,
        college_id: true,
        department_id: true,
        approval_status: true,
      },
    });
    return user || null;
  }

  async findDepartmentInCollege(
    departmentId: string,
    collegeId: string,
  ): Promise<{ id: string; college_id: string } | null> {
    const dept = await prisma.department.findFirst({
      where: { id: departmentId, college_id: collegeId },
      select: { id: true, college_id: true },
    });
    return dept || null;
  }

  async findClassInCollege(
    classId: string,
    collegeId: string,
  ): Promise<{ id: string; name: string; department_id: string } | null> {
    const rows = (await prisma.$queryRawUnsafe(
      `
      SELECT c.id::text AS id, c.name, d.id::text AS department_id
      FROM classes c
      JOIN batches b ON b.id = c.batch_id
      JOIN programs p ON p.id = b.program_id
      JOIN departments d ON d.id = p.department_id
      WHERE c.id = $1::uuid AND d.college_id = $2
      LIMIT 1
      `,
      classId,
      collegeId,
    )) as Array<{ id: string; name: string; department_id: string }>;
    return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  }

  // ── Rooms (FR-TT-01) ──────────────────────────────────────────────────────

  async listRooms(params: {
    collegeId: string;
    departmentId?: string;
    roomType?: RoomType;
    activeOnly?: boolean;
  }): Promise<AcademicRoomDto[]> {
    const clauses = ['college_id = $1'];
    const args: unknown[] = [params.collegeId];
    let idx = 2;

    if (params.departmentId) {
      clauses.push(`(department_id = $${idx}::uuid OR department_id IS NULL)`);
      args.push(params.departmentId);
      idx++;
    }
    if (params.roomType) {
      clauses.push(`room_type = $${idx}`);
      args.push(params.roomType);
      idx++;
    }
    if (params.activeOnly) {
      clauses.push('is_active = true');
    }

    const rows = (await prisma.$queryRawUnsafe(
      `
      SELECT
        id::text AS id, college_id, department_id::text AS department_id,
        room_code, building, room_type, capacity, equipment_tags, is_active,
        created_at, updated_at
      FROM academic_rooms
      WHERE ${clauses.join(' AND ')}
      ORDER BY room_type ASC, room_code ASC
      `,
      ...args,
    )) as RawAcademicRoomRow[];

    return Array.isArray(rows) ? rows.map(mapRoomRow) : [];
  }

  async getRoomById(collegeId: string, roomId: string): Promise<AcademicRoomDto | null> {
    const rows = (await prisma.$queryRawUnsafe(
      `
      SELECT
        id::text AS id, college_id, department_id::text AS department_id,
        room_code, building, room_type, capacity, equipment_tags, is_active,
        created_at, updated_at
      FROM academic_rooms
      WHERE id = $1::uuid AND college_id = $2
      LIMIT 1
      `,
      roomId,
      collegeId,
    )) as RawAcademicRoomRow[];

    return Array.isArray(rows) && rows.length > 0 ? mapRoomRow(rows[0]) : null;
  }

  async createRoom(collegeId: string, input: CreateRoomInput): Promise<AcademicRoomDto> {
    const rows = (await prisma.$queryRawUnsafe(
      `
      INSERT INTO academic_rooms (
        college_id, department_id, room_code, building, room_type,
        capacity, equipment_tags, is_active, created_at, updated_at
      )
      VALUES ($1, $2::uuid, $3, $4, $5, $6, $7::text[], $8, NOW(), NOW())
      RETURNING
        id::text AS id, college_id, department_id::text AS department_id,
        room_code, building, room_type, capacity, equipment_tags, is_active,
        created_at, updated_at
      `,
      collegeId,
      input.departmentId ?? null,
      input.roomCode,
      input.building,
      input.roomType,
      input.capacity,
      input.equipmentTags,
      input.isActive,
    )) as RawAcademicRoomRow[];

    return mapRoomRow(rows[0]);
  }

  async updateRoom(
    collegeId: string,
    roomId: string,
    input: UpdateRoomInput,
  ): Promise<AcademicRoomDto | null> {
    const sets: string[] = [];
    const args: unknown[] = [roomId, collegeId];
    let idx = 3;

    if (input.roomCode !== undefined) {
      sets.push(`room_code = $${idx++}`);
      args.push(input.roomCode);
    }
    if (input.building !== undefined) {
      sets.push(`building = $${idx++}`);
      args.push(input.building);
    }
    if (input.roomType !== undefined) {
      sets.push(`room_type = $${idx++}`);
      args.push(input.roomType);
    }
    if (input.capacity !== undefined) {
      sets.push(`capacity = $${idx++}`);
      args.push(input.capacity);
    }
    if (input.equipmentTags !== undefined) {
      sets.push(`equipment_tags = $${idx++}::text[]`);
      args.push(input.equipmentTags);
    }
    if (input.isActive !== undefined) {
      sets.push(`is_active = $${idx++}`);
      args.push(input.isActive);
    }

    if (sets.length === 0) return this.getRoomById(collegeId, roomId);
    sets.push('updated_at = NOW()');

    const rows = (await prisma.$queryRawUnsafe(
      `
      UPDATE academic_rooms
      SET ${sets.join(', ')}
      WHERE id = $1::uuid AND college_id = $2
      RETURNING
        id::text AS id, college_id, department_id::text AS department_id,
        room_code, building, room_type, capacity, equipment_tags, is_active,
        created_at, updated_at
      `,
      ...args,
    )) as RawAcademicRoomRow[];

    return Array.isArray(rows) && rows.length > 0 ? mapRoomRow(rows[0]) : null;
  }

  // ── Faculty Availability (FR-TT-02) ───────────────────────────────────────

  async listFacultyAvailability(
    collegeId: string,
    departmentId?: string,
  ): Promise<FacultyAvailabilityDto[]> {
    const params: unknown[] = [collegeId];
    let deptFilterSql = '';
    if (departmentId) {
      params.push(departmentId);
      deptFilterSql = `AND fa.department_id = $2::uuid`;
    }

    const rows = (await prisma.$queryRawUnsafe(
      `
      SELECT
        fa.id,
        fa.college_id,
        fa.department_id::text AS department_id,
        fa.faculty_uid,
        au.display_name AS faculty_name,
        au.email AS faculty_email,
        fa.max_periods_per_day,
        fa.max_periods_per_week,
        fa.max_consecutive,
        fa.unavailable_slots,
        fa.preferred_slots,
        fa.updated_at
      FROM faculty_availability fa
      LEFT JOIN authed_users au ON au.uid = fa.faculty_uid
      WHERE fa.college_id = $1
        ${deptFilterSql}
      ORDER BY COALESCE(au.display_name, fa.faculty_uid) ASC
      `,
      ...params,
    )) as RawFacultyAvailabilityRow[];

    return Array.isArray(rows) ? rows.map(mapAvailabilityRow) : [];
  }

  async getFacultyAvailability(
    collegeId: string,
    facultyUid: string,
  ): Promise<FacultyAvailabilityDto | null> {
    const rows = (await prisma.$queryRawUnsafe(
      `
      SELECT
        fa.id,
        fa.college_id,
        fa.department_id::text AS department_id,
        fa.faculty_uid,
        au.display_name AS faculty_name,
        au.email AS faculty_email,
        fa.max_periods_per_day,
        fa.max_periods_per_week,
        fa.max_consecutive,
        fa.unavailable_slots,
        fa.preferred_slots,
        fa.updated_at
      FROM faculty_availability fa
      LEFT JOIN authed_users au ON au.uid = fa.faculty_uid
      WHERE fa.college_id = $1
        AND fa.faculty_uid = $2
      LIMIT 1
      `,
      collegeId,
      facultyUid,
    )) as RawFacultyAvailabilityRow[];

    if (!Array.isArray(rows) || rows.length === 0) {
      return null;
    }
    return mapAvailabilityRow(rows[0]);
  }

  async upsertFacultyAvailability(params: {
    collegeId: string;
    departmentId: string;
    facultyUid: string;
    input: UpsertFacultyAvailabilityInput;
  }): Promise<FacultyAvailabilityDto> {
    const rows = (await prisma.$queryRawUnsafe(
      `
      INSERT INTO faculty_availability (
        college_id,
        department_id,
        faculty_uid,
        max_periods_per_day,
        max_periods_per_week,
        max_consecutive,
        unavailable_slots,
        preferred_slots,
        created_at,
        updated_at
      )
      VALUES ($1, $2::uuid, $3, $4, $5, $6, $7::jsonb, $8::jsonb, NOW(), NOW())
      ON CONFLICT (college_id, faculty_uid)
      DO UPDATE SET
        department_id = EXCLUDED.department_id,
        max_periods_per_day = EXCLUDED.max_periods_per_day,
        max_periods_per_week = EXCLUDED.max_periods_per_week,
        max_consecutive = EXCLUDED.max_consecutive,
        unavailable_slots = EXCLUDED.unavailable_slots,
        preferred_slots = EXCLUDED.preferred_slots,
        updated_at = NOW()
      RETURNING
        id,
        college_id,
        department_id::text AS department_id,
        faculty_uid,
        max_periods_per_day,
        max_periods_per_week,
        max_consecutive,
        unavailable_slots,
        preferred_slots,
        updated_at
      `,
      params.collegeId,
      params.departmentId,
      params.facultyUid,
      params.input.maxPeriodsPerDay,
      params.input.maxPeriodsPerWeek,
      params.input.maxConsecutive,
      JSON.stringify(params.input.unavailableSlots),
      JSON.stringify(params.input.preferredSlots),
    )) as RawFacultyAvailabilityRow[];

    return mapAvailabilityRow(rows[0]);
  }

  // ── Single-Pass Solver Data Loader (Section 17) ───────────────────────────

  async loadSolverInputs(params: {
    collegeId: string;
    departmentId: string;
    semesterNumber: number;
  }): Promise<{
    classes: SolverClass[];
    classSubjects: SolverClassSubject[];
    rooms: SolverRoom[];
    availabilities: SolverFacultyAvailability[];
  }> {
    const [rawClasses, rawClassSubjects, roomsDto, availabilityDto] = await Promise.all([
      prisma.$queryRawUnsafe(
        `
        SELECT
          c.id::text AS id,
          c.name,
          COUNT(au.uid)::int AS student_count
        FROM classes c
        JOIN batches b ON b.id = c.batch_id
        JOIN programs p ON p.id = b.program_id
        JOIN departments d ON d.id = p.department_id
        LEFT JOIN authed_users au ON au.class_id = c.id AND au.role = 'STUDENT'
        WHERE d.college_id = $1
          AND d.id = $2::uuid
          AND c.is_active = true
          AND (c.current_semester = $3 OR EXISTS (
            SELECT 1 FROM class_subjects cs2
            JOIN subjects s2 ON s2.id = cs2.subject_id
            WHERE cs2.class_id = c.id AND s2.semester_number = $3
          ))
        GROUP BY c.id, c.name
        ORDER BY c.name ASC
        `,
        params.collegeId,
        params.departmentId,
        params.semesterNumber,
      ) as Promise<Array<{ id: string; name: string; student_count: number }>>,
      prisma.classSubject.findMany({
        where: {
          class: {
            is_active: true,
            batch: { program: { department_id: params.departmentId } },
          },
          subject: {
            semester_number: params.semesterNumber,
            department_id: params.departmentId,
          },
        },
        include: {
          subject: { select: { id: true, name: true, code: true, credits: true } },
          faculty: { select: { uid: true, display_name: true } },
        },
      }),
      this.listRooms({
        collegeId: params.collegeId,
        departmentId: params.departmentId,
        activeOnly: false,
      }),
      this.listFacultyAvailability(params.collegeId, params.departmentId),
    ]);

    const classList = Array.isArray(rawClasses) ? rawClasses : [];
    const classes: SolverClass[] = classList.map((c) => ({
      id: c.id,
      name: c.name,
      studentCount: Math.max(1, Number(c.student_count || 30)),
    }));

    const classSubjects: SolverClassSubject[] = (rawClassSubjects || []).map((cs: any) => ({
      id: cs.id,
      classId: cs.class_id,
      subjectId: cs.subject_id,
      subjectName: cs.subject?.name || 'Subject',
      subjectCode: cs.subject?.code || 'SUB',
      credits: Number(cs.subject?.credits || 3),
      facultyUid: cs.faculty_uid || null,
      facultyName: cs.faculty?.display_name || undefined,
    }));

    const rooms: SolverRoom[] = roomsDto.map((r) => ({
      id: r.id,
      roomCode: r.roomCode,
      building: r.building,
      roomType: r.roomType,
      capacity: r.capacity,
      equipmentTags: r.equipmentTags,
      isActive: r.isActive,
    }));

    const availabilities: SolverFacultyAvailability[] = availabilityDto.map((a) => ({
      facultyUid: a.facultyUid,
      facultyName: a.facultyName,
      maxPeriodsPerDay: a.maxPeriodsPerDay,
      maxPeriodsPerWeek: a.maxPeriodsPerWeek,
      maxConsecutive: a.maxConsecutive,
      unavailableSlots: a.unavailableSlots,
      preferredSlots: a.preferredSlots,
    }));

    return { classes, classSubjects, rooms, availabilities };
  }

  // ── Timetable Generation Runs & Slots (FR-TT-03..07) ──────────────────────

  async getNextVersionNumber(departmentId: string, semesterNumber: number): Promise<number> {
    const rows = (await prisma.$queryRawUnsafe(
      `
      SELECT COALESCE(MAX(version_number), 0)::int + 1 AS next_version
      FROM timetable_generation_runs
      WHERE department_id = $1::uuid AND semester_number = $2
      `,
      departmentId,
      semesterNumber,
    )) as Array<{ next_version: number }>;
    return Array.isArray(rows) && rows[0] ? Number(rows[0].next_version) : 1;
  }

  async persistRunWithSlots(params: {
    collegeId: string;
    departmentId: string;
    semesterNumber: number;
    versionNumber: number;
    status: RunStatus;
    fitnessScore: number | null;
    hardConflictCount: number;
    softPenaltyScore: number;
    conflictDiagnostics: ConflictDiagnostics | null;
    solverConfig: SolverRunConfig;
    createdByUid: string;
    slots: AssignedSlot[];
  }): Promise<TimetableGenerationRunDto> {
    return prisma.$transaction(async (tx: any) => {
      const runRows = (await tx.$queryRawUnsafe(
        `
        INSERT INTO timetable_generation_runs (
          college_id, department_id, semester_number, version_number,
          status, fitness_score, hard_conflict_count, soft_penalty_score,
          conflict_diagnostics, solver_config, created_by_uid, created_at, updated_at
        )
        VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11, NOW(), NOW())
        RETURNING
          id::text AS id, college_id, department_id::text AS department_id,
          academic_year_id::text AS academic_year_id,
          semester_number, version_number, status,
          fitness_score, hard_conflict_count, soft_penalty_score,
          conflict_diagnostics, solver_config,
          created_by_uid, approved_by_uid, published_at, created_at, updated_at
        `,
        params.collegeId,
        params.departmentId,
        params.semesterNumber,
        params.versionNumber,
        params.status,
        params.fitnessScore,
        params.hardConflictCount,
        params.softPenaltyScore,
        params.conflictDiagnostics ? JSON.stringify(params.conflictDiagnostics) : null,
        JSON.stringify(params.solverConfig),
        params.createdByUid,
      )) as RawRunRow[];

      const run = mapRunRow(runRows[0]);

      // Single batch multi-row INSERT for all generated slots (1 SQL round trip!)
      if (params.slots.length > 0) {
        const placeholders: string[] = [];
        const args: unknown[] = [];
        let idx = 1;
        for (const s of params.slots) {
          placeholders.push(
            `($${idx++}::uuid, $${idx++}::uuid, $${idx++}::uuid, $${idx++}::uuid, $${idx++}, $${idx++}::uuid, $${idx++}, $${idx++}, $${idx++}, $${idx++})`,
          );
          args.push(
            run.id,
            s.classId,
            s.classSubjectId,
            s.subjectId,
            s.facultyUid,
            s.roomId,
            s.dayOfWeek,
            s.periodNumber,
            s.isLocked,
            s.isLabBlock,
          );
        }

        if (typeof tx.$executeRawUnsafe === 'function') {
          await tx.$executeRawUnsafe(
            `
            INSERT INTO timetable_version_slots (
              run_id, class_id, class_subject_id, subject_id, faculty_uid,
              room_id, day_of_week, period_number, is_locked, is_lab_block
            )
            VALUES ${placeholders.join(', ')}
            `,
            ...args,
          );
        } else {
          await tx.$queryRawUnsafe(
            `
            INSERT INTO timetable_version_slots (
              run_id, class_id, class_subject_id, subject_id, faculty_uid,
              room_id, day_of_week, period_number, is_locked, is_lab_block
            )
            VALUES ${placeholders.join(', ')}
            `,
            ...args,
          );
        }
      }

      return run;
    });
  }

  async listRuns(params: {
    collegeId: string;
    departmentId?: string;
    semesterNumber?: number;
  }): Promise<TimetableGenerationRunDto[]> {
    const clauses = ['college_id = $1'];
    const args: unknown[] = [params.collegeId];
    let idx = 2;

    if (params.departmentId) {
      clauses.push(`department_id = $${idx++}::uuid`);
      args.push(params.departmentId);
    }
    if (params.semesterNumber !== undefined) {
      clauses.push(`semester_number = $${idx++}`);
      args.push(params.semesterNumber);
    }

    const rows = (await prisma.$queryRawUnsafe(
      `
      SELECT
        id::text AS id, college_id, department_id::text AS department_id,
        academic_year_id::text AS academic_year_id,
        semester_number, version_number, status,
        fitness_score, hard_conflict_count, soft_penalty_score,
        conflict_diagnostics, solver_config,
        created_by_uid, approved_by_uid, published_at, created_at, updated_at
      FROM timetable_generation_runs
      WHERE ${clauses.join(' AND ')}
      ORDER BY created_at DESC, version_number DESC
      `,
      ...args,
    )) as RawRunRow[];

    return Array.isArray(rows) ? rows.map(mapRunRow) : [];
  }

  async getRunWithSlots(
    collegeId: string,
    runId: string,
  ): Promise<TimetableGenerationRunDto | null> {
    const runRows = (await prisma.$queryRawUnsafe(
      `
      SELECT
        id::text AS id, college_id, department_id::text AS department_id,
        academic_year_id::text AS academic_year_id,
        semester_number, version_number, status,
        fitness_score, hard_conflict_count, soft_penalty_score,
        conflict_diagnostics, solver_config,
        created_by_uid, approved_by_uid, published_at, created_at, updated_at
      FROM timetable_generation_runs
      WHERE id = $1::uuid AND college_id = $2
      LIMIT 1
      `,
      runId,
      collegeId,
    )) as RawRunRow[];

    if (!Array.isArray(runRows) || runRows.length === 0) return null;
    const run = mapRunRow(runRows[0]);

    const slotRows = (await prisma.$queryRawUnsafe(
      `
      SELECT
        s.id::text AS id,
        s.run_id::text AS run_id,
        s.class_id::text AS class_id,
        c.name AS class_name,
        s.class_subject_id::text AS class_subject_id,
        s.subject_id::text AS subject_id,
        sub.name AS subject_name,
        sub.code AS subject_code,
        s.faculty_uid,
        au.display_name AS faculty_name,
        s.room_id::text AS room_id,
        r.room_code,
        r.room_type,
        s.day_of_week,
        s.period_number,
        s.is_locked,
        s.is_lab_block
      FROM timetable_version_slots s
      LEFT JOIN classes c ON c.id = s.class_id
      LEFT JOIN subjects sub ON sub.id = s.subject_id
      LEFT JOIN authed_users au ON au.uid = s.faculty_uid
      LEFT JOIN academic_rooms r ON r.id = s.room_id
      WHERE s.run_id = $1::uuid
      ORDER BY s.day_of_week ASC, s.period_number ASC, c.name ASC
      `,
      runId,
    )) as RawSlotRow[];

    run.slots = Array.isArray(slotRows) ? slotRows.map(mapSlotRow) : [];
    return run;
  }

  async updateSlotAndRunMetrics(params: {
    runId: string;
    slotId: string;
    input: UpdateSlotInput;
    metrics: { hardConflictCount: number; softPenaltyScore: number; fitnessScore: number };
    nextStatus?: RunStatus;
  }): Promise<void> {
    const sets: string[] = [];
    const args: unknown[] = [params.slotId, params.runId];
    let idx = 3;

    if (params.input.dayOfWeek !== undefined) {
      sets.push(`day_of_week = $${idx++}`);
      args.push(params.input.dayOfWeek);
    }
    if (params.input.periodNumber !== undefined) {
      sets.push(`period_number = $${idx++}`);
      args.push(params.input.periodNumber);
    }
    if (params.input.roomId !== undefined) {
      sets.push(`room_id = $${idx++}::uuid`);
      args.push(params.input.roomId);
    }
    if (params.input.facultyUid !== undefined) {
      sets.push(`faculty_uid = $${idx++}`);
      args.push(params.input.facultyUid);
    }
    if (params.input.isLocked !== undefined) {
      sets.push(`is_locked = $${idx++}`);
      args.push(params.input.isLocked);
    }

    await prisma.$transaction(async (tx: any) => {
      if (sets.length > 0) {
        await tx.$queryRawUnsafe(
          `
          UPDATE timetable_version_slots
          SET ${sets.join(', ')}
          WHERE id = $1::uuid AND run_id = $2::uuid
          `,
          ...args,
        );
      }

      await tx.$queryRawUnsafe(
        `
        UPDATE timetable_generation_runs
        SET
          hard_conflict_count = $2,
          soft_penalty_score = $3,
          fitness_score = $4,
          status = COALESCE($5, status),
          updated_at = NOW()
        WHERE id = $1::uuid
        `,
        params.runId,
        params.metrics.hardConflictCount,
        params.metrics.softPenaltyScore,
        params.metrics.fitnessScore,
        params.nextStatus ?? null,
      );
    });
  }

  // ── Faculty Substitutions (FR-TT-08) ──────────────────────────────────────

  async listSubstitutions(params: {
    collegeId: string;
    departmentId?: string;
    date?: string;
    classId?: string;
    facultyUidOnly?: string;
  }): Promise<FacultySubstitutionDto[]> {
    const clauses = ['fs.college_id = $1'];
    const args: unknown[] = [params.collegeId];
    let idx = 2;

    if (params.departmentId) {
      clauses.push(`fs.department_id = $${idx++}::uuid`);
      args.push(params.departmentId);
    }
    if (params.date) {
      clauses.push(`fs.substitution_date = $${idx++}::date`);
      args.push(params.date);
    }
    if (params.classId) {
      clauses.push(`fs.class_id = $${idx++}::uuid`);
      args.push(params.classId);
    }
    if (params.facultyUidOnly) {
      clauses.push(
        `(fs.absent_faculty_uid = $${idx} OR fs.substitute_faculty_uid = $${idx})`,
      );
      args.push(params.facultyUidOnly);
      idx++;
    }

    const rows = (await prisma.$queryRawUnsafe(
      `
      SELECT
        fs.id::text AS id,
        fs.college_id,
        fs.department_id::text AS department_id,
        fs.class_id::text AS class_id,
        c.name AS class_name,
        fs.subject_id::text AS subject_id,
        sub.name AS subject_name,
        sub.code AS subject_code,
        fs.substitution_date,
        fs.period_number,
        fs.absent_faculty_uid,
        absent_u.display_name AS absent_faculty_name,
        fs.substitute_faculty_uid,
        sub_u.display_name AS substitute_faculty_name,
        fs.status,
        fs.created_by_uid,
        fs.created_at
      FROM faculty_substitutions fs
      LEFT JOIN classes c ON c.id = fs.class_id
      LEFT JOIN subjects sub ON sub.id = fs.subject_id
      LEFT JOIN authed_users absent_u ON absent_u.uid = fs.absent_faculty_uid
      LEFT JOIN authed_users sub_u ON sub_u.uid = fs.substitute_faculty_uid
      WHERE ${clauses.join(' AND ')}
      ORDER BY fs.substitution_date DESC, fs.period_number ASC
      `,
      ...args,
    )) as RawSubstitutionRow[];

    return Array.isArray(rows) ? rows.map(mapSubstitutionRow) : [];
  }

  async getSubstitutionById(
    collegeId: string,
    substitutionId: string,
  ): Promise<FacultySubstitutionDto | null> {
    const rows = (await prisma.$queryRawUnsafe(
      `
      SELECT
        fs.id::text AS id, fs.college_id, fs.department_id::text AS department_id,
        fs.class_id::text AS class_id, fs.subject_id::text AS subject_id,
        fs.substitution_date, fs.period_number,
        fs.absent_faculty_uid, fs.substitute_faculty_uid,
        fs.status, fs.created_by_uid, fs.created_at
      FROM faculty_substitutions fs
      WHERE fs.id = $1::uuid AND fs.college_id = $2
      LIMIT 1
      `,
      substitutionId,
      collegeId,
    )) as RawSubstitutionRow[];
    return Array.isArray(rows) && rows.length > 0 ? mapSubstitutionRow(rows[0]) : null;
  }

  async isFacultyBusyAtDatePeriod(params: {
    collegeId: string;
    facultyUid: string;
    date: string;
    dayOfWeek: number;
    periodNumber: number;
  }): Promise<boolean> {
    const dayName = DAY_NUMBER_TO_NAME[params.dayOfWeek] || 'Monday';
    const [liveBusy, subBusy] = await Promise.all([
      prisma.$queryRawUnsafe(
        `
        SELECT 1 AS hit
        FROM faculty_timetables
        WHERE faculty_uid = $1
          AND LOWER(day_of_week) = LOWER($2)
          AND (period = $3 OR period = $4)
        LIMIT 1
        `,
        params.facultyUid,
        dayName,
        String(params.periodNumber),
        `Period ${params.periodNumber}`,
      ) as Promise<Array<{ hit: number }>>,
      prisma.$queryRawUnsafe(
        `
        SELECT 1 AS hit
        FROM faculty_substitutions
        WHERE college_id = $1
          AND substitute_faculty_uid = $2
          AND substitution_date = $3::date
          AND period_number = $4
          AND status <> 'CANCELLED'
        LIMIT 1
        `,
        params.collegeId,
        params.facultyUid,
        params.date,
        params.periodNumber,
      ) as Promise<Array<{ hit: number }>>,
    ]);

    return (
      (Array.isArray(liveBusy) && liveBusy.length > 0) ||
      (Array.isArray(subBusy) && subBusy.length > 0)
    );
  }

  async loadSubstitutionCandidateContext(params: {
    collegeId: string;
    departmentId: string;
    subjectId: string;
    date: string;
    dayOfWeek: number;
    periodNumber: number;
  }): Promise<{
    faculty: Array<{ uid: string; name: string; email: string }>;
    busyUids: Set<string>;
    weeklyCounts: Map<string, number>;
    dayCounts: Map<string, number>;
    subjectTeachers: Set<string>;
    availabilities: Map<string, FacultyAvailabilityDto>;
  }> {
    const dayName = DAY_NUMBER_TO_NAME[params.dayOfWeek] || 'Monday';

    const [facultyList, liveSlots, existingSubs, classSubjects, availList] = await Promise.all([
      prisma.authedUser.findMany({
        where: {
          college_id: params.collegeId,
          department_id: params.departmentId,
          role: { in: ['FACULTY', 'HOD'] },
        },
        select: { uid: true, display_name: true, email: true },
      }),
      prisma.$queryRawUnsafe(
        `
        SELECT faculty_uid, day_of_week, period
        FROM faculty_timetables
        WHERE faculty_uid IN (
          SELECT uid FROM authed_users WHERE college_id = $1 AND department_id = $2::uuid
        )
        `,
        params.collegeId,
        params.departmentId,
      ) as Promise<Array<{ faculty_uid: string; day_of_week: string; period: string }>>,
      prisma.$queryRawUnsafe(
        `
        SELECT substitute_faculty_uid, period_number
        FROM faculty_substitutions
        WHERE college_id = $1
          AND substitution_date = $2::date
          AND status <> 'CANCELLED'
        `,
        params.collegeId,
        params.date,
      ) as Promise<Array<{ substitute_faculty_uid: string; period_number: number }>>,
      prisma.classSubject.findMany({
        where: { subject_id: params.subjectId },
        select: { faculty_uid: true },
      }),
      this.listFacultyAvailability(params.collegeId, params.departmentId),
    ]);

    const busyUids = new Set<string>();
    const weeklyCounts = new Map<string, number>();
    const dayCounts = new Map<string, number>();

    for (const row of Array.isArray(liveSlots) ? liveSlots : []) {
      weeklyCounts.set(row.faculty_uid, (weeklyCounts.get(row.faculty_uid) || 0) + 1);
      const sameDay = String(row.day_of_week || '').toLowerCase() === dayName.toLowerCase();
      if (sameDay) {
        dayCounts.set(row.faculty_uid, (dayCounts.get(row.faculty_uid) || 0) + 1);
        const periodMatch = String(row.period || '').match(/\d+/);
        const pNum = periodMatch ? parseInt(periodMatch[0], 10) : -1;
        if (pNum === params.periodNumber) {
          busyUids.add(row.faculty_uid);
        }
      }
    }

    for (const sub of Array.isArray(existingSubs) ? existingSubs : []) {
      if (Number(sub.period_number) === params.periodNumber) {
        busyUids.add(sub.substitute_faculty_uid);
      }
      dayCounts.set(
        sub.substitute_faculty_uid,
        (dayCounts.get(sub.substitute_faculty_uid) || 0) + 1,
      );
    }

    const subjectTeachers = new Set<string>();
    for (const cs of classSubjects || []) {
      if (cs.faculty_uid) subjectTeachers.add(cs.faculty_uid);
    }

    const availabilities = new Map<string, FacultyAvailabilityDto>();
    for (const av of availList) {
      availabilities.set(av.facultyUid, av);
    }

    return {
      faculty: (facultyList || []).map((f) => ({
        uid: f.uid,
        name: f.display_name || f.email,
        email: f.email,
      })),
      busyUids,
      weeklyCounts,
      dayCounts,
      subjectTeachers,
      availabilities,
    };
  }

  async createSubstitution(params: {
    collegeId: string;
    departmentId: string;
    createdByUid: string;
    input: CreateSubstitutionInput;
  }): Promise<FacultySubstitutionDto> {
    const rows = (await prisma.$queryRawUnsafe(
      `
      INSERT INTO faculty_substitutions (
        college_id, department_id, class_id, subject_id,
        substitution_date, period_number,
        absent_faculty_uid, substitute_faculty_uid,
        status, created_by_uid, created_at, updated_at
      )
      VALUES ($1, $2::uuid, $3::uuid, $4::uuid, $5::date, $6, $7, $8, 'ASSIGNED', $9, NOW(), NOW())
      RETURNING
        id::text AS id, college_id, department_id::text AS department_id,
        class_id::text AS class_id, subject_id::text AS subject_id,
        substitution_date, period_number,
        absent_faculty_uid, substitute_faculty_uid,
        status, created_by_uid, created_at
      `,
      params.collegeId,
      params.departmentId,
      params.input.classId,
      params.input.subjectId,
      params.input.substitutionDate,
      params.input.periodNumber,
      params.input.absentFacultyUid,
      params.input.substituteFacultyUid,
      params.createdByUid,
    )) as RawSubstitutionRow[];

    return mapSubstitutionRow(rows[0]);
  }

  async deleteSubstitution(collegeId: string, substitutionId: string): Promise<boolean> {
    const rows = (await prisma.$queryRawUnsafe(
      `
      DELETE FROM faculty_substitutions
      WHERE id = $1::uuid AND college_id = $2
      RETURNING id::text AS id
      `,
      substitutionId,
      collegeId,
    )) as Array<{ id: string }>;

    return Array.isArray(rows) && rows.length > 0;
  }
}

export const timetableOptimizerRepository = new TimetableOptimizerRepository();
