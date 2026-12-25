import { Router } from 'express';
import {
  authenticateFirebaseUser,
  requireUser,
  type AuthenticatedRequest,
} from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/rbac.middleware';
import { requireTenant } from '../../middleware/tenant.middleware';
import { heavyComputeRateLimiter } from '../../shared/http/rateLimiters';
import { timetableOptimizerController } from './timetableOptimizer.controller';

const router = Router();

router.use(authenticateFirebaseUser, requireUser, requireTenant());

// Academic Rooms Management (FR-TT-01)
router.get(
  '/rooms',
  requireRole('HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) => timetableOptimizerController.listRooms(req as AuthenticatedRequest, res, next),
);

router.post(
  '/rooms',
  requireRole('HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) =>
    timetableOptimizerController.createRoom(req as AuthenticatedRequest, res, next),
);

router.patch(
  '/rooms/:roomId',
  requireRole('HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) =>
    timetableOptimizerController.updateRoom(req as AuthenticatedRequest, res, next),
);

// Faculty Availability Management (FR-TT-02)
router.get(
  '/availability',
  requireRole('FACULTY', 'HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) =>
    timetableOptimizerController.listAvailability(req as AuthenticatedRequest, res, next),
);

router.put(
  '/availability',
  requireRole('FACULTY', 'HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) =>
    timetableOptimizerController.upsertOwnAvailability(req as AuthenticatedRequest, res, next),
);

router.put(
  '/availability/:facultyUid',
  requireRole('FACULTY', 'HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) =>
    timetableOptimizerController.upsertFacultyAvailability(req as AuthenticatedRequest, res, next),
);

// Solver Runs & Versioning (FR-TT-03..07)
router.post(
  '/runs',
  requireRole('HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  heavyComputeRateLimiter,
  (req, res, next) =>
    timetableOptimizerController.generateRun(req as AuthenticatedRequest, res, next),
);

router.get(
  '/runs',
  requireRole('HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) => timetableOptimizerController.listRuns(req as AuthenticatedRequest, res, next),
);

router.get(
  '/runs/:runId',
  requireRole('HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) =>
    timetableOptimizerController.getRunById(req as AuthenticatedRequest, res, next),
);

router.post(
  '/runs/:runId/validate-move',
  requireRole('HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) =>
    timetableOptimizerController.validateMove(req as AuthenticatedRequest, res, next),
);

router.patch(
  '/runs/:runId/slots/:slotId',
  requireRole('HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) =>
    timetableOptimizerController.updateSlot(req as AuthenticatedRequest, res, next),
);

router.get(
  '/runs/:runId/alternatives',
  requireRole('HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) =>
    timetableOptimizerController.getAlternatives(req as AuthenticatedRequest, res, next),
);

router.post(
  '/runs/:runId/publish',
  requireRole('HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) =>
    timetableOptimizerController.publishRun(req as AuthenticatedRequest, res, next),
);

router.post(
  '/runs/:runId/rollback',
  requireRole('HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) =>
    timetableOptimizerController.rollbackRun(req as AuthenticatedRequest, res, next),
);

// Faculty Substitutions (FR-TT-08)
router.get(
  '/substitutions/suggestions',
  requireRole('HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) =>
    timetableOptimizerController.getSubstitutionSuggestions(req as AuthenticatedRequest, res, next),
);

router.get(
  '/substitutions',
  requireRole('FACULTY', 'HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) =>
    timetableOptimizerController.listSubstitutions(req as AuthenticatedRequest, res, next),
);

router.post(
  '/substitutions',
  requireRole('HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) =>
    timetableOptimizerController.createSubstitution(req as AuthenticatedRequest, res, next),
);

router.delete(
  '/substitutions/:substitutionId',
  requireRole('HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'),
  (req, res, next) =>
    timetableOptimizerController.deleteSubstitution(req as AuthenticatedRequest, res, next),
);

export default router;
