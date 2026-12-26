import { Router, type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { authenticateFirebaseUser, requireUser } from '../../middleware/auth.middleware';
import { requireTenant } from '../../middleware/tenant.middleware';
import { validate } from '../../middleware/validation.middleware';
import { createFeatureRateLimiter } from '../../shared/http/rateLimiters';
import { AppError } from '../../utils/errors';
import { ErrorCodes } from '../../utils/response';
import { researchController } from './research.controller';
import { uploadResearchMemory } from './services/documentVersioner';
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

const router = Router();

function handleResearchUpload(req: Request, res: Response, next: NextFunction): void {
  uploadResearchMemory.single('file')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      const msg =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'File exceeds the 25 MB maximum upload limit for research documents'
          : err.message;
      next(new AppError(400, ErrorCodes.VALIDATION_ERROR, msg));
      return;
    }
    next(err);
  });
}

const citationLookupLimiter = createFeatureRateLimiter({
  max: 20,
  message: 'Scholarly citation lookup limit (20/min) exceeded. Please wait briefly.',
});

const researchAiLimiter = createFeatureRateLimiter({
  max: 10,
  message: 'Research AI assistant limit (10/min) exceeded. Please wait briefly.',
});

// All Research Workspace routes require authenticated, onboarded, college-scoped users
router.use(authenticateFirebaseUser, requireUser, requireTenant());

// Lookups & Department Governance Overview
router.get('/departments', (req, res, next) => researchController.getDepartments(req, res, next));
router.get('/directory', validate(directoryQuerySchema, 'query'), (req, res, next) =>
  researchController.getDirectory(req, res, next),
);
router.get('/overview', (req, res, next) => researchController.getDepartmentOverview(req, res, next));

// Verified Citation Lookup (Crossref / OpenAlex)
router.get(
  '/citations/lookup',
  citationLookupLimiter,
  validate(citationLookupQuerySchema, 'query'),
  (req, res, next) => researchController.lookupCitations(req, res, next),
);

// Projects CRUD
router.get('/projects', validate(listProjectsQuerySchema, 'query'), (req, res, next) =>
  researchController.listProjects(req, res, next),
);
router.post('/projects', validate(createProjectSchema, 'body'), (req, res, next) =>
  researchController.createProject(req, res, next),
);
router.get('/projects/:id', validate(uuidParamSchema, 'params'), (req, res, next) =>
  researchController.getProjectById(req, res, next),
);
router.patch(
  '/projects/:id',
  validate(uuidParamSchema, 'params'),
  validate(updateProjectSchema, 'body'),
  (req, res, next) => researchController.updateProject(req, res, next),
);

// Custom Project Roles & Team Members, Ownership & Mentor Assignment
router.post(
  '/projects/:id/roles',
  validate(uuidParamSchema, 'params'),
  validate(createCustomRoleSchema, 'body'),
  (req, res, next) => researchController.createCustomRole(req, res, next),
);
router.delete(
  '/projects/:id/roles/:roleId',
  validate(roleIdParamSchema, 'params'),
  (req, res, next) => researchController.deleteCustomRole(req, res, next),
);
router.post(
  '/projects/:id/members',
  validate(uuidParamSchema, 'params'),
  validate(addMemberSchema, 'body'),
  (req, res, next) => researchController.addMember(req, res, next),
);
router.patch(
  '/projects/:id/members/:userUid',
  validate(uuidParamSchema, 'params'),
  validate(updateMemberRoleSchema, 'body'),
  (req, res, next) => researchController.updateMemberRole(req, res, next),
);
router.delete(
  '/projects/:id/members/:userUid',
  validate(uuidParamSchema, 'params'),
  (req, res, next) => researchController.removeMember(req, res, next),
);
router.patch(
  '/projects/:id/mentor',
  validate(uuidParamSchema, 'params'),
  validate(assignMentorSchema, 'body'),
  (req, res, next) => researchController.assignMentor(req, res, next),
);
router.post(
  '/projects/:id/transfer-ownership',
  validate(uuidParamSchema, 'params'),
  validate(transferOwnershipSchema, 'body'),
  (req, res, next) => researchController.transferOwnership(req, res, next),
);

// Milestones
router.get('/projects/:id/milestones', validate(uuidParamSchema, 'params'), (req, res, next) =>
  researchController.listMilestones(req, res, next),
);
router.post(
  '/projects/:id/milestones',
  validate(uuidParamSchema, 'params'),
  validate(createMilestoneSchema, 'body'),
  (req, res, next) => researchController.createMilestone(req, res, next),
);
router.patch(
  '/projects/:id/milestones/:milestoneId',
  validate(uuidParamSchema, 'params'),
  validate(updateMilestoneSchema, 'body'),
  (req, res, next) => researchController.updateMilestone(req, res, next),
);

// Versioned Documents (<= 25MB Cloudinary upload + SHA-256)
router.get('/projects/:id/documents', validate(uuidParamSchema, 'params'), (req, res, next) =>
  researchController.listDocuments(req, res, next),
);
router.post(
  '/projects/:id/documents',
  validate(uuidParamSchema, 'params'),
  handleResearchUpload,
  validate(uploadDocumentBodySchema, 'body'),
  (req, res, next) => researchController.uploadDocument(req, res, next),
);
router.post(
  '/documents/:docId/versions',
  validate(docIdParamSchema, 'params'),
  handleResearchUpload,
  validate(uploadVersionBodySchema, 'body'),
  (req, res, next) => researchController.uploadDocumentVersion(req, res, next),
);

// Project Verified Citations
router.get('/projects/:id/citations', validate(uuidParamSchema, 'params'), (req, res, next) =>
  researchController.listCitations(req, res, next),
);
router.post(
  '/projects/:id/citations',
  validate(uuidParamSchema, 'params'),
  validate(addVerifiedCitationSchema, 'body'),
  (req, res, next) => researchController.addCitation(req, res, next),
);
router.delete(
  '/projects/:id/citations/:citationId',
  validate(uuidParamSchema, 'params'),
  (req, res, next) => researchController.deleteCitation(req, res, next),
);

// Collaborative Markdown Research Notes
router.get('/projects/:id/notes', validate(uuidParamSchema, 'params'), (req, res, next) =>
  researchController.listNotes(req, res, next),
);
router.post(
  '/projects/:id/notes',
  validate(uuidParamSchema, 'params'),
  validate(createNoteSchema, 'body'),
  (req, res, next) => researchController.createNote(req, res, next),
);
router.patch(
  '/projects/:id/notes/:noteId',
  validate(uuidParamSchema, 'params'),
  validate(updateNoteSchema, 'body'),
  (req, res, next) => researchController.updateNote(req, res, next),
);
router.delete(
  '/projects/:id/notes/:noteId',
  validate(uuidParamSchema, 'params'),
  (req, res, next) => researchController.deleteNote(req, res, next),
);

// AI Literature & Presentation Assistant
router.post(
  '/projects/:id/ai/assist',
  researchAiLimiter,
  validate(uuidParamSchema, 'params'),
  validate(researchAiAssistSchema, 'body'),
  (req, res, next) => researchController.aiAssist(req, res, next),
);

export default router;
