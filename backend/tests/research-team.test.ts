import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const { mockPrisma } = vi.hoisted(() => {
  const prismaObj: any = {
    authedUser: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    department: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
    },
    $queryRawUnsafe: vi.fn(),
    $executeRawUnsafe: vi.fn(),
    $transaction: vi.fn((fn: (tx: any) => Promise<any>) => fn(prismaObj)),
  };

  return { mockPrisma: prismaObj };
});

vi.mock('../src/config/database', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

vi.mock('../src/services/storage.service', () => ({
  storageService: {
    uploadBuffer: vi.fn(),
    deleteFile: vi.fn(),
  },
}));

vi.mock('../src/shared/ai/aiGateway.service', () => ({
  aiGatewayService: {
    complete: vi.fn(),
  },
}));

import { firebaseAuth } from '../src/config/firebase';
import { errorHandler } from '../src/middleware/error.middleware';
import researchRoutes from '../src/modules/research/research.routes';
import { memoryCache } from '../src/lib/cache';

const testApp = express();
testApp.use(express.json());
testApp.use('/api/research', researchRoutes);
testApp.use(errorHandler);

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const DEPT_ID = '22222222-2222-4222-8222-222222222222';

function mockActor(params: { uid: string; collegeId: string; role: string; departmentId?: string }) {
  (firebaseAuth.verifyIdToken as any).mockResolvedValue({
    uid: params.uid,
    email: `${params.uid}@college.edu`,
  });

  mockPrisma.user.findUnique.mockResolvedValue({
    id: `u-${params.uid}`,
    firebaseUid: params.uid,
    email: `${params.uid}@college.edu`,
    phone: null,
    collegeId: params.collegeId,
    status: 'ACTIVE',
    userRoles: [{ role: { id: `r-${params.role}`, name: params.role, permissions: [] } }],
  });

  mockPrisma.authedUser.findUnique.mockResolvedValue({
    uid: params.uid,
    college_id: params.collegeId,
    department_id: params.departmentId ?? DEPT_ID,
    display_name: params.uid,
    email: `${params.uid}@college.edu`,
    role: params.role,
  });
}

function projectAccessRow(memberRole: string | null, mentorFacultyUid: string | null = 'fac-1') {
  return [
    {
      id: PROJECT_ID,
      college_id: 'col-1',
      department_id: DEPT_ID,
      owner_uid: 'student-owner',
      mentor_faculty_uid: mentorFacultyUid,
      title: 'Edge-AI Crop Disease Detector',
      abstract: 'Abstract text here.',
      domain: 'AI & IoT',
      status: 'ACTIVE',
      current_version: 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      member_role: memberRole,
    },
  ];
}

describe('Research Team Management & Faculty Mentor Assignment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    memoryCache.clear();
  });

  it('blocks CO_AUTHOR and MENTOR from adding student team members (OWNER only)', async () => {
    mockActor({ uid: 'student-co', collegeId: 'col-1', role: 'STUDENT' });
    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce(projectAccessRow('CO_AUTHOR'));

    const coRes = await request(testApp)
      .post(`/api/research/projects/${PROJECT_ID}/members`)
      .set('Authorization', 'Bearer token')
      .send({ userUid: 'student-new', memberRole: 'CO_AUTHOR' });
    expect(coRes.status).toBe(403);

    mockActor({ uid: 'fac-1', collegeId: 'col-1', role: 'FACULTY' });
    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce(projectAccessRow('MENTOR'));

    const mentorRes = await request(testApp)
      .post(`/api/research/projects/${PROJECT_ID}/members`)
      .set('Authorization', 'Bearer token')
      .send({ userUid: 'student-new', memberRole: 'REVIEWER' });
    expect(mentorRes.status).toBe(403);
  });

  it('allows OWNER to update a team member role between CO_AUTHOR and REVIEWER', async () => {
    mockActor({ uid: 'student-owner', collegeId: 'col-1', role: 'STUDENT' });
    mockPrisma.$queryRawUnsafe
      .mockResolvedValueOnce(projectAccessRow('OWNER'))
      .mockResolvedValueOnce([
        {
          id: 'mem-1',
          project_id: PROJECT_ID,
          user_uid: 'student-co',
          member_role: 'REVIEWER',
          joined_at: new Date().toISOString(),
        },
      ]);
    mockPrisma.$executeRawUnsafe.mockResolvedValue(1);
    mockPrisma.authedUser.findUnique
      .mockResolvedValueOnce({
        uid: 'student-owner',
        college_id: 'col-1',
        department_id: DEPT_ID,
        display_name: 'Owner',
        email: 'owner@college.edu',
        role: 'STUDENT',
      })
      .mockResolvedValueOnce({
        display_name: 'Peer Co-Author',
        email: 'peer@college.edu',
        role: 'STUDENT',
        register_number: 'REG-2026-01',
      });

    const res = await request(testApp)
      .patch(`/api/research/projects/${PROJECT_ID}/members/student-co`)
      .set('Authorization', 'Bearer token')
      .send({ memberRole: 'REVIEWER' });

    expect(res.status).toBe(200);
    expect(res.body.data.memberRole).toBe('REVIEWER');
  });

  it('blocks removing the project owner (400)', async () => {
    mockActor({ uid: 'student-owner', collegeId: 'col-1', role: 'STUDENT' });
    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce(projectAccessRow('OWNER'));

    const res = await request(testApp)
      .delete(`/api/research/projects/${PROJECT_ID}/members/student-owner`)
      .set('Authorization', 'Bearer token');

    expect(res.status).toBe(400);
  });

  it('allows OWNER to transfer ownership atomically to an existing CO_AUTHOR and blocks non-owners', async () => {
    // Non-owner blocked
    mockActor({ uid: 'student-co', collegeId: 'col-1', role: 'STUDENT' });
    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce(projectAccessRow('CO_AUTHOR'));

    const forbiddenRes = await request(testApp)
      .post(`/api/research/projects/${PROJECT_ID}/transfer-ownership`)
      .set('Authorization', 'Bearer token')
      .send({ newOwnerUid: 'student-co' });
    expect(forbiddenRes.status).toBe(403);

    // Owner succeeds
    mockActor({ uid: 'student-owner', collegeId: 'col-1', role: 'STUDENT' });
    mockPrisma.$queryRawUnsafe
      .mockResolvedValueOnce(projectAccessRow('OWNER')) // access check for transfer
      .mockResolvedValueOnce([{ user_uid: 'student-co', member_role: 'CO_AUTHOR' }]) // target member check
      .mockResolvedValueOnce(projectAccessRow('CO_AUTHOR')) // reload access
      .mockResolvedValueOnce([]) // members
      .mockResolvedValueOnce([]) // milestones
      .mockResolvedValueOnce([]) // docs
      .mockResolvedValueOnce([]) // citations
      .mockResolvedValueOnce([]) // notes
      .mockResolvedValueOnce([]); // customRoles
    mockPrisma.$executeRawUnsafe.mockResolvedValue(1);

    const okRes = await request(testApp)
      .post(`/api/research/projects/${PROJECT_ID}/transfer-ownership`)
      .set('Authorization', 'Bearer token')
      .send({ newOwnerUid: 'student-co' });

    expect(okRes.status).toBe(200);
    // Demote old owner + promote new owner + update research_projects.owner_uid
    expect(mockPrisma.$executeRawUnsafe).toHaveBeenCalledTimes(3);
  });

  it('rejects assigning a STUDENT as faculty mentor (400) and allows OWNER/HOD to reassign a FACULTY mentor', async () => {
    // Assigning non-faculty fails
    mockActor({ uid: 'student-owner', collegeId: 'col-1', role: 'STUDENT' });
    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce(projectAccessRow('OWNER'));
    mockPrisma.authedUser.findFirst.mockResolvedValueOnce(null);

    const badMentor = await request(testApp)
      .patch(`/api/research/projects/${PROJECT_ID}/mentor`)
      .set('Authorization', 'Bearer token')
      .send({ mentorFacultyUid: 'student-peer' });
    expect(badMentor.status).toBe(400);

    // Dept HOD reassigns faculty mentor
    mockActor({ uid: 'hod-cse', collegeId: 'col-1', role: 'HOD', departmentId: DEPT_ID });
    mockPrisma.$queryRawUnsafe
      .mockResolvedValueOnce(projectAccessRow(null, 'fac-old')) // HOD access
      .mockResolvedValueOnce(projectAccessRow(null, 'fac-new')) // reload access
      .mockResolvedValueOnce([]) // members
      .mockResolvedValueOnce([]) // milestones
      .mockResolvedValueOnce([]) // docs
      .mockResolvedValueOnce([]) // citations
      .mockResolvedValueOnce([]) // notes
      .mockResolvedValueOnce([]); // customRoles
    mockPrisma.authedUser.findFirst.mockResolvedValueOnce({ uid: 'fac-new' });
    mockPrisma.$executeRawUnsafe.mockResolvedValue(1);

    const hodRes = await request(testApp)
      .patch(`/api/research/projects/${PROJECT_ID}/mentor`)
      .set('Authorization', 'Bearer token')
      .send({ mentorFacultyUid: 'fac-new' });

    expect(hodRes.status).toBe(200);
    // Remove previous mentor row + upsert new mentor row + update mentor_faculty_uid
    expect(mockPrisma.$executeRawUnsafe).toHaveBeenCalledTimes(3);
  });
});
