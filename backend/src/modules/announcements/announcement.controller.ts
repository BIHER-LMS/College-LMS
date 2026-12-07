import { Request, Response, NextFunction } from 'express';
import { announcementService } from './announcement.service';
import { sendSuccess, sendError, ErrorCodes } from '../../utils/response';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';

export class AnnouncementController {
  async getAnnouncements(req: Request, res: Response, next: NextFunction) {
    try {
      const authReq = req as AuthenticatedRequest;
      const isSuperAdmin = authReq.user?.roles?.some((r) => r.name === 'SUPER_ADMIN');
      const collegeId = isSuperAdmin
        ? ((req.query.college_id as string) || authReq.user?.collegeId || '')
        : (authReq.user?.collegeId || '');

      if (!collegeId && !isSuperAdmin) {
        return sendError(res, 403, ErrorCodes.TENANT_MISMATCH, 'User is not associated with any college');
      }

      const role = authReq.user?.roles?.[0]?.name || (req.query.role as string);
      const isClassIncharge = req.query.isClassIncharge === 'true';
      const targetAudience = req.query.targetAudience as string | undefined;
      const category = req.query.category as string | undefined;
      const search = req.query.search as string | undefined;
      const isActiveOnly = req.query.includeInactive === 'true' ? false : true;

      const data = await announcementService.getAnnouncements(collegeId, {
        role,
        isClassIncharge,
        targetAudience,
        category,
        search,
        isActiveOnly,
      });

      res.setHeader('Cache-Control', 'private, no-cache');
      return sendSuccess(res, data, 200);
    } catch (err) {
      return next(err);
    }
  }

  async createAnnouncement(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const isSuperAdmin = req.user?.roles?.some((r) => r.name === 'SUPER_ADMIN');
      const collegeId = isSuperAdmin
        ? ((req.body.college_id as string) || req.user?.collegeId)
        : req.user?.collegeId;

      if (!collegeId) {
        return sendError(res, 403, ErrorCodes.TENANT_MISMATCH, 'Tenant college context required');
      }

      const { title, description, image_url, target_audience, category, priority, is_pinned, is_active, expires_at } = req.body;

      if (!title || typeof title !== 'string' || title.trim().length === 0) {
        return sendError(res, 400, ErrorCodes.VALIDATION_ERROR, 'Title is required');
      }

      if (!description || typeof description !== 'string' || description.trim().length === 0) {
        return sendError(res, 400, ErrorCodes.VALIDATION_ERROR, 'Description is required');
      }

      if (!Array.isArray(target_audience) || target_audience.length === 0) {
        return sendError(res, 400, ErrorCodes.VALIDATION_ERROR, 'At least one target audience must be selected (HOD, FACULTY, CLASS_INCHARGE, STUDENT)');
      }

      const createdByName = req.body.author_name || req.user?.email?.split('@')[0] || 'College Administration';
      const createdByUid = req.user?.firebaseUid || req.user?.id || null;

      const created = await announcementService.createAnnouncement(collegeId, {
        title,
        description,
        image_url,
        target_audience,
        category,
        priority,
        is_pinned,
        is_active,
        expires_at,
        created_by_uid: createdByUid,
        created_by_name: createdByName,
      });

      return sendSuccess(res, created, 201);
    } catch (err) {
      return next(err);
    }
  }

  async updateAnnouncement(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const isSuperAdmin = req.user?.roles?.some((r) => r.name === 'SUPER_ADMIN');
      const collegeId = isSuperAdmin ? ((req.body.college_id as string) || req.user?.collegeId) : req.user?.collegeId;

      if (!collegeId && !isSuperAdmin) {
        return sendError(res, 403, ErrorCodes.TENANT_MISMATCH, 'Tenant college context required');
      }

      const updated = await announcementService.updateAnnouncement(id, collegeId || '', req.body);
      if (!updated) {
        return sendError(res, 404, ErrorCodes.NOT_FOUND, 'Announcement not found');
      }

      return sendSuccess(res, updated, 200);
    } catch (err) {
      return next(err);
    }
  }

  async deleteAnnouncement(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const isSuperAdmin = req.user?.roles?.some((r) => r.name === 'SUPER_ADMIN');
      const collegeId = isSuperAdmin ? ((req.query.college_id as string) || req.user?.collegeId) : req.user?.collegeId;

      if (!collegeId && !isSuperAdmin) {
        return sendError(res, 403, ErrorCodes.TENANT_MISMATCH, 'Tenant college context required');
      }

      const success = await announcementService.deleteAnnouncement(id, collegeId || '');
      if (!success) {
        return sendError(res, 404, ErrorCodes.NOT_FOUND, 'Announcement not found or already deleted');
      }

      return sendSuccess(res, { deleted: true, id }, 200);
    } catch (err) {
      return next(err);
    }
  }
}

export const announcementController = new AnnouncementController();
