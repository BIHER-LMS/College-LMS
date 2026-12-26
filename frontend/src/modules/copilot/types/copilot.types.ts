export type CopilotLanguage = 'en' | 'ta' | 'ta-Latn';

export type CopilotProviderMode = 'groq' | 'fallback' | 'unknown';

export interface CopilotCitation {
  id?: string;
  title: string;
  sourceType?: 'LEARNING_CONTENT' | 'RAG' | 'SYLLABUS' | 'LMS_RECORD';
  subjectName?: string;
  topicTitle?: string;
  url?: string;
}

export interface CopilotToolExecution {
  toolName: string;
  status: 'success' | 'error' | 'skipped';
  summary?: string;
}

export interface CopilotVerifiedDataFlags {
  hasVerifiedLmsData?: boolean;
  verifiedSources?: string[];
  attendancePct?: number | null;
  upcomingDeadlinesCount?: number | null;
  provider?: CopilotProviderMode;
  isFallback?: boolean;
  isNonPersisted?: boolean;
}

export interface CopilotConversation {
  id: string;
  title: string;
  languagePref: CopilotLanguage;
  classSubjectId?: string | null;
  isArchived?: boolean;
  createdAt?: string;
  updatedAt: string;
}

export interface CopilotMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  toolsExecuted?: CopilotToolExecution[];
  citations?: CopilotCitation[];
  verifiedDataFlags?: CopilotVerifiedDataFlags;
  createdAt: string;
  isStreaming?: boolean;
  error?: string;
  retryPayload?: {
    message: string;
    language: CopilotLanguage;
    classSubjectId?: string;
    contentId?: string;
  };
}

export interface WeakTopicItem {
  topicId: string;
  title: string;
  subjectId?: string;
  subjectName?: string;
  masteryScore: number; // 0 to 100
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  reason: string;
  completionRate?: number;
  rewindCount?: number;
  avgGrade?: number | null;
}

export interface WeakTopicsSummary {
  topics: WeakTopicItem[];
  attendancePct: number | null;
  evaluatedContents: number;
  hasTelemetry: boolean;
  message?: string;
}

export interface StudyPlanWeakTopic {
  topicId: string;
  title: string;
  masteryScore: number;
  reason: string;
}

export type StudyPlanType = 'DAILY' | 'WEEKLY';

export type StudyWindow = 'MORNING' | 'AFTERNOON' | 'EVENING' | 'NIGHT';

export type ManualSubjectPriority = 'HIGH' | 'MEDIUM' | 'LOW';
export type SubjectPriorityTier = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface SubjectPriorityItem {
  classSubjectId: string;
  subjectName: string;
  priorityScore: number;
  priorityTier: SubjectPriorityTier;
  manualOverride: ManualSubjectPriority | null;
  completionRate: number;
  avgGrade: number | null;
  upcomingDeadlinesCount: number;
  reasons: string[];
}

export interface SubjectPrioritizationSummary {
  subjects: SubjectPriorityItem[];
  hasTelemetry: boolean;
}

export interface CopilotDeadlineItem {
  id: string;
  title: string;
  dueDate: string;
  daysLeft: number;
  subjectName?: string;
  subjectCode?: string;
  isSubmitted: boolean;
  isOverdue: boolean;
  urgency: 'OVERDUE' | 'DUE_SOON' | 'UPCOMING' | 'SUBMITTED';
}

export interface CopilotDeadlinesSummary {
  upcomingAssignments: CopilotDeadlineItem[];
  overdueAssignments: CopilotDeadlineItem[];
  submittedAssignmentsCount: number;
  activeSemesterEndDate: string | null;
  daysToSemesterEnd: number | null;
  examMilestones: Array<{
    title: string;
    targetDate: string;
    daysLeft: number;
    source: 'SEMESTER_END' | 'ACADEMIC_CALENDAR';
  }>;
}

export interface CompletionStats {
  totalPlans: number;
  activePlans: number;
  completedPlans: number;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  rescheduledTasks: number;
  completionRatePct: number;
  minutesPlanned: number;
  minutesCompleted: number;
  todayTasksTotal: number;
  todayTasksCompleted: number;
}

export interface StudyReminder {
  id: string;
  severity: 'URGENT' | 'WARNING' | 'INFO';
  category: 'DEADLINE' | 'OVERDUE_ASSIGNMENT' | 'ATTENDANCE' | 'STUDY_TASK' | 'EXAM';
  title: string;
  detail: string;
  dueDate?: string;
}

export interface WeeklyStudySummary {
  weekRangeLabel: string;
  tasksCompleted: number;
  tasksPlanned: number;
  completionPct: number;
  minutesCompleted: number;
  minutesPlanned: number;
  rescheduledCount: number;
  attendancePct: number | null;
  upcomingDeadlinesCount: number;
  overdueDeadlinesCount: number;
  daysToSemesterEnd: number | null;
  topFocusSubjects: string[];
  message: string;
  language: CopilotLanguage;
}

export interface StudyPreferences {
  weekdayHours: number;
  weekendHours: number;
  preferredWindows: StudyWindow[];
  maxSessionMinutes: number;
  autoRescheduleMissed: boolean;
  subjectPriorities?: Record<string, ManualSubjectPriority>;
}

export interface StudyPlanScheduleItem {
  id?: string;
  dayOffset: number;
  timeSlot?: string;
  title: string;
  durationMin: number;
  completed: boolean;
  topicId?: string;
  notes?: string;
  rescheduledFromDay?: number;
}

export interface StudyPlan {
  id: string;
  title: string;
  classSubjectId?: string | null;
  targetExamDate: string | null;
  weakTopics: StudyPlanWeakTopic[];
  scheduleItems: StudyPlanScheduleItem[];
  verifiedBasis?: {
    attendancePct: number | null;
    evaluatedContents: number;
    planType?: StudyPlanType;
    dailyHours?: number;
  };
  status: 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
  createdAt?: string;
  updatedAt?: string;
}

export interface PracticeQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty?: 'EASY' | 'MEDIUM' | 'HARD';
  topicTitle?: string;
}

export interface PracticeQuizResponse {
  subjectName?: string;
  topicTitle?: string;
  language: CopilotLanguage;
  questions: PracticeQuizQuestion[];
  provider?: CopilotProviderMode;
}

export interface ContentSummaryResponse {
  contentId: string;
  title: string;
  summary: string;
  keyTakeaways: string[];
  citations: CopilotCitation[];
  language: CopilotLanguage;
  provider?: CopilotProviderMode;
}

export interface StreamCopilotMessagePayload {
  conversationId: string;
  message: string;
  language: CopilotLanguage;
  classSubjectId?: string;
  contentId?: string;
}

export interface GenerateStudyPlanPayload {
  classSubjectId?: string;
  targetExamDate?: string;
  language: CopilotLanguage;
  planType?: StudyPlanType;
  days?: number;
  dailyHours?: number;
}

export interface GeneratePracticeQuizPayload {
  classSubjectId?: string;
  topicId?: string;
  topicTitle?: string;
  count?: number;
  language: CopilotLanguage;
}
