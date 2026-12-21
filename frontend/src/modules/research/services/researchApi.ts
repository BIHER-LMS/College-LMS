import { httpClient } from '../../../shared/api/httpClient';
import type {
  CitationLookupResponse,
  CitationProvider,
  CreateResearchProjectPayload,
  DepartmentResearchOverview,
  DocumentType,
  MilestoneStatus,
  ProjectScope,
  ProjectStatus,
  ResearchAiAssistResult,
  ResearchAiMode,
  ResearchCitation,
  ResearchCustomRole,
  ResearchDepartmentOption,
  ResearchDirectoryUser,
  ResearchDocument,
  ResearchDocumentVersion,
  ResearchMilestone,
  ResearchNote,
  ResearchProjectDetail,
  ResearchProjectMember,
  ResearchProjectSummary,
} from '../types/research.types';

export interface PaginatedProjectsResponse {
  items: ResearchProjectSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export const researchApi = {
  getDepartments(): Promise<{
    defaultDepartmentId: string | null;
    departments: ResearchDepartmentOption[];
  }> {
    return httpClient.get('/research/departments');
  },

  getDirectory(params: {
    role?: 'STUDENT' | 'FACULTY' | 'HOD' | 'ALL';
    departmentId?: string;
    myClassOnly?: boolean;
    q?: string;
  } = {}): Promise<ResearchDirectoryUser[]> {
    const qs = new URLSearchParams();
    if (params.role) qs.set('role', params.role);
    if (params.departmentId) qs.set('departmentId', params.departmentId);
    if (params.myClassOnly) qs.set('myClassOnly', 'true');
    if (params.q) qs.set('q', params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return httpClient.get(`/research/directory${suffix}`, { skipDedupe: true });
  },

  getDepartmentOverview(): Promise<DepartmentResearchOverview> {
    return httpClient.get('/research/overview');
  },

  listProjects(params: {
    scope?: ProjectScope;
    status?: ProjectStatus | '';
    search?: string;
    page?: number;
    limit?: number;
  } = {}): Promise<PaginatedProjectsResponse> {
    const qs = new URLSearchParams();
    if (params.scope) qs.set('scope', params.scope);
    if (params.status) qs.set('status', params.status);
    if (params.search) qs.set('search', params.search);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return httpClient.get(`/research/projects${suffix}`, { skipDedupe: true });
  },

  createProject(payload: CreateResearchProjectPayload): Promise<ResearchProjectSummary> {
    return httpClient.post('/research/projects', payload);
  },

  getProjectDetail(projectId: string): Promise<ResearchProjectDetail> {
    return httpClient.get(`/research/projects/${projectId}`, { skipDedupe: true });
  },

  updateProject(
    projectId: string,
    patch: {
      title?: string;
      abstract?: string;
      domain?: string;
      status?: ProjectStatus;
      mentorFacultyUid?: string | null;
    },
  ): Promise<ResearchProjectDetail> {
    return httpClient.patch(`/research/projects/${projectId}`, patch);
  },

  createCustomRole(
    projectId: string,
    payload: { name: string; description?: string; permissionsLevel: 'CO_AUTHOR' | 'REVIEWER' },
  ): Promise<ResearchCustomRole> {
    return httpClient.post(`/research/projects/${projectId}/roles`, payload);
  },

  deleteCustomRole(projectId: string, roleId: string): Promise<{ deleted: boolean }> {
    return httpClient.delete(`/research/projects/${projectId}/roles/${roleId}`);
  },

  addMember(
    projectId: string,
    payload: {
      userUid: string;
      memberRole: 'CO_AUTHOR' | 'MENTOR' | 'REVIEWER';
      customRoleId?: string | null;
    },
  ): Promise<ResearchProjectMember> {
    return httpClient.post(`/research/projects/${projectId}/members`, payload);
  },

  updateMemberRole(
    projectId: string,
    userUid: string,
    memberRole: 'CO_AUTHOR' | 'REVIEWER',
    customRoleId?: string | null,
  ): Promise<ResearchProjectMember> {
    return httpClient.patch(`/research/projects/${projectId}/members/${encodeURIComponent(userUid)}`, {
      memberRole,
      ...(customRoleId !== undefined ? { customRoleId } : {}),
    });
  },

  assignMentor(
    projectId: string,
    mentorFacultyUid: string | null,
  ): Promise<ResearchProjectDetail> {
    return httpClient.patch(`/research/projects/${projectId}/mentor`, { mentorFacultyUid });
  },

  transferOwnership(
    projectId: string,
    newOwnerUid: string,
  ): Promise<ResearchProjectDetail> {
    return httpClient.post(`/research/projects/${projectId}/transfer-ownership`, { newOwnerUid });
  },

  removeMember(projectId: string, userUid: string): Promise<{ removed: boolean }> {
    return httpClient.delete(`/research/projects/${projectId}/members/${encodeURIComponent(userUid)}`);
  },

  createMilestone(
    projectId: string,
    payload: { title: string; description?: string; dueDate?: string },
  ): Promise<ResearchMilestone> {
    return httpClient.post(`/research/projects/${projectId}/milestones`, payload);
  },

  updateMilestone(
    projectId: string,
    milestoneId: string,
    patch: {
      title?: string;
      description?: string | null;
      dueDate?: string | null;
      status?: MilestoneStatus;
      facultyFeedback?: string | null;
    },
  ): Promise<ResearchMilestone> {
    return httpClient.patch(`/research/projects/${projectId}/milestones/${milestoneId}`, patch);
  },

  uploadDocument(
    projectId: string,
    payload: { title: string; docType: DocumentType; changelog?: string; file: File },
  ): Promise<ResearchDocument> {
    const form = new FormData();
    form.append('title', payload.title);
    form.append('docType', payload.docType);
    if (payload.changelog) form.append('changelog', payload.changelog);
    form.append('file', payload.file);
    return httpClient.post(`/research/projects/${projectId}/documents`, form);
  },

  uploadDocumentVersion(
    documentId: string,
    payload: { changelog?: string; file: File },
  ): Promise<ResearchDocumentVersion> {
    const form = new FormData();
    if (payload.changelog) form.append('changelog', payload.changelog);
    form.append('file', payload.file);
    return httpClient.post(`/research/documents/${documentId}/versions`, form);
  },

  lookupCitations(params: { doi?: string; q?: string }): Promise<CitationLookupResponse> {
    const qs = new URLSearchParams();
    if (params.doi) qs.set('doi', params.doi);
    if (params.q) qs.set('q', params.q);
    return httpClient.get(`/research/citations/lookup?${qs.toString()}`, { skipDedupe: true });
  },

  addCitation(
    projectId: string,
    payload: {
      doi?: string | null;
      sourceProvider: CitationProvider;
      title: string;
      authors: string[];
      venue?: string | null;
      publishedYear?: number | null;
      sourceUrl?: string | null;
      verifiedMetadata?: Record<string, unknown>;
      bibtex?: string | null;
      aiSummary?: string | null;
    },
  ): Promise<ResearchCitation> {
    return httpClient.post(`/research/projects/${projectId}/citations`, payload);
  },

  deleteCitation(projectId: string, citationId: string): Promise<{ deleted: boolean }> {
    return httpClient.delete(`/research/projects/${projectId}/citations/${citationId}`);
  },

  createNote(
    projectId: string,
    payload: { title: string; markdownBody: string; tags?: string[] },
  ): Promise<ResearchNote> {
    return httpClient.post(`/research/projects/${projectId}/notes`, payload);
  },

  updateNote(
    projectId: string,
    noteId: string,
    patch: { title?: string; markdownBody?: string; tags?: string[] },
  ): Promise<ResearchNote> {
    return httpClient.patch(`/research/projects/${projectId}/notes/${noteId}`, patch);
  },

  deleteNote(projectId: string, noteId: string): Promise<{ deleted: boolean }> {
    return httpClient.delete(`/research/projects/${projectId}/notes/${noteId}`);
  },

  runAiAssist(
    projectId: string,
    payload: {
      mode: ResearchAiMode;
      documentText?: string;
      focusPrompt?: string;
      includeProjectCitations?: boolean;
    },
  ): Promise<ResearchAiAssistResult> {
    return httpClient.post(`/research/projects/${projectId}/ai/assist`, payload);
  },
};
