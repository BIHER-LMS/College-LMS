import React, { useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  CalendarCheck,
  CheckSquare,
  ListChecks,
  MessageSquarePlus,
  Send,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import type { AppDispatch } from '../../../store';
import { useStudent } from '../../student/hooks/useStudent';
import { EmptyState } from '../../student/components/EmptyState';
import { ErrorState } from '../../student/components/LoadingSkeleton';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import { CopilotMessageItem } from '../components/CopilotMessageItem';
import { LanguageToggle } from '../components/LanguageToggle';
import { PracticeQuizModal } from '../components/PracticeQuizModal';
import { SubjectPriorityPanel } from '../components/SubjectPriorityPanel';
import { WeakTopicPanel } from '../components/WeakTopicPanel';
import { useCopilotState, useCopilotStream } from '../hooks/useCopilotStream';
import {
  clearCopilotError,
  createConversation,
  deleteConversation,
  fetchConversations,
  fetchMessages,
  fetchStudyPlans,
  fetchStudyPreferences,
  fetchSubjectPriorities,
  fetchWeakTopics,
  generatePracticeQuiz,
  generateStudyPlan,
  setActiveConversationId,
  setLanguage,
  setQuizModalOpen,
  setSelectedSubjectId,
  toggleStudyPlanItem,
  updateStudyPreferences,
} from '../store/copilotSlice';
import type { ManualSubjectPriority, WeakTopicItem } from '../types/copilot.types';

const WORKSPACE_STARTER_PROMPTS = [
  'Analyze my weak topics and attendance risk',
  'Summarize my upcoming assignment deadlines',
  'Deadlock avoidance-la Banker algorithm eppadi work aagudhu?',
  'தமிழில் OS Process Scheduling-ஐ சுருக்கமாக விளக்குங்கள்',
];

export const CopilotWorkspacePage: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const { subjects } = useStudent();
  const {
    conversations,
    activeConversationId,
    messagesByConversation,
    language,
    selectedSubjectId,
    weakTopics,
    subjectPriorities,
    studyPlans,
    studyPreferences,
    activeQuiz,
    quizModalOpen,
    loadingConversations,
    loadingMessages,
    loadingWeakTopics,
    loadingSubjectPriorities,
    savingPreferences,
    generatingPlan,
    generatingQuiz,
    isStreaming,
    error,
  } = useCopilotState();
  const { sendMessage, stopStream } = useCopilotStream();

  const [draft, setDraft] = useState('');
  const [mobileTab, setMobileTab] = useState<'chat' | 'sessions' | 'context'>('chat');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void dispatch(fetchConversations());
    void dispatch(fetchWeakTopics());
    void dispatch(fetchStudyPlans());
    void dispatch(fetchStudyPreferences());
    void dispatch(fetchSubjectPriorities());
  }, [dispatch]);

  const handleSubjectOverride = async (
    classSubjectId: string,
    level: ManualSubjectPriority | 'AUTO',
  ) => {
    const nextOverrides = { ...(studyPreferences.subjectPriorities || {}) };
    if (level === 'AUTO') {
      delete nextOverrides[classSubjectId];
    } else {
      nextOverrides[classSubjectId] = level;
    }
    await dispatch(
      updateStudyPreferences({
        ...studyPreferences,
        subjectPriorities: nextOverrides,
      }),
    );
    void dispatch(fetchSubjectPriorities());
  };

  useEffect(() => {
    if (activeConversationId && !messagesByConversation[activeConversationId]) {
      void dispatch(fetchMessages(activeConversationId));
    }
  }, [activeConversationId, dispatch, messagesByConversation]);

  const activeMessages = activeConversationId
    ? messagesByConversation[activeConversationId] || []
    : [];

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, isStreaming]);

  const handleNewSession = () => {
    void dispatch(
      createConversation({
        title: 'New Study Session',
        languagePref: language,
        classSubjectId: selectedSubjectId ?? undefined,
      }),
    );
    setMobileTab('chat');
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || isStreaming) return;
    const text = draft;
    setDraft('');
    void sendMessage(text);
  };

  const handleBuildPlan = (planType: 'DAILY' | 'WEEKLY') => {
    void dispatch(
      generateStudyPlan({
        classSubjectId: selectedSubjectId ?? undefined,
        language,
        planType,
        days: planType === 'DAILY' ? 1 : 7,
        dailyHours: 2,
      }),
    );
  };

  const handleStartQuiz = (topic: WeakTopicItem) => {
    void dispatch(
      generatePracticeQuiz({
        classSubjectId: topic.subjectId || selectedSubjectId || undefined,
        topicId: topic.topicId,
        topicTitle: topic.title,
        count: 5,
        language,
      }),
    );
  };

  const latestActivePlan =
    studyPlans.find((p) => p.status === 'ACTIVE') || studyPlans[0] || null;

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-surface text-on-surface flex flex-col gap-4">
      {/* Top Workspace Bar */}
      <header className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-fixed text-primary flex items-center justify-center border border-primary/20">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-headline-sm text-lg font-semibold text-on-surface">
                AI Academic Copilot
              </h1>
              <StatusBadge label="Multilingual" variant="info" />
            </div>
            <p className="text-xs text-on-surface-variant">
              Persistent mentor grounded in your verified LMS attendance, deadlines &amp; syllabus
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {subjects && subjects.length > 0 && (
            <select
              aria-label="Filter by subject"
              value={selectedSubjectId || ''}
              onChange={(e) => dispatch(setSelectedSubjectId(e.target.value || null))}
              className="px-3 py-1.5 rounded-lg bg-surface border border-outline-variant text-xs font-medium text-on-surface focus:outline-none focus:border-primary"
            >
              <option value="">All Enrolled Subjects</option>
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.code ? `${sub.code} · ` : ''}
                  {sub.name}
                </option>
              ))}
            </select>
          )}

          <LanguageToggle
            value={language}
            onChange={(lang) => dispatch(setLanguage(lang))}
            disabled={isStreaming}
          />

          <Link
            to="/student/copilot/study-plans"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/70 text-xs font-semibold text-on-surface transition-colors"
          >
            <ListChecks className="w-4 h-4 text-primary" />
            <span>Study Plans</span>
          </Link>
        </div>
      </header>

      {/* Mobile View Switcher */}
      <div className="grid grid-cols-3 gap-2 lg:hidden">
        {(['sessions', 'chat', 'context'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setMobileTab(tab)}
            className={`py-2 rounded-lg text-xs font-semibold capitalize border ${
              mobileTab === tab
                ? 'bg-primary text-on-primary border-primary'
                : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant'
            }`}
          >
            {tab === 'context' ? 'Weak Topics & Plan' : tab}
          </button>
        ))}
      </div>

      {error && (
        <ErrorState
          message={error}
          onRetry={() => {
            dispatch(clearCopilotError());
            void dispatch(fetchConversations());
          }}
        />
      )}

      {/* 3-Column Workspace Grid */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[600px]">
        {/* Left Column: Persistent Sessions */}
        <aside
          className={`lg:col-span-3 bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-3 flex flex-col gap-3 ${
            mobileTab === 'sessions' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <button
            type="button"
            onClick={handleNewSession}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-on-primary-fixed-variant transition-colors"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>New Copilot Session</span>
          </button>

          <div className="flex-1 overflow-y-auto space-y-1.5">
            {loadingConversations && conversations.length === 0 ? (
              <div className="space-y-2 animate-pulse">
                <div className="h-12 rounded-lg bg-surface-container-low" />
                <div className="h-12 rounded-lg bg-surface-container-low" />
                <div className="h-12 rounded-lg bg-surface-container-low" />
              </div>
            ) : conversations.length === 0 ? (
              <p className="text-xs text-on-surface-variant text-center py-6 px-2">
                No saved sessions yet. Start a conversation to persist your study history.
              </p>
            ) : (
              conversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                return (
                  <div
                    key={conv.id}
                    className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-primary-fixed/60 border-primary/40 text-on-primary-fixed'
                        : 'bg-surface border-transparent hover:bg-surface-container-low text-on-surface'
                    }`}
                    onClick={() => {
                      dispatch(setActiveConversationId(conv.id));
                      setMobileTab('chat');
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold truncate">{conv.title}</p>
                      <p className="text-[11px] text-on-surface-variant uppercase">
                        {conv.languagePref}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void dispatch(deleteConversation(conv.id));
                      }}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-on-surface-variant hover:text-error transition-opacity"
                      title="Archive session"
                      aria-label={`Archive ${conv.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Center Column: SSE Streaming Chat */}
        <main
          className={`lg:col-span-6 bg-surface-container-lowest border border-outline-variant/70 rounded-xl flex flex-col overflow-hidden ${
            mobileTab === 'chat' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4" aria-live="polite">
            {loadingMessages && activeMessages.length === 0 ? (
              <div className="space-y-3 animate-pulse">
                <div className="h-16 rounded-xl bg-surface-container-low w-3/4" />
                <div className="h-24 rounded-xl bg-surface-container-low w-5/6" />
              </div>
            ) : activeMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center py-6">
                <EmptyState
                  icon="auto_awesome"
                  title="Ask your AI Academic Copilot"
                  description="Switch freely between English, தமிழ், and Tanglish. Verified LMS records are separated from AI study suggestions."
                />
                <div className="mt-4 flex flex-wrap justify-center gap-2 max-w-xl">
                  {WORKSPACE_STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="px-3 py-1.5 rounded-full text-xs bg-surface-container-low border border-outline-variant/70 text-on-surface hover:border-primary hover:text-primary transition-colors"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeMessages.map((msg) => (
                <CopilotMessageItem
                  key={msg.id}
                  message={msg}
                  onRetry={(payload) => void sendMessage(payload.message, payload)}
                />
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={handleSend}
            className="p-3.5 border-t border-outline-variant/60 bg-surface-container-low/50 flex items-center gap-2.5"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask about syllabus notes, attendance, weak topics, or practice questions..."
              className="flex-1 px-4 py-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary"
            />
            {isStreaming ? (
              <button
                type="button"
                onClick={stopStream}
                className="px-4 py-2.5 rounded-xl bg-error text-on-error text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90"
              >
                <Square className="w-3.5 h-3.5" />
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!draft.trim()}
                className="px-4 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-on-primary-fixed-variant disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                Send
              </button>
            )}
          </form>
        </main>

        {/* Right Column: Weak Topics & Active Study Plan */}
        <aside
          className={`lg:col-span-3 flex flex-col gap-4 ${
            mobileTab === 'context' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <WeakTopicPanel
            data={weakTopics}
            loading={loadingWeakTopics}
            generatingPlan={generatingPlan}
            onRefresh={() => void dispatch(fetchWeakTopics())}
            onBuildDailyPlan={() => handleBuildPlan('DAILY')}
            onBuildWeeklyPlan={() => handleBuildPlan('WEEKLY')}
            onStartQuiz={handleStartQuiz}
          />

          <SubjectPriorityPanel
            data={subjectPriorities}
            loading={loadingSubjectPriorities}
            savingOverride={savingPreferences}
            onRefresh={() => void dispatch(fetchSubjectPriorities())}
            onChangeOverride={(id, level) => void handleSubjectOverride(id, level)}
          />

          {/* Active Study Plan Quick Checklist */}
          <section className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarCheck className="w-4 h-4 text-primary" />
                <h3 className="font-headline-sm text-sm font-semibold text-on-surface">
                  Active Study Plan
                </h3>
              </div>
              <Link
                to="/student/copilot/study-plans"
                className="text-xs font-semibold text-primary hover:underline"
              >
                All plans
              </Link>
            </div>

            {!latestActivePlan ? (
              <p className="text-xs text-on-surface-variant leading-relaxed">
                Click <strong>Analyze &amp; Build 7-Day Plan</strong> above to generate a
                personalized revision schedule.
              </p>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-on-surface truncate">
                    {latestActivePlan.title}
                  </p>
                  <StatusBadge
                    label={latestActivePlan.status}
                    variant={latestActivePlan.status === 'COMPLETED' ? 'success' : 'info'}
                  />
                </div>
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {latestActivePlan.scheduleItems.slice(0, 7).map((item, idx) => (
                    <label
                      key={item.id ?? `${item.dayOffset}-${idx}`}
                      className="flex items-start gap-2 p-2 rounded-lg bg-surface border border-outline-variant/50 cursor-pointer hover:bg-surface-container-low transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={item.completed}
                        onChange={() =>
                          void dispatch(
                            toggleStudyPlanItem({
                              planId: latestActivePlan.id,
                              itemIndex: idx,
                              scheduleItems: latestActivePlan.scheduleItems,
                            }),
                          )
                        }
                        className="mt-0.5 rounded border-outline-variant text-primary focus:ring-primary"
                      />
                      <div className="min-w-0 flex-1 text-xs">
                        <p
                          className={`font-medium ${
                            item.completed
                              ? 'line-through text-on-surface-variant'
                              : 'text-on-surface'
                          }`}
                        >
                          {item.timeSlot ? `${item.timeSlot}: ` : `Day ${item.dayOffset}: `}
                          {item.title}
                        </p>
                        <p className="text-[11px] text-on-surface-variant flex items-center gap-1">
                          <CheckSquare className="w-3 h-3" />
                          {item.durationMin} min
                        </p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </section>

          <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[11px] text-on-surface-variant flex items-start gap-2">
            <BookOpen className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <span>
              Copilot only cites faculty-published learning contents and your own LMS records.
            </span>
          </div>
        </aside>
      </div>

      <PracticeQuizModal
        open={quizModalOpen}
        quiz={activeQuiz}
        loading={generatingQuiz}
        onClose={() => dispatch(setQuizModalOpen(false))}
      />
    </div>
  );
};
