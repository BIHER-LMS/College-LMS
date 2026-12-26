import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryCache } from '../src/lib/cache';
import { errorHandler } from '../src/middleware/error.middleware';
import timetableOptimizerRoutes from '../src/modules/timetable-optimizer/timetableOptimizer.routes';

const mockFirebaseAuth = vi.mocked(
  (await import('../src/config/firebase')).firebaseAuth,
);
const mockPrisma = vi.mocked(
  (await import('../src/config/database')).default,
) as any;

const DEPT_CSE = '11111111-1111-4111-8111-111111111111';
const DEPT_ECE = '22222222-2222-4222-8222-222222222222';

function createTestApp() {
  const testApp = express();
  testApp.use(express.json());
  testApp.use('/api/timetable-optimizer', timetableOptimizerRoutes);
  testApp.use(errorHandler);
  return testApp;
}

function mockAuthenticatedUser(opts: {
  uid: string;
  role: 'STUDENT' | 'FACULTY' | 'HOD' | 'COLLEGE_ADMIN';
  collegeId: string;
  departmentId: string | null;
  email?: string;
}) {
  mockFirebaseAuth.verifyIdToken.mockResolvedValue({
    uid: opts.uid,
    email: opts.email || `${opts.uid}@college.edu`,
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
    email: opts.email || `${opts.uid}@college.edu`,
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

  mockPrisma.authedUser.findUnique.mockImplementation(({ where }: any) => {
    if (where.uid === opts.uid) {
      return Promise.resolve({
        uid: opts.uid,
        email: opts.email || `${opts.uid}@college.edu`,
        display_name: opts.uid.toUpperCase(),
        role: opts.role,
        college_id: opts.collegeId,
        department_id: opts.departmentId,
        approval_status: 'ACTIVE',
      });
    }
    return Promise.resolve(null);
  });
}

describe('Timetable Optimizer — Faculty Availability Management', () => {
  const app = createTestApp();

  beforeEach(() => {
    vi.clearAllMocks();
    memoryCache.clear();
  });

  afterEach(() => {
    memoryCache.clear();
    delete process.env.ENABLE_TEST_CACHE;
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/timetable-optimizer/availability');
    expect(res.status).toBe(401);
  });

  it('blocks STUDENT role with 403 on read and write availability endpoints', async () => {
    mockAuthenticatedUser({
      uid: 'stu-1',
      role: 'STUDENT',
      collegeId: 'col-a',
      departmentId: DEPT_CSE,
    });

    const getRes = await request(app)
      .get('/api/timetable-optimizer/availability')
      .set('Authorization', 'Bearer token');
    expect(getRes.status).toBe(403);

    const putRes = await request(app)
      .put('/api/timetable-optimizer/availability')
      .set('Authorization', 'Bearer token')
      .send({ maxPeriodsPerDay: 4, maxPeriodsPerWeek: 18, maxConsecutive: 2 });
    expect(putRes.status).toBe(403);
  });

  it('allows FACULTY to fetch default own availability and upsert own preferences', async () => {
    mockAuthenticatedUser({
      uid: 'fac-1',
      role: 'FACULTY',
      collegeId: 'col-a',
      departmentId: DEPT_CSE,
    });

    // Initially no row exists -> returns default unconfigured profile for fac-1
    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);

    const listRes = await request(app)
      .get('/api/timetable-optimizer/availability')
      .set('Authorization', 'Bearer token');

    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0]).toMatchObject({
      facultyUid: 'fac-1',
      collegeId: 'col-a',
      departmentId: DEPT_CSE,
      maxPeriodsPerDay: 4,
      maxPeriodsPerWeek: 18,
      isConfigured: false,
    });

    // Upsert own preferences (with duplicate coord deduplication)
    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
      {
        id: 'avail-uuid-1',
        college_id: 'col-a',
        department_id: DEPT_CSE,
        faculty_uid: 'fac-1',
        max_periods_per_day: 3,
        max_periods_per_week: 14,
        max_consecutive: 2,
        unavailable_slots: [{ dayOfWeek: 2, periodNumber: 1 }],
        preferred_slots: [{ dayOfWeek: 1, periodNumber: 3 }],
        updated_at: '2026-12-18T10:00:00.000Z',
      },
    ]);

    const saveRes = await request(app)
      .put('/api/timetable-optimizer/availability')
      .set('Authorization', 'Bearer token')
      .send({
        maxPeriodsPerDay: 3,
        maxPeriodsPerWeek: 14,
        maxConsecutive: 2,
        unavailableSlots: [
          { dayOfWeek: 2, periodNumber: 1 },
          { dayOfWeek: 2, periodNumber: 1 },
        ],
        preferredSlots: [{ dayOfWeek: 1, periodNumber: 3 }],
      });

    expect(saveRes.status).toBe(200);
    expect(saveRes.body.data).toMatchObject({
      facultyUid: 'fac-1',
      maxPeriodsPerDay: 3,
      maxPeriodsPerWeek: 14,
      isConfigured: true,
    });

    // Verify deduplicated unavailableSlots sent to PostgreSQL
    const insertArgs = mockPrisma.$queryRawUnsafe.mock.calls[1];
    expect(insertArgs[7]).toBe(JSON.stringify([{ dayOfWeek: 2, periodNumber: 1 }]));
  });

  it('prevents FACULTY from updating another faculty member preferences (403)', async () => {
    mockAuthenticatedUser({
      uid: 'fac-1',
      role: 'FACULTY',
      collegeId: 'col-a',
      departmentId: DEPT_CSE,
    });

    const res = await request(app)
      .put('/api/timetable-optimizer/availability/fac-2')
      .set('Authorization', 'Bearer token')
      .send({
        maxPeriodsPerDay: 4,
        maxPeriodsPerWeek: 16,
        maxConsecutive: 2,
        unavailableSlots: [],
        preferredSlots: [],
      });

    expect(res.status).toBe(403);
    expect(mockPrisma.$queryRawUnsafe).not.toHaveBeenCalled();
  });

  it('allows HOD to manage own department faculty and blocks cross-department or cross-college edits', async () => {
    mockFirebaseAuth.verifyIdToken.mockResolvedValue({
      uid: 'hod-cse',
      email: 'hod.cse@college.edu',
      aud: '',
      auth_time: 0,
      exp: 0,
      iat: 0,
      iss: '',
      sub: '',
      firebase: { identities: {}, sign_in_provider: '' },
    } as any);

    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'hod-cse-id',
      firebaseUid: 'hod-cse',
      email: 'hod.cse@college.edu',
      phone: null,
      collegeId: 'col-a',
      status: 'ACTIVE',
      createdAt: new Date(),
      updatedAt: new Date(),
      userRoles: [
        {
          id: 'ur-hod',
          userId: 'hod-cse-id',
          roleId: 'role-hod',
          assignedAt: new Date(),
          assignedBy: null,
          role: {
            id: 'role-hod',
            name: 'HOD',
            displayName: 'HOD',
            description: null,
            isActive: true,
            createdAt: new Date(),
            updatedAt: new Date(),
            permissions: [],
          },
        },
      ],
    });

    mockPrisma.authedUser.findUnique.mockImplementation(({ where }: any) => {
      if (where.uid === 'hod-cse') {
        return Promise.resolve({
          uid: 'hod-cse',
          email: 'hod.cse@college.edu',
          display_name: 'HOD CSE',
          role: 'HOD',
          college_id: 'col-a',
          department_id: DEPT_CSE,
          approval_status: 'ACTIVE',
        });
      }
      if (where.uid === 'fac-cse') {
        return Promise.resolve({
          uid: 'fac-cse',
          email: 'fac.cse@college.edu',
          display_name: 'Dr. Meena',
          role: 'FACULTY',
          college_id: 'col-a',
          department_id: DEPT_CSE,
          approval_status: 'ACTIVE',
        });
      }
      if (where.uid === 'fac-ece') {
        return Promise.resolve({
          uid: 'fac-ece',
          email: 'fac.ece@college.edu',
          display_name: 'Dr. ECE',
          role: 'FACULTY',
          college_id: 'col-a',
          department_id: DEPT_ECE,
          approval_status: 'ACTIVE',
        });
      }
      if (where.uid === 'fac-other-college') {
        return Promise.resolve({
          uid: 'fac-other-college',
          email: 'fac@colb.edu',
          display_name: 'Dr. Foreign',
          role: 'FACULTY',
          college_id: 'col-b',
          department_id: DEPT_CSE,
          approval_status: 'ACTIVE',
        });
      }
      return Promise.resolve(null);
    });

    // Cross-department GET query -> 403
    const crossDeptList = await request(app)
      .get(`/api/timetable-optimizer/availability?departmentId=${DEPT_ECE}`)
      .set('Authorization', 'Bearer token');
    expect(crossDeptList.status).toBe(403);

    // Cross-department PUT -> 403
    const crossDeptPut = await request(app)
      .put('/api/timetable-optimizer/availability/fac-ece')
      .set('Authorization', 'Bearer token')
      .send({ maxPeriodsPerDay: 4, maxPeriodsPerWeek: 18, maxConsecutive: 2 });
    expect(crossDeptPut.status).toBe(403);

    // Cross-college IDOR -> 403
    const crossCollegePut = await request(app)
      .put('/api/timetable-optimizer/availability/fac-other-college')
      .set('Authorization', 'Bearer token')
      .send({ maxPeriodsPerDay: 4, maxPeriodsPerWeek: 18, maxConsecutive: 2 });
    expect(crossCollegePut.status).toBe(403);

    // Same-department PUT -> 200
    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
      {
        id: 'avail-uuid-2',
        college_id: 'col-a',
        department_id: DEPT_CSE,
        faculty_uid: 'fac-cse',
        max_periods_per_day: 4,
        max_periods_per_week: 16,
        max_consecutive: 2,
        unavailable_slots: [],
        preferred_slots: [{ dayOfWeek: 5, periodNumber: 2 }],
        updated_at: '2026-12-18T10:05:00.000Z',
      },
    ]);

    const okPut = await request(app)
      .put('/api/timetable-optimizer/availability/fac-cse')
      .set('Authorization', 'Bearer token')
      .send({
        maxPeriodsPerDay: 4,
        maxPeriodsPerWeek: 16,
        maxConsecutive: 2,
        unavailableSlots: [],
        preferredSlots: [{ dayOfWeek: 5, periodNumber: 2 }],
      });

    expect(okPut.status).toBe(200);
    expect(okPut.body.data.facultyName).toBe('Dr. Meena');
  });

  it('rejects contradictory slot preferences and invalid workload cap bounds with 400', async () => {
    mockAuthenticatedUser({
      uid: 'fac-1',
      role: 'FACULTY',
      collegeId: 'col-a',
      departmentId: DEPT_CSE,
    });

    // Overlapping preferred & unavailable slot
    const overlapRes = await request(app)
      .put('/api/timetable-optimizer/availability')
      .set('Authorization', 'Bearer token')
      .send({
        maxPeriodsPerDay: 4,
        maxPeriodsPerWeek: 16,
        maxConsecutive: 2,
        unavailableSlots: [{ dayOfWeek: 1, periodNumber: 2 }],
        preferredSlots: [{ dayOfWeek: 1, periodNumber: 2 }],
      });
    expect(overlapRes.status).toBe(400);

    // maxConsecutive > maxPeriodsPerDay
    const capRes = await request(app)
      .put('/api/timetable-optimizer/availability')
      .set('Authorization', 'Bearer token')
      .send({
        maxPeriodsPerDay: 2,
        maxPeriodsPerWeek: 10,
        maxConsecutive: 4,
        unavailableSlots: [],
        preferredSlots: [],
      });
    expect(capRes.status).toBe(400);
  });

  it('invalidates availability and room cache entries upon update', async () => {
    process.env.ENABLE_TEST_CACHE = 'true';
    memoryCache.set(`tt:availability:col-a:${DEPT_CSE}`, [{ cached: true }], 120);
    memoryCache.set(`tt:rooms:col-a:${DEPT_CSE}`, [{ cachedRoom: true }], 120);

    mockAuthenticatedUser({
      uid: 'fac-1',
      role: 'FACULTY',
      collegeId: 'col-a',
      departmentId: DEPT_CSE,
    });

    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
      {
        id: 'avail-uuid-3',
        college_id: 'col-a',
        department_id: DEPT_CSE,
        faculty_uid: 'fac-1',
        max_periods_per_day: 4,
        max_periods_per_week: 18,
        max_consecutive: 2,
        unavailable_slots: [],
        preferred_slots: [],
      },
    ]);

    const res = await request(app)
      .put('/api/timetable-optimizer/availability')
      .set('Authorization', 'Bearer token')
      .send({
        maxPeriodsPerDay: 4,
        maxPeriodsPerWeek: 18,
        maxConsecutive: 2,
        unavailableSlots: [],
        preferredSlots: [],
      });

    expect(res.status).toBe(200);
    expect(memoryCache.get(`tt:availability:col-a:${DEPT_CSE}`)).toBeNull();
    expect(memoryCache.get(`tt:rooms:col-a:${DEPT_CSE}`)).toBeNull();
  });
});
