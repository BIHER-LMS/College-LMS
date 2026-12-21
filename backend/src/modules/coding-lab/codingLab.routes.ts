import { Router } from 'express';
import { authenticateFirebaseUser, requireUser } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/rbac.middleware';
import { requireTenant } from '../../middleware/tenant.middleware';
import { validate } from '../../middleware/validation.middleware';
import { codingRunRateLimiter, createFeatureRateLimiter } from '../../shared/http/rateLimiters';
import { codingLabController } from './codingLab.controller';
import {
  codingAiDebugSchema,
  codingRunSchema,
  codingSubmitSchema,
  createCodingAssignmentSchema,
  listAssignmentsQuerySchema,
  listSubmissionsQuerySchema,
  updateCodingAssignmentSchema,
  uuidIdParamSchema,
} from './codingLab.validation';

export const codingSubmitRateLimiter = createFeatureRateLimiter({
  max: 6,
  message: 'Code submission rate limit (6/min) exceeded. Please wait briefly.',
});

export const codingAiDebugRateLimiter = createFeatureRateLimiter({
  max: 10,
  message: 'AI debug hint rate limit (10/min) exceeded. Please wait briefly.',
});

const router = Router();

// All Coding Lab routes require verified Firebase auth, onboarded user, and tenant binding
router.use(authenticateFirebaseUser, requireUser, requireTenant());

// Assignments listing & detail
router.get(
  '/assignments',
  requireRole('STUDENT', 'FACULTY', 'TRAINER', 'HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  validate(listAssignmentsQuerySchema, 'query'),
  codingLabController.listAssignments.bind(codingLabController),
);

router.post(
  '/assignments',
  requireRole('FACULTY', 'TRAINER', 'HOD', 'SUPER_ADMIN'),
  validate(createCodingAssignmentSchema, 'body'),
  codingLabController.createAssignment.bind(codingLabController),
);

router.get(
  '/assignments/:id',
  requireRole('STUDENT', 'FACULTY', 'TRAINER', 'HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  validate(uuidIdParamSchema, 'params'),
  codingLabController.getAssignment.bind(codingLabController),
);

router.patch(
  '/assignments/:id',
  requireRole('FACULTY', 'TRAINER', 'HOD', 'SUPER_ADMIN'),
  validate(uuidIdParamSchema, 'params'),
  validate(updateCodingAssignmentSchema, 'body'),
  codingLabController.updateAssignment.bind(codingLabController),
);

// Code execution: practice / custom stdin (10 req/min/user)
router.post(
  '/run',
  requireRole('STUDENT', 'FACULTY', 'TRAINER', 'SUPER_ADMIN'),
  codingRunRateLimiter,
  validate(codingRunSchema, 'body'),
  codingLabController.runPractice.bind(codingLabController),
);

// Code execution: graded submission (6 req/min/user)
router.post(
  '/assignments/:id/submit',
  requireRole('STUDENT', 'FACULTY', 'TRAINER', 'SUPER_ADMIN'),
  codingSubmitRateLimiter,
  validate(uuidIdParamSchema, 'params'),
  validate(codingSubmitSchema, 'body'),
  codingLabController.submitSolution.bind(codingLabController),
);

// Submission history & single submission detail (private, no-store)
router.get(
  '/assignments/:id/submissions',
  requireRole('STUDENT', 'FACULTY', 'TRAINER', 'HOD', 'SUPER_ADMIN'),
  validate(uuidIdParamSchema, 'params'),
  validate(listSubmissionsQuerySchema, 'query'),
  codingLabController.listSubmissions.bind(codingLabController),
);

router.get(
  '/submissions/:id',
  requireRole('STUDENT', 'FACULTY', 'TRAINER', 'HOD', 'SUPER_ADMIN'),
  validate(uuidIdParamSchema, 'params'),
  codingLabController.getSubmission.bind(codingLabController),
);

// Socratic AI Debug Hint / Explanation (10 req/min/user)
router.post(
  '/ai/debug',
  requireRole('STUDENT', 'FACULTY', 'TRAINER', 'SUPER_ADMIN'),
  codingAiDebugRateLimiter,
  validate(codingAiDebugSchema, 'body'),
  codingLabController.requestAiDebug.bind(codingLabController),
);

// Assignment analytics (Faculty, HOD, College Admin read)
router.get(
  '/assignments/:id/analytics',
  requireRole('FACULTY', 'TRAINER', 'HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  validate(uuidIdParamSchema, 'params'),
  codingLabController.getAnalytics.bind(codingLabController),
);

export default router;
