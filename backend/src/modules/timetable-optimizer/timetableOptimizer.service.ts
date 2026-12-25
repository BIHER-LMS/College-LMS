import { memoryCache } from '../../lib/cache';
import type { UnifiedActorContext } from '../../shared/auth/unifiedContext';
import { AppError } from '../../utils/errors';
import { ErrorCodes } from '../../utils/response';
import {
  recalculateRunMetrics,
  suggestAlternatives,
  validateSlotMove,
  type ClashContext,
} from './engine/clashDetector';
import { executeAtomicPublish } from './engine/publisher';
import { runTimetableOptimization } from './engine/softOptimizer';
import { DEFAULT_SOFT_WEIGHTS, type SolverProblem } from './engine/types';
import { mapRunRow, timetableOptimizerRepository } from './timetableOptimizer.repository';
import type {
  AcademicRoomDto,
  AlternativesResponse,
  CreateRoomInput,
  CreateSubstitutionInput,
  FacultyAvailabilityDto,
  FacultySubstitutionDto,
  RoomType,
  SolverRunConfig,
  SubstituteCandidateDto,
  TimetableGenerationRunDto,
  UpdateRoomInput,
  UpdateSlotInput,
  UpdateSlotResult,
  UpsertFacultyAvailabilityInput,
  ValidateMoveInput,
  ValidateMoveResult,
} from './timetableOptimizer.types';

const CACHE_TTL_SECONDS = 120;

function hasAnyRole(actor: UnifiedActorContext, roles: string[]): boolean {
  return roles.some((role) => actor.roles.includes(role));
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function invalidateAvailabilityCache(collegeId: string): void {
  const escaped = escapeRegex(collegeId);
  memoryCache.delPattern(new RegExp(`^tt:availability:${escaped}:`));
  memoryCache.delPattern(new RegExp(`^tt:rooms:${escaped}:`));
}

function invalidateRoomsCache(collegeId: string): void {
  const escaped = escapeRegex(collegeId);
  memoryCache.delPattern(new RegExp(`^tt:rooms:${escaped}:`));
}

function getIsoDayOfWeek(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const utcDay = dt.getUTCDay(); // 0=Sun..6=Sat
  return utcDay === 0 ? 7 : utcDay; // 1=Mon..7=Sun
}

export class TimetableOptimizerService {
  private async resolveManagerScope(
    actor: UnifiedActorContext,
    requestedDepartmentId?: string,
  ): Promise<{ collegeId: string; departmentId: string | undefined; isAdmin: boolean }> {
    const isAdmin = hasAnyRole(actor, ['COLLEGE_ADMIN', 'SUPER_ADMIN']);
    const isHod = actor.roles.includes('HOD');

    if (!isAdmin && !isHod) {
      throw new AppError(403, ErrorCodes.INSUFFICIENT_ROLE, 'Access denied');
    }

    const collegeId = actor.collegeId;
    if (!collegeId && !actor.isSuperAdmin) {
      throw new AppError(
        403,
        ErrorCodes.TENANT_MISMATCH,
        'User is not associated with any college',
      );
    }

    if (isHod && !isAdmin) {
      const hodProfile = await timetableOptimizerRepository.getActorProfile(actor.firebaseUid);
      const hodDeptId = hodProfile?.department_id;
      if (!hodDeptId) {
        throw new AppError(
          403,
          ErrorCodes.FORBIDDEN,
          'HOD account is not assigned to a department',
        );
      }
      if (requestedDepartmentId && requestedDepartmentId !== hodDeptId) {
        throw new AppError(
          403,
          ErrorCodes.FORBIDDEN,
          'HOD can only manage resources within their own department',
        );
      }
      return { collegeId: collegeId!, departmentId: hodDeptId, isAdmin: false };
    }

    if (requestedDepartmentId && collegeId && !actor.isSuperAdmin) {
      const dept = await timetableOptimizerRepository.findDepartmentInCollege(
        requestedDepartmentId,
        collegeId,
      );
      if (!dept) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Department not found in your college');
      }
    }

    return { collegeId: collegeId || '', departmentId: requestedDepartmentId, isAdmin: true };
  }

  private async resolveRunAccess(
    actor: UnifiedActorContext,
    runId: string,
  ): Promise<TimetableGenerationRunDto> {
    const scope = await this.resolveManagerScope(actor);
    const run = await timetableOptimizerRepository.getRunWithSlots(scope.collegeId, runId);
    if (!run) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Timetable run not found');
    }
    if (!scope.isAdmin && scope.departmentId && run.departmentId !== scope.departmentId) {
      throw new AppError(
        403,
        ErrorCodes.FORBIDDEN,
        'HOD can only access timetable runs within their own department',
      );
    }
    return run;
  }

  private async buildClashContext(run: TimetableGenerationRunDto): Promise<ClashContext> {
    const [rooms, availabilities, inputs] = await Promise.all([
      timetableOptimizerRepository.listRooms({
        collegeId: run.collegeId,
        departmentId: run.departmentId,
        activeOnly: false,
      }),
      timetableOptimizerRepository.listFacultyAvailability(run.collegeId, run.departmentId),
      timetableOptimizerRepository.loadSolverInputs({
        collegeId: run.collegeId,
        departmentId: run.departmentId,
        semesterNumber: run.semesterNumber,
      }),
    ]);

    return {
      workingDays: run.solverConfig?.workingDays || 5,
      periodsPerDay: run.solverConfig?.periodsPerDay || 7,
      labBlockLength: run.solverConfig?.labBlockLength || 3,
      slots: run.slots || [],
      rooms: rooms.map((r) => ({
        id: r.id,
        roomCode: r.roomCode,
        building: r.building,
        roomType: r.roomType,
        capacity: r.capacity,
        equipmentTags: r.equipmentTags,
        isActive: r.isActive,
      })),
      classes: inputs.classes,
      availabilities: availabilities.map((a) => ({
        facultyUid: a.facultyUid,
        facultyName: a.facultyName,
        maxPeriodsPerDay: a.maxPeriodsPerDay,
        maxPeriodsPerWeek: a.maxPeriodsPerWeek,
        maxConsecutive: a.maxConsecutive,
        unavailableSlots: a.unavailableSlots,
        preferredSlots: a.preferredSlots,
      })),
      softWeights: run.solverConfig?.softWeights ?? DEFAULT_SOFT_WEIGHTS,
    };
  }

  // ── Rooms (FR-TT-01) ──────────────────────────────────────────────────────

  async listRooms(
    actor: UnifiedActorContext,
    query: { departmentId?: string; roomType?: RoomType; activeOnly?: boolean },
  ): Promise<AcademicRoomDto[]> {
    const scope = await this.resolveManagerScope(actor, query.departmentId);
    const cacheKey = `tt:rooms:${scope.collegeId}:${scope.departmentId || 'all'}:${query.roomType || 'all'}:${query.activeOnly ? '1' : '0'}`;

    return memoryCache.getOrSet(
      cacheKey,
      () =>
        timetableOptimizerRepository.listRooms({
          collegeId: scope.collegeId,
          departmentId: scope.departmentId,
          roomType: query.roomType,
          activeOnly: query.activeOnly,
        }),
      CACHE_TTL_SECONDS,
    );
  }

  async createRoom(
    actor: UnifiedActorContext,
    input: CreateRoomInput,
  ): Promise<AcademicRoomDto> {
    const scope = await this.resolveManagerScope(actor, input.departmentId ?? undefined);
    const departmentId = scope.isAdmin
      ? input.departmentId ?? null
      : scope.departmentId ?? null;

    const created = await timetableOptimizerRepository.createRoom(scope.collegeId, {
      ...input,
      departmentId,
    });
    invalidateRoomsCache(scope.collegeId);
    return created;
  }

  async updateRoom(
    actor: UnifiedActorContext,
    roomId: string,
    input: UpdateRoomInput,
  ): Promise<AcademicRoomDto> {
    const scope = await this.resolveManagerScope(actor);
    const existing = await timetableOptimizerRepository.getRoomById(scope.collegeId, roomId);
    if (!existing) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Room not found');
    }

    if (!scope.isAdmin && scope.departmentId) {
      if (existing.departmentId && existing.departmentId !== scope.departmentId) {
        throw new AppError(
          403,
          ErrorCodes.FORBIDDEN,
          'HOD can only edit rooms assigned to their own department',
        );
      }
    }

    const updated = await timetableOptimizerRepository.updateRoom(scope.collegeId, roomId, input);
    if (!updated) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Room not found');
    }
    invalidateRoomsCache(scope.collegeId);
    return updated;
  }

  // ── Faculty Availability (FR-TT-02) ───────────────────────────────────────

  async listAvailability(
    actor: UnifiedActorContext,
    query: { departmentId?: string },
  ): Promise<FacultyAvailabilityDto[]> {
    const isAdmin = hasAnyRole(actor, ['COLLEGE_ADMIN', 'SUPER_ADMIN']);
    const isHod = actor.roles.includes('HOD');
    const isFaculty = actor.roles.includes('FACULTY');

    if (!isAdmin && !isHod && !isFaculty) {
      throw new AppError(403, ErrorCodes.INSUFFICIENT_ROLE, 'Access denied');
    }

    const collegeId = actor.collegeId;
    if (!collegeId && !actor.isSuperAdmin) {
      throw new AppError(
        403,
        ErrorCodes.TENANT_MISMATCH,
        'User is not associated with any college',
      );
    }

    // Faculty-only actors can read solely their own availability record
    if (!isAdmin && !isHod) {
      const targetCollegeId = collegeId || '';
      const cacheKey = `tt:availability:${targetCollegeId}:fac:${actor.firebaseUid}`;
      return memoryCache.getOrSet(
        cacheKey,
        async () => {
          const existing = targetCollegeId
            ? await timetableOptimizerRepository.getFacultyAvailability(
                targetCollegeId,
                actor.firebaseUid,
              )
            : null;
          if (existing) return [existing];

          const profile = await timetableOptimizerRepository.getActorProfile(actor.firebaseUid);
          return [
            {
              collegeId: targetCollegeId || profile?.college_id || '',
              departmentId: profile?.department_id || '',
              facultyUid: actor.firebaseUid,
              facultyName: profile?.display_name || undefined,
              facultyEmail: profile?.email || actor.email,
              maxPeriodsPerDay: 4,
              maxPeriodsPerWeek: 18,
              maxConsecutive: 2,
              unavailableSlots: [],
              preferredSlots: [],
              isConfigured: false,
            },
          ];
        },
        CACHE_TTL_SECONDS,
      );
    }

    // HOD actors are strictly scoped to their own department
    if (isHod && !isAdmin) {
      const hodProfile = await timetableOptimizerRepository.getActorProfile(actor.firebaseUid);
      const hodDeptId = hodProfile?.department_id;
      if (!hodDeptId) {
        throw new AppError(
          403,
          ErrorCodes.FORBIDDEN,
          'HOD account is not assigned to a department',
        );
      }
      if (query.departmentId && query.departmentId !== hodDeptId) {
        throw new AppError(
          403,
          ErrorCodes.FORBIDDEN,
          'HOD can only view faculty availability within their own department',
        );
      }

      const cacheKey = `tt:availability:${collegeId}:${hodDeptId}`;
      return memoryCache.getOrSet(
        cacheKey,
        () => timetableOptimizerRepository.listFacultyAvailability(collegeId!, hodDeptId),
        CACHE_TTL_SECONDS,
      );
    }

    // College Admin / Super Admin
    const effectiveCollegeId = collegeId || '';
    if (query.departmentId && !actor.isSuperAdmin && effectiveCollegeId) {
      const dept = await timetableOptimizerRepository.findDepartmentInCollege(
        query.departmentId,
        effectiveCollegeId,
      );
      if (!dept) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Department not found in your college');
      }
    }

    const cacheKey = `tt:availability:${effectiveCollegeId}:${query.departmentId || 'all'}`;
    return memoryCache.getOrSet(
      cacheKey,
      () =>
        timetableOptimizerRepository.listFacultyAvailability(
          effectiveCollegeId,
          query.departmentId,
        ),
      CACHE_TTL_SECONDS,
    );
  }

  async upsertOwnAvailability(
    actor: UnifiedActorContext,
    input: UpsertFacultyAvailabilityInput,
  ): Promise<FacultyAvailabilityDto> {
    if (!hasAnyRole(actor, ['FACULTY', 'HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'])) {
      throw new AppError(403, ErrorCodes.INSUFFICIENT_ROLE, 'Access denied');
    }

    const profile = await timetableOptimizerRepository.getActorProfile(actor.firebaseUid);
    const collegeId = actor.collegeId || profile?.college_id;
    if (!collegeId) {
      throw new AppError(
        403,
        ErrorCodes.TENANT_MISMATCH,
        'User is not associated with any college',
      );
    }

    let departmentId = profile?.department_id || null;
    if (!departmentId && input.departmentId) {
      const dept = await timetableOptimizerRepository.findDepartmentInCollege(
        input.departmentId,
        collegeId,
      );
      if (!dept) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Department not found in your college');
      }
      departmentId = dept.id;
    }

    if (!departmentId) {
      throw new AppError(
        400,
        ErrorCodes.VALIDATION_ERROR,
        'Department assignment is required to store availability preferences',
      );
    }

    const saved = await timetableOptimizerRepository.upsertFacultyAvailability({
      collegeId,
      departmentId,
      facultyUid: actor.firebaseUid,
      input,
    });

    invalidateAvailabilityCache(collegeId);
    return {
      ...saved,
      facultyName: saved.facultyName || profile?.display_name || undefined,
      facultyEmail: saved.facultyEmail || profile?.email || actor.email,
    };
  }

  async upsertFacultyAvailability(
    actor: UnifiedActorContext,
    targetFacultyUid: string,
    input: UpsertFacultyAvailabilityInput,
  ): Promise<FacultyAvailabilityDto> {
    const isAdmin = hasAnyRole(actor, ['COLLEGE_ADMIN', 'SUPER_ADMIN']);
    const isHod = actor.roles.includes('HOD');
    const isFaculty = actor.roles.includes('FACULTY');

    if (!isAdmin && !isHod && !isFaculty) {
      throw new AppError(403, ErrorCodes.INSUFFICIENT_ROLE, 'Access denied');
    }

    // Faculty-only users may only edit their own preferences
    if (!isAdmin && !isHod) {
      if (targetFacultyUid !== actor.firebaseUid) {
        throw new AppError(
          403,
          ErrorCodes.FORBIDDEN,
          'Faculty members can only update their own availability preferences',
        );
      }
      return this.upsertOwnAvailability(actor, input);
    }

    const targetProfile = await timetableOptimizerRepository.getActorProfile(targetFacultyUid);
    if (!targetProfile) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Faculty member not found');
    }

    const targetCollegeId = targetProfile.college_id;
    if (!actor.isSuperAdmin) {
      if (!actor.collegeId || targetCollegeId !== actor.collegeId) {
        throw new AppError(
          403,
          ErrorCodes.TENANT_MISMATCH,
          'You cannot manage faculty availability outside your college',
        );
      }
    }

    const effectiveCollegeId = targetCollegeId || actor.collegeId;
    if (!effectiveCollegeId) {
      throw new AppError(
        403,
        ErrorCodes.TENANT_MISMATCH,
        'Faculty member is not associated with any college',
      );
    }

    // HOD must belong to the same department as the target faculty member
    if (isHod && !isAdmin) {
      const hodProfile = await timetableOptimizerRepository.getActorProfile(actor.firebaseUid);
      if (!hodProfile?.department_id) {
        throw new AppError(
          403,
          ErrorCodes.FORBIDDEN,
          'HOD account is not assigned to a department',
        );
      }
      if (targetProfile.department_id !== hodProfile.department_id) {
        throw new AppError(
          403,
          ErrorCodes.FORBIDDEN,
          'HOD can only manage availability for faculty in their own department',
        );
      }
    }

    let departmentId = targetProfile.department_id;
    if (!departmentId && input.departmentId) {
      const dept = await timetableOptimizerRepository.findDepartmentInCollege(
        input.departmentId,
        effectiveCollegeId,
      );
      if (!dept) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Department not found in target college');
      }
      departmentId = dept.id;
    }

    if (!departmentId) {
      throw new AppError(
        400,
        ErrorCodes.VALIDATION_ERROR,
        'Target faculty member does not have an assigned department',
      );
    }

    const saved = await timetableOptimizerRepository.upsertFacultyAvailability({
      collegeId: effectiveCollegeId,
      departmentId,
      facultyUid: targetFacultyUid,
      input,
    });

    invalidateAvailabilityCache(effectiveCollegeId);
    return {
      ...saved,
      facultyName: saved.facultyName || targetProfile.display_name || undefined,
      facultyEmail: saved.facultyEmail || targetProfile.email,
    };
  }

  // ── Solver Runs (FR-TT-03..05) ────────────────────────────────────────────

  async generateRun(
    actor: UnifiedActorContext,
    config: SolverRunConfig,
  ): Promise<TimetableGenerationRunDto> {
    const scope = await this.resolveManagerScope(actor, config.departmentId);
    const effectiveDeptId = scope.departmentId || config.departmentId;

    // Invalidate stale room/availability cache prior to solver run (Section 21)
    invalidateAvailabilityCache(scope.collegeId);

    const [loaderData, nextVersion] = await Promise.all([
      timetableOptimizerRepository.loadSolverInputs({
        collegeId: scope.collegeId,
        departmentId: effectiveDeptId,
        semesterNumber: config.semesterNumber,
      }),
      timetableOptimizerRepository.getNextVersionNumber(effectiveDeptId, config.semesterNumber),
    ]);

    const problem: SolverProblem = {
      workingDays: config.workingDays,
      periodsPerDay: config.periodsPerDay,
      labBlockLength: config.labBlockLength,
      classes: loaderData.classes,
      classSubjects: loaderData.classSubjects,
      rooms: loaderData.rooms,
      availabilities: loaderData.availabilities,
      lockedSlots: config.lockedSlots || [],
      softWeights: config.softWeights ?? DEFAULT_SOFT_WEIGHTS,
      hardDeadlineMs: 8500,
      softBudgetMs: 1800,
    };

    const result = runTimetableOptimization(problem);

    const savedRun = await timetableOptimizerRepository.persistRunWithSlots({
      collegeId: scope.collegeId,
      departmentId: effectiveDeptId,
      semesterNumber: config.semesterNumber,
      versionNumber: nextVersion,
      status: result.status,
      fitnessScore: result.fitnessScore,
      hardConflictCount: result.hardConflictCount,
      softPenaltyScore: result.softPenaltyScore,
      conflictDiagnostics: result.diagnostics,
      solverConfig: config,
      createdByUid: actor.firebaseUid,
      slots: result.slots,
    });

    if (result.status === 'INFEASIBLE') {
      return savedRun;
    }

    const hydrated = await timetableOptimizerRepository.getRunWithSlots(
      scope.collegeId,
      savedRun.id,
    );
    return hydrated || savedRun;
  }

  async listRuns(
    actor: UnifiedActorContext,
    query: { departmentId?: string; semesterNumber?: number },
  ): Promise<TimetableGenerationRunDto[]> {
    const scope = await this.resolveManagerScope(actor, query.departmentId);
    return timetableOptimizerRepository.listRuns({
      collegeId: scope.collegeId,
      departmentId: scope.departmentId,
      semesterNumber: query.semesterNumber,
    });
  }

  async getRunById(
    actor: UnifiedActorContext,
    runId: string,
  ): Promise<TimetableGenerationRunDto> {
    return this.resolveRunAccess(actor, runId);
  }

  // ── Manual Workbench Edits & Alternatives (FR-TT-06) ──────────────────────

  async validateMove(
    actor: UnifiedActorContext,
    runId: string,
    input: ValidateMoveInput,
  ): Promise<ValidateMoveResult> {
    const run = await this.resolveRunAccess(actor, runId);
    const ctx = await this.buildClashContext(run);
    return validateSlotMove(ctx, input);
  }

  async updateSlot(
    actor: UnifiedActorContext,
    runId: string,
    slotId: string,
    input: UpdateSlotInput,
  ): Promise<UpdateSlotResult> {
    const run = await this.resolveRunAccess(actor, runId);

    if (run.status === 'PUBLISHED' || run.status === 'SUPERSEDED') {
      throw new AppError(
        409,
        ErrorCodes.CONFLICT,
        `Cannot modify slots on a ${run.status} timetable version. Generate a new draft run instead.`,
      );
    }

    const currentSlots = run.slots || [];
    const targetSlot = currentSlots.find((s) => s.id === slotId);
    if (!targetSlot) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Slot not found in this timetable run');
    }

    const isPositionChange =
      input.dayOfWeek !== undefined ||
      input.periodNumber !== undefined ||
      input.roomId !== undefined ||
      input.facultyUid !== undefined;

    const ctx = await this.buildClashContext(run);

    if (isPositionChange) {
      if (targetSlot.isLocked && input.isLocked !== false) {
        throw new AppError(
          409,
          ErrorCodes.CONFLICT,
          'This slot is locked. Unlock it before changing its time, room, or faculty.',
        );
      }

      const validation = validateSlotMove(ctx, {
        slotId,
        targetDayOfWeek: input.dayOfWeek ?? targetSlot.dayOfWeek,
        targetPeriodNumber: input.periodNumber ?? targetSlot.periodNumber,
        targetRoomId: input.roomId ?? targetSlot.roomId,
        targetFacultyUid: input.facultyUid ?? targetSlot.facultyUid,
      });

      if (!validation.valid) {
        throw new AppError(
          409,
          ErrorCodes.CONFLICT,
          validation.hardConflicts[0]?.message || 'Requested slot move introduces a hard conflict',
          validation.hardConflicts.map((c) => ({ field: c.code, message: c.message })),
        );
      }
    }

    const updatedSlots = currentSlots.map((s) =>
      s.id === slotId
        ? {
            ...s,
            dayOfWeek: input.dayOfWeek ?? s.dayOfWeek,
            periodNumber: input.periodNumber ?? s.periodNumber,
            roomId: input.roomId ?? s.roomId,
            facultyUid: input.facultyUid ?? s.facultyUid,
            isLocked: input.isLocked ?? s.isLocked,
          }
        : s,
    );

    const metrics = recalculateRunMetrics({ ...ctx, slots: updatedSlots });
    const nextStatus = metrics.hardConflictCount === 0 ? 'VALIDATED' : 'DRAFT';

    await timetableOptimizerRepository.updateSlotAndRunMetrics({
      runId,
      slotId,
      input,
      metrics,
      nextStatus,
    });

    const updatedSlot = updatedSlots.find((s) => s.id === slotId)!;

    return {
      slot: updatedSlot,
      run: {
        id: run.id,
        status: nextStatus,
        hardConflictCount: metrics.hardConflictCount,
        softPenaltyScore: metrics.softPenaltyScore,
        fitnessScore: metrics.fitnessScore,
      },
      slots: updatedSlots,
    };
  }

  async getAlternatives(
    actor: UnifiedActorContext,
    runId: string,
    slotId: string,
    limit = 3,
  ): Promise<AlternativesResponse> {
    const run = await this.resolveRunAccess(actor, runId);
    const ctx = await this.buildClashContext(run);
    const alternatives = suggestAlternatives(ctx, slotId, limit);
    return { slotId, alternatives };
  }

  // ── Atomic Publish & Rollback (FR-TT-07) ──────────────────────────────────

  async publishRun(
    actor: UnifiedActorContext,
    runId: string,
  ): Promise<TimetableGenerationRunDto> {
    const run = await this.resolveRunAccess(actor, runId);
    const result = await executeAtomicPublish({
      runId: run.id,
      approvedByUid: actor.firebaseUid,
      actorUserId: actor.userId,
      collegeId: run.collegeId,
      departmentId: run.departmentId,
      requireSuperseded: false,
      mapRunRow,
    });
    return result.run;
  }

  async rollbackRun(
    actor: UnifiedActorContext,
    runId: string,
  ): Promise<TimetableGenerationRunDto> {
    const run = await this.resolveRunAccess(actor, runId);
    const result = await executeAtomicPublish({
      runId: run.id,
      approvedByUid: actor.firebaseUid,
      actorUserId: actor.userId,
      collegeId: run.collegeId,
      departmentId: run.departmentId,
      requireSuperseded: true,
      mapRunRow,
    });
    return result.run;
  }

  // ── Faculty Substitutions (FR-TT-08) ──────────────────────────────────────

  async listSubstitutions(
    actor: UnifiedActorContext,
    query: { date?: string; classId?: string; departmentId?: string },
  ): Promise<FacultySubstitutionDto[]> {
    const isAdmin = hasAnyRole(actor, ['COLLEGE_ADMIN', 'SUPER_ADMIN']);
    const isHod = actor.roles.includes('HOD');
    const isFaculty = actor.roles.includes('FACULTY');

    if (!isAdmin && !isHod && !isFaculty) {
      throw new AppError(403, ErrorCodes.INSUFFICIENT_ROLE, 'Access denied');
    }

    if (!isAdmin && !isHod) {
      return timetableOptimizerRepository.listSubstitutions({
        collegeId: actor.collegeId || '',
        date: query.date,
        classId: query.classId,
        facultyUidOnly: actor.firebaseUid,
      });
    }

    const scope = await this.resolveManagerScope(actor, query.departmentId);
    return timetableOptimizerRepository.listSubstitutions({
      collegeId: scope.collegeId,
      departmentId: scope.departmentId,
      date: query.date,
      classId: query.classId,
    });
  }

  async getSubstitutionSuggestions(
    actor: UnifiedActorContext,
    query: {
      date: string;
      classId: string;
      subjectId: string;
      periodNumber: number;
      absentFacultyUid?: string;
    },
  ): Promise<SubstituteCandidateDto[]> {
    const scope = await this.resolveManagerScope(actor);
    const cls = await timetableOptimizerRepository.findClassInCollege(
      query.classId,
      scope.collegeId,
    );
    if (!cls) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Class not found in your college');
    }

    if (!scope.isAdmin && scope.departmentId && cls.department_id !== scope.departmentId) {
      throw new AppError(
        403,
        ErrorCodes.FORBIDDEN,
        'HOD can only request substitute suggestions for their own department classes',
      );
    }

    const dayOfWeek = getIsoDayOfWeek(query.date);
    const ctx = await timetableOptimizerRepository.loadSubstitutionCandidateContext({
      collegeId: scope.collegeId,
      departmentId: cls.department_id,
      subjectId: query.subjectId,
      date: query.date,
      dayOfWeek,
      periodNumber: query.periodNumber,
    });

    const candidates: SubstituteCandidateDto[] = [];

    for (const fac of ctx.faculty) {
      if (query.absentFacultyUid && fac.uid === query.absentFacultyUid) {
        continue;
      }

      const avail = ctx.availabilities.get(fac.uid);
      const maxDay = avail?.maxPeriodsPerDay ?? 4;
      const maxWeek = avail?.maxPeriodsPerWeek ?? 18;
      const dayAssigned = ctx.dayCounts.get(fac.uid) || 0;
      const weekAssigned = ctx.weeklyCounts.get(fac.uid) || 0;
      const markedUnavailable =
        avail?.unavailableSlots.some(
          (u) => u.dayOfWeek === dayOfWeek && u.periodNumber === query.periodNumber,
        ) || false;
      const isBusy = ctx.busyUids.has(fac.uid);
      const isFree = !isBusy && !markedUnavailable;
      const teachesSubject = ctx.subjectTeachers.has(fac.uid);

      // Rank free faculty highest, boost subject familiarity, prefer lower weekly load
      let score = 0;
      if (isFree) score += 100;
      if (teachesSubject) score += 30;
      if (dayAssigned < maxDay) score += 15;
      if (weekAssigned < maxWeek) score += 10;
      score -= weekAssigned * 1.5;
      score -= dayAssigned * 3;

      const reasonParts: string[] = [];
      reasonParts.push(isFree ? 'Free at this period' : markedUnavailable ? 'Marked unavailable' : 'Already teaching');
      if (teachesSubject) reasonParts.push('teaches same subject');
      reasonParts.push(`${weekAssigned}/${maxWeek} weekly periods`);

      candidates.push({
        facultyUid: fac.uid,
        facultyName: fac.name,
        email: fac.email,
        weeklyPeriodsAssigned: weekAssigned,
        maxPeriodsPerWeek: maxWeek,
        dayPeriodsAssigned: dayAssigned,
        maxPeriodsPerDay: maxDay,
        teachesSubject,
        isFreeAtPeriod: isFree,
        score: Number(score.toFixed(1)),
        reason: reasonParts.join(' · '),
      });
    }

    candidates.sort((a, b) => {
      if (a.isFreeAtPeriod !== b.isFreeAtPeriod) return a.isFreeAtPeriod ? -1 : 1;
      if (b.score !== a.score) return b.score - a.score;
      return a.weeklyPeriodsAssigned - b.weeklyPeriodsAssigned;
    });

    return candidates;
  }

  async createSubstitution(
    actor: UnifiedActorContext,
    input: CreateSubstitutionInput,
  ): Promise<FacultySubstitutionDto> {
    const scope = await this.resolveManagerScope(actor, input.departmentId);
    const cls = await timetableOptimizerRepository.findClassInCollege(
      input.classId,
      scope.collegeId,
    );
    if (!cls) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Class not found in your college');
    }

    if (!scope.isAdmin && scope.departmentId && cls.department_id !== scope.departmentId) {
      throw new AppError(
        403,
        ErrorCodes.FORBIDDEN,
        'HOD can only assign substitutions for classes in their own department',
      );
    }

    const dayOfWeek = getIsoDayOfWeek(input.substitutionDate);
    const busy = await timetableOptimizerRepository.isFacultyBusyAtDatePeriod({
      collegeId: scope.collegeId,
      facultyUid: input.substituteFacultyUid,
      date: input.substitutionDate,
      dayOfWeek,
      periodNumber: input.periodNumber,
    });

    if (busy) {
      throw new AppError(
        409,
        ErrorCodes.CONFLICT,
        'Selected substitute faculty already has a class or substitution during this period.',
      );
    }

    return timetableOptimizerRepository.createSubstitution({
      collegeId: scope.collegeId,
      departmentId: cls.department_id,
      createdByUid: actor.firebaseUid,
      input,
    });
  }

  async deleteSubstitution(
    actor: UnifiedActorContext,
    substitutionId: string,
  ): Promise<{ deleted: boolean }> {
    const scope = await this.resolveManagerScope(actor);
    const existing = await timetableOptimizerRepository.getSubstitutionById(
      scope.collegeId,
      substitutionId,
    );
    if (!existing) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Substitution not found');
    }

    if (!scope.isAdmin && scope.departmentId && existing.departmentId !== scope.departmentId) {
      throw new AppError(
        403,
        ErrorCodes.FORBIDDEN,
        'HOD can only remove substitutions within their own department',
      );
    }

    const deleted = await timetableOptimizerRepository.deleteSubstitution(
      scope.collegeId,
      substitutionId,
    );
    if (!deleted) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Substitution not found');
    }
    return { deleted: true };
  }
}

export const timetableOptimizerService = new TimetableOptimizerService();
