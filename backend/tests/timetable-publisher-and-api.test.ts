import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryCache } from '../src/lib/cache';
import { errorHandler } from '../src/middleware/error.middleware';
import timetableOptimizerRoutes from '../src/modules/timetable-optimizer/timetableOptimizer.routes';
import { executeAtomicPublish } from '../src/modules/timetable-optimizer/engine/publisher';
import { mapRunRow } from '../src/modules/timetable-optimizer/timetableOptimizer.repository';

const mockFirebaseAuth = vi.mocked((await import('../src/config/firebase')).firebaseAuth);
const mockPrisma = vi.mocked((await import('../src/config/database')).default) as any;

const DEPT_CSE = '11111111-1111-4111-8111-111111111111';
const DEPT_ECE = '22222222-2222-4222-8222-222222222222';
const ROOM_1 = '33333333-3333-4333-8333-333333333333';
const RUN_1 = '44444444-4444-4444-8444-444444444444';
const SLOT_1 = '55555555-5555-4555-8555-555555555555';
const CLASS_1 = '66666666-6666-4666-8666-666666666666';
const SUB_1 = '77777777-7777-4777-8777-777777777777';
const SUBJ_ID = '88888888-8888-4888-8888-888888888888';

function createTestApp() {
  const testApp = express();
  testApp.use(express.json());
  testApp.use('/api/timetable-optimizer', timetableOptimizerRoutes);
  testApp.use(errorHandler);
  return testApp;
}

function mockAuth(opts: {
  uid: string;
  role: 'STUDENT' | 'FACULTY' | 'HOD' | 'COLLEGE_ADMIN';
  collegeId: string;
  departmentId: string | null;
}) {
  mockFirebaseAuth.verifyIdToken.mockResolvedValue({
    uid: opts.uid,
    email: `${opts.uid}@college.edu`,
    aud: '',
    auth_time: 0,
    exp: 0,
    iat: 0,
    iss: '',
    sub: '',
    firebase: { identities: {}, sign_in_provider: '' },
  } as any);

  mockPrisma.user.findUnique.mockResolvedValue({
    id: `${opts.uid}-id`,
    firebaseUid: opts.uid,
    email: `${opts.uid}@college.edu`,
    phone: null,
    collegeId: opts.collegeId,
    status: 'ACTIVE',
    createdAt: new Date(),
    updatedAt: new Date(),
    userRoles: [
      {
        id: 'ur-1',
        userId: `${opts.uid}-id`,
        roleId: `role-${opts.role}`,
        assignedAt: new Date(),
        assignedBy: null,
        role: {
          id: `role-${opts.role}`,
          name: opts.role,
          displayName: opts.role,
          description: null,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          permissions: [],
        },
      },
    ],
  });

  mockPrisma.authedUser.findUnique.mockResolvedValue({
    uid: opts.uid,
    email: `${opts.uid}@college.edu`,
    display_name: opts.uid.toUpperCase(),
    role: opts.role,
    college_id: opts.collegeId,
    department_id: opts.departmentId,
    approval_status: 'ACTIVE',
  });
}

describe('Timetable Optimizer — Atomic Publisher & Cache Invalidation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    memoryCache.clear();
  });

  afterEach(() => {
    memoryCache.clear();
    delete process.env.ENABLE_TEST_CACHE;
  });

  it('publishes atomically, updates live tables, audits, and purges all 4 cache key families', async () => {
    process.env.ENABLE_TEST_CACHE = 'true';
    memoryCache.set(`class_timetable:${CLASS_1}`, [{ old: true }], 60);
    memoryCache.set(`faculty_class_timetable:${CLASS_1}`, [{ old: true }], 60);
    memoryCache.set('faculty_timetable:fac-1', [{ old: true }], 60);
    memoryCache.set('today_reminders:fac-1:2026-12-21', [{ old: true }], 60);
    memoryCache.set('unrelated_key:keep', 'preserved', 60);

    const execCalls: string[] = [];
    const tx = {
      $queryRawUnsafe: vi.fn(async (sql: string) => {
        if (sql.includes('FOR UPDATE')) {
          return [
            {
              id: RUN_1,
              college_id: 'col-a',
              department_id: DEPT_CSE,
              academic_year_id: null,
              semester_number: 3,
              version_number: 2,
              status: 'VALIDATED',
              fitness_score: 96.5,
              hard_conflict_count: 0,
              soft_penalty_score: 12,
              conflict_diagnostics: null,
              solver_config: {
                departmentId: DEPT_CSE,
                semesterNumber: 3,
                workingDays: 5,
                periodsPerDay: 7,
                labBlockLength: 3,
                lockedSlots: [],
              },
              created_by_uid: 'hod-1',
              approved_by_uid: null,
              published_at: null,
              created_at: new Date(),
            },
          ];
        }
        if (sql.includes('FROM timetable_version_slots')) {
          return [
            {
              id: SLOT_1,
              run_id: RUN_1,
              class_id: CLASS_1,
              class_name: 'CSE-3A',
              class_subject_id: 'cs-1',
              subject_id: SUBJ_ID,
              subject_name: 'Data Structures',
              subject_code: 'CS301',
              faculty_uid: 'fac-1',
              faculty_name: 'Dr. Arun',
              room_id: ROOM_1,
              room_code: 'CR-101',
              room_type: 'LECTURE',
              day_of_week: 1,
              period_number: 2,
              is_locked: false,
              is_lab_block: false,
            },
          ];
        }
        if (sql.includes("status = 'PUBLISHED'")) {
          return [
            {
              id: RUN_1,
              college_id: 'col-a',
              department_id: DEPT_CSE,
              academic_year_id: null,
              semester_number: 3,
              version_number: 2,
              status: 'PUBLISHED',
              fitness_score: 96.5,
              hard_conflict_count: 0,
              soft_penalty_score: 12,
              conflict_diagnostics: null,
              solver_config: { departmentId: DEPT_CSE, semesterNumber: 3, workingDays: 5, periodsPerDay: 7, labBlockLength: 3, lockedSlots: [] },
              created_by_uid: 'hod-1',
              approved_by_uid: 'hod-1',
              published_at: new Date(),
              created_at: new Date(),
            },
          ];
        }
        execCalls.push(sql);
        return [];
      }),
      $executeRawUnsafe: vi.fn(async (sql: string) => {
        execCalls.push(sql);
        return 1;
      }),
    };

    mockPrisma.$transaction.mockImplementationOnce((fn: any) => fn(tx));
    mockPrisma.auditLog.create.mockResolvedValueOnce({ id: 'audit-1' });

    const res = await executeAtomicPublish({
      runId: RUN_1,
      approvedByUid: 'hod-1',
      actorUserId: 'hod-user-id',
      collegeId: 'col-a',
      departmentId: DEPT_CSE,
      mapRunRow,
    });

    expect(res.run.status).toBe('PUBLISHED');
    expect(res.publishedSlotCount).toBe(1);
    expect(execCalls.some((s) => s.includes("SET status = 'SUPERSEDED'"))).toBe(true);
    expect(execCalls.some((s) => s.includes('DELETE FROM class_timetables'))).toBe(true);
    expect(execCalls.some((s) => s.includes('DELETE FROM faculty_timetables'))).toBe(true);
    expect(execCalls.some((s) => s.includes('INSERT INTO class_timetables'))).toBe(true);
    expect(execCalls.some((s) => s.includes('INSERT INTO faculty_timetables'))).toBe(true);

    // Verify all 4 cross-module cache keys purged while unrelated key survives
    expect(memoryCache.get(`class_timetable:${CLASS_1}`)).toBeNull();
    expect(memoryCache.get(`faculty_class_timetable:${CLASS_1}`)).toBeNull();
    expect(memoryCache.get('faculty_timetable:fac-1')).toBeNull();
    expect(memoryCache.get('today_reminders:fac-1:2026-12-21')).toBeNull();
    expect(memoryCache.get('unrelated_key:keep')).toBe('preserved');
    expect(mockPrisma.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('does NOT purge cache or write audit log when SQL insert fails inside transaction (atomic rollback)', async () => {
    process.env.ENABLE_TEST_CACHE = 'true';
    memoryCache.set(`class_timetable:${CLASS_1}`, [{ live: true }], 60);
    memoryCache.set('faculty_timetable:fac-1', [{ live: true }], 60);

    const tx = {
      $queryRawUnsafe: vi.fn(async (sql: string) => {
        if (sql.includes('FOR UPDATE')) {
          return [{ id: RUN_1, college_id: 'col-a', department_id: DEPT_CSE, semester_number: 3, version_number: 2, status: 'VALIDATED', hard_conflict_count: 0, soft_penalty_score: 0, solver_config: {}, created_by_uid: 'hod-1', created_at: new Date() }];
        }
        if (sql.includes('FROM timetable_version_slots')) {
          return [{ id: SLOT_1, run_id: RUN_1, class_id: CLASS_1, class_subject_id: 'cs-1', subject_id: SUBJ_ID, faculty_uid: 'fac-1', room_id: ROOM_1, day_of_week: 1, period_number: 1, is_locked: false, is_lab_block: false }];
        }
        return [{}];
      }),
      $executeRawUnsafe: vi.fn(async (sql: string) => {
        if (sql.includes('INSERT INTO faculty_timetables')) {
          throw new Error('Simulated DB write failure');
        }
        return 1;
      }),
    };

    mockPrisma.$transaction.mockImplementationOnce((fn: any) => fn(tx));

    await expect(
      executeAtomicPublish({
        runId: RUN_1,
        approvedByUid: 'hod-1',
        collegeId: 'col-a',
        departmentId: DEPT_CSE,
        mapRunRow,
      }),
    ).rejects.toThrow('Simulated DB write failure');

    // Cache must remain untouched because commit did NOT happen
    expect(memoryCache.get(`class_timetable:${CLASS_1}`)).toEqual([{ live: true }]);
    expect(memoryCache.get('faculty_timetable:fac-1')).toEqual([{ live: true }]);
    expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('refuses to publish a run with hard_conflict_count > 0', async () => {
    const tx = {
      $queryRawUnsafe: vi.fn(async () => [
        {
          id: RUN_1,
          college_id: 'col-a',
          department_id: DEPT_CSE,
          semester_number: 3,
          version_number: 2,
          status: 'DRAFT',
          hard_conflict_count: 2,
          soft_penalty_score: 10,
          solver_config: {},
          created_by_uid: 'hod-1',
          created_at: new Date(),
        },
      ]),
    };
    mockPrisma.$transaction.mockImplementationOnce((fn: any) => fn(tx));

    await expect(
      executeAtomicPublish({
        runId: RUN_1,
        approvedByUid: 'hod-1',
        collegeId: 'col-a',
        departmentId: DEPT_CSE,
        mapRunRow,
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('Timetable Optimizer — RBAC, Rooms, Runs & Substitutions API', () => {
  const app = createTestApp();

  beforeEach(() => {
    vi.clearAllMocks();
    memoryCache.clear();
  });

  afterEach(() => {
    memoryCache.clear();
    delete process.env.ENABLE_TEST_CACHE;
  });

  it('blocks STUDENT with 403 across rooms, runs, publish, and substitutions', async () => {
    mockAuth({ uid: 'stu-1', role: 'STUDENT', collegeId: 'col-a', departmentId: DEPT_CSE });

    expect(
      (await request(app).get('/api/timetable-optimizer/rooms').set('Authorization', 'Bearer t')).status,
    ).toBe(403);
    expect(
      (await request(app).post('/api/timetable-optimizer/runs').set('Authorization', 'Bearer t').send({ departmentId: DEPT_CSE, semesterNumber: 3 })).status,
    ).toBe(403);
    expect(
      (await request(app).post(`/api/timetable-optimizer/runs/${RUN_1}/publish`).set('Authorization', 'Bearer t')).status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/timetable-optimizer/substitutions').set('Authorization', 'Bearer t')).status,
    ).toBe(403);
  });

  it('blocks FACULTY from creating runs/rooms/substitutions while permitting viewing own substitutions', async () => {
    mockAuth({ uid: 'fac-1', role: 'FACULTY', collegeId: 'col-a', departmentId: DEPT_CSE });

    expect(
      (await request(app).post('/api/timetable-optimizer/rooms').set('Authorization', 'Bearer t').send({ roomCode: 'R1', building: 'A', roomType: 'LECTURE', capacity: 60 })).status,
    ).toBe(403);
    expect(
      (await request(app).post('/api/timetable-optimizer/runs').set('Authorization', 'Bearer t').send({ departmentId: DEPT_CSE, semesterNumber: 3 })).status,
    ).toBe(403);

    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);
    const listSubs = await request(app)
      .get('/api/timetable-optimizer/substitutions')
      .set('Authorization', 'Bearer t');
    expect(listSubs.status).toBe(200);
    expect(listSubs.body.data).toEqual([]);
  });

  it('supports HOD room creation & blocks cross-department room queries (403)', async () => {
    mockAuth({ uid: 'hod-cse', role: 'HOD', collegeId: 'col-a', departmentId: DEPT_CSE });

    const crossDept = await request(app)
      .get(`/api/timetable-optimizer/rooms?departmentId=${DEPT_ECE}`)
      .set('Authorization', 'Bearer t');
    expect(crossDept.status).toBe(403);

    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
      {
        id: ROOM_1,
        college_id: 'col-a',
        department_id: DEPT_CSE,
        room_code: 'CR-201',
        building: 'Block A',
        room_type: 'LECTURE',
        capacity: 60,
        equipment_tags: ['projector'],
        is_active: true,
        created_at: new Date(),
        updated_at: new Date(),
      },
    ]);

    const createRes = await request(app)
      .post('/api/timetable-optimizer/rooms')
      .set('Authorization', 'Bearer t')
      .send({
        roomCode: 'CR-201',
        building: 'Block A',
        roomType: 'LECTURE',
        capacity: 60,
        equipmentTags: ['projector'],
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.roomCode).toBe('CR-201');
  });

  it('returns 422 INFEASIBLE with diagnostics when pre-flight check finds missing rooms', async () => {
    mockAuth({ uid: 'hod-cse', role: 'HOD', collegeId: 'col-a', departmentId: DEPT_CSE });

    // loadSolverInputs -> classes, classSubjects, rooms, availability
    mockPrisma.$queryRawUnsafe
      .mockResolvedValueOnce([{ id: CLASS_1, name: 'CSE-3A', student_count: 50 }]) // classes
      .mockResolvedValueOnce([]) // rooms (empty!)
      .mockResolvedValueOnce([]) // availability
      .mockResolvedValueOnce([{ next_version: 1 }]); // next version

    mockPrisma.classSubject.findMany.mockResolvedValueOnce([
      {
        id: 'cs-1',
        class_id: CLASS_1,
        subject_id: SUBJ_ID,
        faculty_uid: 'fac-1',
        subject: { id: SUBJ_ID, name: 'DSA', code: 'CS301', credits: 3 },
        faculty: { uid: 'fac-1', display_name: 'Dr. Arun' },
      },
    ]);

    const tx = {
      $queryRawUnsafe: vi.fn(async () => [
        {
          id: RUN_1,
          college_id: 'col-a',
          department_id: DEPT_CSE,
          academic_year_id: null,
          semester_number: 3,
          version_number: 1,
          status: 'INFEASIBLE',
          fitness_score: null,
          hard_conflict_count: 1,
          soft_penalty_score: 0,
          conflict_diagnostics: {
            summary: 'No active classrooms or laboratories are registered in this scope.',
            reasons: [{ code: 'NO_ACTIVE_ROOMS', severity: 'HARD', message: 'No active rooms.' }],
            suggestions: [{ label: 'Add Academic Rooms', description: 'Add rooms.' }],
          },
          solver_config: { departmentId: DEPT_CSE, semesterNumber: 3, workingDays: 5, periodsPerDay: 7, labBlockLength: 3, lockedSlots: [] },
          created_by_uid: 'hod-cse',
          approved_by_uid: null,
          published_at: null,
          created_at: new Date(),
        },
      ]),
    };
    mockPrisma.$transaction.mockImplementationOnce((fn: any) => fn(tx));

    const res = await request(app)
      .post('/api/timetable-optimizer/runs')
      .set('Authorization', 'Bearer t')
      .send({ departmentId: DEPT_CSE, semesterNumber: 3 });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INFEASIBLE');
    expect(res.body.data.status).toBe('INFEASIBLE');
  });

  it('suggests free qualified faculty sorted by lowest load and blocks busy substitution (409)', async () => {
    mockAuth({ uid: 'hod-cse', role: 'HOD', collegeId: 'col-a', departmentId: DEPT_CSE });

    // findClassInCollege
    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
      { id: CLASS_1, name: 'CSE-3A', department_id: DEPT_CSE },
    ]);
    mockPrisma.authedUser.findMany.mockResolvedValueOnce([
      { uid: 'fac-absent', display_name: 'Dr. Arun', email: 'arun@c.edu' },
      { uid: 'fac-busy', display_name: 'Dr. Busy', email: 'busy@c.edu' },
      { uid: 'fac-free-light', display_name: 'Dr. Meena', email: 'meena@c.edu' },
      { uid: 'fac-free-heavy', display_name: 'Dr. Heavy', email: 'heavy@c.edu' },
    ]);
    mockPrisma.$queryRawUnsafe
      .mockResolvedValueOnce([
        // faculty_timetables (2026-12-21 is Monday)
        { faculty_uid: 'fac-busy', day_of_week: 'Monday', period: '3' },
        { faculty_uid: 'fac-free-heavy', day_of_week: 'Tuesday', period: '1' },
        { faculty_uid: 'fac-free-heavy', day_of_week: 'Tuesday', period: '2' },
        { faculty_uid: 'fac-free-heavy', day_of_week: 'Wednesday', period: '1' },
      ])
      .mockResolvedValueOnce([]) // existing substitutions
      .mockResolvedValueOnce([]); // availability
    mockPrisma.classSubject.findMany.mockResolvedValueOnce([{ faculty_uid: 'fac-free-light' }]);

    const suggestRes = await request(app)
      .get(
        `/api/timetable-optimizer/substitutions/suggestions?date=2026-12-21&classId=${CLASS_1}&subjectId=${SUBJ_ID}&periodNumber=3&absentFacultyUid=fac-absent`,
      )
      .set('Authorization', 'Bearer t');

    expect(suggestRes.status).toBe(200);
    expect(suggestRes.body.data).toHaveLength(3);
    expect(suggestRes.body.data[0].facultyUid).toBe('fac-free-light');
    expect(suggestRes.body.data[0].isFreeAtPeriod).toBe(true);
    expect(suggestRes.body.data[2].facultyUid).toBe('fac-busy');
    expect(suggestRes.body.data[2].isFreeAtPeriod).toBe(false);

    // Reject assigning same faculty as absent and substitute (400)
    const sameRes = await request(app)
      .post('/api/timetable-optimizer/substitutions')
      .set('Authorization', 'Bearer t')
      .send({
        classId: CLASS_1,
        subjectId: SUBJ_ID,
        substitutionDate: '2026-12-21',
        periodNumber: 3,
        absentFacultyUid: 'fac-1',
        substituteFacultyUid: 'fac-1',
      });
    expect(sameRes.status).toBe(400);

    // Reject busy substitute (409)
    mockPrisma.$queryRawUnsafe
      .mockResolvedValueOnce([{ id: CLASS_1, name: 'CSE-3A', department_id: DEPT_CSE }])
      .mockResolvedValueOnce([{ hit: 1 }]) // live busy!
      .mockResolvedValueOnce([]);
    const busyRes = await request(app)
      .post('/api/timetable-optimizer/substitutions')
      .set('Authorization', 'Bearer t')
      .send({
        classId: CLASS_1,
        subjectId: SUBJ_ID,
        substitutionDate: '2026-12-21',
        periodNumber: 3,
        absentFacultyUid: 'fac-absent',
        substituteFacultyUid: 'fac-busy',
      });
    expect(busyRes.status).toBe(409);

    // Confirm delete returns 200
    mockPrisma.$queryRawUnsafe
      .mockResolvedValueOnce([
        {
          id: SUB_1,
          college_id: 'col-a',
          department_id: DEPT_CSE,
          class_id: CLASS_1,
          subject_id: SUBJ_ID,
          substitution_date: '2026-12-21',
          period_number: 3,
          absent_faculty_uid: 'fac-absent',
          substitute_faculty_uid: 'fac-free-light',
          status: 'ASSIGNED',
        },
      ])
      .mockResolvedValueOnce([{ id: SUB_1 }]);
    const delRes = await request(app)
      .delete(`/api/timetable-optimizer/substitutions/${SUB_1}`)
      .set('Authorization', 'Bearer t');
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.deleted).toBe(true);
  });
});
