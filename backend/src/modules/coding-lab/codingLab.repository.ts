import prisma from '../../config/database';
import type {
  CodingDifficulty,
  CodingLanguage,
  CodingVerdict,
  CreateCodingAssignmentInput,
  ListAssignmentsQuery,
  ListSubmissionsQuery,
  UpdateCodingAssignmentInput,
} from './codingLab.validation';

export interface CodingAssignmentRow {
  id: string;
  college_id: string;
  class_subject_id: string | null;
  faculty_uid: string;
  title: string;
  slug: string;
  difficulty: CodingDifficulty;
  problem_markdown: string;
  allowed_languages: CodingLanguage[];
  starter_code: Partial<Record<CodingLanguage, string>>;
  time_limit_ms: number;
  memory_limit_kb: number;
  max_score: number;
  due_date: Date | null;
  is_published: boolean;
  created_at: Date;
  updated_at: Date;
  testCases?: CodingTestCaseRow[];
  _count?: { testCases?: number };
}

export interface CodingTestCaseRow {
  id: string;
  assignment_id: string;
  ordinal: number;
  stdin: string;
  expected_stdout: string;
  is_hidden: boolean;
  points: number;
  explanation: string | null;
}

export interface CodingSubmissionRow {
  id: string;
  college_id: string;
  assignment_id: string;
  student_uid: string;
  language: CodingLanguage;
  source_code?: string;
  custom_stdin?: string | null;
  is_practice: boolean;
  status: CodingVerdict;
  passed_tests: number;
  total_tests: number;
  score: number;
  exec_time_ms: number | null;
  memory_kb: number | null;
  stdout?: string | null;
  stderr?: string | null;
  ai_debug_hint?: string | null;
  created_at: Date;
}

export interface UserEnrollmentInfo {
  uid: string;
  collegeId: string | null;
  classId: string | null;
  departmentId: string | null;
  role: string | null;
}

export interface ClassSubjectAccessInfo {
  id: string;
  classId: string;
  facultyUid: string | null;
  departmentId: string | null;
  collegeId: string | null;
}

/**
 * Typed accessor for Coding Lab models pending Migration #06 compilation into schema.prisma.
 */
function db(): any {
  return prisma as any;
}

export class CodingLabRepository {
  async getUserEnrollment(uid: string): Promise<UserEnrollmentInfo | null> {
    const user = await prisma.authedUser.findUnique({
      where: { uid },
      select: {
        uid: true,
        college_id: true,
        class_id: true,
        department_id: true,
        role: true,
      },
    });
    if (!user) return null;
    return {
      uid: user.uid,
      collegeId: user.college_id,
      classId: user.class_id,
      departmentId: user.department_id,
      role: user.role,
    };
  }

  async getClassSubjectAccess(classSubjectId: string): Promise<ClassSubjectAccessInfo | null> {
    const cs = await prisma.classSubject.findUnique({
      where: { id: classSubjectId },
      select: {
        id: true,
        class_id: true,
        faculty_uid: true,
        subject: {
          select: {
            department_id: true,
            department: { select: { college_id: true } },
          },
        },
      },
    });
    if (!cs) return null;
    return {
      id: cs.id,
      classId: cs.class_id,
      facultyUid: cs.faculty_uid,
      departmentId: cs.subject?.department_id ?? null,
      collegeId: cs.subject?.department?.college_id ?? null,
    };
  }

  async getStudentClassSubjectIds(classId: string): Promise<string[]> {
    const rows = await prisma.classSubject.findMany({
      where: { class_id: classId },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  async getFacultyClassSubjectIds(facultyUid: string, departmentId?: string | null): Promise<string[]> {
    const rows = await prisma.classSubject.findMany({
      where: departmentId
        ? {
            OR: [
              { faculty_uid: facultyUid },
              { subject: { department_id: departmentId } },
            ],
          }
        : { faculty_uid: facultyUid },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  async getDepartmentClassSubjectIds(departmentId: string): Promise<string[]> {
    const rows = await prisma.classSubject.findMany({
      where: { subject: { department_id: departmentId } },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  async listAssignments(params: {
    collegeId: string;
    query: ListAssignmentsQuery;
    allowedClassSubjectIds?: string[] | null;
    onlyPublished: boolean;
    facultyUidFilter?: string;
  }): Promise<{ items: CodingAssignmentRow[]; total: number }> {
    const where: Record<string, any> = {
      college_id: params.collegeId,
    };

    if (params.onlyPublished) {
      where.is_published = true;
    } else if (params.query.includeUnpublished === false) {
      where.is_published = true;
    }

    if (params.query.difficulty) {
      where.difficulty = params.query.difficulty;
    }

    if (params.query.classSubjectId) {
      where.class_subject_id = params.query.classSubjectId;
    } else if (Array.isArray(params.allowedClassSubjectIds)) {
      const orClauses: Array<Record<string, any>> = [{ class_subject_id: null }];
      if (params.allowedClassSubjectIds.length > 0) {
        orClauses.push({ class_subject_id: { in: params.allowedClassSubjectIds } });
      }
      if (params.facultyUidFilter) {
        orClauses.push({ faculty_uid: params.facultyUidFilter });
      }
      where.OR = orClauses;
    } else if (params.facultyUidFilter) {
      where.faculty_uid = params.facultyUidFilter;
    }

    if (params.query.search) {
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : []),
        {
          OR: [
            { title: { contains: params.query.search, mode: 'insensitive' } },
            { slug: { contains: params.query.search, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const skip = (params.query.page - 1) * params.query.limit;
    const [items, total] = await Promise.all([
      db().codingAssignment.findMany({
        where,
        orderBy: [{ due_date: 'asc' }, { created_at: 'desc' }],
        skip,
        take: params.query.limit,
        include: {
          _count: { select: { testCases: true } },
        },
      }),
      db().codingAssignment.count({ where }),
    ]);

    return { items, total };
  }

  /**
   * Public problem fetch: NEVER queries `is_hidden = true` rows from PostgreSQL.
   */
  async findAssignmentPublic(
    collegeId: string,
    assignmentId: string,
  ): Promise<{ assignment: CodingAssignmentRow; hiddenTestCount: number } | null> {
    const assignment = await db().codingAssignment.findFirst({
      where: {
        id: assignmentId,
        college_id: collegeId,
      },
      include: {
        testCases: {
          where: { is_hidden: false },
          orderBy: { ordinal: 'asc' },
          select: {
            id: true,
            assignment_id: true,
            ordinal: true,
            stdin: true,
            expected_stdout: true,
            is_hidden: true,
            points: true,
            explanation: true,
          },
        },
      },
    });

    if (!assignment) return null;

    const hiddenTestCount: number = await db().codingTestCase.count({
      where: {
        assignment_id: assignmentId,
        is_hidden: true,
      },
    });

    return { assignment, hiddenTestCount };
  }

  /**
   * Full assignment fetch including hidden test cases.
   * ONLY for server-side grading execution or verified author/faculty/HOD within same college.
   */
  async findAssignmentWithAllTests(
    collegeId: string,
    assignmentId: string,
  ): Promise<CodingAssignmentRow | null> {
    return db().codingAssignment.findFirst({
      where: {
        id: assignmentId,
        college_id: collegeId,
      },
      include: {
        testCases: {
          orderBy: { ordinal: 'asc' },
        },
      },
    });
  }

  async findAssignmentBySlug(collegeId: string, slug: string): Promise<{ id: string } | null> {
    return db().codingAssignment.findFirst({
      where: {
        college_id: collegeId,
        slug,
      },
      select: { id: true },
    });
  }

  async createAssignmentAtomic(
    collegeId: string,
    facultyUid: string,
    input: CreateCodingAssignmentInput,
  ): Promise<CodingAssignmentRow> {
    return prisma.$transaction(async (tx: any) => {
      const created = await tx.codingAssignment.create({
        data: {
          college_id: collegeId,
          class_subject_id: input.classSubjectId ?? null,
          faculty_uid: facultyUid,
          title: input.title,
          slug: input.slug,
          difficulty: input.difficulty,
          problem_markdown: input.problemMarkdown,
          allowed_languages: input.allowedLanguages,
          starter_code: input.starterCode,
          time_limit_ms: input.timeLimitMs,
          memory_limit_kb: input.memoryLimitKb,
          max_score: input.maxScore,
          due_date: input.dueDate ? new Date(input.dueDate) : null,
          is_published: input.isPublished,
          testCases: {
            create: input.testCases.map((tc) => ({
              ordinal: tc.ordinal,
              stdin: tc.stdin,
              expected_stdout: tc.expectedStdout,
              is_hidden: tc.isHidden,
              points: tc.points,
              explanation: tc.explanation ?? null,
            })),
          },
        },
        include: {
          testCases: {
            orderBy: { ordinal: 'asc' },
          },
        },
      });
      return created;
    });
  }

  async updateAssignmentAtomic(
    collegeId: string,
    assignmentId: string,
    input: UpdateCodingAssignmentInput,
  ): Promise<CodingAssignmentRow | null> {
    return prisma.$transaction(async (tx: any) => {
      const existing = await tx.codingAssignment.findFirst({
        where: { id: assignmentId, college_id: collegeId },
        select: { id: true },
      });
      if (!existing) return null;

      const data: Record<string, any> = {};
      if (input.classSubjectId !== undefined) data.class_subject_id = input.classSubjectId;
      if (input.title !== undefined) data.title = input.title;
      if (input.difficulty !== undefined) data.difficulty = input.difficulty;
      if (input.problemMarkdown !== undefined) data.problem_markdown = input.problemMarkdown;
      if (input.allowedLanguages !== undefined) data.allowed_languages = input.allowedLanguages;
      if (input.starterCode !== undefined) data.starter_code = input.starterCode;
      if (input.timeLimitMs !== undefined) data.time_limit_ms = input.timeLimitMs;
      if (input.memoryLimitKb !== undefined) data.memory_limit_kb = input.memoryLimitKb;
      if (input.maxScore !== undefined) data.max_score = input.maxScore;
      if (input.dueDate !== undefined) data.due_date = input.dueDate ? new Date(input.dueDate) : null;
      if (input.isPublished !== undefined) data.is_published = input.isPublished;

      if (input.testCases) {
        await tx.codingTestCase.deleteMany({
          where: { assignment_id: assignmentId },
        });
        await tx.codingTestCase.createMany({
          data: input.testCases.map((tc) => ({
            assignment_id: assignmentId,
            ordinal: tc.ordinal,
            stdin: tc.stdin,
            expected_stdout: tc.expectedStdout,
            is_hidden: tc.isHidden,
            points: tc.points,
            explanation: tc.explanation ?? null,
          })),
        });
      }

      return tx.codingAssignment.update({
        where: { id: assignmentId },
        data,
        include: {
          testCases: {
            orderBy: { ordinal: 'asc' },
          },
        },
      });
    });
  }

  async createSubmission(data: {
    collegeId: string;
    assignmentId: string;
    studentUid: string;
    language: CodingLanguage;
    sourceCode: string;
    customStdin?: string | null;
    isPractice: boolean;
    status: CodingVerdict;
    passedTests: number;
    totalTests: number;
    score: number;
    execTimeMs: number | null;
    memoryKb: number | null;
    stdout?: string | null;
    stderr?: string | null;
  }): Promise<CodingSubmissionRow> {
    return db().codingSubmission.create({
      data: {
        college_id: data.collegeId,
        assignment_id: data.assignmentId,
        student_uid: data.studentUid,
        language: data.language,
        source_code: data.sourceCode,
        custom_stdin: data.customStdin ?? null,
        is_practice: data.isPractice,
        status: data.status,
        passed_tests: data.passedTests,
        total_tests: data.totalTests,
        score: data.score,
        exec_time_ms: data.execTimeMs,
        memory_kb: data.memoryKb,
        stdout: data.stdout ?? null,
        stderr: data.stderr ?? null,
      },
    });
  }

  /**
   * History list omits heavy `source_code`, `stdout`, and `stderr` columns (Section 17).
   */
  async listSubmissions(params: {
    collegeId: string;
    assignmentId: string;
    query: ListSubmissionsQuery;
    studentUidFilter?: string;
  }): Promise<{ items: CodingSubmissionRow[]; total: number }> {
    const where: Record<string, any> = {
      college_id: params.collegeId,
      assignment_id: params.assignmentId,
    };

    if (!params.query.includePractice) {
      where.is_practice = false;
    }
    if (params.studentUidFilter) {
      where.student_uid = params.studentUidFilter;
    }
    if (params.query.language) {
      where.language = params.query.language;
    }
    if (params.query.status) {
      where.status = params.query.status;
    }

    const skip = (params.query.page - 1) * params.query.limit;
    const [items, total] = await Promise.all([
      db().codingSubmission.findMany({
        where,
        orderBy: { created_at: 'desc' },
        skip,
        take: params.query.limit,
        select: {
          id: true,
          college_id: true,
          assignment_id: true,
          student_uid: true,
          language: true,
          is_practice: true,
          status: true,
          passed_tests: true,
          total_tests: true,
          score: true,
          exec_time_ms: true,
          memory_kb: true,
          created_at: true,
        },
      }),
      db().codingSubmission.count({ where }),
    ]);

    return { items, total };
  }

  async findSubmissionById(
    collegeId: string,
    submissionId: string,
  ): Promise<CodingSubmissionRow | null> {
    return db().codingSubmission.findFirst({
      where: {
        id: submissionId,
        college_id: collegeId,
      },
    });
  }

  async saveAiDebugHint(
    collegeId: string,
    submissionId: string,
    hint: string,
  ): Promise<void> {
    await db().codingSubmission.updateMany({
      where: {
        id: submissionId,
        college_id: collegeId,
      },
      data: {
        ai_debug_hint: hint,
      },
    });
  }

  async getStudentBestByAssignmentIds(
    collegeId: string,
    studentUid: string,
    assignmentIds: string[],
  ): Promise<Map<string, { score: number; status: CodingVerdict }>> {
    const result = new Map<string, { score: number; status: CodingVerdict }>();
    if (assignmentIds.length === 0) return result;

    const rows: CodingSubmissionRow[] = await db().codingSubmission.findMany({
      where: {
        college_id: collegeId,
        student_uid: studentUid,
        assignment_id: { in: assignmentIds },
        is_practice: false,
      },
      select: {
        assignment_id: true,
        score: true,
        status: true,
      },
    });

    for (const row of rows) {
      const existing = result.get(row.assignment_id);
      if (
        !existing ||
        row.score > existing.score ||
        (row.status === 'ACCEPTED' && existing.status !== 'ACCEPTED')
      ) {
        result.set(row.assignment_id, { score: row.score, status: row.status });
      }
    }

    return result;
  }

  async getGradedSubmissionsForAnalytics(
    collegeId: string,
    assignmentId: string,
  ): Promise<CodingSubmissionRow[]> {
    return db().codingSubmission.findMany({
      where: {
        college_id: collegeId,
        assignment_id: assignmentId,
        is_practice: false,
      },
      orderBy: { created_at: 'desc' },
      select: {
        id: true,
        college_id: true,
        assignment_id: true,
        student_uid: true,
        language: true,
        is_practice: true,
        status: true,
        passed_tests: true,
        total_tests: true,
        score: true,
        exec_time_ms: true,
        memory_kb: true,
        created_at: true,
      },
    });
  }
}

export const codingLabRepository = new CodingLabRepository();
