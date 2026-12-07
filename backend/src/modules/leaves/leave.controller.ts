import { Response, NextFunction } from 'express';
import { leaveService } from './leave.service';
import { sendSuccess, sendError, ErrorCodes } from '../../utils/response';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import prisma from '../../config/database';

export class LeaveController {
  async applyLeave(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const studentUid = req.user?.firebaseUid || req.firebaseUid;
      if (!studentUid) {
        return sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Authentication required to apply for leave');
      }

      const { reason_category, explanation, from_date, to_date } = req.body;
      const created = await leaveService.applyLeave(studentUid, {
        reason_category,
        explanation,
        from_date,
        to_date,
      });

      return sendSuccess(res, created, 201);
    } catch (err) {
      return next(err);
    }
  }

  async getMyLeaves(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const studentUid = req.user?.firebaseUid || req.firebaseUid;
      if (!studentUid) {
        return sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Authentication required');
      }

      const list = await leaveService.getStudentLeaves(studentUid);
      return sendSuccess(res, list, 200);
    } catch (err) {
      return next(err);
    }
  }

  async getClassLeaves(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { classId } = req.params;
      if (!classId) {
        return sendError(res, 400, ErrorCodes.VALIDATION_ERROR, 'classId is required');
      }

      const isSuperAdmin = req.user?.roles?.some((r) => r.name === 'SUPER_ADMIN');
      if (!isSuperAdmin) {
        const cls = await prisma.class.findUnique({
          where: { id: classId },
          include: { batch: { include: { program: { include: { department: true } } } } },
        });
        if (!cls || cls.batch?.program?.department?.college_id !== req.user?.collegeId) {
          return sendError(res, 404, ErrorCodes.NOT_FOUND, 'Class not found in your college');
        }
      }

      const date = req.query.date as string | undefined;
      const status = req.query.status as string | undefined;

      const list = await leaveService.getClassLeaves(classId, { date, status });
      return sendSuccess(res, list, 200);
    } catch (err) {
      return next(err);
    }
  }

  async reviewLeave(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const facultyUid = req.user?.firebaseUid || req.firebaseUid;
      if (!facultyUid) {
        return sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Faculty authentication required');
      }

      const { status, remarks } = req.body;
      const updated = await leaveService.reviewLeave(id, facultyUid, {
        status,
        remarks,
      });

      return sendSuccess(res, updated, 200);
    } catch (err) {
      return next(err);
    }
  }
}

export const leaveController = new LeaveController();
