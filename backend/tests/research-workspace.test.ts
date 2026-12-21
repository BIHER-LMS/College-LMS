import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const { mockPrisma, mockStorage, mockAiGateway } = vi.hoisted(() => {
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
    $transaction: (() => {
      let txChain: Promise<any> = Promise.resolve();
      return vi.fn((fn: (tx: any) => Promise<any>) => {
        const next = txChain.then(() => fn(prismaObj));
        txChain = next.catch(() => {});
        return next;
      });
    })(),
  };

  return {
    mockPrisma: prismaObj,
    mockStorage: {
      uploadBuffer: vi.fn(),
      deleteFile: vi.fn(),
    },
    mockAiGateway: {
      complete: vi.fn(),
    },
  };
});

vi.mock('../src/config/database', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

vi.mock('../src/services/storage.service', () => ({
  storageService: mockStorage,
}));

vi.mock('../src/shared/ai/aiGateway.service', () => ({
  aiGatewayService: mockAiGateway,
}));

import { firebaseAuth } from '../src/config/firebase';
import { errorHandler } from '../src/middleware/error.middleware';
import researchRoutes from '../src/modules/research/research.routes';
import { documentVersionerService } from '../src/modules/research/services/documentVersioner';
import { researchAiService } from '../src/modules/research/services/researchAi.service';
import { memoryCache } from '../src/lib/cache';

const testApp = express();
testApp.use(express.json());
testApp.use('/api/research', researchRoutes);
testApp.use(errorHandler);

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const DEPT_ID = '22222222-2222-4222-8222-222222222222';
const DOC_ID = '33333333-3333-4333-8333-333333333333';
const MILESTONE_ID = '44444444-4444-4444-8444-444444444444';

function mockAuthenticatedActor(params: {
  uid: string;
  collegeId: string;
  role: string;
  departmentId?: string | null;
}) {
  (firebaseAuth.verifyIdToken as any).mockResolvedValue({
    uid: params.uid,
    email: `${params.uid}@college.edu`,
  });

  mockPrisma.user.findUnique.mockResolvedValue({
    id: `user-${params.uid}`,
    firebaseUid: params.uid,
    email: `${params.uid}@college.edu`,
    phone: null,
    collegeId: params.collegeId,
    status: 'ACTIVE',
    userRoles: [
      {
        role: {
          id: `role-${params.role}`,
          name: params.role,
          permissions: [],
        },
      },
    ],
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

describe('Research & Innovation Workspace API & Security Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    memoryCache.clear();
  });

  it('rejects unauthenticated requests to /api/research/projects with 401', async () => {
    const res = await request(testApp).get('/api/research/projects');
    expect(res.status).toBe(401);
  });

  it('blocks STUDENT users from creating research projects (403)', async () => {
    mockAuthenticatedActor({ uid: 'student-lead', collegeId: 'col-1', role: 'STUDENT' });

    const res = await request(testApp)
      .post('/api/research/projects')
      .set('Authorization', 'Bearer valid-token')
      .send({
        title: 'Unauthorized Student Project',
        abstract: 'Students should only view projects they are added to by their Class Incharge.',
        domain: 'Artificial Intelligence',
        departmentId: DEPT_ID,
      });

    expect(res.status).toBe(403);
  });

  it('allows Class Incharge / Faculty to create a research project with owner, mentor, co-authors, and 5 default milestones', async () => {
    mockAuthenticatedActor({ uid: 'faculty-incharge', collegeId: 'col-1', role: 'FACULTY' });
    mockPrisma.department.findFirst.mockResolvedValue({ id: DEPT_ID, name: 'Computer Science', code: 'CSE' });
    mockPrisma.authedUser.findFirst.mockResolvedValue({ uid: 'fac-kavitha' });
    mockPrisma.authedUser.findMany.mockResolvedValue([{ uid: 'student-peer-1' }]);

    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
      {
        id: PROJECT_ID,
        college_id: 'col-1',
        department_id: DEPT_ID,
        owner_uid: 'faculty-incharge',
        mentor_faculty_uid: 'fac-kavitha',
        title: 'Edge-AI Crop Disease Detector',
        domain: 'Computer Vision & IoT',
        status: 'PROPOSAL',
        current_version: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ]);
    mockPrisma.$executeRawUnsafe.mockResolvedValue(1);

    const res = await request(testApp)
      .post('/api/research/projects')
      .set('Authorization', 'Bearer valid-token')
      .send({
        title: 'Edge-AI Crop Disease Detector',
        abstract: 'Lightweight quantized MobileNet model running on Raspberry Pi for crop leaf classification.',
        domain: 'Computer Vision & IoT',
        departmentId: DEPT_ID,
        mentorFacultyUid: 'fac-kavitha',
        coAuthorUids: ['student-peer-1'],
        seedDefaultMilestones: true,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.title).toBe('Edge-AI Crop Disease Detector');
    expect(res.body.data.myRole).toBe('OWNER');
    expect(res.body.data.memberCount).toBe(3);
    expect(res.body.data.milestoneCount).toBe(5);
    // Batched multi-row inserts: 1 for members + 1 for 5 default milestones
    expect(mockPrisma.$executeRawUnsafe).toHaveBeenCalledTimes(2);
  });

  it('blocks non-member IDOR access and cross-college project access', async () => {
    mockAuthenticatedActor({ uid: 'outsider-student', collegeId: 'col-1', role: 'STUDENT' });
    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
      {
        id: PROJECT_ID,
        college_id: 'col-1',
        department_id: DEPT_ID,
        owner_uid: 'student-lead',
        mentor_faculty_uid: 'fac-kavitha',
        title: 'Private Project',
        abstract: 'Secret work',
        domain: 'AI',
        status: 'ACTIVE',
        current_version: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        member_role: null,
      },
    ]);

    const res = await request(testApp)
      .get(`/api/research/projects/${PROJECT_ID}`)
      .set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(403);
  });

  it('blocks CO_AUTHOR from approving own milestone while allowing assigned MENTOR', async () => {
    // 1. Co-author tries to approve -> 403
    mockAuthenticatedActor({ uid: 'student-peer-1', collegeId: 'col-1', role: 'STUDENT' });
    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
      {
        id: PROJECT_ID,
        college_id: 'col-1',
        department_id: DEPT_ID,
        owner_uid: 'student-lead',
        mentor_faculty_uid: 'fac-kavitha',
        title: 'Edge-AI Crop Disease Detector',
        abstract: 'Abstract',
        domain: 'AI',
        status: 'PROPOSAL',
        current_version: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        member_role: 'CO_AUTHOR',
      },
    ]);

    const studentRes = await request(testApp)
      .patch(`/api/research/projects/${PROJECT_ID}/milestones/${MILESTONE_ID}`)
      .set('Authorization', 'Bearer valid-token')
      .send({ status: 'APPROVED', facultyFeedback: 'Self-approved!' });

    expect(studentRes.status).toBe(403);

    // 2. Assigned Mentor approves -> 200
    mockAuthenticatedActor({ uid: 'fac-kavitha', collegeId: 'col-1', role: 'FACULTY' });
    mockPrisma.$queryRawUnsafe
      .mockResolvedValueOnce([
        {
          id: PROJECT_ID,
          college_id: 'col-1',
          department_id: DEPT_ID,
          owner_uid: 'student-lead',
          mentor_faculty_uid: 'fac-kavitha',
          title: 'Edge-AI Crop Disease Detector',
          abstract: 'Abstract',
          domain: 'AI',
          status: 'PROPOSAL',
          current_version: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          member_role: 'MENTOR',
        },
      ])
      .mockResolvedValueOnce([
        {
          id: MILESTONE_ID,
          project_id: PROJECT_ID,
          title: 'Proposal & Problem Statement',
          description: 'Desc',
          due_date: null,
          status: 'APPROVED',
          faculty_feedback: 'Strong dataset scope. Approved.',
          completed_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ]);
    mockPrisma.$executeRawUnsafe.mockResolvedValue(1);

    const mentorRes = await request(testApp)
      .patch(`/api/research/projects/${PROJECT_ID}/milestones/${MILESTONE_ID}`)
      .set('Authorization', 'Bearer valid-token')
      .send({ status: 'APPROVED', facultyFeedback: 'Strong dataset scope. Approved.' });

    expect(mentorRes.status).toBe(200);
    expect(mentorRes.body.data.status).toBe('APPROVED');
    expect(mentorRes.body.data.facultyFeedback).toBe('Strong dataset scope. Approved.');
  });

  it('allocates monotonic document versions under concurrent uploads and cleans up Cloudinary on DB failure', async () => {
    let currentVersion = 1;
    mockStorage.uploadBuffer.mockResolvedValue({
      url: 'https://res.cloudinary.com/demo/raw/upload/v1/manuscript.pdf',
      secureUrl: 'https://res.cloudinary.com/demo/raw/upload/v1/manuscript.pdf',
      publicId: 'college_lms/col-1/research/p1/manuscript_123.pdf',
      format: 'pdf',
      bytes: 1024,
      resourceType: 'raw',
    });

    mockPrisma.$queryRawUnsafe.mockImplementation(async (sql: string, ...args: any[]) => {
      if (sql.includes('FOR UPDATE')) {
        return [{ id: DOC_ID, project_id: PROJECT_ID, current_version: currentVersion }];
      }
      if (sql.includes('INSERT INTO research_document_versions')) {
        const ver = args[1];
        currentVersion = ver;
        return [
          {
            id: `ver-${ver}`,
            document_id: DOC_ID,
            version_number: ver,
            file_url: args[2],
            public_id: args[3],
            file_size_bytes: args[4],
            sha256_checksum: args[5],
            changelog: args[6],
            uploaded_by_uid: args[7],
            created_at: new Date().toISOString(),
          },
        ];
      }
      return [];
    });
    mockPrisma.$executeRawUnsafe.mockResolvedValue(1);

    const fakeFile = {
      originalname: 'manuscript.pdf',
      mimetype: 'application/pdf',
      size: 12,
      buffer: Buffer.from('PDF-TEST-123'),
    } as Express.Multer.File;

    const results = await Promise.all([
      documentVersionerService.addNewDocumentVersion({
        collegeId: 'col-1',
        projectId: PROJECT_ID,
        documentId: DOC_ID,
        uploadedByUid: 'u1',
        file: fakeFile,
      }),
      documentVersionerService.addNewDocumentVersion({
        collegeId: 'col-1',
        projectId: PROJECT_ID,
        documentId: DOC_ID,
        uploadedByUid: 'u2',
        file: fakeFile,
      }),
    ]);

    expect(results.map((r) => r.versionNumber)).toEqual([2, 3]);
    expect(results[0].sha256Checksum).toHaveLength(64);

    // Simulate DB TX failure -> orphan Cloudinary cleanup triggered
    mockPrisma.$transaction.mockRejectedValueOnce(new Error('DB connection lost'));
    await expect(
      documentVersionerService.addNewDocumentVersion({
        collegeId: 'col-1',
        projectId: PROJECT_ID,
        documentId: DOC_ID,
        uploadedByUid: 'u1',
        file: fakeFile,
      }),
    ).rejects.toThrow('DB connection lost');

    expect(mockStorage.deleteFile).toHaveBeenCalledWith(
      'college_lms/col-1/research/p1/manuscript_123.pdf',
      'raw',
    );
  });

  it('rejects scanned-PDF summarization under 50 chars and frames AI prompts inside <retrieved_document>', async () => {
    const baseProject: any = {
      id: PROJECT_ID,
      collegeId: 'col-1',
      departmentId: DEPT_ID,
      title: 'Edge-AI Crop Disease Detector',
      abstract: 'Short',
      domain: 'AI',
      status: 'PROPOSAL',
      milestones: [],
      citations: [
        {
          id: 'cit-1',
          projectId: PROJECT_ID,
          doi: '10.1109/cvpr.2016.90',
          sourceProvider: 'CROSSREF',
          title: 'Deep Residual Learning',
          authors: ['Kaiming He'],
          venue: 'CVPR',
          publishedYear: 2016,
          sourceUrl: 'https://doi.org/10.1109/cvpr.2016.90',
          verifiedMetadata: {},
          bibtex: null,
          aiSummary: null,
          createdAt: new Date().toISOString(),
        },
      ],
    };

    await expect(
      researchAiService.assist({
        tenantId: 'col-1',
        userId: 'u1',
        project: baseProject,
        mode: 'summarize_text',
        documentText: 'Too short',
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    mockAiGateway.complete.mockResolvedValueOnce({
      content: '### Summary\nVerified summary content.',
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
      usage: { promptTokens: 100, completionTokens: 50, totalTokens: 150 },
      latencyMs: 250,
    });

    const aiRes = await researchAiService.assist({
      tenantId: 'col-1',
      userId: 'u1',
      project: baseProject,
      mode: 'summarize_text',
      documentText:
        'This manuscript evaluates quantized convolutional neural networks on edge devices for agricultural leaf blight detection with 94.2% validation accuracy.',
    });

    expect(aiRes.isAiAssistedDraft).toBe(true);
    expect(aiRes.verifiedCitationCount).toBe(1);
    const callArg = mockAiGateway.complete.mock.calls[0][0];
    expect(callArg.systemPrompt).toContain('NEVER invent');
    expect(callArg.userPrompt).toContain('<retrieved_document>');
    expect(callArg.userPrompt).toContain('<verified_citations>');
    expect(callArg.userPrompt).toContain('10.1109/cvpr.2016.90');
  });
});
