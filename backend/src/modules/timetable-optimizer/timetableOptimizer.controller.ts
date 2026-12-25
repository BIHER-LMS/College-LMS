import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { getUnifiedActor } from '../../shared/auth/unifiedContext';
import { AppError } from '../../utils/errors';
import { ErrorCodes, sendSuccess } from '../../utils/response';
import { timetableOptimizerService } from './timetableOptimizer.service';
import {
  alternativesQuerySchema,
  createRoomSchema,
  createSubstitutionSchema,
  createTimetableRunSchema,
  facultyUidParamSchema,
  listAvailabilityQuerySchema,
  listRoomsQuerySchema,
  listRunsQuerySchema,
  listSubstitutionsQuerySchema,
  roomIdParamSchema,
  runIdParamSchema,
  slotIdParamSchema,
  substitutionIdParamSchema,
  substitutionSuggestionsQuerySchema,
  updateRoomSchema,
  updateSlotSchema,
  upsertAvailabilitySchema,
  validateMoveSchema,
} from './timetableOptimizer.validation';

function requireActor(req: AuthenticatedRequest) {
  const actor = getUnifiedActor(req);
  if (!actor) {
    throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'Authentication required');
  }
  return actor;
}

function throwValidation(parsedError: { issues: Array<{ path: (string | number)[]; message: string }> }, fallback: string): never {
  throw new AppError(
    400,
    ErrorCodes.VALIDATION_ERROR,
    parsedError.issues[0]?.message || fallback,
    parsedError.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    })),
  );
}

export class TimetableOptimizerController {
  // ── Rooms ─────────────────────────────────────────────────────────────────

  async listRooms(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const parsed = listRoomsQuerySchema.safeParse(req.query);
      if (!parsed.success) throwValidation(parsed.error, 'Invalid room query parameters');
      const data = await timetableOptimizerService.listRooms(actor, parsed.data);
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }

  async createRoom(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const parsed = createRoomSchema.safeParse(req.body);
      if (!parsed.success) throwValidation(parsed.error, 'Invalid room payload');
      const created = await timetableOptimizerService.createRoom(actor, parsed.data);
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  }

  async updateRoom(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const params = roomIdParamSchema.safeParse(req.params);
      if (!params.success) throwValidation(params.error, 'Invalid roomId parameter');
      const parsed = updateRoomSchema.safeParse(req.body);
      if (!parsed.success) throwValidation(parsed.error, 'Invalid room update payload');
      const updated = await timetableOptimizerService.updateRoom(
        actor,
        params.data.roomId,
        parsed.data,
      );
      sendSuccess(res, updated, 200);
    } catch (err) {
      next(err);
    }
  }

  // ── Availability ──────────────────────────────────────────────────────────

  async listAvailability(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const parsedQuery = listAvailabilityQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        throwValidation(parsedQuery.error, 'Invalid availability query parameters');
      }
      const data = await timetableOptimizerService.listAvailability(actor, parsedQuery.data);
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }

  async upsertOwnAvailability(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const parsedBody = upsertAvailabilitySchema.safeParse(req.body);
      if (!parsedBody.success) {
        throwValidation(parsedBody.error, 'Invalid faculty availability payload');
      }
      const saved = await timetableOptimizerService.upsertOwnAvailability(actor, parsedBody.data);
      sendSuccess(res, saved, 200);
    } catch (err) {
      next(err);
    }
  }

  async upsertFacultyAvailability(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const parsedParams = facultyUidParamSchema.safeParse(req.params);
      if (!parsedParams.success) {
        throwValidation(parsedParams.error, 'Invalid facultyUid parameter');
      }
      const parsedBody = upsertAvailabilitySchema.safeParse(req.body);
      if (!parsedBody.success) {
        throwValidation(parsedBody.error, 'Invalid faculty availability payload');
      }
      const saved = await timetableOptimizerService.upsertFacultyAvailability(
        actor,
        parsedParams.data.facultyUid,
        parsedBody.data,
      );
      sendSuccess(res, saved, 200);
    } catch (err) {
      next(err);
    }
  }

  // ── Runs & Slots ──────────────────────────────────────────────────────────

  async generateRun(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const parsed = createTimetableRunSchema.safeParse(req.body);
      if (!parsed.success) throwValidation(parsed.error, 'Invalid timetable run configuration');

      const run = await timetableOptimizerService.generateRun(actor, parsed.data);
      if (run.status === 'INFEASIBLE') {
        res.status(422).json({
          success: false,
          error: {
            code: 'INFEASIBLE',
            message:
              run.conflictDiagnostics?.summary ||
              'Constraints cannot be satisfied simultaneously.',
            details: (run.conflictDiagnostics?.reasons || []).map((r) => ({
              field: r.code,
              message: r.message,
            })),
          },
          data: run,
        });
        return;
      }

      sendSuccess(res, run, 201);
    } catch (err) {
      next(err);
    }
  }

  async listRuns(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const parsed = listRunsQuerySchema.safeParse(req.query);
      if (!parsed.success) throwValidation(parsed.error, 'Invalid runs query parameters');
      const data = await timetableOptimizerService.listRuns(actor, parsed.data);
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }

  async getRunById(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const params = runIdParamSchema.safeParse(req.params);
      if (!params.success) throwValidation(params.error, 'Invalid runId parameter');
      const data = await timetableOptimizerService.getRunById(actor, params.data.runId);
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }

  async validateMove(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const params = runIdParamSchema.safeParse(req.params);
      if (!params.success) throwValidation(params.error, 'Invalid runId parameter');
      const parsed = validateMoveSchema.safeParse(req.body);
      if (!parsed.success) throwValidation(parsed.error, 'Invalid slot move payload');
      const result = await timetableOptimizerService.validateMove(
        actor,
        params.data.runId,
        parsed.data,
      );
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  }

  async updateSlot(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const params = slotIdParamSchema.safeParse(req.params);
      if (!params.success) throwValidation(params.error, 'Invalid runId/slotId parameters');
      const parsed = updateSlotSchema.safeParse(req.body);
      if (!parsed.success) throwValidation(parsed.error, 'Invalid slot update payload');
      const result = await timetableOptimizerService.updateSlot(
        actor,
        params.data.runId,
        params.data.slotId,
        parsed.data,
      );
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  }

  async getAlternatives(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const params = runIdParamSchema.safeParse(req.params);
      if (!params.success) throwValidation(params.error, 'Invalid runId parameter');
      const query = alternativesQuerySchema.safeParse(req.query);
      if (!query.success) throwValidation(query.error, 'Invalid alternatives query parameters');
      const data = await timetableOptimizerService.getAlternatives(
        actor,
        params.data.runId,
        query.data.slotId,
        query.data.limit,
      );
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }

  async publishRun(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const params = runIdParamSchema.safeParse(req.params);
      if (!params.success) throwValidation(params.error, 'Invalid runId parameter');
      const published = await timetableOptimizerService.publishRun(actor, params.data.runId);
      sendSuccess(res, published, 200);
    } catch (err) {
      next(err);
    }
  }

  async rollbackRun(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const params = runIdParamSchema.safeParse(req.params);
      if (!params.success) throwValidation(params.error, 'Invalid runId parameter');
      const restored = await timetableOptimizerService.rollbackRun(actor, params.data.runId);
      sendSuccess(res, restored, 200);
    } catch (err) {
      next(err);
    }
  }

  // ── Substitutions ─────────────────────────────────────────────────────────

  async listSubstitutions(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const parsed = listSubstitutionsQuerySchema.safeParse(req.query);
      if (!parsed.success) throwValidation(parsed.error, 'Invalid substitution query parameters');
      const data = await timetableOptimizerService.listSubstitutions(actor, parsed.data);
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }

  async getSubstitutionSuggestions(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const parsed = substitutionSuggestionsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throwValidation(parsed.error, 'Invalid substitution suggestions query parameters');
      }
      const data = await timetableOptimizerService.getSubstitutionSuggestions(actor, parsed.data);
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }

  async createSubstitution(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const parsed = createSubstitutionSchema.safeParse(req.body);
      if (!parsed.success) throwValidation(parsed.error, 'Invalid substitution payload');
      const created = await timetableOptimizerService.createSubstitution(actor, parsed.data);
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  }

  async deleteSubstitution(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const actor = requireActor(req);
      const params = substitutionIdParamSchema.safeParse(req.params);
      if (!params.success) throwValidation(params.error, 'Invalid substitutionId parameter');
      const result = await timetableOptimizerService.deleteSubstitution(
        actor,
        params.data.substitutionId,
      );
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  }
}

export const timetableOptimizerController = new TimetableOptimizerController();
