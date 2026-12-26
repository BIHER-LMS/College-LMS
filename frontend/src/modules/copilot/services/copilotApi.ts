import { httpClient } from '../../../shared/api/httpClient';
import type {
  CompletionStats,
  ContentSummaryResponse,
  CopilotConversation,
  CopilotDeadlinesSummary,
  CopilotLanguage,
  CopilotMessage,
  GeneratePracticeQuizPayload,
  GenerateStudyPlanPayload,
  PracticeQuizResponse,
  StreamCopilotMessagePayload,
  StudyPlan,
  StudyPlanScheduleItem,
  StudyPreferences,
  StudyReminder,
  SubjectPrioritizationSummary,
  WeakTopicsSummary,
  WeeklyStudySummary,
} from '../types/copilot.types';

export interface StreamHandlers {
  onDelta: (text: string) => void;
  onDone?: (meta?: Record<string, unknown>) => void;
  signal?: AbortSignal;
}

export const copilotApi = {
  listConversations(signal?: AbortSignal): Promise<CopilotConversation[]> {
    return httpClient.get<CopilotConversation[]>('/copilot/conversations', { signal });
  },

  createConversation(payload: {
    title?: string;
    languagePref?: CopilotLanguage;
    classSubjectId?: string;
  }): Promise<CopilotConversation> {
    return httpClient.post<CopilotConversation>('/copilot/conversations', payload);
  },

  deleteConversation(conversationId: string): Promise<{ deleted: boolean }> {
    return httpClient.delete<{ deleted: boolean }>(`/copilot/conversations/${conversationId}`);
  },

  getMessages(conversationId: string, signal?: AbortSignal): Promise<CopilotMessage[]> {
    return httpClient.get<CopilotMessage[]>(
      `/copilot/conversations/${conversationId}/messages`,
      { signal, skipDedupe: true },
    );
  },

  streamMessage(
    payload: StreamCopilotMessagePayload,
    handlers: StreamHandlers,
  ): Promise<void> {
    const { conversationId, message, language, classSubjectId, contentId } = payload;
    return httpClient.streamPost(
      `/copilot/conversations/${conversationId}/messages/stream`,
      {
        message,
        language,
        ...(classSubjectId ? { classSubjectId } : {}),
        ...(contentId ? { contentId } : {}),
      },
      handlers,
    );
  },

  getWeakTopics(signal?: AbortSignal): Promise<WeakTopicsSummary> {
    return httpClient.get<WeakTopicsSummary>('/copilot/weak-topics', { signal });
  },

  getSubjectPriorities(signal?: AbortSignal): Promise<SubjectPrioritizationSummary> {
    return httpClient.get<SubjectPrioritizationSummary>('/copilot/subject-priorities', {
      signal,
    });
  },

  getDeadlines(signal?: AbortSignal): Promise<CopilotDeadlinesSummary> {
    return httpClient.get<CopilotDeadlinesSummary>('/copilot/deadlines', { signal });
  },

  getCompletionAnalytics(signal?: AbortSignal): Promise<CompletionStats> {
    return httpClient.get<CompletionStats>('/copilot/analytics/completion', { signal });
  },

  getReminders(signal?: AbortSignal): Promise<StudyReminder[]> {
    return httpClient.get<StudyReminder[]>('/copilot/reminders', { signal });
  },

  getWeeklySummary(language: CopilotLanguage = 'en', signal?: AbortSignal): Promise<WeeklyStudySummary> {
    return httpClient.get<WeeklyStudySummary>(`/copilot/weekly-summary?lang=${language}`, {
      signal,
    });
  },

  listStudyPlans(signal?: AbortSignal): Promise<StudyPlan[]> {
    return httpClient.get<StudyPlan[]>('/copilot/study-plans', { signal });
  },

  generateStudyPlan(payload: GenerateStudyPlanPayload): Promise<StudyPlan> {
    return httpClient.post<StudyPlan>('/copilot/study-plans/generate', payload);
  },

  updateStudyPlan(
    planId: string,
    payload: {
      scheduleItems?: StudyPlanScheduleItem[];
      status?: StudyPlan['status'];
    },
  ): Promise<StudyPlan> {
    return httpClient.patch<StudyPlan>(`/copilot/study-plans/${planId}`, payload);
  },

  rescheduleStudyPlan(
    planId: string,
    payload: { currentDayOffset?: number; mode?: 'MISSED_ONLY' | 'REBALANCE_ALL' } = {},
  ): Promise<{ plan: StudyPlan; rescheduledCount: number }> {
    return httpClient.post<{ plan: StudyPlan; rescheduledCount: number }>(
      `/copilot/study-plans/${planId}/reschedule`,
      payload,
    );
  },

  getStudyPreferences(signal?: AbortSignal): Promise<StudyPreferences> {
    return httpClient.get<StudyPreferences>('/copilot/preferences', { signal });
  },

  updateStudyPreferences(payload: StudyPreferences): Promise<StudyPreferences> {
    return httpClient.put<StudyPreferences>('/copilot/preferences', payload);
  },

  generatePracticeQuiz(payload: GeneratePracticeQuizPayload): Promise<PracticeQuizResponse> {
    return httpClient.post<PracticeQuizResponse>('/copilot/practice-quiz', payload);
  },

  summarizeContent(
    contentId: string,
    language: CopilotLanguage,
  ): Promise<ContentSummaryResponse> {
    return httpClient.post<ContentSummaryResponse>(
      `/copilot/summarize-content/${contentId}`,
      { language },
    );
  },
};
