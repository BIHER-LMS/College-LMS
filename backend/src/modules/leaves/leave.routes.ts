import { Router } from 'express';
import { leaveController } from './leave.controller';
import { authenticateFirebaseUser, requireUser, AuthenticatedRequest } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/rbac.middleware';
import { requireTenant } from '../../middleware/tenant.middleware';

const router = Router();

router.use(authenticateFirebaseUser, requireUser, requireTenant());

// 1. Student applies for leave
router.post('/', requireRole('STUDENT'), (req, res, next) =>
  leaveController.applyLeave(req as AuthenticatedRequest, res, next)
);

// 2. Student views their own leaves
router.get('/my', requireRole('STUDENT'), (req, res, next) =>
  leaveController.getMyLeaves(req as AuthenticatedRequest, res, next)
);

// 3. Faculty / Class Incharge views leaves for a class in their tenant
router.get('/class/:classId', requireRole('FACULTY', 'HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'), (req, res, next) =>
  leaveController.getClassLeaves(req as AuthenticatedRequest, res, next)
);

// 4. Class Incharge reviews (Approve / Reject) a leave
router.patch('/:id/review', requireRole('FACULTY', 'HOD', 'COLLEGE_ADMIN'), (req, res, next) =>
  leaveController.reviewLeave(req as AuthenticatedRequest, res, next)
);

export default router;
