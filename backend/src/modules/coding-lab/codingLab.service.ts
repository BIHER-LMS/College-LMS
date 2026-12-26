import { AppError } from '../../utils/errors';
import { ErrorCodes } from '../../utils/response';
import { memoryCache } from '../../lib/cache';
import type { UnifiedActorContext } from '../../shared/auth/unifiedContext';
import {
  codingLabRepository,
  type CodingAssignmentRow,
  type CodingSubmissionRow,
  type CodingTestCaseRow,
} from './codingLab.repository';
import {
  evaluateTestResults,
  getSandboxProvider,
  truncateOutput,
  classifyVerdict,
} from './sandbox';
import { codingCoachService, type CodingCoachResponse } from './ai/codingCoach.service';
import type {
  CodingAiDebugInput,
  CodingAssignmentAnalyticsDTO,
  CodingAssignmentDetailDTO,
  CodingAssignmentListItemDTO,
  CodingLanguage,
  CodingRunInput,
  CodingSubmissionDetailDTO,
  CodingSubmissionListItemDTO,
  CodingSubmissionResultDTO,
  CodingSubmitInput,
  CodingVerdict,
  CreateCodingAssignmentInput,
  ListAssignmentsQuery,
  ListSubmissionsQuery,
  PublicTestCaseDTO,
  UpdateCodingAssignmentInput,
} from './codingLab.validation';

const PROB_CACHE_TTL_SECONDS = 120;
const STATS_CACHE_TTL_SECONDS = 60;

function isStaffRole(roles: string[]): boolean {
  return roles.some((r) => ['FACULTY', 'TRAINER', 'HOD', 'SUPER_ADMIN'].includes(r));
}

function isStudentRole(roles: string[]): boolean {
  return roles.includes('STUDENT') && !isStaffRole(roles);
}

function isCollegeAdminOnly(roles: string[]): boolean {
  return roles.includes('COLLEGE_ADMIN') && !isStaffRole(roles) && !roles.includes('STUDENT');
}

function probCacheKey(collegeId: string, assignmentId: string): string {
  return `coding:prob:${collegeId}:${assignmentId}`;
}

function statsCacheKey(collegeId: string, assignmentId: string): string {
  return `coding:stats:${collegeId}:${assignmentId}`;
}

function mapListItem(
  row: CodingAssignmentRow,
  best?: { score: number; status: CodingVerdict },
): CodingAssignmentListItemDTO {
  return {
    id: row.id,
    collegeId: row.college_id,
    classSubjectId: row.class_subject_id,
    facultyUid: row.faculty_uid,
    title: row.title,
    slug: row.slug,
    difficulty: row.difficulty,
    allowedLanguages: row.allowed_languages,
    timeLimitMs: row.time_limit_ms,
    memoryLimitKb: row.memory_limit_kb,
    maxScore: row.max_score,
    dueDate: row.due_date ? new Date(row.due_date).toISOString() : null,
    isPublished: row.is_published,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    testCaseCount: row._count?.testCases ?? row.testCases?.length,
    bestScore: best?.score ?? null,
    bestStatus: best?.status ?? null,
  };
}

function mapTestCase(tc: CodingTestCaseRow): PublicTestCaseDTO {
  return {
    id: tc.id,
    ordinal: tc.ordinal,
    stdin: tc.stdin,
    expectedStdout: tc.expected_stdout,
    isHidden: tc.is_hidden,
    points: tc.points,
    explanation: tc.explanation,
  };
}

function mapDetail(
  row: CodingAssignmentRow,
  hiddenTestCount: number,
  includeHiddenRows: boolean,
): CodingAssignmentDetailDTO {
  const testCases = (row.testCases ?? [])
    .filter((tc) => includeHiddenRows || !tc.is_hidden)
    .map(mapTestCase);

  return {
    ...mapListItem(row),
    problemMarkdown: row.problem_markdown,
    starterCode: (row.starter_code || {}) as Partial<Record<CodingLanguage, string>>,
    testCases,
    hiddenTestCount,
  };
}

function mapSubmissionListItem(row: CodingSubmissionRow): CodingSubmissionListItemDTO {
  return {
    id: row.id,
    assignmentId: row.assignment_id,
    studentUid: row.student_uid,
    language: row.language,
    isPractice: row.is_practice,
    status: row.status,
    passedTests: row.passed_tests,
    totalTests: row.total_tests,
    score: row.score,
    execTimeMs: row.exec_time_ms,
    memoryKb: row.memory_kb,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function requireCollegeId(actor: UnifiedActorContext): string {
  if (!actor.collegeId) {
    throw new AppError(403, ErrorCodes.TENANT_MISMATCH, 'User is not associated with any college');
  }
  return actor.collegeId;
}

export class CodingLabService {
  /**
   * Checks whether an actor can manage (view hidden tests, edit, view analytics) an assignment.
   */
  private async canManageAssignment(
    actor: UnifiedActorContext,
    assignment: CodingAssignmentRow,
  ): Promise<boolean> {
    if (actor.isSuperAdmin) return true;
    if (assignment.college_id !== actor.collegeId) return false;
    if (assignment.faculty_uid === actor.firebaseUid) return true;

    const isFacultyOrTrainer = actor.roles.some((r) => r === 'FACULTY' || r === 'TRAINER');
    const isHod = actor.roles.includes('HOD');
    if (!isFacultyOrTrainer && !isHod) return false;

    if (!assignment.class_subject_id) {
      // Department challenge bank: allow HOD or owning faculty
      return isHod;
    }

    const csAccess = await codingLabRepository.getClassSubjectAccess(assignment.class_subject_id);
    if (!csAccess || csAccess.collegeId !== actor.collegeId) return false;

    if (isFacultyOrTrainer && csAccess.facultyUid === actor.firebaseUid) {
      return true;
    }
    if (isHod) {
      const enrollment = await codingLabRepository.getUserEnrollment(actor.firebaseUid);
      return Boolean(enrollment?.departmentId && enrollment.departmentId === csAccess.departmentId);
    }
    return false;
  }

  /**
   * Checks whether a student can view/execute a published assignment.
   */
  private async assertStudentCanAccessAssignment(
    actor: UnifiedActorContext,
    assignment: CodingAssignmentRow,
  ): Promise<void> {
    if (!assignment.is_published) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Coding assignment not found');
    }
    if (!assignment.class_subject_id) {
      return; // Department/college-wide challenge bank
    }
    const enrollment = await codingLabRepository.getUserEnrollment(actor.firebaseUid);
    if (!enrollment?.classId) {
      throw new AppError(403, ErrorCodes.FORBIDDEN, 'You are not enrolled in this class subject');
    }
    const csAccess = await codingLabRepository.getClassSubjectAccess(assignment.class_subject_id);
    if (!csAccess || csAccess.classId !== enrollment.classId) {
      throw new AppError(403, ErrorCodes.FORBIDDEN, 'You are not enrolled in this coding assignment class');
    }
  }

  async listAssignments(
    actor: UnifiedActorContext,
    query: ListAssignmentsQuery,
  ): Promise<{ items: CodingAssignmentListItemDTO[]; total: number }> {
    const collegeId = requireCollegeId(actor);
    const enrollment = await codingLabRepository.getUserEnrollment(actor.firebaseUid);

    if (isStudentRole(actor.roles)) {
      const allowedClassSubjectIds = enrollment?.classId
        ? await codingLabRepository.getStudentClassSubjectIds(enrollment.classId)
        : [];
      const { items, total } = await codingLabRepository.listAssignments({
        collegeId,
        query,
        allowedClassSubjectIds,
        onlyPublished: true,
      });
      const bestMap = await codingLabRepository.getStudentBestByAssignmentIds(
        collegeId,
        actor.firebaseUid,
        items.map((i) => i.id),
      );
      return {
        items: items.map((item) => mapListItem(item, bestMap.get(item.id))),
        total,
      };
    }

    if (isCollegeAdminOnly(actor.roles)) {
      const { items, total } = await codingLabRepository.listAssignments({
        collegeId,
        query,
        onlyPublished: false,
      });
      return { items: items.map((item) => mapListItem(item)), total };
    }

    if (actor.roles.includes('HOD') && !actor.isSuperAdmin) {
      const deptClassSubjects = enrollment?.departmentId
        ? await codingLabRepository.getDepartmentClassSubjectIds(enrollment.departmentId)
        : [];
      const { items, total } = await codingLabRepository.listAssignments({
        collegeId,
        query,
        allowedClassSubjectIds: deptClassSubjects,
        onlyPublished: false,
        facultyUidFilter: actor.firebaseUid,
      });
      return { items: items.map((item) => mapListItem(item)), total };
    }

    // FACULTY / TRAINER
    const facultyCsIds = await codingLabRepository.getFacultyClassSubjectIds(
      actor.firebaseUid,
      enrollment?.departmentId,
    );
    const { items, total } = await codingLabRepository.listAssignments({
      collegeId,
      query,
      allowedClassSubjectIds: actor.isSuperAdmin ? null : facultyCsIds,
      onlyPublished: false,
      facultyUidFilter: actor.isSuperAdmin ? undefined : actor.firebaseUid,
    });

    return { items: items.map((item) => mapListItem(item)), total };
  }

  async getAssignmentById(
    actor: UnifiedActorContext,
    assignmentId: string,
  ): Promise<CodingAssignmentDetailDTO> {
    const collegeId = requireCollegeId(actor);

    // Staff who own/manage the assignment receive full test cases including hidden rows
    if (isStaffRole(actor.roles)) {
      const full = await codingLabRepository.findAssignmentWithAllTests(collegeId, assignmentId);
      if (!full) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Coding assignment not found');
      }
      const canManage = await this.canManageAssignment(actor, full);
      if (canManage) {
        const hiddenCount = (full.testCases ?? []).filter((t) => t.is_hidden).length;
        return mapDetail(full, hiddenCount, true);
      }
    }

    // Public/Student path: cached 120s and NEVER includes `is_hidden = true` rows!
    const publicDto = await memoryCache.getOrSet(
      probCacheKey(collegeId, assignmentId),
      async () => {
        const result = await codingLabRepository.findAssignmentPublic(collegeId, assignmentId);
        if (!result) return null;
        return mapDetail(result.assignment, result.hiddenTestCount, false);
      },
      PROB_CACHE_TTL_SECONDS,
    );

    if (!publicDto) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Coding assignment not found');
    }

    if (isStudentRole(actor.roles)) {
      await this.assertStudentCanAccessAssignment(actor, {
        id: publicDto.id,
        college_id: publicDto.collegeId,
        class_subject_id: publicDto.classSubjectId,
        faculty_uid: publicDto.facultyUid,
        title: publicDto.title,
        slug: publicDto.slug,
        difficulty: publicDto.difficulty,
        problem_markdown: publicDto.problemMarkdown,
        allowed_languages: publicDto.allowedLanguages,
        starter_code: publicDto.starterCode,
        time_limit_ms: publicDto.timeLimitMs,
        memory_limit_kb: publicDto.memoryLimitKb,
        max_score: publicDto.maxScore,
        due_date: publicDto.dueDate ? new Date(publicDto.dueDate) : null,
        is_published: publicDto.isPublished,
        created_at: new Date(publicDto.createdAt),
        updated_at: new Date(publicDto.updatedAt),
      });
    }

    // Defense-in-depth guarantee: filter hidden rows out even if cache were tampered
    return {
      ...publicDto,
      testCases: publicDto.testCases.filter((tc) => !tc.isHidden),
    };
  }

  async createAssignment(
    actor: UnifiedActorContext,
    input: CreateCodingAssignmentInput,
  ): Promise<CodingAssignmentDetailDTO> {
    const collegeId = requireCollegeId(actor);

    const existingSlug = await codingLabRepository.findAssignmentBySlug(collegeId, input.slug);
    if (existingSlug) {
      throw new AppError(409, ErrorCodes.CONFLICT, 'An assignment with this slug already exists in your college');
    }

    if (input.classSubjectId) {
      const csAccess = await codingLabRepository.getClassSubjectAccess(input.classSubjectId);
      if (!csAccess || csAccess.collegeId !== collegeId) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Class subject not found in your college');
      }
      const isHod = actor.roles.includes('HOD');
      if (!actor.isSuperAdmin && csAccess.facultyUid !== actor.firebaseUid && !isHod) {
        throw new AppError(403, ErrorCodes.FORBIDDEN, 'You are not assigned to this class subject');
      }
      if (!actor.isSuperAdmin && isHod && csAccess.facultyUid !== actor.firebaseUid) {
        const enrollment = await codingLabRepository.getUserEnrollment(actor.firebaseUid);
        if (!enrollment?.departmentId || enrollment.departmentId !== csAccess.departmentId) {
          throw new AppError(403, ErrorCodes.FORBIDDEN, 'Class subject is outside your department');
        }
      }
    }

    const created = await codingLabRepository.createAssignmentAtomic(
      collegeId,
      actor.firebaseUid,
      input,
    );
    const hiddenCount = (created.testCases ?? []).filter((t) => t.is_hidden).length;
    return mapDetail(created, hiddenCount, true);
  }

  async updateAssignment(
    actor: UnifiedActorContext,
    assignmentId: string,
    input: UpdateCodingAssignmentInput,
  ): Promise<CodingAssignmentDetailDTO> {
    const collegeId = requireCollegeId(actor);
    const existing = await codingLabRepository.findAssignmentWithAllTests(collegeId, assignmentId);
    if (!existing) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Coding assignment not found');
    }
    const allowed = await this.canManageAssignment(actor, existing);
    if (!allowed) {
      throw new AppError(403, ErrorCodes.FORBIDDEN, 'You do not have permission to edit this assignment');
    }

    if (input.classSubjectId) {
      const csAccess = await codingLabRepository.getClassSubjectAccess(input.classSubjectId);
      if (!csAccess || csAccess.collegeId !== collegeId) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Class subject not found in your college');
      }
    }

    const updated = await codingLabRepository.updateAssignmentAtomic(collegeId, assignmentId, input);
    if (!updated) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Coding assignment not found');
    }

    // Invalidate public assignment cache immediately
    memoryCache.del(probCacheKey(collegeId, assignmentId));

    const hiddenCount = (updated.testCases ?? []).filter((t) => t.is_hidden).length;
    return mapDetail(updated, hiddenCount, true);
  }

  /**
   * Practice / Custom `stdin` execution.
   * Pool conservation: DB read finishes completely BEFORE invoking external sandbox.
   */
  async runPractice(
    actor: UnifiedActorContext,
    input: CodingRunInput,
    signal?: AbortSignal,
  ): Promise<CodingSubmissionResultDTO> {
    const collegeId = requireCollegeId(actor);

    // 1. Read assignment & public test cases ONLY, then close DB read
    const publicData = await codingLabRepository.findAssignmentPublic(collegeId, input.assignmentId);
    if (!publicData) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Coding assignment not found');
    }
    const { assignment } = publicData;

    if (isStudentRole(actor.roles)) {
      await this.assertStudentCanAccessAssignment(actor, assignment);
    }

    if (!assignment.allowed_languages.includes(input.language)) {
      throw new AppError(
        400,
        ErrorCodes.VALIDATION_ERROR,
        `Language '${input.language}' is not allowed for this assignment`,
      );
    }

    const sandbox = getSandboxProvider();

    // 2A. Custom stdin playground run
    if (input.customStdin !== undefined) {
      const rawResults = await sandbox.executeBatch({
        language: input.language,
        sourceCode: input.sourceCode,
        cases: [{ stdin: input.customStdin }],
        cpuTimeLimitMs: assignment.time_limit_ms,
        memoryLimitKb: assignment.memory_limit_kb,
        signal,
      });

      const first = rawResults[0];
      const status = first ? classifyVerdict(first) : 'SANDBOX_BUSY';
      const stdout = truncateOutput(first?.stdout);
      const stderr = truncateOutput(
        [first?.compileOutput, first?.stderr, first?.message && first?.statusId !== 3 ? first?.message : null]
          .filter(Boolean)
          .join('\n'),
      );
      const execTimeMs = first?.timeSeconds !== null && first?.timeSeconds !== undefined
        ? Math.round(first.timeSeconds * 1000)
        : null;
      const memoryKb = first?.memoryKb ?? null;

      return {
        isPractice: true,
        status,
        passedTests: status === 'ACCEPTED' ? 1 : 0,
        totalTests: 1,
        score: 0,
        maxScore: assignment.max_score,
        execTimeMs,
        memoryKb,
        stdout,
        stderr: stderr || null,
        results: [
          {
            ordinal: 1,
            isHidden: false,
            passed: status === 'ACCEPTED',
            runtimeMs: execTimeMs ?? 0,
            memoryKb: memoryKb ?? undefined,
            stdin: input.customStdin,
            actual: stdout,
          },
        ],
      };
    }

    // 2B. Practice run against public sample test cases only
    const publicCases = (assignment.testCases ?? []).filter((tc) => !tc.is_hidden);
    if (publicCases.length === 0) {
      throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'No public sample test cases available; supply customStdin');
    }

    const rawResults = await sandbox.executeBatch({
      language: input.language,
      sourceCode: input.sourceCode,
      cases: publicCases.map((tc) => ({
        stdin: tc.stdin,
        expectedStdout: tc.expected_stdout,
      })),
      cpuTimeLimitMs: assignment.time_limit_ms,
      memoryLimitKb: assignment.memory_limit_kb,
      signal,
    });

    const evaluated = evaluateTestResults({
      testCases: publicCases.map((tc) => ({
        ordinal: tc.ordinal,
        stdin: tc.stdin,
        expectedStdout: tc.expected_stdout,
        isHidden: false,
        points: tc.points,
        explanation: tc.explanation,
      })),
      rawResults,
      maxScore: assignment.max_score,
      revealHiddenDetails: false,
    });

    return {
      isPractice: true,
      ...evaluated,
    };
  }

  /**
   * Graded test-suite submission.
   * Pool conservation:
   *  1. Fetch assignment + ALL test cases -> DB read finishes
   *  2. Invoke external Judge0 HTTP batch (no open DB transaction!)
   *  3. Persist single INSERT into `coding_submissions`
   *  4. Return strictly redacted results (hidden I/O stripped!)
   */
  async submitSolution(
    actor: UnifiedActorContext,
    assignmentId: string,
    input: CodingSubmitInput,
    signal?: AbortSignal,
  ): Promise<CodingSubmissionResultDTO> {
    const collegeId = requireCollegeId(actor);

    // 1. Fetch assignment + all test cases (NO transaction held open)
    const assignment = await codingLabRepository.findAssignmentWithAllTests(collegeId, assignmentId);
    if (!assignment) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Coding assignment not found');
    }

    if (isStudentRole(actor.roles)) {
      await this.assertStudentCanAccessAssignment(actor, assignment);
    }

    if (!assignment.allowed_languages.includes(input.language)) {
      throw new AppError(
        400,
        ErrorCodes.VALIDATION_ERROR,
        `Language '${input.language}' is not allowed for this assignment`,
      );
    }

    const allTestCases = assignment.testCases ?? [];
    if (allTestCases.length === 0) {
      throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Assignment has no configured test cases');
    }

    // 2. External sandbox execution (zero DB connections held!)
    const sandbox = getSandboxProvider();
    const rawResults = await sandbox.executeBatch({
      language: input.language,
      sourceCode: input.sourceCode,
      cases: allTestCases.map((tc) => ({
        stdin: tc.stdin,
        expectedStdout: tc.expected_stdout,
      })),
      cpuTimeLimitMs: assignment.time_limit_ms,
      memoryLimitKb: assignment.memory_limit_kb,
      signal,
    });

    // 3. Evaluate & strictly redact hidden test cases for students
    const isStudent = isStudentRole(actor.roles);
    const revealHiddenDetails = !isStudent && (await this.canManageAssignment(actor, assignment));

    const evaluated = evaluateTestResults({
      testCases: allTestCases.map((tc) => ({
        ordinal: tc.ordinal,
        stdin: tc.stdin,
        expectedStdout: tc.expected_stdout,
        isHidden: tc.is_hidden,
        points: tc.points,
        explanation: tc.explanation,
      })),
      rawResults,
      maxScore: assignment.max_score,
      revealHiddenDetails,
    });

    // 4. Single INSERT to persist graded submission
    const saved = await codingLabRepository.createSubmission({
      collegeId,
      assignmentId,
      studentUid: actor.firebaseUid,
      language: input.language,
      sourceCode: input.sourceCode,
      isPractice: false,
      status: evaluated.status,
      passedTests: evaluated.passedTests,
      totalTests: evaluated.totalTests,
      score: evaluated.score,
      execTimeMs: evaluated.execTimeMs,
      memoryKb: evaluated.memoryKb,
      stdout: evaluated.stdout,
      stderr: evaluated.stderr,
    });

    // Invalidate cached analytics
    memoryCache.del(statsCacheKey(collegeId, assignmentId));

    return {
      submissionId: saved.id,
      isPractice: false,
      status: evaluated.status,
      passedTests: evaluated.passedTests,
      totalTests: evaluated.totalTests,
      score: evaluated.score,
      maxScore: evaluated.maxScore,
      execTimeMs: evaluated.execTimeMs,
      memoryKb: evaluated.memoryKb,
      stderr: evaluated.stderr,
      results: evaluated.results,
    };
  }

  async listSubmissions(
    actor: UnifiedActorContext,
    assignmentId: string,
    query: ListSubmissionsQuery,
  ): Promise<{ items: CodingSubmissionListItemDTO[]; total: number }> {
    const collegeId = requireCollegeId(actor);
    const assignment = await codingLabRepository.findAssignmentWithAllTests(collegeId, assignmentId);
    if (!assignment) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Coding assignment not found');
    }

    const canManage = isStaffRole(actor.roles) && (await this.canManageAssignment(actor, assignment));
    const studentUidFilter = canManage ? undefined : actor.firebaseUid;

    if (!canManage && isStudentRole(actor.roles)) {
      await this.assertStudentCanAccessAssignment(actor, assignment);
    }

    const { items, total } = await codingLabRepository.listSubmissions({
      collegeId,
      assignmentId,
      query,
      studentUidFilter,
    });

    return {
      items: items.map(mapSubmissionListItem),
      total,
    };
  }

  async getSubmissionById(
    actor: UnifiedActorContext,
    submissionId: string,
  ): Promise<CodingSubmissionDetailDTO> {
    const collegeId = requireCollegeId(actor);
    const submission = await codingLabRepository.findSubmissionById(collegeId, submissionId);
    if (!submission) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Submission not found');
    }

    if (submission.student_uid !== actor.firebaseUid) {
      const assignment = await codingLabRepository.findAssignmentWithAllTests(
        collegeId,
        submission.assignment_id,
      );
      if (!assignment || !(await this.canManageAssignment(actor, assignment))) {
        throw new AppError(403, ErrorCodes.FORBIDDEN, 'You cannot view another student submission');
      }
    }

    return {
      ...mapSubmissionListItem(submission),
      sourceCode: submission.source_code ?? '',
      customStdin: submission.custom_stdin ?? null,
      stdout: submission.stdout ?? null,
      stderr: submission.stderr ?? null,
      aiDebugHint: submission.ai_debug_hint ?? null,
    };
  }

  async requestAiDebug(
    actor: UnifiedActorContext,
    input: CodingAiDebugInput,
    signal?: AbortSignal,
  ): Promise<CodingCoachResponse> {
    const collegeId = requireCollegeId(actor);
    const publicData = await codingLabRepository.findAssignmentPublic(collegeId, input.assignmentId);
    if (!publicData) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Coding assignment not found');
    }
    const { assignment } = publicData;

    if (isStudentRole(actor.roles)) {
      await this.assertStudentCanAccessAssignment(actor, assignment);
    }

    const coachResponse = await codingCoachService.generateHint({
      tenantId: collegeId,
      userId: actor.firebaseUid,
      assignmentId: assignment.id,
      title: assignment.title,
      problemMarkdown: assignment.problem_markdown,
      language: input.language,
      sourceCode: input.sourceCode,
      mode: input.mode,
      stderr: input.stderr,
      failedHiddenCount: input.failedHiddenCount,
      failedPublicSummary: input.failedPublicSummary,
      signal,
    });

    if (input.submissionId) {
      const existing = await codingLabRepository.findSubmissionById(collegeId, input.submissionId);
      if (existing && existing.student_uid === actor.firebaseUid) {
        await codingLabRepository.saveAiDebugHint(collegeId, input.submissionId, coachResponse.hint);
      }
    }

    return coachResponse;
  }

  async getAssignmentAnalytics(
    actor: UnifiedActorContext,
    assignmentId: string,
  ): Promise<CodingAssignmentAnalyticsDTO> {
    const collegeId = requireCollegeId(actor);
    const assignment = await codingLabRepository.findAssignmentWithAllTests(collegeId, assignmentId);
    if (!assignment) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Coding assignment not found');
    }

    const isCollegeAdminSameCollege =
      actor.roles.includes('COLLEGE_ADMIN') && assignment.college_id === actor.collegeId;
    const allowed = isCollegeAdminSameCollege || (await this.canManageAssignment(actor, assignment));
    if (!allowed) {
      throw new AppError(403, ErrorCodes.FORBIDDEN, 'You do not have permission to view analytics for this assignment');
    }

    return memoryCache.getOrSet(
      statsCacheKey(collegeId, assignmentId),
      async () => {
        const rows = await codingLabRepository.getGradedSubmissionsForAnalytics(collegeId, assignmentId);
        const languageBreakdown: Record<CodingLanguage, number> = {
          python: 0,
          c: 0,
          cpp: 0,
          java: 0,
        };
        const statusBreakdown: Record<string, number> = {};
        const byStudent = new Map<
          string,
          {
            attempts: number;
            bestScore: number;
            bestStatus: CodingVerdict;
            langCounts: Record<CodingLanguage, number>;
            lastSubmittedAt: Date;
          }
        >();

        let scoreSum = 0;
        let runtimeSum = 0;
        let runtimeCount = 0;
        let memorySum = 0;
        let memoryCount = 0;

        for (const r of rows) {
          languageBreakdown[r.language] = (languageBreakdown[r.language] ?? 0) + 1;
          statusBreakdown[r.status] = (statusBreakdown[r.status] ?? 0) + 1;
          scoreSum += r.score;
          if (r.exec_time_ms !== null) {
            runtimeSum += r.exec_time_ms;
            runtimeCount++;
          }
          if (r.memory_kb !== null) {
            memorySum += r.memory_kb;
            memoryCount++;
          }

          const createdAt = new Date(r.created_at);
          const entry = byStudent.get(r.student_uid) ?? {
            attempts: 0,
            bestScore: 0,
            bestStatus: r.status,
            langCounts: { python: 0, c: 0, cpp: 0, java: 0 },
            lastSubmittedAt: createdAt,
          };
          entry.attempts++;
          entry.langCounts[r.language] = (entry.langCounts[r.language] ?? 0) + 1;
          if (r.score > entry.bestScore || (r.status === 'ACCEPTED' && entry.bestStatus !== 'ACCEPTED')) {
            entry.bestScore = r.score;
            entry.bestStatus = r.status;
          }
          if (createdAt > entry.lastSubmittedAt) {
            entry.lastSubmittedAt = createdAt;
          }
          byStudent.set(r.student_uid, entry);
        }

        const studentSummary = Array.from(byStudent.entries()).map(([studentUid, info]) => {
          const primaryLanguage = (Object.entries(info.langCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ||
            'python') as CodingLanguage;
          return {
            studentUid,
            attempts: info.attempts,
            bestScore: Math.round(info.bestScore * 100) / 100,
            bestStatus: info.bestStatus,
            primaryLanguage,
            lastSubmittedAt: info.lastSubmittedAt.toISOString(),
          };
        });

        const uniqueStudentsAttempted = byStudent.size;
        const uniqueStudentsAccepted = studentSummary.filter((s) => s.bestStatus === 'ACCEPTED').length;
        const completionRate =
          uniqueStudentsAttempted > 0
            ? Math.round((uniqueStudentsAccepted / uniqueStudentsAttempted) * 10000) / 100
            : 0;

        return {
          assignmentId,
          totalSubmissions: rows.length,
          uniqueStudentsAttempted,
          uniqueStudentsAccepted,
          completionRate,
          averageScore: rows.length > 0 ? Math.round((scoreSum / rows.length) * 100) / 100 : 0,
          averageRuntimeMs: runtimeCount > 0 ? Math.round(runtimeSum / runtimeCount) : 0,
          averageMemoryKb: memoryCount > 0 ? Math.round(memorySum / memoryCount) : 0,
          languageBreakdown,
          statusBreakdown,
          studentSummary,
        };
      },
      STATS_CACHE_TTL_SECONDS,
    );
  }
}

export const codingLabService = new CodingLabService();
