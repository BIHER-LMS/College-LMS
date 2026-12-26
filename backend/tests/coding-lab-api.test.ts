import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { errorHandler } from '../src/middleware/error.middleware';
import { firebaseAuth } from '../src/config/firebase';
import prisma from '../src/config/database';
import codingLabRoutes from '../src/modules/coding-lab/codingLab.routes';
import { setSandboxProviderForTests } from '../src/modules/coding-lab/sandbox';
import { AppError } from '../src/utils/errors';
import { memoryCache } from '../src/lib/cache';
import { aiGatewayService } from '../src/shared/ai/aiGateway.service';

// Attach Coding Lab mock delegates onto the mocked Prisma client from tests/setup.ts
const codingDb = prisma as any;
const codingAssignmentMock = {
  findMany: vi.fn(),
  findFirst: vi.fn(),
  count: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
};
const codingTestCaseMock = {
  count: vi.fn(),
  deleteMany: vi.fn(),
  createMany: vi.fn(),
};
const codingSubmissionMock = {
  create: vi.fn(),
  findMany: vi.fn(),
  findFirst: vi.fn(),
  count: vi.fn(),
  updateMany: vi.fn(),
};

const ASSIGN_ID = '11111111-1111-4111-8111-111111111111';
const SUB_ID = '22222222-2222-4222-8222-222222222222';
const CS_ID = '33333333-3333-4333-8333-333333333333';
const CLASS_ID = '44444444-4444-4444-8444-444444444444';

function buildTestApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/coding-lab', codingLabRoutes);
  app.use(errorHandler);
  return app;
}

function mockAuthUser(opts: {
  uid: string;
  role: string;
  collegeId: string;
  classId?: string | null;
  departmentId?: string | null;
}) {
  vi.mocked(firebaseAuth.verifyIdToken).mockResolvedValue({
    uid: opts.uid,
    email: `${opts.uid}@aura.edu`,
  } as any);

  vi.mocked(prisma.user.findUnique).mockResolvedValue({
    id: `db-${opts.uid}`,
    firebaseUid: opts.uid,
    email: `${opts.uid}@aura.edu`,
    phone: null,
    collegeId: opts.collegeId,
    status: 'ACTIVE',
    userRoles: [
      {
        role: {
          id: `role-${opts.role}`,
          name: opts.role,
          permissions: [],
        },
      },
    ],
  } as any);

  vi.mocked(prisma.authedUser.findUnique).mockResolvedValue({
    uid: opts.uid,
    college_id: opts.collegeId,
    class_id: opts.classId ?? CLASS_ID,
    department_id: opts.departmentId ?? 'dept-1',
    role: opts.role,
  } as any);
}

const sampleAssignment = {
  id: ASSIGN_ID,
  college_id: 'college-A',
  class_subject_id: CS_ID,
  faculty_uid: 'fac-1',
  title: 'Array Sum',
  slug: 'array-sum',
  difficulty: 'EASY',
  problem_markdown: 'Read `n` then `n` integers and print their sum.',
  allowed_languages: ['python', 'c', 'cpp', 'java'],
  starter_code: { python: 'print(0)' },
  time_limit_ms: 2000,
  memory_limit_kb: 262144,
  max_score: 100,
  due_date: null,
  is_published: true,
  created_at: new Date('2026-12-01T00:00:00Z'),
  updated_at: new Date('2026-12-01T00:00:00Z'),
  testCases: [
    {
      id: 'tc-pub-1',
      assignment_id: ASSIGN_ID,
      ordinal: 1,
      stdin: '3\n1 2 3',
      expected_stdout: '6',
      is_hidden: false,
      points: 40,
      explanation: '1 + 2 + 3 = 6',
    },
    {
      id: 'tc-hid-2',
      assignment_id: ASSIGN_ID,
      ordinal: 2,
      stdin: 'CONFIDENTIAL_HIDDEN_STDIN_999',
      expected_stdout: 'CONFIDENTIAL_HIDDEN_EXPECTED_999',
      is_hidden: true,
      points: 60,
      explanation: 'Hidden edge case',
    },
  ],
};

describe('Coding Lab API Security & Functional Suite', () => {
  const app = buildTestApp();

  beforeEach(() => {
    vi.clearAllMocks();
    memoryCache.clear();
    setSandboxProviderForTests(null);
    codingDb.codingAssignment = codingAssignmentMock;
    codingDb.codingTestCase = codingTestCaseMock;
    codingDb.codingSubmission = codingSubmissionMock;

    vi.mocked(prisma.classSubject.findUnique).mockResolvedValue({
      id: CS_ID,
      class_id: CLASS_ID,
      faculty_uid: 'fac-1',
      subject: {
        department_id: 'dept-1',
        department: { college_id: 'college-A' },
      },
    } as any);
  });

  afterEach(() => {
    setSandboxProviderForTests(null);
    memoryCache.clear();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/coding-lab/assignments');
    expect(res.status).toBe(401);
  });

  it('forbids students from creating assignments or reading analytics', async () => {
    mockAuthUser({ uid: 'stu-1', role: 'STUDENT', collegeId: 'college-A' });

    const createRes = await request(app)
      .post('/api/coding-lab/assignments')
      .set('Authorization', 'Bearer tok')
      .send({
        title: 'Hack',
        slug: 'hack',
        problemMarkdown: 'Attempted unauthorized assignment create.',
        testCases: [{ ordinal: 1, stdin: '', expectedStdout: '' }],
      });
    expect(createRes.status).toBe(403);

    const analyticsRes = await request(app)
      .get(`/api/coding-lab/assignments/${ASSIGN_ID}/analytics`)
      .set('Authorization', 'Bearer tok');
    expect(analyticsRes.status).toBe(403);
  });

  it('never leaks hidden test cases to students on GET /assignments/:id', async () => {
    mockAuthUser({ uid: 'stu-1', role: 'STUDENT', collegeId: 'college-A' });
    codingAssignmentMock.findFirst.mockResolvedValue({
      ...sampleAssignment,
      testCases: [sampleAssignment.testCases[0]],
    });
    codingTestCaseMock.count.mockResolvedValue(1);

    const res = await request(app)
      .get(`/api/coding-lab/assignments/${ASSIGN_ID}`)
      .set('Authorization', 'Bearer tok');

    expect(res.status).toBe(200);
    expect(res.body.data.hiddenTestCount).toBe(1);
    expect(res.body.data.testCases).toHaveLength(1);
    expect(JSON.stringify(res.body)).not.toContain('CONFIDENTIAL_HIDDEN');

    // Verify Prisma query explicitly filtered is_hidden: false
    const callArg = codingAssignmentMock.findFirst.mock.calls[0][0];
    expect(callArg.include.testCases.where).toEqual({ is_hidden: false });
    expect(callArg.where.college_id).toBe('college-A');
  });

  it('returns hidden test cases to owning faculty on GET /assignments/:id', async () => {
    mockAuthUser({ uid: 'fac-1', role: 'FACULTY', collegeId: 'college-A' });
    codingAssignmentMock.findFirst.mockResolvedValue(sampleAssignment);

    const res = await request(app)
      .get(`/api/coding-lab/assignments/${ASSIGN_ID}`)
      .set('Authorization', 'Bearer tok');

    expect(res.status).toBe(200);
    expect(res.body.data.testCases).toHaveLength(2);
    expect(res.body.data.hiddenTestCount).toBe(1);
  });

  it('blocks cross-college IDOR on GET /assignments/:id and GET /submissions/:id', async () => {
    mockAuthUser({ uid: 'stu-b', role: 'STUDENT', collegeId: 'college-B' });
    codingAssignmentMock.findFirst.mockResolvedValue(null);
    codingSubmissionMock.findFirst.mockResolvedValue(null);

    const assignRes = await request(app)
      .get(`/api/coding-lab/assignments/${ASSIGN_ID}`)
      .set('Authorization', 'Bearer tok');
    expect(assignRes.status).toBe(404);
    expect(codingAssignmentMock.findFirst.mock.calls[0][0].where.college_id).toBe('college-B');

    const subRes = await request(app)
      .get(`/api/coding-lab/submissions/${SUB_ID}`)
      .set('Authorization', 'Bearer tok');
    expect(subRes.status).toBe(404);
    expect(codingSubmissionMock.findFirst.mock.calls[0][0].where.college_id).toBe('college-B');
  });

  it('enforces 64 KB sourceCode and 32 KB customStdin caps on POST /run', async () => {
    mockAuthUser({ uid: 'stu-1', role: 'STUDENT', collegeId: 'college-A' });

    const bigCode = await request(app)
      .post('/api/coding-lab/run')
      .set('Authorization', 'Bearer tok')
      .send({
        assignmentId: ASSIGN_ID,
        language: 'python',
        sourceCode: 'a'.repeat(70_000),
      });
    expect(bigCode.status).toBe(400);

    const bigStdin = await request(app)
      .post('/api/coding-lab/run')
      .set('Authorization', 'Bearer tok')
      .send({
        assignmentId: ASSIGN_ID,
        language: 'python',
        sourceCode: 'print(1)',
        customStdin: 'b'.repeat(40_000),
      });
    expect(bigStdin.status).toBe(400);
  });

  it('runs graded submit against all tests and strictly redacts hidden I/O for students', async () => {
    mockAuthUser({ uid: 'stu-1', role: 'STUDENT', collegeId: 'college-A' });
    codingAssignmentMock.findFirst.mockResolvedValue(sampleAssignment);
    codingSubmissionMock.create.mockResolvedValue({
      id: SUB_ID,
      college_id: 'college-A',
      assignment_id: ASSIGN_ID,
      student_uid: 'stu-1',
      language: 'python',
      is_practice: false,
      status: 'ACCEPTED',
      passed_tests: 2,
      total_tests: 2,
      score: 100,
      exec_time_ms: 14,
      memory_kb: 9420,
      created_at: new Date(),
    });

    const res = await request(app)
      .post(`/api/coding-lab/assignments/${ASSIGN_ID}/submit`)
      .set('Authorization', 'Bearer tok')
      .send({
        language: 'python',
        sourceCode: '# MOCK_PASS',
      });

    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.body.data.status).toBe('ACCEPTED');
    expect(res.body.data.passedTests).toBe(2);
    expect(res.body.data.totalTests).toBe(2);
    expect(res.body.data.score).toBe(100);
    expect(res.body.data.results[0].stdin).toBe('3\n1 2 3');
    expect(res.body.data.results[1]).toEqual({
      ordinal: 2,
      isHidden: true,
      passed: true,
      runtimeMs: 14,
      memoryKb: 9420,
    });
    expect(JSON.stringify(res.body)).not.toContain('CONFIDENTIAL_HIDDEN');
  });

  it('returns 503 SANDBOX_BUSY with Retry-After header when external sandbox is saturated', async () => {
    mockAuthUser({ uid: 'stu-1', role: 'STUDENT', collegeId: 'college-A' });
    codingAssignmentMock.findFirst.mockResolvedValue({
      ...sampleAssignment,
      testCases: [sampleAssignment.testCases[0]],
    });
    setSandboxProviderForTests({
      name: 'judge0',
      executeBatch: vi.fn().mockRejectedValue(new AppError(503, 'SANDBOX_BUSY', 'Sandbox overloaded')),
    });

    const res = await request(app)
      .post('/api/coding-lab/run')
      .set('Authorization', 'Bearer tok')
      .send({
        assignmentId: ASSIGN_ID,
        language: 'python',
        sourceCode: 'print(6)',
        customStdin: '3\n1 2 3',
      });

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SANDBOX_BUSY');
    expect(res.headers['retry-after']).toBe('5');
  });

  it('serves private no-store AI debug hints without hidden test data', async () => {
    mockAuthUser({ uid: 'stu-1', role: 'STUDENT', collegeId: 'college-A' });
    codingAssignmentMock.findFirst.mockResolvedValue({
      ...sampleAssignment,
      testCases: [sampleAssignment.testCases[0]],
    });
    codingTestCaseMock.count.mockResolvedValue(1);
    const aiSpy = vi.spyOn(aiGatewayService, 'complete').mockResolvedValue({
      content: 'Think about how you parse the second line of input.',
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
      usage: { promptTokens: 40, completionTokens: 15, totalTokens: 55 },
      latencyMs: 90,
    });

    const res = await request(app)
      .post('/api/coding-lab/ai/debug')
      .set('Authorization', 'Bearer tok')
      .send({
        assignmentId: ASSIGN_ID,
        language: 'python',
        sourceCode: 'print(0)',
        mode: 'hint',
        failedHiddenCount: 1,
      });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.body.data.hint).toContain('Think about how you parse');
    const promptSent = aiSpy.mock.calls[0][0].userPrompt;
    expect(promptSent).not.toContain('CONFIDENTIAL_HIDDEN');
  });

  it('computes faculty & college-admin analytics with completion rate and language breakdown', async () => {
    mockAuthUser({ uid: 'admin-1', role: 'COLLEGE_ADMIN', collegeId: 'college-A' });
    codingAssignmentMock.findFirst.mockResolvedValue(sampleAssignment);
    codingSubmissionMock.findMany.mockResolvedValue([
      {
        id: 's1',
        college_id: 'college-A',
        assignment_id: ASSIGN_ID,
        student_uid: 'stu-1',
        language: 'python',
        is_practice: false,
        status: 'ACCEPTED',
        passed_tests: 2,
        total_tests: 2,
        score: 100,
        exec_time_ms: 20,
        memory_kb: 8000,
        created_at: new Date('2026-12-05T10:00:00Z'),
      },
      {
        id: 's2',
        college_id: 'college-A',
        assignment_id: ASSIGN_ID,
        student_uid: 'stu-2',
        language: 'cpp',
        is_practice: false,
        status: 'WRONG_ANSWER',
        passed_tests: 1,
        total_tests: 2,
        score: 40,
        exec_time_ms: 10,
        memory_kb: 4000,
        created_at: new Date('2026-12-05T11:00:00Z'),
      },
    ]);

    const res = await request(app)
      .get(`/api/coding-lab/assignments/${ASSIGN_ID}/analytics`)
      .set('Authorization', 'Bearer tok');

    expect(res.status).toBe(200);
    expect(res.body.data.totalSubmissions).toBe(2);
    expect(res.body.data.uniqueStudentsAttempted).toBe(2);
    expect(res.body.data.uniqueStudentsAccepted).toBe(1);
    expect(res.body.data.completionRate).toBe(50);
    expect(res.body.data.averageScore).toBe(70);
    expect(res.body.data.averageRuntimeMs).toBe(15);
    expect(res.body.data.languageBreakdown.python).toBe(1);
    expect(res.body.data.languageBreakdown.cpp).toBe(1);
  });
});
