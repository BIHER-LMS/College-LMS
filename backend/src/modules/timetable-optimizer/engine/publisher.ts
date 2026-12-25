import prisma from '../../../config/database';
import { memoryCache } from '../../../lib/cache';
import { createAuditLog } from '../../../services/audit.service';
import { AppError } from '../../../utils/errors';
import { ErrorCodes } from '../../../utils/response';
import type {
  RawRunRow,
  RawSlotRow,
  TimetableGenerationRunDto,
} from '../timetableOptimizer.types';

export const DAY_NUMBER_TO_NAME: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};

const PERIOD_DEFAULT_TIMES: Record<number, { start: string; end: string }> = {
  1: { start: '09:00', end: '09:50' },
  2: { start: '09:50', end: '10:40' },
  3: { start: '10:55', end: '11:45' },
  4: { start: '11:45', end: '12:35' },
  5: { start: '13:30', end: '14:20' },
  6: { start: '14:20', end: '15:10' },
  7: { start: '15:25', end: '16:15' },
  8: { start: '16:15', end: '17:05' },
  9: { start: '17:10', end: '18:00' },
  10: { start: '18:00', end: '18:50' },
  11: { start: '18:55', end: '19:45' },
  12: { start: '19:45', end: '20:35' },
};

function getPeriodTimes(periodNumber: number): { start: string; end: string } {
  return PERIOD_DEFAULT_TIMES[periodNumber] || { start: '09:00', end: '09:50' };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function execSql(tx: any, sql: string, ...params: unknown[]): Promise<unknown> {
  if (typeof tx.$executeRawUnsafe === 'function') {
    return tx.$executeRawUnsafe(sql, ...params);
  }
  return tx.$queryRawUnsafe(sql, ...params);
}

/**
 * Purges ALL cross-module timetable & reminder cache keys for touched classes and faculty.
 * Matches exact key formats in `faculty.repository.ts` and `student.repository.ts`.
 */
export function purgeLiveTimetableCaches(
  affectedClassIds: Iterable<string>,
  affectedFacultyUids: Iterable<string>,
): { clearedClassKeys: number; clearedFacultyKeys: number } {
  let clearedClassKeys = 0;
  let clearedFacultyKeys = 0;

  for (const classId of new Set(affectedClassIds)) {
    memoryCache.del(`class_timetable:${classId}`);
    memoryCache.del(`faculty_class_timetable:${classId}`);
    clearedClassKeys += 2;
  }

  for (const facultyUid of new Set(affectedFacultyUids)) {
    memoryCache.del(`faculty_timetable:${facultyUid}`);
    memoryCache.delPattern(new RegExp(`^today_reminders:${escapeRegex(facultyUid)}:`));
    clearedFacultyKeys += 1;
  }

  return { clearedClassKeys, clearedFacultyKeys };
}

export interface PublishResult {
  run: TimetableGenerationRunDto;
  affectedClassIds: string[];
  affectedFacultyUids: string[];
  publishedSlotCount: number;
}

/**
 * Atomic transactional publisher (FR-TT-07):
 *   1. Row-locks target run (`SELECT ... FOR UPDATE`)
 *   2. Verifies `hard_conflict_count === 0` and `status !== 'INFEASIBLE'`
 *   3. Marks prior `PUBLISHED` run for same `(department_id, semester_number)` as `SUPERSEDED`
 *   4. Marks target run as `PUBLISHED` (`approved_by_uid`, `published_at`)
 *   5. Atomically replaces affected `class_timetables` and `faculty_timetables` rows via batch INSERT
 *   6. Commits -> synchronously purges `memoryCache` + writes `createAuditLog`
 */
export async function executeAtomicPublish(params: {
  runId: string;
  approvedByUid: string;
  actorUserId?: string;
  collegeId: string;
  departmentId: string;
  requireSuperseded?: boolean;
  mapRunRow: (row: RawRunRow) => TimetableGenerationRunDto;
}): Promise<PublishResult> {
  const { runId, approvedByUid, actorUserId, collegeId, departmentId, requireSuperseded, mapRunRow } =
    params;

  const txResult = await prisma.$transaction(async (tx: any) => {
    // 1. Lock target run row
    const runRows = (await tx.$queryRawUnsafe(
      `
      SELECT
        id, college_id, department_id::text AS department_id,
        academic_year_id::text AS academic_year_id,
        semester_number, version_number, status,
        fitness_score, hard_conflict_count, soft_penalty_score,
        conflict_diagnostics, solver_config,
        created_by_uid, approved_by_uid, published_at, created_at, updated_at
      FROM timetable_generation_runs
      WHERE id = $1::uuid
        AND college_id = $2
        AND department_id = $3::uuid
      FOR UPDATE
      `,
      runId,
      collegeId,
      departmentId,
    )) as RawRunRow[];

    if (!Array.isArray(runRows) || runRows.length === 0) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Timetable run not found');
    }

    const targetRun = runRows[0];

    if (requireSuperseded && targetRun.status !== 'SUPERSEDED') {
      throw new AppError(
        409,
        ErrorCodes.CONFLICT,
        `Only a SUPERSEDED version can be rolled back (current status: ${targetRun.status})`,
      );
    }

    if (targetRun.status === 'INFEASIBLE') {
      throw new AppError(
        422,
        'INFEASIBLE',
        'Cannot publish an INFEASIBLE timetable run.',
      );
    }

    if (Number(targetRun.hard_conflict_count) > 0) {
      throw new AppError(
        409,
        ErrorCodes.CONFLICT,
        `Cannot publish timetable run with ${targetRun.hard_conflict_count} hard conflict(s). Resolve clashes first.`,
      );
    }

    // 2. Load normalized run slots joined with human-readable names for live timetable sync
    const slots = (await tx.$queryRawUnsafe(
      `
      SELECT
        s.id,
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
      ORDER BY s.class_id, s.day_of_week, s.period_number
      `,
      runId,
    )) as RawSlotRow[];

    if (!Array.isArray(slots) || slots.length === 0) {
      throw new AppError(
        400,
        ErrorCodes.VALIDATION_ERROR,
        'Cannot publish a timetable run with zero slots.',
      );
    }

    // 3. Transition prior PUBLISHED version -> SUPERSEDED
    await execSql(
      tx,
      `
      UPDATE timetable_generation_runs
      SET status = 'SUPERSEDED', updated_at = NOW()
      WHERE college_id = $1
        AND department_id = $2::uuid
        AND semester_number = $3
        AND status = 'PUBLISHED'
        AND id <> $4::uuid
      `,
      collegeId,
      departmentId,
      Number(targetRun.semester_number),
      runId,
    );

    // 4. Promote target run -> PUBLISHED
    const updatedRows = (await tx.$queryRawUnsafe(
      `
      UPDATE timetable_generation_runs
      SET
        status = 'PUBLISHED',
        approved_by_uid = $2,
        published_at = NOW(),
        updated_at = NOW()
      WHERE id = $1::uuid
      RETURNING
        id, college_id, department_id::text AS department_id,
        academic_year_id::text AS academic_year_id,
        semester_number, version_number, status,
        fitness_score, hard_conflict_count, soft_penalty_score,
        conflict_diagnostics, solver_config,
        created_by_uid, approved_by_uid, published_at, created_at, updated_at
      `,
      runId,
      approvedByUid,
    )) as RawRunRow[];

    const affectedClassIds = Array.from(new Set(slots.map((s) => s.class_id)));
    const affectedFacultyUids = Array.from(new Set(slots.map((s) => s.faculty_uid)));

    // 5. Atomically clear affected class_timetables & faculty_timetables
    await execSql(
      tx,
      `DELETE FROM class_timetables WHERE class_id = ANY($1::uuid[])`,
      affectedClassIds,
    );
    await execSql(
      tx,
      `DELETE FROM faculty_timetables WHERE faculty_uid = ANY($1::text[])`,
      affectedFacultyUids,
    );

    // 6. Batch multi-row insert into class_timetables
    const classValuesPlaceholders: string[] = [];
    const classParams: unknown[] = [];
    let pIdx = 1;
    for (const s of slots) {
      const dayName = DAY_NUMBER_TO_NAME[s.day_of_week] || 'Monday';
      const times = getPeriodTimes(s.period_number);
      classValuesPlaceholders.push(
        `($${pIdx++}::uuid, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++})`,
      );
      classParams.push(
        s.class_id,
        dayName,
        String(s.period_number),
        times.start,
        times.end,
        s.subject_name || 'Subject',
        s.subject_code || null,
        s.faculty_name || s.faculty_uid,
        s.room_code || null,
      );
    }

    await execSql(
      tx,
      `
      INSERT INTO class_timetables (
        class_id, day_of_week, period, start_time, end_time,
        subject_name, subject_code, faculty_name, room
      )
      VALUES ${classValuesPlaceholders.join(', ')}
      `,
      ...classParams,
    );

    // 7. Batch multi-row insert into faculty_timetables
    const facValuesPlaceholders: string[] = [];
    const facParams: unknown[] = [];
    let fIdx = 1;
    for (const s of slots) {
      const dayName = DAY_NUMBER_TO_NAME[s.day_of_week] || 'Monday';
      const times = getPeriodTimes(s.period_number);
      facValuesPlaceholders.push(
        `($${fIdx++}, $${fIdx++}, $${fIdx++}, $${fIdx++}, $${fIdx++}, $${fIdx++}::uuid, $${fIdx++}, $${fIdx++}::uuid, $${fIdx++}, $${fIdx++})`,
      );
      facParams.push(
        s.faculty_uid,
        dayName,
        String(s.period_number),
        times.start,
        times.end,
        s.class_id,
        s.class_name || 'Class',
        s.subject_id,
        s.subject_name || 'Subject',
        s.room_code || null,
      );
    }

    await execSql(
      tx,
      `
      INSERT INTO faculty_timetables (
        faculty_uid, day_of_week, period, start_time, end_time,
        class_id, class_name, subject_id, subject_name, room
      )
      VALUES ${facValuesPlaceholders.join(', ')}
      `,
      ...facParams,
    );

    return {
      run: mapRunRow(updatedRows[0] || { ...targetRun, status: 'PUBLISHED', approved_by_uid: approvedByUid }),
      affectedClassIds,
      affectedFacultyUids,
      publishedSlotCount: slots.length,
    };
  });

  // 8. Synchronously purge cross-module caches ONLY AFTER transaction commits!
  purgeLiveTimetableCaches(txResult.affectedClassIds, txResult.affectedFacultyUids);

  // 9. Audit log (never blocks commit)
  await createAuditLog({
    action: 'PROFILE_UPDATED',
    actorId: actorUserId,
    collegeId,
    metadata: {
      event: requireSuperseded ? 'TIMETABLE_ROLLBACK_PUBLISHED' : 'TIMETABLE_PUBLISHED',
      runId,
      departmentId,
      semesterNumber: txResult.run.semesterNumber,
      versionNumber: txResult.run.versionNumber,
      publishedSlotCount: txResult.publishedSlotCount,
      affectedClassCount: txResult.affectedClassIds.length,
      affectedFacultyCount: txResult.affectedFacultyUids.length,
    },
  });

  return txResult;
}
