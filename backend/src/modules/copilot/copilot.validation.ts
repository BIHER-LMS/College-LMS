import { z } from 'zod';

export const copilotLanguageSchema = z.enum(['en', 'ta', 'ta-Latn']).default('en');
export type CopilotLanguage = z.infer<typeof copilotLanguageSchema>;

export const createConversationSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    languagePref: copilotLanguageSchema.optional(),
    classSubjectId: z.string().uuid().optional(),
  })
  .strict();

export const copilotMessageInputSchema = z
  .object({
    message: z.string().trim().min(1).max(2000),
    language: copilotLanguageSchema,
    classSubjectId: z.string().uuid().optional(),
    contentId: z.string().uuid().optional(),
  })
  .strict();

export const studyPlanTypeSchema = z.enum(['DAILY', 'WEEKLY']).default('WEEKLY');
export type StudyPlanType = z.infer<typeof studyPlanTypeSchema>;

export const generateStudyPlanSchema = z
  .object({
    classSubjectId: z.string().uuid().optional(),
    targetExamDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    language: copilotLanguageSchema,
    planType: studyPlanTypeSchema,
    days: z.number().int().min(1).max(14).default(7),
    dailyHours: z.number().min(0.5).max(12).default(2),
  })
  .strict();

export const studyWindowSchema = z.enum(['MORNING', 'AFTERNOON', 'EVENING', 'NIGHT']);

export const studyPreferencesSchema = z
  .object({
    weekdayHours: z.number().min(0.5).max(12),
    weekendHours: z.number().min(0.5).max(12),
    preferredWindows: z.array(studyWindowSchema).min(1).max(4),
    maxSessionMinutes: z.number().int().min(15).max(180),
    autoRescheduleMissed: z.boolean(),
    subjectPriorities: z
      .record(z.string().uuid(), z.enum(['HIGH', 'MEDIUM', 'LOW']))
      .optional(),
  })
  .strict();

export const rescheduleStudyPlanSchema = z
  .object({
    currentDayOffset: z.number().int().min(1).max(30).optional(),
    mode: z.enum(['MISSED_ONLY', 'REBALANCE_ALL']).default('MISSED_ONLY'),
  })
  .strict();

export const scheduleItemSchema = z.object({
  id: z.string().optional(),
  dayOffset: z.number().int().min(1).max(30),
  timeSlot: z.string().max(60).optional(),
  title: z.string().trim().min(1).max(200),
  durationMin: z.number().int().min(10).max(240),
  completed: z.boolean(),
  topicId: z.string().optional(),
  notes: z.string().max(400).optional(),
  rescheduledFromDay: z.number().int().min(1).max(30).optional(),
});

export const updateStudyPlanSchema = z
  .object({
    scheduleItems: z.array(scheduleItemSchema).min(1).max(30).optional(),
    status: z.enum(['ACTIVE', 'COMPLETED', 'ARCHIVED']).optional(),
  })
  .strict();

export const practiceQuizSchema = z
  .object({
    classSubjectId: z.string().uuid().optional(),
    topicId: z.string().uuid().optional(),
    topicTitle: z.string().trim().min(1).max(200).optional(),
    count: z.number().int().min(3).max(10).default(5),
    language: copilotLanguageSchema,
  })
  .strict();

export const summarizeContentSchema = z
  .object({
    language: copilotLanguageSchema,
  })
  .strict();

export const studyPlanAiOutputSchema = z.object({
  title: z.string().min(3).max(200),
  scheduleItems: z
    .array(
      z.object({
        dayOffset: z.number().int().min(1).max(14),
        timeSlot: z.string().max(60).optional(),
        title: z.string().min(3).max(200),
        durationMin: z.number().int().min(15).max(180),
        notes: z.string().max(300).optional(),
      }),
    )
    .min(1)
    .max(21),
});

export const practiceQuizAiOutputSchema = z.object({
  questions: z
    .array(
      z.object({
        id: z.string().optional(),
        question: z.string().min(5).max(500),
        options: z.array(z.string().min(1).max(250)).length(4),
        correctIndex: z.number().int().min(0).max(3),
        explanation: z.string().min(5).max(600),
        difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
      }),
    )
    .min(1)
    .max(10),
});
