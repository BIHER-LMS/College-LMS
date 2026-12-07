import { Router } from 'express';
import { announcementController } from './announcement.controller';
import { authenticateFirebaseUser, requireUser, AuthenticatedRequest } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/rbac.middleware';
import { requireTenant } from '../../middleware/tenant.middleware';

const router = Router();

router.use(authenticateFirebaseUser, requireUser, requireTenant());

// GET announcements: tenant-scoped for authenticated LMS users
router.get('/', (req, res, next) =>
  announcementController.getAnnouncements(req, res, next)
);

// POST, PUT, DELETE: restricted to authorized academic/admin roles
router.post('/', requireRole('COLLEGE_ADMIN', 'HOD', 'FACULTY', 'SUPER_ADMIN'), (req, res, next) =>
  announcementController.createAnnouncement(req as AuthenticatedRequest, res, next)
);

router.put('/:id', requireRole('COLLEGE_ADMIN', 'HOD', 'FACULTY', 'SUPER_ADMIN'), (req, res, next) =>
  announcementController.updateAnnouncement(req as AuthenticatedRequest, res, next)
);

router.delete('/:id', requireRole('COLLEGE_ADMIN', 'HOD', 'FACULTY', 'SUPER_ADMIN'), (req, res, next) =>
  announcementController.deleteAnnouncement(req as AuthenticatedRequest, res, next)
);

export default router;
