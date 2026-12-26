export type ProjectStatus = 'PROPOSAL' | 'ACTIVE' | 'UNDER_REVIEW' | 'COMPLETED' | 'ARCHIVED';
export type MemberRole = 'OWNER' | 'CO_AUTHOR' | 'MENTOR' | 'REVIEWER';
export type MilestoneStatus = 'PENDING' | 'SUBMITTED' | 'APPROVED' | 'REVISION_REQUIRED';
export type DocumentType = 'PROPOSAL' | 'MANUSCRIPT' | 'PRESENTATION' | 'DATASET';
export type CitationProvider = 'CROSSREF' | 'OPENALEX' | 'MANUAL_VERIFIED';
export type ResearchAiMode = 'summarize_text' | 'research_ideas' | 'presentation_outline';
export type ProjectScope = 'my' | 'mentored' | 'department';

export interface ResearchDepartmentOption {
  id: string;
  name: string;
  code: string;
  hod_uid?: string | null;
}

export interface ResearchDirectoryUser {
  uid: string;
  email: string;
  displayName: string;
  role: string | null;
  departmentId: string | null;
  registerNumber: string | null;
}

export interface ResearchCustomRole {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  permissionsLevel: 'CO_AUTHOR' | 'REVIEWER';
  createdByUid: string;
  createdAt: string;
}

export interface ResearchProjectMember {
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

export interface ResearchMilestone {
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

export interface ResearchDocumentVersion {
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

export interface ResearchDocument {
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
  versions: ResearchDocumentVersion[];
}

export interface ResearchCitation {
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

export interface VerifiedCitationCandidate {
  doi: string | null;
  sourceProvider: 'CROSSREF' | 'OPENALEX';
  title: string;
  authors: string[];
  venue: string | null;
  publishedYear: number | null;
  sourceUrl: string | null;
  abstractSnippet: string | null;
  bibtex: string;
  verifiedMetadata: Record<string, unknown>;
}

export interface CitationLookupResponse {
  query: { doi?: string; q?: string };
  results: VerifiedCitationCandidate[];
  providerStatus: 'LIVE' | 'UNAVAILABLE' | 'NOT_FOUND';
  fallbackRecommended: boolean;
  message?: string;
}

export interface ResearchNote {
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

export interface ResearchProjectSummary {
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

export interface ResearchProjectDetail extends ResearchProjectSummary {
  abstract: string;
  customRoles: ResearchCustomRole[];
  members: ResearchProjectMember[];
  milestones: ResearchMilestone[];
  documents: ResearchDocument[];
  citations: ResearchCitation[];
  notes: ResearchNote[];
}

export interface DepartmentResearchOverview {
  totalProjects: number;
  byStatus: Record<string, number>;
  milestoneCompletionRate: number;
  mentorLoad: Array<{
    mentorUid: string;
    mentorName: string;
    projectCount: number;
  }>;
}

export interface ResearchAiAssistResult {
  mode: ResearchAiMode;
  markdown: string;
  provider: 'groq' | 'fallback';
  model: string;
  isAiAssistedDraft: true;
  verifiedCitationCount: number;
  disclaimer: string;
}

export interface CreateResearchProjectPayload {
  title: string;
  abstract: string;
  domain: string;
  departmentId?: string;
  classId?: string | null;
  mentorFacultyUid?: string | null;
  coAuthorUids?: string[];
  seedDefaultMilestones?: boolean;
}
