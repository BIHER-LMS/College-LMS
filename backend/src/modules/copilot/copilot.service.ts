import type { Response } from 'express';
import { memoryCache } from '../../lib/cache';
import { aiGatewayService } from '../../shared/ai/aiGateway.service';
import { SharedRagService } from '../../shared/ai/rag.service';
import { AppError } from '../../utils/errors';
import { logger } from '../../utils/logger';
import type { StudentContext } from '../student/student.types';
import {
  buildCopilotSystemPrompt,
  buildPracticeQuizPrompt,
  buildStudyPlanPrompt,
  resolveEffectiveLanguage,
} from './copilot.prompts';
import { copilotRepository } from './copilot.repository';
import {
  practiceQuizAiOutputSchema,
  studyPlanAiOutputSchema,
  type CopilotLanguage,
  type StudyPlanType,
} from './copilot.validation';
import { copilotAdapter } from './services/copilotAdapter';
import { analyzeWeakTopics, type WeakTopicsSummary } from './services/weakTopicAnalyzer';
import {
  prioritizeSubjects,
  type SubjectPrioritizationSummary,
} from './services/subjectPrioritizer';
import {
  computeCurrentDayOffset,
  rescheduleStudyItems,
  type ReschedulableScheduleItem,
  type StudyPreferences,
} from './services/studyPlanRescheduler';
import {
  buildStudyReminders,
  buildWeeklySummary,
  computeCompletionStats,
} from './services/studyReminders';

const sharedRagService = new SharedRagService();

function requireCollegeId(ctx: StudentContext): string {
  if (!ctx.collegeId) {
    throw new AppError(403, 'FORBIDDEN', 'Student college assignment is required');
  }
  return ctx.collegeId;
}

export class CopilotService {
  async listConversations(ctx: StudentContext) {
    return copilotRepository.listConversations(requireCollegeId(ctx), ctx.uid);
  }

  async createConversation(
    ctx: StudentContext,
    input: { title?: string; languagePref?: CopilotLanguage; classSubjectId?: string },
  ) {
    return copilotRepository.createConversation({
      collegeId: requireCollegeId(ctx),
      studentUid: ctx.uid,
      title: input.title || 'New Study Session',
      languagePref: input.languagePref || 'en',
      classSubjectId: input.classSubjectId,
    });
  }

  async deleteConversation(ctx: StudentContext, conversationId: string) {
    await copilotRepository.archiveConversation(conversationId, requireCollegeId(ctx), ctx.uid);
    return { deleted: true };
  }

  async getMessages(ctx: StudentContext, conversationId: string) {
    return copilotRepository.listMessages(conversationId, requireCollegeId(ctx), ctx.uid);
  }

  async getWeakTopics(ctx: StudentContext): Promise<WeakTopicsSummary> {
    const collegeId = requireCollegeId(ctx);
    const cacheKey = `copilot:weak:${collegeId}:${ctx.uid}:v1`;
    return memoryCache.getOrSet(
      cacheKey,
      async () => {
        const acCtx = await copilotAdapter.getStudentAcademicContext(ctx);
        return analyzeWeakTopics({
          attendancePct: acCtx.attendancePct,
          subjectFeatures: acCtx.subjectFeatures,
          topicProgress: acCtx.topicProgress,
        });
      },
      60,
    );
  }

  async getSubjectPriorities(ctx: StudentContext): Promise<SubjectPrioritizationSummary> {
    const collegeId = requireCollegeId(ctx);
    const [acCtx, prefs] = await Promise.all([
      copilotAdapter.getStudentAcademicContext(ctx),
      copilotRepository.getStudyPreferences(collegeId, ctx.uid),
    ]);
    return prioritizeSubjects({
      attendancePct: acCtx.attendancePct,
      subjectFeatures: acCtx.subjectFeatures,
      topicProgress: acCtx.topicProgress,
      upcomingDeadlines: acCtx.upcomingDeadlines,
      manualPriorities: prefs.subjectPriorities,
    });
  }

  async getDeadlines(ctx: StudentContext) {
    const acCtx = await copilotAdapter.getStudentAcademicContext(ctx);
    return {
      upcomingAssignments: acCtx.upcomingDeadlines,
      overdueAssignments: acCtx.overdueDeadlines,
      submittedAssignmentsCount: acCtx.submittedAssignmentsCount,
      activeSemesterEndDate: acCtx.activeSemesterEndDate,
      daysToSemesterEnd: acCtx.daysToSemesterEnd,
      examMilestones: acCtx.examMilestones,
    };
  }

  async getCompletionAnalytics(ctx: StudentContext) {
    const collegeId = requireCollegeId(ctx);
    const plans = await copilotRepository.listStudyPlans(collegeId, ctx.uid);
    return computeCompletionStats(plans);
  }

  async getReminders(ctx: StudentContext) {
    const collegeId = requireCollegeId(ctx);
    const [acCtx, plans] = await Promise.all([
      copilotAdapter.getStudentAcademicContext(ctx),
      copilotRepository.listStudyPlans(collegeId, ctx.uid),
    ]);
    return buildStudyReminders(acCtx, plans);
  }

  async getWeeklySummary(ctx: StudentContext, language: CopilotLanguage = 'en') {
    const collegeId = requireCollegeId(ctx);
    const [acCtx, plans] = await Promise.all([
      copilotAdapter.getStudentAcademicContext(ctx),
      copilotRepository.listStudyPlans(collegeId, ctx.uid),
    ]);
    return buildWeeklySummary(acCtx, plans, language);
  }

  async streamMessage(
    ctx: StudentContext,
    conversationId: string,
    input: {
      message: string;
      language: CopilotLanguage;
      classSubjectId?: string;
      contentId?: string;
    },
    res: Response,
  ): Promise<void> {
    const collegeId = requireCollegeId(ctx);
    await copilotRepository.assertConversationOwnership(conversationId, collegeId, ctx.uid);

    const [history, acCtx, ragHits] = await Promise.all([
      copilotRepository.listMessages(conversationId, collegeId, ctx.uid, 10),
      copilotAdapter.getStudentAcademicContext(ctx),
      sharedRagService
        .search({
          collegeId,
          departmentId: ctx.departmentId,
          role: 'STUDENT',
          query: input.message,
          limit: 4,
        })
        .catch(() => []),
    ]);

    const weakSummary = analyzeWeakTopics({
      attendancePct: acCtx.attendancePct,
      subjectFeatures: acCtx.subjectFeatures,
      topicProgress: acCtx.topicProgress,
    });

    await copilotRepository.appendMessage({
      conversationId,
      role: 'user',
      content: input.message,
    });

    const citations = [
      ...ragHits.map((h) => ({
        id: h.documentId,
        title: h.title,
        sourceType: 'RAG' as const,
      })),
      ...acCtx.publishedContentSnippets.slice(0, 3).map((s) => ({
        id: s.id,
        title: s.title,
        subjectName: s.subjectName,
        topicTitle: s.topicTitle,
        sourceType: 'LEARNING_CONTENT' as const,
      })),
    ];

    const verifiedDataFlags = {
      hasVerifiedLmsData: true,
      attendancePct: acCtx.attendancePct,
      upcomingDeadlinesCount: acCtx.upcomingDeadlines.length,
      verifiedSources: citations.map((c) => c.title),
      provider: 'groq' as 'groq' | 'fallback',
      isFallback: false,
      isNonPersisted: false,
    };

    const effectiveLanguage = resolveEffectiveLanguage(input.language, input.message);

    const contextSummary = JSON.stringify({
      attendancePct: acCtx.attendancePct,
      upcomingDeadlines: acCtx.upcomingDeadlines,
      overdueDeadlines: acCtx.overdueDeadlines,
      activeSemesterEndDate: acCtx.activeSemesterEndDate,
      daysToSemesterEnd: acCtx.daysToSemesterEnd,
      weakTopics: weakSummary.topics.slice(0, 4),
      ragSnippets: ragHits.map((h) => ({ title: h.title, snippet: h.snippet })),
      publishedNotes: acCtx.publishedContentSnippets.slice(0, 4),
    });

    const systemPrompt = buildCopilotSystemPrompt(effectiveLanguage, contextSummary);

    let fullText = '';
    try {
      const streamResult = await aiGatewayService.streamSse(
        {
          task: 'copilot_chat',
          tenantId: collegeId,
          userId: ctx.uid,
          systemPrompt,
          userPrompt: input.message,
          history: history.map((m) => ({ role: m.role, content: m.content })),
        },
        res,
      );
      fullText = streamResult.fullText;
    } catch (err: any) {
      // If client aborted mid-stream, do not persist incomplete assistant message
      if (res.closed || err?.code === 'REQUEST_CANCELLED') {
        return;
      }

      // Deterministic fallback when Groq returns 429/503 or circuit is open
      const fallbackText = this.buildDeterministicFallback(
        effectiveLanguage,
        acCtx.attendancePct,
        acCtx.upcomingDeadlines,
        acCtx.overdueDeadlines,
        acCtx.daysToSemesterEnd,
        weakSummary,
      );
      fullText = fallbackText;
      verifiedDataFlags.provider = 'fallback';
      verifiedDataFlags.isFallback = true;

      if (!res.headersSent) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
      }
      res.write(`data: ${JSON.stringify({ type: 'delta', text: fallbackText })}\n\n`);
      res.write(
        `data: ${JSON.stringify({
          type: 'done',
          citations,
          verifiedDataFlags,
        })}\n\n`,
      );
      res.end();
    }

    if (fullText.trim()) {
      try {
        await copilotRepository.appendMessage({
          conversationId,
          role: 'assistant',
          content: fullText,
          citations,
          verifiedDataFlags,
        });
      } catch (dbErr) {
        logger.error('Failed to persist copilot assistant message', { error: dbErr, conversationId });
      }
    }
  }

  private buildDeterministicFallback(
    language: CopilotLanguage,
    attendancePct: number | null,
    deadlines: Array<{ title: string; dueDate: string }>,
    overdueDeadlines: Array<{ title: string; dueDate: string }>,
    daysToSemesterEnd: number | null,
    weakSummary: WeakTopicsSummary,
  ): string {
    const attText = attendancePct !== null ? `${attendancePct}%` : 'N/A';
    const dlText =
      deadlines.length > 0
        ? deadlines.map((d) => `${d.title} (${d.dueDate})`).join(', ')
        : language === 'ta'
        ? 'இல்லை'
        : 'None';
    const overdueText =
      overdueDeadlines.length > 0
        ? overdueDeadlines.map((d) => `${d.title} (${d.dueDate})`).join(', ')
        : null;

    if (language === 'ta') {
      const lines = [
        '### சரிபார்க்கப்பட்ட LMS சுருக்கம் (Fallback Mode)',
        '',
        `- **வருகை (Attendance):** ${attText}`,
        `- **வரவிருக்கும் Assignments:** ${dlText}`,
      ];
      if (overdueText) lines.push(`- **தவறவிட்ட Deadlines:** ${overdueText}`);
      if (daysToSemesterEnd !== null && daysToSemesterEnd >= 0) {
        lines.push(`- **Semester / Exam மீதமுள்ள நாட்கள்:** ${daysToSemesterEnd}`);
      }
      if (weakSummary.topics.length > 0) {
        lines.push(
          `- **கவனிக்க வேண்டிய Topics:** ${weakSummary.topics
            .slice(0, 3)
            .map((t) => `${t.title} (${t.masteryScore}%)`)
            .join(', ')}`,
        );
      }
      return lines.join('\n');
    }

    if (language === 'ta-Latn') {
      const lines = [
        '### Verified LMS Snapshot (Fallback Mode)',
        '',
        `- **Attendance:** ${attText}`,
        `- **Upcoming Deadlines:** ${dlText}`,
      ];
      if (overdueText) lines.push(`- **Overdue Assignments:** ${overdueText}`);
      if (daysToSemesterEnd !== null && daysToSemesterEnd >= 0) {
        lines.push(`- **Exams / Semester End:** ${daysToSemesterEnd} days left`);
      }
      if (weakSummary.topics.length > 0) {
        lines.push(
          `- **Focus Topics:** ${weakSummary.topics
            .slice(0, 3)
            .map((t) => `${t.title} (${t.masteryScore}%)`)
            .join(', ')} — indha topics-ah first revise pannunga.`,
        );
      }
      return lines.join('\n');
    }

    const lines = [
      '### Verified LMS Snapshot (Fallback Mode)',
      '',
      `- **Attendance:** ${attText}`,
      `- **Upcoming Deadlines:** ${dlText}`,
    ];
    if (overdueText) lines.push(`- **Overdue Assignments:** ${overdueText}`);
    if (daysToSemesterEnd !== null && daysToSemesterEnd >= 0) {
      lines.push(`- **Semester End / Exam Countdown:** ${daysToSemesterEnd} days remaining`);
    }
    if (weakSummary.topics.length > 0) {
      lines.push(
        `- **Focus Topics:** ${weakSummary.topics
          .slice(0, 3)
          .map((t) => `${t.title} (${t.masteryScore}%)`)
          .join(', ')}`,
      );
    }
    return lines.join('\n');
  }

  async getStudyPreferences(ctx: StudentContext): Promise<StudyPreferences> {
    return copilotRepository.getStudyPreferences(requireCollegeId(ctx), ctx.uid);
  }

  async updateStudyPreferences(ctx: StudentContext, prefs: StudyPreferences): Promise<StudyPreferences> {
    return copilotRepository.upsertStudyPreferences(requireCollegeId(ctx), ctx.uid, prefs);
  }

  async listStudyPlans(ctx: StudentContext) {
    const collegeId = requireCollegeId(ctx);
    const [plans, prefs] = await Promise.all([
      copilotRepository.listStudyPlans(collegeId, ctx.uid),
      copilotRepository.getStudyPreferences(collegeId, ctx.uid),
    ]);

    if (!prefs.autoRescheduleMissed) {
      return plans;
    }

    const updatedPlans = await Promise.all(
      plans.map(async (plan) => {
        if (plan.status !== 'ACTIVE' || !plan.scheduleItems.length) return plan;
        const currentDayOffset = computeCurrentDayOffset(plan.createdAt);
        const result = rescheduleStudyItems({
          scheduleItems: plan.scheduleItems as ReschedulableScheduleItem[],
          preferences: prefs,
          currentDayOffset,
          mode: 'MISSED_ONLY',
          planCreatedAtIso: plan.createdAt,
        });
        if (result.rescheduledCount === 0) return plan;
        return copilotRepository.updateStudyPlan(plan.id, collegeId, ctx.uid, {
          scheduleItems: result.scheduleItems,
        });
      }),
    );

    return updatedPlans;
  }

  async rescheduleStudyPlan(
    ctx: StudentContext,
    planId: string,
    input: { currentDayOffset?: number; mode?: 'MISSED_ONLY' | 'REBALANCE_ALL' },
  ) {
    const collegeId = requireCollegeId(ctx);
    const [plan, prefs] = await Promise.all([
      copilotRepository.getStudyPlanById(planId, collegeId, ctx.uid),
      copilotRepository.getStudyPreferences(collegeId, ctx.uid),
    ]);

    const currentDayOffset = input.currentDayOffset ?? computeCurrentDayOffset(plan.createdAt);
    const result = rescheduleStudyItems({
      scheduleItems: plan.scheduleItems as ReschedulableScheduleItem[],
      preferences: prefs,
      currentDayOffset,
      mode: input.mode ?? 'MISSED_ONLY',
      planCreatedAtIso: plan.createdAt,
    });

    const updated =
      result.rescheduledCount > 0
        ? await copilotRepository.updateStudyPlan(planId, collegeId, ctx.uid, {
            scheduleItems: result.scheduleItems,
          })
        : plan;

    return {
      plan: updated,
      rescheduledCount: result.rescheduledCount,
    };
  }

  async generateStudyPlan(
    ctx: StudentContext,
    input: {
      classSubjectId?: string;
      targetExamDate?: string;
      language: CopilotLanguage;
      planType?: StudyPlanType;
      days?: number;
      dailyHours?: number;
    },
  ) {
    const collegeId = requireCollegeId(ctx);
    const prefs = await copilotRepository.getStudyPreferences(collegeId, ctx.uid);
    const planType: StudyPlanType = input.planType ?? 'WEEKLY';
    const days = planType === 'DAILY' ? 1 : (input.days ?? 7);
    const dailyHours = input.dailyHours ?? prefs.weekdayHours;

    const acCtx = await copilotAdapter.getStudentAcademicContext(ctx);
    const weakSummary = analyzeWeakTopics({
      attendancePct: acCtx.attendancePct,
      subjectFeatures: acCtx.subjectFeatures,
      topicProgress: acCtx.topicProgress,
    });

    const weakTopics = weakSummary.topics.slice(0, 5).map((t) => ({
      topicId: t.topicId,
      title: t.title,
      masteryScore: t.masteryScore,
      reason: t.reason,
    }));

    const subjectPrioritySummary = prioritizeSubjects({
      attendancePct: acCtx.attendancePct,
      subjectFeatures: acCtx.subjectFeatures,
      topicProgress: acCtx.topicProgress,
      upcomingDeadlines: acCtx.upcomingDeadlines,
      manualPriorities: prefs.subjectPriorities,
    });

    let title =
      planType === 'DAILY'
        ? `Today's Focus Study Plan (${dailyHours}h)`
        : `${days}-Day Weekly Revision Plan`;
    let scheduleItems: Array<{
      dayOffset: number;
      timeSlot?: string;
      title: string;
      durationMin: number;
      completed: boolean;
      notes?: string;
    }> = [];

    try {
      const result = await aiGatewayService.complete({
        task: 'copilot_chat',
        tenantId: collegeId,
        userId: ctx.uid,
        systemPrompt: buildStudyPlanPrompt(input.language, planType, days, dailyHours),
        userPrompt: JSON.stringify({
          planType,
          days,
          dailyHours,
          subjectPriorities: subjectPrioritySummary.subjects.slice(0, 5).map((s) => ({
            subjectName: s.subjectName,
            priorityTier: s.priorityTier,
            priorityScore: s.priorityScore,
          })),
          weakTopics,
          upcomingDeadlines: acCtx.upcomingDeadlines,
          targetExamDate: input.targetExamDate ?? null,
        }),
        jsonSchema: studyPlanAiOutputSchema,
      });
      if (result.parsed) {
        title = result.parsed.title;
        scheduleItems = result.parsed.scheduleItems.map((item) => ({
          ...item,
          completed: false,
        }));
      }
    } catch {
      scheduleItems = this.buildDeterministicStudySchedule(
        planType,
        days,
        dailyHours,
        weakTopics,
        acCtx.upcomingDeadlines,
      );
    }

    if (scheduleItems.length === 0) {
      scheduleItems = this.buildDeterministicStudySchedule(
        planType,
        days,
        dailyHours,
        weakTopics,
        acCtx.upcomingDeadlines,
      );
    }

    return copilotRepository.createStudyPlan({
      collegeId,
      studentUid: ctx.uid,
      classSubjectId: input.classSubjectId,
      title,
      targetExamDate: input.targetExamDate,
      weakTopics,
      scheduleItems,
      verifiedBasis: {
        attendancePct: acCtx.attendancePct,
        evaluatedContents: weakSummary.evaluatedContents,
        planType,
        dailyHours,
      },
    });
  }

  private buildDeterministicStudySchedule(
    planType: StudyPlanType,
    days: number,
    dailyHours: number,
    weakTopics: Array<{ topicId: string; title: string; masteryScore: number; reason: string }>,
    upcomingDeadlines: Array<{ title: string; dueDate: string }>,
  ) {
    const totalMinutes = Math.max(45, Math.round(dailyHours * 60));

    if (planType === 'DAILY') {
      const slots = ['Morning Focus', 'Afternoon Practice', 'Evening Revision'];
      const perBlock = Math.max(20, Math.round(totalMinutes / slots.length));
      return slots.map((slot, idx) => {
        const topic = weakTopics[idx % Math.max(1, weakTopics.length)];
        const deadline = idx === slots.length - 1 ? upcomingDeadlines[0] : undefined;
        return {
          dayOffset: 1,
          timeSlot: slot,
          title: deadline
            ? `Deadline Prep: ${deadline.title}`
            : topic
            ? `Focused Review: ${topic.title}`
            : `Core Concept & Recall Block ${idx + 1}`,
          durationMin: perBlock,
          completed: false,
          notes:
            deadline
              ? `Due ${deadline.dueDate} — complete draft and verify rubric.`
              : topic?.reason || 'Review published class notes and solve 5 practice MCQs.',
        };
      });
    }

    const perDayMin = Math.min(180, Math.max(30, totalMinutes));
    return Array.from({ length: days }, (_, idx) => {
      const topic = weakTopics[idx % Math.max(1, weakTopics.length)];
      const isReviewDay = idx === days - 1;
      return {
        dayOffset: idx + 1,
        title: isReviewDay
          ? 'Weekly Mock Self-Test & Weak-Topic Recap'
          : topic
          ? `Revise ${topic.title}`
          : `Core Subject Revision Block ${idx + 1}`,
        durationMin: perDayMin,
        completed: false,
        notes: isReviewDay
          ? 'Run a 5-question practice quiz on your weakest topics.'
          : topic?.reason || 'Review published class notes and solve 5 practice problems.',
      };
    });
  }

  async updateStudyPlan(
    ctx: StudentContext,
    planId: string,
    patch: { scheduleItems?: unknown[]; status?: string },
  ) {
    return copilotRepository.updateStudyPlan(planId, requireCollegeId(ctx), ctx.uid, patch);
  }

  async generatePracticeQuiz(
    ctx: StudentContext,
    input: {
      classSubjectId?: string;
      topicId?: string;
      topicTitle?: string;
      count: number;
      language: CopilotLanguage;
    },
  ) {
    const collegeId = requireCollegeId(ctx);
    const topicLabel = input.topicTitle || 'Core Syllabus Concepts';
    try {
      const result = await aiGatewayService.complete({
        task: 'copilot_chat',
        tenantId: collegeId,
        userId: ctx.uid,
        systemPrompt: buildPracticeQuizPrompt(input.language, input.count),
        userPrompt: `Topic: ${topicLabel}`,
        jsonSchema: practiceQuizAiOutputSchema,
      });
      return {
        topicTitle: topicLabel,
        language: input.language,
        provider: result.provider,
        questions: (result.parsed?.questions || []).map((q, idx) => ({
          id: q.id || `q-${idx + 1}`,
          ...q,
        })),
      };
    } catch {
      return {
        topicTitle: topicLabel,
        language: input.language,
        provider: 'fallback' as const,
        questions: [
          {
            id: 'q-fallback-1',
            question: `Which study strategy best reinforces "${topicLabel}" before exams?`,
            options: [
              'Active recall with timed practice questions',
              'Passive re-reading without notes',
              'Skipping foundational definitions',
              'Memorizing without checking examples',
            ],
            correctIndex: 0,
            explanation:
              'Active recall and self-testing strengthen long-term retention and highlight conceptual gaps.',
            difficulty: 'EASY' as const,
          },
        ],
      };
    }
  }

  async summarizeContent(
    ctx: StudentContext,
    contentId: string,
    language: CopilotLanguage,
  ) {
    const collegeId = requireCollegeId(ctx);
    const cacheKey = `copilot:summary:${collegeId}:${contentId}:${language}`;
    return memoryCache.getOrSet(
      cacheKey,
      async () => {
        const content = await copilotAdapter.getPublishedContentForStudent(ctx, contentId);
        const sourceText = content.markdownContent || content.description || content.title;

        let summary = sourceText.slice(0, 500);
        let provider: 'groq' | 'fallback' = 'fallback';

        try {
          const res = await aiGatewayService.complete({
            task: 'copilot_summarize',
            tenantId: collegeId,
            userId: ctx.uid,
            systemPrompt: buildCopilotSystemPrompt(
              language,
              `Published Note: ${content.subjectName} - ${content.topicTitle} - ${content.title}`,
            ),
            userPrompt: `Summarize the following learning material concisely:\n\n${sourceText.slice(0, 4000)}`,
          });
          summary = res.content;
          provider = res.provider;
        } catch {
          // Fallback uses deterministic excerpt
        }

        return {
          contentId: content.id,
          title: content.title,
          summary,
          keyTakeaways: [],
          citations: [
            {
              id: content.id,
              title: content.title,
              subjectName: content.subjectName,
              topicTitle: content.topicTitle,
              sourceType: 'LEARNING_CONTENT' as const,
            },
          ],
          language,
          provider,
        };
      },
      300,
    );
  }
}

export const copilotService = new CopilotService();
