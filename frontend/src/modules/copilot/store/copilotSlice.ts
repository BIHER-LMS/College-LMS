import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { copilotApi } from '../services/copilotApi';
import type {
  CompletionStats,
  CopilotCitation,
  CopilotConversation,
  CopilotDeadlinesSummary,
  CopilotLanguage,
  CopilotMessage,
  CopilotToolExecution,
  CopilotVerifiedDataFlags,
  GeneratePracticeQuizPayload,
  GenerateStudyPlanPayload,
  PracticeQuizResponse,
  StudyPlan,
  StudyPlanScheduleItem,
  StudyPreferences,
  StudyReminder,
  SubjectPrioritizationSummary,
  WeakTopicsSummary,
  WeeklyStudySummary,
} from '../types/copilot.types';

const DEFAULT_PREFERENCES: StudyPreferences = {
  weekdayHours: 2,
  weekendHours: 3,
  preferredWindows: ['MORNING', 'EVENING'],
  maxSessionMinutes: 45,
  autoRescheduleMissed: true,
  subjectPriorities: {},
};

export interface CopilotState {
  conversations: CopilotConversation[];
  activeConversationId: string | null;
  messagesByConversation: Record<string, CopilotMessage[]>;
  language: CopilotLanguage;
  selectedSubjectId: string | null;
  weakTopics: WeakTopicsSummary | null;
  subjectPriorities: SubjectPrioritizationSummary | null;
  deadlines: CopilotDeadlinesSummary | null;
  completionStats: CompletionStats | null;
  reminders: StudyReminder[];
  weeklySummary: WeeklyStudySummary | null;
  studyPlans: StudyPlan[];
  studyPreferences: StudyPreferences;
  lastRescheduleNotice: string | null;
  activeQuiz: PracticeQuizResponse | null;
  drawerOpen: boolean;
  quizModalOpen: boolean;
  loadingConversations: boolean;
  loadingMessages: boolean;
  loadingWeakTopics: boolean;
  loadingSubjectPriorities: boolean;
  loadingStudyPlans: boolean;
  savingPreferences: boolean;
  reschedulingPlanId: string | null;
  generatingPlan: boolean;
  generatingQuiz: boolean;
  isStreaming: boolean;
  error: string | null;
}

const initialState: CopilotState = {
  conversations: [],
  activeConversationId: null,
  messagesByConversation: {},
  language: 'en',
  selectedSubjectId: null,
  weakTopics: null,
  subjectPriorities: null,
  deadlines: null,
  completionStats: null,
  reminders: [],
  weeklySummary: null,
  studyPlans: [],
  studyPreferences: DEFAULT_PREFERENCES,
  lastRescheduleNotice: null,
  activeQuiz: null,
  drawerOpen: false,
  quizModalOpen: false,
  loadingConversations: false,
  loadingMessages: false,
  loadingWeakTopics: false,
  loadingSubjectPriorities: false,
  loadingStudyPlans: false,
  savingPreferences: false,
  reschedulingPlanId: null,
  generatingPlan: false,
  generatingQuiz: false,
  isStreaming: false,
  error: null,
};

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export const fetchConversations = createAsyncThunk(
  'copilot/fetchConversations',
  async (_, { rejectWithValue }) => {
    try {
      return await copilotApi.listConversations();
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load copilot sessions'));
    }
  },
);

export const createConversation = createAsyncThunk(
  'copilot/createConversation',
  async (
    payload: { title?: string; languagePref?: CopilotLanguage; classSubjectId?: string },
    { rejectWithValue },
  ) => {
    try {
      return await copilotApi.createConversation(payload);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to create conversation'));
    }
  },
);

export const deleteConversation = createAsyncThunk(
  'copilot/deleteConversation',
  async (conversationId: string, { rejectWithValue }) => {
    try {
      await copilotApi.deleteConversation(conversationId);
      return conversationId;
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to archive conversation'));
    }
  },
);

export const fetchMessages = createAsyncThunk(
  'copilot/fetchMessages',
  async (conversationId: string, { rejectWithValue }) => {
    try {
      const messages = await copilotApi.getMessages(conversationId);
      return { conversationId, messages };
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load messages'));
    }
  },
);

export const fetchWeakTopics = createAsyncThunk(
  'copilot/fetchWeakTopics',
  async (_, { rejectWithValue }) => {
    try {
      return await copilotApi.getWeakTopics();
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to analyze weak topics'));
    }
  },
);

export const fetchSubjectPriorities = createAsyncThunk(
  'copilot/fetchSubjectPriorities',
  async (_, { rejectWithValue }) => {
    try {
      return await copilotApi.getSubjectPriorities();
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load subject priorities'));
    }
  },
);

export const fetchDeadlines = createAsyncThunk(
  'copilot/fetchDeadlines',
  async (_, { rejectWithValue }) => {
    try {
      return await copilotApi.getDeadlines();
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load deadlines'));
    }
  },
);

export const fetchCompletionStats = createAsyncThunk(
  'copilot/fetchCompletionStats',
  async (_, { rejectWithValue }) => {
    try {
      return await copilotApi.getCompletionAnalytics();
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load completion tracking'));
    }
  },
);

export const fetchReminders = createAsyncThunk(
  'copilot/fetchReminders',
  async (_, { rejectWithValue }) => {
    try {
      return await copilotApi.getReminders();
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load study reminders'));
    }
  },
);

export const fetchWeeklySummary = createAsyncThunk(
  'copilot/fetchWeeklySummary',
  async (language: CopilotLanguage, { rejectWithValue }) => {
    try {
      return await copilotApi.getWeeklySummary(language);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load weekly summary'));
    }
  },
);

export const fetchStudyPlans = createAsyncThunk(
  'copilot/fetchStudyPlans',
  async (_, { rejectWithValue }) => {
    try {
      return await copilotApi.listStudyPlans();
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load study plans'));
    }
  },
);

export const generateStudyPlan = createAsyncThunk(
  'copilot/generateStudyPlan',
  async (payload: GenerateStudyPlanPayload, { rejectWithValue }) => {
    try {
      return await copilotApi.generateStudyPlan(payload);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to generate study plan'));
    }
  },
);

export const toggleStudyPlanItem = createAsyncThunk(
  'copilot/toggleStudyPlanItem',
  async (
    {
      planId,
      itemIndex,
      scheduleItems,
    }: { planId: string; itemIndex: number; scheduleItems: StudyPlanScheduleItem[] },
    { rejectWithValue },
  ) => {
    try {
      const updatedItems = scheduleItems.map((item, idx) =>
        idx === itemIndex ? { ...item, completed: !item.completed } : item,
      );
      const allCompleted =
        updatedItems.length > 0 && updatedItems.every((item) => item.completed);
      return await copilotApi.updateStudyPlan(planId, {
        scheduleItems: updatedItems,
        status: allCompleted ? 'COMPLETED' : 'ACTIVE',
      });
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to update study plan progress'));
    }
  },
);

export const fetchStudyPreferences = createAsyncThunk(
  'copilot/fetchStudyPreferences',
  async (_, { rejectWithValue }) => {
    try {
      return await copilotApi.getStudyPreferences();
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load study preferences'));
    }
  },
);

export const updateStudyPreferences = createAsyncThunk(
  'copilot/updateStudyPreferences',
  async (payload: StudyPreferences, { rejectWithValue }) => {
    try {
      return await copilotApi.updateStudyPreferences(payload);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to save study hours'));
    }
  },
);

export const rescheduleStudyPlan = createAsyncThunk(
  'copilot/rescheduleStudyPlan',
  async (
    {
      planId,
      mode = 'MISSED_ONLY',
      currentDayOffset,
    }: { planId: string; mode?: 'MISSED_ONLY' | 'REBALANCE_ALL'; currentDayOffset?: number },
    { rejectWithValue },
  ) => {
    try {
      return await copilotApi.rescheduleStudyPlan(planId, { mode, currentDayOffset });
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to reschedule study plan'));
    }
  },
);

export const generatePracticeQuiz = createAsyncThunk(
  'copilot/generatePracticeQuiz',
  async (payload: GeneratePracticeQuizPayload, { rejectWithValue }) => {
    try {
      return await copilotApi.generatePracticeQuiz(payload);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to generate practice quiz'));
    }
  },
);

const copilotSlice = createSlice({
  name: 'copilot',
  initialState,
  reducers: {
    setLanguage(state, action: PayloadAction<CopilotLanguage>) {
      state.language = action.payload;
    },
    setSelectedSubjectId(state, action: PayloadAction<string | null>) {
      state.selectedSubjectId = action.payload;
    },
    setActiveConversationId(state, action: PayloadAction<string | null>) {
      state.activeConversationId = action.payload;
    },
    setDrawerOpen(state, action: PayloadAction<boolean>) {
      state.drawerOpen = action.payload;
    },
    setQuizModalOpen(state, action: PayloadAction<boolean>) {
      state.quizModalOpen = action.payload;
    },
    clearCopilotError(state) {
      state.error = null;
    },
    clearRescheduleNotice(state) {
      state.lastRescheduleNotice = null;
    },
    startStreamingTurn(
      state,
      action: PayloadAction<{
        conversationId: string;
        userMessage: CopilotMessage;
        assistantMessageId: string;
      }>,
    ) {
      const { conversationId, userMessage, assistantMessageId } = action.payload;
      const existing = state.messagesByConversation[conversationId] || [];
      const assistantPlaceholder: CopilotMessage = {
        id: assistantMessageId,
        conversationId,
        role: 'assistant',
        content: '',
        createdAt: new Date().toISOString(),
        isStreaming: true,
      };
      state.messagesByConversation[conversationId] = [
        ...existing,
        userMessage,
        assistantPlaceholder,
      ];
      state.isStreaming = true;
      state.error = null;
    },
    appendStreamDelta(
      state,
      action: PayloadAction<{
        conversationId: string;
        assistantMessageId: string;
        delta: string;
      }>,
    ) {
      const { conversationId, assistantMessageId, delta } = action.payload;
      const list = state.messagesByConversation[conversationId];
      if (!list) return;
      const target = list.find((m) => m.id === assistantMessageId);
      if (target) {
        target.content += delta;
      }
    },
    completeStreamingTurn(
      state,
      action: PayloadAction<{
        conversationId: string;
        assistantMessageId: string;
        meta?: Record<string, unknown>;
      }>,
    ) {
      const { conversationId, assistantMessageId, meta } = action.payload;
      const list = state.messagesByConversation[conversationId];
      if (list) {
        const target = list.find((m) => m.id === assistantMessageId);
        if (target) {
          target.isStreaming = false;
          if (meta) {
            if (Array.isArray(meta.citations)) {
              target.citations = meta.citations as CopilotCitation[];
            }
            if (Array.isArray(meta.toolsExecuted)) {
              target.toolsExecuted = meta.toolsExecuted as CopilotToolExecution[];
            }
            if (meta.verifiedDataFlags && typeof meta.verifiedDataFlags === 'object') {
              target.verifiedDataFlags = meta.verifiedDataFlags as CopilotVerifiedDataFlags;
            }
            if (typeof meta.messageId === 'string') {
              target.id = meta.messageId;
            }
          }
        }
      }
      state.isStreaming = false;
    },
    failStreamingTurn(
      state,
      action: PayloadAction<{
        conversationId: string;
        assistantMessageId: string;
        error: string;
        retryPayload?: CopilotMessage['retryPayload'];
        aborted?: boolean;
      }>,
    ) {
      const { conversationId, assistantMessageId, error, retryPayload, aborted } =
        action.payload;
      const list = state.messagesByConversation[conversationId];
      if (list) {
        const idx = list.findIndex((m) => m.id === assistantMessageId);
        if (idx !== -1) {
          if (aborted && !list[idx].content) {
            list.splice(idx, 1);
          } else {
            list[idx].isStreaming = false;
            list[idx].error = aborted ? 'Response stopped.' : error;
            list[idx].retryPayload = retryPayload;
          }
        }
      }
      state.isStreaming = false;
      if (!aborted) {
        state.error = error;
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchConversations.pending, (state) => {
        state.loadingConversations = true;
        state.error = null;
      })
      .addCase(fetchConversations.fulfilled, (state, action) => {
        state.loadingConversations = false;
        state.conversations = action.payload;
        if (!state.activeConversationId && action.payload.length > 0) {
          state.activeConversationId = action.payload[0].id;
        }
      })
      .addCase(fetchConversations.rejected, (state, action) => {
        state.loadingConversations = false;
        state.error = (action.payload as string) || 'Failed to load sessions';
      })
      .addCase(createConversation.fulfilled, (state, action) => {
        state.conversations = [action.payload, ...state.conversations];
        state.activeConversationId = action.payload.id;
        state.messagesByConversation[action.payload.id] = [];
      })
      .addCase(createConversation.rejected, (state, action) => {
        state.error = (action.payload as string) || 'Failed to create session';
      })
      .addCase(deleteConversation.fulfilled, (state, action) => {
        const deletedId = action.payload;
        state.conversations = state.conversations.filter((c) => c.id !== deletedId);
        delete state.messagesByConversation[deletedId];
        if (state.activeConversationId === deletedId) {
          state.activeConversationId = state.conversations[0]?.id ?? null;
        }
      })
      .addCase(fetchMessages.pending, (state) => {
        state.loadingMessages = true;
      })
      .addCase(fetchMessages.fulfilled, (state, action) => {
        state.loadingMessages = false;
        state.messagesByConversation[action.payload.conversationId] =
          action.payload.messages;
      })
      .addCase(fetchMessages.rejected, (state, action) => {
        state.loadingMessages = false;
        state.error = (action.payload as string) || 'Failed to load messages';
      })
      .addCase(fetchWeakTopics.pending, (state) => {
        state.loadingWeakTopics = true;
      })
      .addCase(fetchWeakTopics.fulfilled, (state, action) => {
        state.loadingWeakTopics = false;
        state.weakTopics = action.payload;
      })
      .addCase(fetchWeakTopics.rejected, (state, action) => {
        state.loadingWeakTopics = false;
        state.error = (action.payload as string) || 'Failed to analyze weak topics';
      })
      .addCase(fetchSubjectPriorities.pending, (state) => {
        state.loadingSubjectPriorities = true;
      })
      .addCase(fetchSubjectPriorities.fulfilled, (state, action) => {
        state.loadingSubjectPriorities = false;
        state.subjectPriorities = action.payload;
      })
      .addCase(fetchSubjectPriorities.rejected, (state, action) => {
        state.loadingSubjectPriorities = false;
        state.error = (action.payload as string) || 'Failed to load subject priorities';
      })
      .addCase(fetchDeadlines.fulfilled, (state, action) => {
        state.deadlines = action.payload;
      })
      .addCase(fetchCompletionStats.fulfilled, (state, action) => {
        state.completionStats = action.payload;
      })
      .addCase(fetchReminders.fulfilled, (state, action) => {
        state.reminders = action.payload;
      })
      .addCase(fetchWeeklySummary.fulfilled, (state, action) => {
        state.weeklySummary = action.payload;
      })
      .addCase(fetchStudyPlans.pending, (state) => {
        state.loadingStudyPlans = true;
      })
      .addCase(fetchStudyPlans.fulfilled, (state, action) => {
        state.loadingStudyPlans = false;
        state.studyPlans = action.payload;
      })
      .addCase(fetchStudyPlans.rejected, (state, action) => {
        state.loadingStudyPlans = false;
        state.error = (action.payload as string) || 'Failed to load study plans';
      })
      .addCase(generateStudyPlan.pending, (state) => {
        state.generatingPlan = true;
        state.error = null;
      })
      .addCase(generateStudyPlan.fulfilled, (state, action) => {
        state.generatingPlan = false;
        state.studyPlans = [action.payload, ...state.studyPlans];
      })
      .addCase(generateStudyPlan.rejected, (state, action) => {
        state.generatingPlan = false;
        state.error = (action.payload as string) || 'Failed to generate study plan';
      })
      .addCase(toggleStudyPlanItem.fulfilled, (state, action) => {
        const idx = state.studyPlans.findIndex((p) => p.id === action.payload.id);
        if (idx !== -1) {
          state.studyPlans[idx] = action.payload;
        }
      })
      .addCase(fetchStudyPreferences.fulfilled, (state, action) => {
        state.studyPreferences = action.payload;
      })
      .addCase(updateStudyPreferences.pending, (state) => {
        state.savingPreferences = true;
        state.error = null;
      })
      .addCase(updateStudyPreferences.fulfilled, (state, action) => {
        state.savingPreferences = false;
        state.studyPreferences = action.payload;
      })
      .addCase(updateStudyPreferences.rejected, (state, action) => {
        state.savingPreferences = false;
        state.error = (action.payload as string) || 'Failed to save study hours';
      })
      .addCase(rescheduleStudyPlan.pending, (state, action) => {
        state.reschedulingPlanId = action.meta.arg.planId;
        state.lastRescheduleNotice = null;
        state.error = null;
      })
      .addCase(rescheduleStudyPlan.fulfilled, (state, action) => {
        state.reschedulingPlanId = null;
        const { plan, rescheduledCount } = action.payload;
        const idx = state.studyPlans.findIndex((p) => p.id === plan.id);
        if (idx !== -1) {
          state.studyPlans[idx] = plan;
        }
        state.lastRescheduleNotice =
          rescheduledCount > 0
            ? `Rescheduled ${rescheduledCount} task${rescheduledCount === 1 ? '' : 's'} to fit your available study hours.`
            : 'All tasks are already up to date with your schedule.';
      })
      .addCase(rescheduleStudyPlan.rejected, (state, action) => {
        state.reschedulingPlanId = null;
        state.error = (action.payload as string) || 'Failed to reschedule study plan';
      })
      .addCase(generatePracticeQuiz.pending, (state) => {
        state.generatingQuiz = true;
        state.error = null;
      })
      .addCase(generatePracticeQuiz.fulfilled, (state, action) => {
        state.generatingQuiz = false;
        state.activeQuiz = action.payload;
        state.quizModalOpen = true;
      })
      .addCase(generatePracticeQuiz.rejected, (state, action) => {
        state.generatingQuiz = false;
        state.error = (action.payload as string) || 'Failed to generate practice quiz';
      });
  },
});

export const {
  setLanguage,
  setSelectedSubjectId,
  setActiveConversationId,
  setDrawerOpen,
  setQuizModalOpen,
  clearCopilotError,
  clearRescheduleNotice,
  startStreamingTurn,
  appendStreamDelta,
  completeStreamingTurn,
  failStreamingTurn,
} = copilotSlice.actions;

export default copilotSlice.reducer;
