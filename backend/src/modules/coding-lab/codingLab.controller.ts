import type { Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { getUnifiedActor } from '../../shared/auth/unifiedContext';
import { sendPaginated } from '../../shared/http/apiContract';
import { AppError } from '../../utils/errors';
import { ErrorCodes, sendSuccess } from '../../utils/response';
import { codingLabService } from './codingLab.service';
import type {
  CodingAiDebugInput,
  CodingRunInput,
  CodingSubmitInput,
  CreateCodingAssignmentInput,
  ListAssignmentsQuery,
  ListSubmissionsQuery,
  UpdateCodingAssignmentInput,
} from './codingLab.validation';

function requireActor(req: AuthenticatedRequest) {
  const actor = getUnifiedActor(req);
  if (!actor) {
    throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'Authentication required');
  }
  return actor;
}

function createRequestAbortSignal(req: AuthenticatedRequest, res: Response): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) {
      controller.abort(new Error('Client disconnected'));
    }
  };
  res.on('close', onClose);
  return {
    signal: controller.signal,
    cleanup: () => res.off('close', onClose),
  };
}

function handleSandboxBusyHeader(err: unknown, res: Response): void {
  if (err instanceof AppError && err.code === 'SANDBOX_BUSY') {
    res.setHeader('Retry-After', '5');
  }
}

export class CodingLabController {
  async listAssignments(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = requireActor(req);
      const query = req.query as unknown as ListAssignmentsQuery;
      const { items, total } = await codingLabService.listAssignments(actor, query);
      sendPaginated(res, items, total, {
        page: query.page,
        limit: query.limit,
        skip: (query.page - 1) * query.limit,
      });
    } catch (err) {
      next(err);
    }
  }

  async getAssignment(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = requireActor(req);
      const dto = await codingLabService.getAssignmentById(actor, req.params.id);
      sendSuccess(res, dto);
    } catch (err) {
      next(err);
    }
  }

  async createAssignment(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = requireActor(req);
      const input = req.body as CreateCodingAssignmentInput;
      const created = await codingLabService.createAssignment(actor, input);
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  }

  async updateAssignment(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = requireActor(req);
      const input = req.body as UpdateCodingAssignmentInput;
      const updated = await codingLabService.updateAssignment(actor, req.params.id, input);
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }

  async runPractice(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    const { signal, cleanup } = createRequestAbortSignal(req, res);
    try {
      res.setHeader('Cache-Control', 'private, no-store');
      const actor = requireActor(req);
      const input = req.body as CodingRunInput;
      const result = await codingLabService.runPractice(actor, input, signal);
      sendSuccess(res, result);
    } catch (err) {
      handleSandboxBusyHeader(err, res);
      next(err);
    } finally {
      cleanup();
    }
  }

  async submitSolution(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    const { signal, cleanup } = createRequestAbortSignal(req, res);
    try {
      res.setHeader('Cache-Control', 'private, no-store');
      const actor = requireActor(req);
      const input = req.body as CodingSubmitInput;
      const result = await codingLabService.submitSolution(actor, req.params.id, input, signal);
      sendSuccess(res, result, 201);
    } catch (err) {
      handleSandboxBusyHeader(err, res);
      next(err);
    } finally {
      cleanup();
    }
  }

  async listSubmissions(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      res.setHeader('Cache-Control', 'private, no-store');
      const actor = requireActor(req);
      const query = req.query as unknown as ListSubmissionsQuery;
      const { items, total } = await codingLabService.listSubmissions(actor, req.params.id, query);
      sendPaginated(res, items, total, {
        page: query.page,
        limit: query.limit,
        skip: (query.page - 1) * query.limit,
      });
    } catch (err) {
      next(err);
    }
  }

  async getSubmission(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      res.setHeader('Cache-Control', 'private, no-store');
      const actor = requireActor(req);
      const detail = await codingLabService.getSubmissionById(actor, req.params.id);
      sendSuccess(res, detail);
    } catch (err) {
      next(err);
    }
  }

  async requestAiDebug(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    const { signal, cleanup } = createRequestAbortSignal(req, res);
    try {
      res.setHeader('Cache-Control', 'private, no-store');
      const actor = requireActor(req);
      const input = req.body as CodingAiDebugInput;
      const result = await codingLabService.requestAiDebug(actor, input, signal);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    } finally {
      cleanup();
    }
  }

  async getAnalytics(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = requireActor(req);
      const analytics = await codingLabService.getAssignmentAnalytics(actor, req.params.id);
      sendSuccess(res, analytics);
    } catch (err) {
      next(err);
    }
  }
}

export const codingLabController = new CodingLabController();
