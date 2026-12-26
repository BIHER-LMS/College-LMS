import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/response';
import type { StudentContext } from '../student/student.types';
import { copilotService } from './copilot.service';

interface StudentAuthedRequest extends Request {
  studentContext?: StudentContext;
}

function getStudentCtx(req: StudentAuthedRequest): StudentContext {
  if (!req.studentContext) {
    throw new Error('Student context missing');
  }
  return req.studentContext;
}

export class CopilotController {
  async listConversations(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.listConversations(getStudentCtx(req));
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async createConversation(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.createConversation(getStudentCtx(req), req.body);
      sendSuccess(res, data, 201);
    } catch (err) {
      next(err);
    }
  }

  async deleteConversation(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.deleteConversation(getStudentCtx(req), String(req.params.id));
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async getMessages(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.getMessages(getStudentCtx(req), String(req.params.id));
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async streamMessage(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      await copilotService.streamMessage(
        getStudentCtx(req),
        String(req.params.id),
        req.body,
        res,
      );
    } catch (err) {
      if (!res.headersSent) {
        next(err);
      }
    }
  }

  async getWeakTopics(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.getWeakTopics(getStudentCtx(req));
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async getSubjectPriorities(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.getSubjectPriorities(getStudentCtx(req));
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async getDeadlines(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.getDeadlines(getStudentCtx(req));
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async getCompletionAnalytics(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.getCompletionAnalytics(getStudentCtx(req));
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async getReminders(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.getReminders(getStudentCtx(req));
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async getWeeklySummary(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const rawLang = String(req.query.lang || 'en');
      const language = rawLang === 'ta' || rawLang === 'ta-Latn' ? rawLang : 'en';
      const data = await copilotService.getWeeklySummary(getStudentCtx(req), language);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async listStudyPlans(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.listStudyPlans(getStudentCtx(req));
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async generateStudyPlan(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.generateStudyPlan(getStudentCtx(req), req.body);
      sendSuccess(res, data, 201);
    } catch (err) {
      next(err);
    }
  }

  async updateStudyPlan(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.updateStudyPlan(
        getStudentCtx(req),
        String(req.params.id),
        req.body,
      );
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async rescheduleStudyPlan(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.rescheduleStudyPlan(
        getStudentCtx(req),
        String(req.params.id),
        req.body,
      );
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async getStudyPreferences(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.getStudyPreferences(getStudentCtx(req));
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async updateStudyPreferences(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.updateStudyPreferences(getStudentCtx(req), req.body);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async generatePracticeQuiz(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.generatePracticeQuiz(getStudentCtx(req), req.body);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }

  async summarizeContent(req: StudentAuthedRequest, res: Response, next: NextFunction) {
    try {
      const data = await copilotService.summarizeContent(
        getStudentCtx(req),
        String(req.params.contentId),
        req.body.language,
      );
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  }
}

export const copilotController = new CopilotController();
