import { memoryCache } from '../../lib/cache';
import { AppError } from '../../utils/errors';
import { ErrorCodes } from '../../utils/response';
import type { UnifiedActorContext } from '../../shared/auth/unifiedContext';
import { researchRepository, type ProjectAccessContext } from './research.repository';
import { citationVerifierService, buildBibtex, normalizeDoi } from './services/citationVerifier';
import { documentVersionerService } from './services/documentVersioner';
import { researchAiService } from './services/researchAi.service';
import type {
  DocumentType,
  MilestoneStatus,
  ProjectStatus,
  ResearchAiMode,
  ResearchCitationDTO,
  ResearchCustomRoleDTO,
  ResearchDocumentDTO,
  ResearchDocumentVersionDTO,
  ResearchMilestoneDTO,
  ResearchNoteDTO,
  ResearchProjectDetailDTO,
  ResearchProjectMemberDTO,
  ResearchProjectSummaryDTO,
} from './research.validation';

const PROJECT_DETAIL_CACHE_TTL = 30; // 30s per Section 21

function projectCacheKey(collegeId: string, projectId: string): string {
  return `res:proj:${collegeId}:${projectId}`;
}

export class ResearchService {
  private invalidateProjectCache(collegeId: string, projectId: string): void {
    memoryCache.del(projectCacheKey(collegeId, projectId));
  }

  private assertCanEditArtifacts(access: ProjectAccessContext): void {
    const allowed = access.memberRole === 'OWNER' || access.memberRole === 'CO_AUTHOR' || access.memberRole === 'MENTOR';
    if (!allowed) {
      throw new AppError(
        403,
        ErrorCodes.FORBIDDEN,
        'Only project Owner, Co-Authors, or Mentor can upload documents or edit notes/citations',
      );
    }
  }

  private assertOwnerOnly(access: ProjectAccessContext, message?: string): void {
    if (access.memberRole !== 'OWNER') {
      throw new AppError(
        403,
        ErrorCodes.FORBIDDEN,
        message || 'Only the project Owner can perform this team management action',
      );
    }
  }

  private assertCanAssignMentor(access: ProjectAccessContext): void {
    const allowed =
      access.memberRole === 'OWNER' ||
      access.memberRole === 'MENTOR' ||
      access.isHodOfDept;
    if (!allowed) {
      throw new AppError(
        403,
        ErrorCodes.FORBIDDEN,
        'Only the project Owner, assigned Mentor, or Department HOD can manage mentor assignment',
      );
    }
  }

  private assertCanReviewMilestones(access: ProjectAccessContext, actor: UnifiedActorContext): void {
    const isMentor = access.memberRole === 'MENTOR';
    const isHod = access.isHodOfDept && actor.roles.includes('HOD');
    if (!isMentor && !isHod) {
      throw new AppError(
        403,
        ErrorCodes.FORBIDDEN,
        'Only the assigned Faculty Mentor or Department HOD can approve milestones or submit faculty feedback',
      );
    }
  }

  async getDepartments(actor: UnifiedActorContext) {
    const profile = await researchRepository.resolveActorProfile(actor);
    if (!profile.collegeId) {
      throw new AppError(403, ErrorCodes.TENANT_MISMATCH, 'User is not associated with any college');
    }
    const departments = await memoryCache.getOrSet(
      `res:depts:${profile.collegeId}`,
      () => researchRepository.listCollegeDepartments(profile.collegeId!),
      120,
    );
    return {
      defaultDepartmentId: profile.departmentId,
      departments,
    };
  }

  async getDirectory(
    actor: UnifiedActorContext,
    filters: { role?: 'STUDENT' | 'FACULTY' | 'HOD' | 'ALL'; departmentId?: string; myClassOnly?: boolean; q?: string },
  ) {
    const profile = await researchRepository.resolveActorProfile(actor);
    if (!profile.collegeId) {
      throw new AppError(403, ErrorCodes.TENANT_MISMATCH, 'User is not associated with any college');
    }
    const fetchUsers = () =>
      researchRepository.searchCollegeDirectory(profile.collegeId!, {
        ...filters,
        actorUid: actor.firebaseUid,
      });

    const users = filters.q?.trim()
      ? await fetchUsers()
      : await memoryCache.getOrSet(
          `res:dir:${profile.collegeId}:${filters.role || 'ALL'}:${filters.myClassOnly ? actor.firebaseUid : 'all'}:${filters.departmentId || 'all'}`,
          fetchUsers,
          60,
        );

    return users.map((u) => ({
      uid: u.uid,
      email: u.email,
      displayName: u.display_name || u.email.split('@')[0],
      role: u.role,
      departmentId: u.department_id,
      registerNumber: u.register_number,
    }));
  }

  async getDepartmentOverview(actor: UnifiedActorContext) {
    const profile = await researchRepository.resolveActorProfile(actor);
    if (!profile.collegeId) {
      throw new AppError(403, ErrorCodes.TENANT_MISMATCH, 'User is not associated with any college');
    }
    if (!actor.roles.some((r) => ['HOD', 'FACULTY', 'COLLEGE_ADMIN', 'SUPER_ADMIN'].includes(r))) {
      throw new AppError(403, ErrorCodes.INSUFFICIENT_ROLE, 'Only Faculty or HOD can view department research analytics');
    }
    return researchRepository.getDepartmentOverview(profile.collegeId, profile.departmentId);
  }

  async createProject(
    actor: UnifiedActorContext,
    input: {
      title: string;
      abstract: string;
      domain: string;
      departmentId?: string;
      classId?: string | null;
      mentorFacultyUid?: string | null;
      coAuthorUids: string[];
      seedDefaultMilestones: boolean;
    },
  ): Promise<ResearchProjectSummaryDTO> {
    const isFacultyOrAbove = actor.roles.some((r) =>
      ['FACULTY', 'HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'].includes(r),
    );
    if (!isFacultyOrAbove) {
      throw new AppError(
        403,
        ErrorCodes.INSUFFICIENT_ROLE,
        'Only Class Incharge, Faculty, or HOD can create research projects',
      );
    }

    const profile = await researchRepository.resolveActorProfile(actor);
    if (!profile.collegeId) {
      throw new AppError(403, ErrorCodes.TENANT_MISMATCH, 'User is not associated with any college');
    }

    const departmentId = input.departmentId || profile.departmentId;
    if (!departmentId) {
      throw new AppError(
        400,
        ErrorCodes.VALIDATION_ERROR,
        'Department selection is required to create a research project',
      );
    }

    return researchRepository.createProject({
      collegeId: profile.collegeId,
      ownerUid: actor.firebaseUid,
      departmentId,
      classId: input.classId ?? null,
      title: input.title,
      abstract: input.abstract,
      domain: input.domain,
      mentorFacultyUid: input.mentorFacultyUid ?? null,
      coAuthorUids: input.coAuthorUids,
      seedDefaultMilestones: input.seedDefaultMilestones,
    });
  }

  async listProjects(
    actor: UnifiedActorContext,
    query: {
      scope: 'my' | 'mentored' | 'department';
      status?: ProjectStatus;
      search?: string;
      page: number;
      limit: number;
    },
  ) {
    const profile = await researchRepository.resolveActorProfile(actor);
    if (!profile.collegeId) {
      throw new AppError(403, ErrorCodes.TENANT_MISMATCH, 'User is not associated with any college');
    }

    const skip = (query.page - 1) * query.limit;
    const isHod = actor.roles.includes('HOD');
    const isFacultyOrHod = actor.roles.some((r) => ['FACULTY', 'HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'].includes(r));

    return researchRepository.listProjects({
      collegeId: profile.collegeId,
      actorUid: actor.firebaseUid,
      actorDeptId: profile.departmentId,
      isHod,
      isFacultyOrHod,
      scope: query.scope,
      status: query.status,
      search: query.search,
      skip,
      limit: query.limit,
    });
  }

  async getProjectById(projectId: string, actor: UnifiedActorContext): Promise<ResearchProjectDetailDTO> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);
    const key = projectCacheKey(access.project.collegeId, projectId);

    // Cache project detail snapshot briefly, while preserving actor's own myRole
    const detail = await memoryCache.getOrSet(
      key,
      () => researchRepository.getProjectDetail(projectId, access),
      PROJECT_DETAIL_CACHE_TTL,
    );

    return {
      ...detail,
      myRole: access.effectiveRole,
    };
  }

  async updateProject(
    projectId: string,
    actor: UnifiedActorContext,
    patch: {
      title?: string;
      abstract?: string;
      domain?: string;
      status?: ProjectStatus;
      mentorFacultyUid?: string | null;
    },
  ): Promise<ResearchProjectDetailDTO> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);

    const canUpdate =
      access.memberRole === 'OWNER' ||
      access.memberRole === 'MENTOR' ||
      access.isHodOfDept;
    if (!canUpdate) {
      throw new AppError(
        403,
        ErrorCodes.FORBIDDEN,
        'Only project Owner, Mentor, or Department HOD can update project details',
      );
    }

    await researchRepository.updateProject(projectId, access.project.collegeId, patch);
    this.invalidateProjectCache(access.project.collegeId, projectId);
    return this.getProjectById(projectId, actor);
  }

  async createCustomRole(
    projectId: string,
    actor: UnifiedActorContext,
    input: { name: string; description?: string; permissionsLevel: 'CO_AUTHOR' | 'REVIEWER' },
  ): Promise<ResearchCustomRoleDTO> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);
    const canManageRoles =
      access.memberRole === 'OWNER' ||
      access.memberRole === 'MENTOR' ||
      access.isHodOfDept;
    if (!canManageRoles) {
      throw new AppError(
        403,
        ErrorCodes.FORBIDDEN,
        'Only project Owner, Class Incharge / Mentor, or HOD can create project roles',
      );
    }
    const created = await researchRepository.createCustomRole(projectId, actor.firebaseUid, input);
    this.invalidateProjectCache(access.project.collegeId, projectId);
    return created;
  }

  async deleteCustomRole(projectId: string, roleId: string, actor: UnifiedActorContext): Promise<void> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);
    const canManageRoles =
      access.memberRole === 'OWNER' ||
      access.memberRole === 'MENTOR' ||
      access.isHodOfDept;
    if (!canManageRoles) {
      throw new AppError(
        403,
        ErrorCodes.FORBIDDEN,
        'Only project Owner, Class Incharge / Mentor, or HOD can delete project roles',
      );
    }
    await researchRepository.deleteCustomRole(projectId, roleId);
    this.invalidateProjectCache(access.project.collegeId, projectId);
  }

  async addMember(
    projectId: string,
    actor: UnifiedActorContext,
    input: { userUid: string; memberRole: 'CO_AUTHOR' | 'MENTOR' | 'REVIEWER'; customRoleId?: string | null },
  ): Promise<ResearchProjectMemberDTO> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);

    if (input.memberRole === 'MENTOR') {
      this.assertCanAssignMentor(access);
    } else {
      this.assertOwnerOnly(access, 'Only the project Owner can invite or add team members');
    }

    const member = await researchRepository.addMember(
      projectId,
      access.project.collegeId,
      input.userUid,
      input.memberRole,
      input.customRoleId ?? null,
    );
    this.invalidateProjectCache(access.project.collegeId, projectId);
    return member;
  }

  async updateMemberRole(
    projectId: string,
    targetUserUid: string,
    actor: UnifiedActorContext,
    input: { memberRole: 'CO_AUTHOR' | 'REVIEWER'; customRoleId?: string | null },
  ): Promise<ResearchProjectMemberDTO> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);
    this.assertOwnerOnly(access, 'Only the project Owner can change member roles');

    const updated = await researchRepository.updateMemberRole(
      projectId,
      targetUserUid,
      access.project.ownerUid,
      input.memberRole,
      input.customRoleId ?? null,
    );
    this.invalidateProjectCache(access.project.collegeId, projectId);
    return updated;
  }

  async assignMentor(
    projectId: string,
    actor: UnifiedActorContext,
    mentorFacultyUid: string | null,
  ): Promise<ResearchProjectDetailDTO> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);
    this.assertCanAssignMentor(access);

    await researchRepository.assignMentor(
      projectId,
      access.project.collegeId,
      mentorFacultyUid,
      access.project.ownerUid,
    );
    this.invalidateProjectCache(access.project.collegeId, projectId);
    return this.getProjectById(projectId, actor);
  }

  async transferOwnership(
    projectId: string,
    actor: UnifiedActorContext,
    newOwnerUid: string,
  ): Promise<ResearchProjectDetailDTO> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);
    this.assertOwnerOnly(access, 'Only the current project Owner can transfer ownership');

    await researchRepository.transferOwnership(projectId, access.project.ownerUid, newOwnerUid);
    this.invalidateProjectCache(access.project.collegeId, projectId);
    return this.getProjectById(projectId, actor);
  }

  async removeMember(projectId: string, targetUserUid: string, actor: UnifiedActorContext): Promise<void> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);

    if (targetUserUid === access.project.mentorFacultyUid) {
      this.assertCanAssignMentor(access);
    } else {
      this.assertOwnerOnly(access, 'Only the project Owner can remove team members');
    }

    await researchRepository.removeMember(projectId, targetUserUid, access.project.ownerUid);
    this.invalidateProjectCache(access.project.collegeId, projectId);
  }

  async listMilestones(projectId: string, actor: UnifiedActorContext): Promise<ResearchMilestoneDTO[]> {
    const profile = await researchRepository.resolveActorProfile(actor);
    await researchRepository.getProjectAccess(projectId, actor, profile);
    return researchRepository.listMilestones(projectId);
  }

  async createMilestone(
    projectId: string,
    actor: UnifiedActorContext,
    input: { title: string; description?: string; dueDate?: string },
  ): Promise<ResearchMilestoneDTO> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);
    if (
      access.memberRole !== 'OWNER' &&
      access.memberRole !== 'CO_AUTHOR' &&
      access.memberRole !== 'MENTOR' &&
      !access.isHodOfDept
    ) {
      throw new AppError(403, ErrorCodes.FORBIDDEN, 'Insufficient permissions to create milestones');
    }

    const created = await researchRepository.createMilestone(projectId, input);
    this.invalidateProjectCache(access.project.collegeId, projectId);
    return created;
  }

  async updateMilestone(
    projectId: string,
    milestoneId: string,
    actor: UnifiedActorContext,
    patch: {
      title?: string;
      description?: string | null;
      dueDate?: string | null;
      status?: MilestoneStatus;
      facultyFeedback?: string | null;
    },
  ): Promise<ResearchMilestoneDTO> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);

    const isReviewAction =
      patch.facultyFeedback !== undefined ||
      patch.status === 'APPROVED' ||
      patch.status === 'REVISION_REQUIRED';

    if (isReviewAction) {
      this.assertCanReviewMilestones(access, actor);
    } else if (
      access.memberRole !== 'OWNER' &&
      access.memberRole !== 'CO_AUTHOR' &&
      access.memberRole !== 'MENTOR' &&
      !access.isHodOfDept
    ) {
      throw new AppError(403, ErrorCodes.FORBIDDEN, 'Insufficient permissions to update milestone');
    }

    const updated = await researchRepository.updateMilestone(projectId, milestoneId, patch);
    this.invalidateProjectCache(access.project.collegeId, projectId);
    return updated;
  }

  async listDocuments(projectId: string, actor: UnifiedActorContext): Promise<ResearchDocumentDTO[]> {
    const detail = await this.getProjectById(projectId, actor);
    return detail.documents;
  }

  async uploadNewDocument(
    projectId: string,
    actor: UnifiedActorContext,
    input: { title: string; docType: DocumentType; changelog?: string; file: Express.Multer.File },
  ): Promise<ResearchDocumentDTO> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);
    this.assertCanEditArtifacts(access);

    const doc = await documentVersionerService.createDocumentWithInitialVersion({
      collegeId: access.project.collegeId,
      projectId,
      uploadedByUid: actor.firebaseUid,
      title: input.title,
      docType: input.docType,
      changelog: input.changelog,
      file: input.file,
    });

    this.invalidateProjectCache(access.project.collegeId, projectId);
    return doc;
  }

  async uploadDocumentVersion(
    documentId: string,
    actor: UnifiedActorContext,
    input: { changelog?: string; file: Express.Multer.File },
  ): Promise<ResearchDocumentVersionDTO> {
    const projectId = await researchRepository.getDocumentProjectId(documentId);
    if (!projectId) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Research document not found');
    }

    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);
    this.assertCanEditArtifacts(access);

    const version = await documentVersionerService.addNewDocumentVersion({
      collegeId: access.project.collegeId,
      projectId,
      documentId,
      uploadedByUid: actor.firebaseUid,
      changelog: input.changelog,
      file: input.file,
    });

    this.invalidateProjectCache(access.project.collegeId, projectId);
    return version;
  }

  async lookupCitations(query: { doi?: string; q?: string }) {
    if (query.doi) {
      return citationVerifierService.lookupByDoi(query.doi);
    }
    return citationVerifierService.searchWorks(query.q || '');
  }

  async listCitations(projectId: string, actor: UnifiedActorContext): Promise<ResearchCitationDTO[]> {
    const profile = await researchRepository.resolveActorProfile(actor);
    await researchRepository.getProjectAccess(projectId, actor, profile);
    return researchRepository.listCitations(projectId);
  }

  async addCitation(
    projectId: string,
    actor: UnifiedActorContext,
    input: {
      doi?: string | null;
      sourceProvider: 'CROSSREF' | 'OPENALEX' | 'MANUAL_VERIFIED';
      title: string;
      authors: string[];
      venue?: string | null;
      publishedYear?: number | null;
      sourceUrl?: string | null;
      verifiedMetadata: Record<string, unknown>;
      bibtex?: string | null;
      aiSummary?: string | null;
    },
  ): Promise<ResearchCitationDTO> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);
    this.assertCanEditArtifacts(access);

    const normDoi = input.doi ? normalizeDoi(input.doi) : null;
    const bibtex =
      input.bibtex ||
      buildBibtex({
        doi: normDoi,
        title: input.title,
        authors: input.authors,
        venue: input.venue,
        publishedYear: input.publishedYear,
        sourceUrl: input.sourceUrl,
      });

    const verifiedMetadata = {
      ...(input.verifiedMetadata || {}),
      sourceProvider: input.sourceProvider,
      ...(input.sourceProvider === 'MANUAL_VERIFIED'
        ? { manualEntryWarning: 'Unverified External DOI — Manual Entry', enteredByUid: actor.firebaseUid }
        : {}),
    };

    const citation = await researchRepository.addCitation(projectId, {
      ...input,
      doi: normDoi,
      bibtex,
      verifiedMetadata,
    });
    this.invalidateProjectCache(access.project.collegeId, projectId);
    return citation;
  }

  async deleteCitation(projectId: string, citationId: string, actor: UnifiedActorContext): Promise<void> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);
    this.assertCanEditArtifacts(access);

    await researchRepository.deleteCitation(projectId, citationId);
    this.invalidateProjectCache(access.project.collegeId, projectId);
  }

  async listNotes(projectId: string, actor: UnifiedActorContext): Promise<ResearchNoteDTO[]> {
    const profile = await researchRepository.resolveActorProfile(actor);
    await researchRepository.getProjectAccess(projectId, actor, profile);
    return researchRepository.listNotes(projectId);
  }

  async createNote(
    projectId: string,
    actor: UnifiedActorContext,
    input: { title: string; markdownBody: string; tags: string[] },
  ): Promise<ResearchNoteDTO> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);
    this.assertCanEditArtifacts(access);

    const note = await researchRepository.createNote(projectId, actor.firebaseUid, input);
    this.invalidateProjectCache(access.project.collegeId, projectId);
    return { ...note, authorName: profile.displayName };
  }

  async updateNote(
    projectId: string,
    noteId: string,
    actor: UnifiedActorContext,
    patch: { title?: string; markdownBody?: string; tags?: string[] },
  ): Promise<ResearchNoteDTO> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);
    this.assertCanEditArtifacts(access);

    const note = await researchRepository.updateNote(projectId, noteId, patch);
    this.invalidateProjectCache(access.project.collegeId, projectId);
    return note;
  }

  async deleteNote(projectId: string, noteId: string, actor: UnifiedActorContext): Promise<void> {
    const profile = await researchRepository.resolveActorProfile(actor);
    const access = await researchRepository.getProjectAccess(projectId, actor, profile);
    this.assertCanEditArtifacts(access);

    await researchRepository.deleteNote(projectId, noteId);
    this.invalidateProjectCache(access.project.collegeId, projectId);
  }

  async runAiAssist(
    projectId: string,
    actor: UnifiedActorContext,
    input: {
      mode: ResearchAiMode;
      documentText?: string;
      focusPrompt?: string;
      includeProjectCitations?: boolean;
    },
  ) {
    const detail = await this.getProjectById(projectId, actor);
    return researchAiService.assist({
      tenantId: detail.collegeId,
      userId: actor.firebaseUid,
      project: detail,
      mode: input.mode,
      documentText: input.documentText,
      focusPrompt: input.focusPrompt,
      includeProjectCitations: input.includeProjectCitations,
    });
  }
}

export const researchService = new ResearchService();
