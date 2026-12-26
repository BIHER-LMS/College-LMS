import { z } from 'zod';

export const PROJECT_STATUSES = [
  'PROPOSAL',
  'ACTIVE',
  'UNDER_REVIEW',
  'COMPLETED',
  'ARCHIVED',
] as const;

export const MEMBER_ROLES = ['OWNER', 'CO_AUTHOR', 'MENTOR', 'REVIEWER'] as const;
export const MILESTONE_STATUSES = [
  'PENDING',
  'SUBMITTED',
  'APPROVED',
  'REVISION_REQUIRED',
] as const;
export const DOCUMENT_TYPES = ['PROPOSAL', 'MANUSCRIPT', 'PRESENTATION', 'DATASET'] as const;
export const CITATION_PROVIDERS = ['CROSSREF', 'OPENALEX', 'MANUAL_VERIFIED'] as const;
export const AI_ASSIST_MODES = [
  'summarize_text',
  'research_ideas',
  'presentation_outline',
] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export type MemberRole = (typeof MEMBER_ROLES)[number];
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
export type CitationProvider = (typeof CITATION_PROVIDERS)[number];
export type ResearchAiMode = (typeof AI_ASSIST_MODES)[number];

export interface ResearchCustomRoleDTO {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  permissionsLevel: 'CO_AUTHOR' | 'REVIEWER';
  createdByUid: string;
  createdAt: string;
}

export interface ResearchProjectMemberDTO {
  id: string;
  projectId: string;
  userUid: string;
  memberRole: MemberRole;
  customRoleId?: string | null;
  customRoleName?: string | null;
  joinedAt: string;
  displayName: string;
  email: string;
  userRole: string | null;
  registerNumber: string | null;
}

export interface ResearchMilestoneDTO {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  status: MilestoneStatus;
  facultyFeedback: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchDocumentVersionDTO {
  id: string;
  documentId: string;
  versionNumber: number;
  fileUrl: string;
  publicId: string;
  fileSizeBytes: number;
  sha256Checksum: string;
  changelog: string | null;
  uploadedByUid: string;
  uploadedByName?: string;
  createdAt: string;
}

export interface ResearchDocumentDTO {
  id: string;
  projectId: string;
  uploadedByUid: string;
  uploadedByName?: string;
  title: string;
  docType: DocumentType;
  currentVersion: number;
  retentionUntil: string | null;
  createdAt: string;
  updatedAt: string;
  versions: ResearchDocumentVersionDTO[];
}

export interface ResearchCitationDTO {
  id: string;
  projectId: string;
  doi: string | null;
  sourceProvider: CitationProvider;
  title: string;
  authors: string[];
  venue: string | null;
  publishedYear: number | null;
  sourceUrl: string | null;
  verifiedMetadata: Record<string, unknown>;
  bibtex: string | null;
  aiSummary: string | null;
  createdAt: string;
}

export interface ResearchNoteDTO {
  id: string;
  projectId: string;
  authorUid: string;
  authorName?: string;
  title: string;
  markdownBody: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ResearchProjectSummaryDTO {
  id: string;
  collegeId: string;
  departmentId: string;
  departmentName?: string;
  departmentCode?: string;
  ownerUid: string;
  ownerName?: string;
  mentorFacultyUid: string | null;
  mentorName?: string | null;
  title: string;
  domain: string;
  status: ProjectStatus;
  currentVersion: number;
  myRole: MemberRole | 'HOD' | null;
  memberCount: number;
  milestoneCount: number;
  completedMilestoneCount: number;
  documentCount: number;
  citationCount: number;
  noteCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchProjectDetailDTO extends ResearchProjectSummaryDTO {
  abstract: string;
  customRoles: ResearchCustomRoleDTO[];
  members: ResearchProjectMemberDTO[];
  milestones: ResearchMilestoneDTO[];
  documents: ResearchDocumentDTO[];
  citations: ResearchCitationDTO[];
  notes: ResearchNoteDTO[];
}

export const uuidParamSchema = z
  .object({
    id: z.string().uuid('Invalid project ID'),
  })
  .passthrough();

export const roleIdParamSchema = z.object({
  id: z.string().uuid('Invalid project ID'),
  roleId: z.string().uuid('Invalid role ID'),
});

export const docIdParamSchema = z.object({
  docId: z.string().uuid('Invalid document ID'),
});

export const createProjectSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(255),
    abstract: z.string().trim().min(10, 'Abstract must be at least 10 characters').max(10_000),
    domain: z.string().trim().min(2, 'Research domain is required').max(100),
    departmentId: z.string().uuid('Invalid department ID').optional(),
    classId: z.string().uuid('Invalid class ID').optional().nullable(),
    mentorFacultyUid: z.string().trim().min(1).max(128).optional().nullable(),
    coAuthorUids: z.array(z.string().trim().min(1).max(128)).max(10).optional().default([]),
    seedDefaultMilestones: z.boolean().optional().default(true),
  })
  .strict();

export const updateProjectSchema = z
  .object({
    title: z.string().trim().min(3).max(255).optional(),
    abstract: z.string().trim().min(10).max(10_000).optional(),
    domain: z.string().trim().min(2).max(100).optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    mentorFacultyUid: z.string().trim().min(1).max(128).nullable().optional(),
  })
  .strict();

export const listProjectsQuerySchema = z.object({
  scope: z.enum(['my', 'mentored', 'department']).optional().default('my'),
  status: z.enum(PROJECT_STATUSES).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export const createCustomRoleSchema = z
  .object({
    name: z.string().trim().min(2, 'Role name must be at least 2 characters').max(60),
    description: z.string().trim().max(200).optional(),
    permissionsLevel: z.enum(['CO_AUTHOR', 'REVIEWER']).optional().default('CO_AUTHOR'),
  })
  .strict();

export const addMemberSchema = z
  .object({
    userUid: z.string().trim().min(1).max(128),
    memberRole: z.enum(['CO_AUTHOR', 'MENTOR', 'REVIEWER']),
    customRoleId: z.string().uuid().optional().nullable(),
  })
  .strict();

export const updateMemberRoleSchema = z
  .object({
    memberRole: z.enum(['CO_AUTHOR', 'REVIEWER']),
    customRoleId: z.string().uuid().optional().nullable(),
  })
  .strict();

export const assignMentorSchema = z
  .object({
    mentorFacultyUid: z.string().trim().min(1).max(128).nullable(),
  })
  .strict();

export const transferOwnershipSchema = z
  .object({
    newOwnerUid: z.string().trim().min(1).max(128),
  })
  .strict();

export const createMilestoneSchema = z
  .object({
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(4000).optional(),
    dueDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Due date must be YYYY-MM-DD')
      .optional(),
  })
  .strict();

export const updateMilestoneSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(4000).nullable().optional(),
    dueDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Due date must be YYYY-MM-DD')
      .nullable()
      .optional(),
    status: z.enum(MILESTONE_STATUSES).optional(),
    facultyFeedback: z.string().trim().max(4000).nullable().optional(),
  })
  .strict();

export const uploadDocumentBodySchema = z
  .object({
    title: z.string().trim().min(2).max(200),
    docType: z.enum(DOCUMENT_TYPES),
    changelog: z.string().trim().max(1000).optional(),
  })
  .strict();

export const uploadVersionBodySchema = z
  .object({
    changelog: z.string().trim().max(1000).optional(),
  })
  .strict();

export const citationLookupQuerySchema = z
  .object({
    doi: z.string().trim().max(200).optional(),
    q: z.string().trim().max(300).optional(),
  })
  .refine((val) => Boolean(val.doi || val.q), {
    message: 'Either doi or q query parameter is required',
  });

export const addVerifiedCitationSchema = z
  .object({
    doi: z.string().trim().max(150).optional().nullable(),
    sourceProvider: z.enum(CITATION_PROVIDERS),
    title: z.string().trim().min(3).max(500),
    authors: z.array(z.string().trim().min(1)).min(1),
    venue: z.string().trim().max(255).optional().nullable(),
    publishedYear: z.number().int().min(1900).max(2030).optional().nullable(),
    sourceUrl: z.string().url().optional().nullable(),
    verifiedMetadata: z.record(z.unknown()).optional().default({}),
    bibtex: z.string().max(10_000).optional().nullable(),
    aiSummary: z.string().max(4000).optional().nullable(),
  })
  .strict();

export const createNoteSchema = z
  .object({
    title: z.string().trim().min(2).max(200),
    markdownBody: z.string().trim().min(1).max(100_000),
    tags: z.array(z.string().trim().min(1).max(40)).max(15).optional().default([]),
  })
  .strict();

export const updateNoteSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    markdownBody: z.string().trim().min(1).max(100_000).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(15).optional(),
  })
  .strict();

export const researchAiAssistSchema = z
  .object({
    mode: z.enum(AI_ASSIST_MODES),
    documentText: z.string().max(25_000).optional(),
    focusPrompt: z.string().trim().max(1000).optional(),
    includeProjectCitations: z.boolean().optional().default(true),
  })
  .strict();

export const directoryQuerySchema = z.object({
  role: z.enum(['STUDENT', 'FACULTY', 'HOD', 'ALL']).optional().default('ALL'),
  departmentId: z.string().uuid().optional(),
  myClassOnly: z.preprocess((v) => v === 'true' || v === true, z.boolean()).optional().default(false),
  q: z.string().trim().max(100).optional(),
});
