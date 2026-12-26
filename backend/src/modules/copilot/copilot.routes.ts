import { Router } from 'express';
import { authenticateFirebaseUser } from '../../middleware/auth.middleware';
import { validate } from '../../middleware/validation.middleware';
import {
  aiChatRateLimiter,
  createFeatureRateLimiter,
} from '../../shared/http/rateLimiters';
import { buildStudentContext } from '../student/student.routes';
import { copilotController } from './copilot.controller';
import {
  copilotMessageInputSchema,
  createConversationSchema,
  generateStudyPlanSchema,
  practiceQuizSchema,
  rescheduleStudyPlanSchema,
  studyPreferencesSchema,
  summarizeContentSchema,
  updateStudyPlanSchema,
} from './copilot.validation';

const router = Router();
const copilotGenLimiter = createFeatureRateLimiter({
  max: 10,
  message: 'Copilot generation limit (10/min) exceeded. Please wait briefly.',
});

router.use(authenticateFirebaseUser, buildStudentContext);

router.get('/conversations', (req, res, next) =>
  copilotController.listConversations(req, res, next),
);

router.post('/conversations', validate(createConversationSchema), (req, res, next) =>
  copilotController.createConversation(req, res, next),
);

router.delete('/conversations/:id', (req, res, next) =>
  copilotController.deleteConversation(req, res, next),
);

router.get('/conversations/:id/messages', (req, res, next) =>
  copilotController.getMessages(req, res, next),
);

router.post(
  '/conversations/:id/messages/stream',
  aiChatRateLimiter,
  validate(copilotMessageInputSchema),
  (req, res, next) => copilotController.streamMessage(req, res, next),
);

router.get('/weak-topics', (req, res, next) =>
  copilotController.getWeakTopics(req, res, next),
);

router.get('/subject-priorities', (req, res, next) =>
  copilotController.getSubjectPriorities(req, res, next),
);

router.get('/deadlines', (req, res, next) =>
  copilotController.getDeadlines(req, res, next),
);

router.get('/analytics/completion', (req, res, next) =>
  copilotController.getCompletionAnalytics(req, res, next),
);

router.get('/reminders', (req, res, next) =>
  copilotController.getReminders(req, res, next),
);

router.get('/weekly-summary', (req, res, next) =>
  copilotController.getWeeklySummary(req, res, next),
);

router.get('/study-plans', (req, res, next) =>
  copilotController.listStudyPlans(req, res, next),
);

router.post(
  '/study-plans/generate',
  copilotGenLimiter,
  validate(generateStudyPlanSchema),
  (req, res, next) => copilotController.generateStudyPlan(req, res, next),
);

router.patch(
  '/study-plans/:id',
  validate(updateStudyPlanSchema),
  (req, res, next) => copilotController.updateStudyPlan(req, res, next),
);

router.post(
  '/study-plans/:id/reschedule',
  validate(rescheduleStudyPlanSchema),
  (req, res, next) => copilotController.rescheduleStudyPlan(req, res, next),
);

router.get('/preferences', (req, res, next) =>
  copilotController.getStudyPreferences(req, res, next),
);

router.put(
  '/preferences',
  validate(studyPreferencesSchema),
  (req, res, next) => copilotController.updateStudyPreferences(req, res, next),
);

router.post(
  '/practice-quiz',
  copilotGenLimiter,
  validate(practiceQuizSchema),
  (req, res, next) => copilotController.generatePracticeQuiz(req, res, next),
);

router.post(
  '/summarize-content/:contentId',
  aiChatRateLimiter,
  validate(summarizeContentSchema),
  (req, res, next) => copilotController.summarizeContent(req, res, next),
);

export default router;
