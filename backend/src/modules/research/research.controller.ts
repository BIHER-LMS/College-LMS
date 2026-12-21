import type { Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { getUnifiedActor } from '../../shared/auth/unifiedContext';
import { sendPaginated } from '../../shared/http/apiContract';
import { sendSuccess, ErrorCodes } from '../../utils/response';
import { AppError } from '../../utils/errors';
import { researchService } from './research.service';
import {
  addMemberSchema,
  addVerifiedCitationSchema,
  assignMentorSchema,
  citationLookupQuerySchema,
  createCustomRoleSchema,
  createMilestoneSchema,
  createNoteSchema,
  createProjectSchema,
  directoryQuerySchema,
  docIdParamSchema,
  listProjectsQuerySchema,
  researchAiAssistSchema,
  roleIdParamSchema,
  transferOwnershipSchema,
  updateMemberRoleSchema,
  updateMilestoneSchema,
  updateNoteSchema,
  updateProjectSchema,
  uploadDocumentBodySchema,
  uploadVersionBodySchema,
  uuidParamSchema,
} from './research.validation';

function requireActor(req: AuthenticatedRequest) {
  const actor = getUnifiedActor(req);
  if (!actor) {
    throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'Authentication required');
  }
  return actor;
}

export class ResearchController {
  async getDepartments(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const data = await researchService.getDepartments(actor);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async getDirectory(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const filters = directoryQuerySchema.parse(req.query);
      const data = await researchService.getDirectory(actor, filters);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async getDepartmentOverview(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const data = await researchService.getDepartmentOverview(actor);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async listProjects(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const query = listProjectsQuerySchema.parse(req.query);
      const { items, total } = await researchService.listProjects(actor, query);
      sendPaginated(res, items, total, {
        page: query.page,
        limit: query.limit,
        skip: (query.page - 1) * query.limit,
      });
    } catch (err) {
      next(err);
    }
  }

  async createProject(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const body = createProjectSchema.parse(req.body);
      const created = await researchService.createProject(actor, body);
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  }

  async getProjectById(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const project = await researchService.getProjectById(id, actor);
      sendSuccess(res, project);
    } catch (err) {
      next(err);
    }
  }

  async updateProject(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const patch = updateProjectSchema.parse(req.body);
      const updated = await researchService.updateProject(id, actor, patch);
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }

  async createCustomRole(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const body = createCustomRoleSchema.parse(req.body);
      const role = await researchService.createCustomRole(id, actor, body);
      sendSuccess(res, role, 201);
    } catch (err) {
      next(err);
    }
  }

  async deleteCustomRole(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id, roleId } = roleIdParamSchema.parse(req.params);
      await researchService.deleteCustomRole(id, roleId, actor);
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  }

  async addMember(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const body = addMemberSchema.parse(req.body);
      const member = await researchService.addMember(id, actor, body);
      sendSuccess(res, member, 201);
    } catch (err) {
      next(err);
    }
  }

  async updateMemberRole(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const userUid = req.params.userUid;
      if (!userUid) {
        throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'userUid parameter is required');
      }
      const body = updateMemberRoleSchema.parse(req.body);
      const member = await researchService.updateMemberRole(id, userUid, actor, body);
      sendSuccess(res, member);
    } catch (err) {
      next(err);
    }
  }

  async assignMentor(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const body = assignMentorSchema.parse(req.body);
      const updated = await researchService.assignMentor(id, actor, body.mentorFacultyUid);
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }

  async transferOwnership(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const body = transferOwnershipSchema.parse(req.body);
      const updated = await researchService.transferOwnership(id, actor, body.newOwnerUid);
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }

  async removeMember(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const userUid = req.params.userUid;
      if (!userUid) {
        throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'userUid parameter is required');
      }
      await researchService.removeMember(id, userUid, actor);
      sendSuccess(res, { removed: true });
    } catch (err) {
      next(err);
    }
  }

  async listMilestones(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const milestones = await researchService.listMilestones(id, actor);
      sendSuccess(res, milestones);
    } catch (err) {
      next(err);
    }
  }

  async createMilestone(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const body = createMilestoneSchema.parse(req.body);
      const created = await researchService.createMilestone(id, actor, body);
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  }

  async updateMilestone(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const milestoneId = req.params.milestoneId;
      if (!milestoneId) {
        throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'milestoneId parameter is required');
      }
      const patch = updateMilestoneSchema.parse(req.body);
      const updated = await researchService.updateMilestone(id, milestoneId, actor, patch);
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }

  async listDocuments(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const docs = await researchService.listDocuments(id, actor);
      sendSuccess(res, docs);
    } catch (err) {
      next(err);
    }
  }

  async uploadDocument(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const body = uploadDocumentBodySchema.parse(req.body);
      if (!req.file) {
        throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Document file is required');
      }
      const doc = await researchService.uploadNewDocument(id, actor, {
        title: body.title,
        docType: body.docType,
        changelog: body.changelog,
        file: req.file,
      });
      sendSuccess(res, doc, 201);
    } catch (err) {
      next(err);
    }
  }

  async uploadDocumentVersion(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { docId } = docIdParamSchema.parse(req.params);
      const body = uploadVersionBodySchema.parse(req.body || {});
      if (!req.file) {
        throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Document file is required');
      }
      const version = await researchService.uploadDocumentVersion(docId, actor, {
        changelog: body.changelog,
        file: req.file,
      });
      sendSuccess(res, version, 201);
    } catch (err) {
      next(err);
    }
  }

  async lookupCitations(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      requireActor(req);
      const query = citationLookupQuerySchema.parse(req.query);
      const data = await researchService.lookupCitations(query);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async listCitations(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const data = await researchService.listCitations(id, actor);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async addCitation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const body = addVerifiedCitationSchema.parse(req.body);
      const citation = await researchService.addCitation(id, actor, body);
      sendSuccess(res, citation, 201);
    } catch (err) {
      next(err);
    }
  }

  async deleteCitation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const citationId = req.params.citationId;
      if (!citationId) {
        throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'citationId is required');
      }
      await researchService.deleteCitation(id, citationId, actor);
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  }

  async listNotes(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const notes = await researchService.listNotes(id, actor);
      sendSuccess(res, notes);
    } catch (err) {
      next(err);
    }
  }

  async createNote(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const body = createNoteSchema.parse(req.body);
      const note = await researchService.createNote(id, actor, body);
      sendSuccess(res, note, 201);
    } catch (err) {
      next(err);
    }
  }

  async updateNote(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const noteId = req.params.noteId;
      if (!noteId) {
        throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'noteId is required');
      }
      const patch = updateNoteSchema.parse(req.body);
      const note = await researchService.updateNote(id, noteId, actor, patch);
      sendSuccess(res, note);
    } catch (err) {
      next(err);
    }
  }

  async deleteNote(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const noteId = req.params.noteId;
      if (!noteId) {
        throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'noteId is required');
      }
      await researchService.deleteNote(id, noteId, actor);
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  }

  async aiAssist(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const { id } = uuidParamSchema.parse(req.params);
      const body = researchAiAssistSchema.parse(req.body);
      const result = await researchService.runAiAssist(id, actor, body);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  }
}

export const researchController = new ResearchController();
