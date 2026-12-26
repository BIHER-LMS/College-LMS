import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  CalendarPlus,
  CalendarRange,
  Check,
  Clock,
  RefreshCw,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type { AppDispatch } from '../../../store';
import { EmptyState } from '../../student/components/EmptyState';
import { ErrorState, LoadingSkeleton } from '../../student/components/LoadingSkeleton';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import { LanguageToggle } from '../components/LanguageToggle';
import { RemindersAndSummaryPanel } from '../components/RemindersAndSummaryPanel';
import { SubjectPriorityPanel } from '../components/SubjectPriorityPanel';
import { useCopilotState } from '../hooks/useCopilotStream';
import {
  clearRescheduleNotice,
  fetchCompletionStats,
  fetchDeadlines,
  fetchReminders,
  fetchStudyPlans,
  fetchStudyPreferences,
  fetchSubjectPriorities,
  fetchWeeklySummary,
  generateStudyPlan,
  rescheduleStudyPlan,
  setLanguage,
  toggleStudyPlanItem,
  updateStudyPreferences,
} from '../store/copilotSlice';
import type {
  ManualSubjectPriority,
  StudyPlanType,
  StudyPreferences,
  StudyWindow,
} from '../types/copilot.types';

const STUDY_WINDOWS: Array<{ id: StudyWindow; label: string }> = [
  { id: 'MORNING', label: 'Morning (6–12)' },
  { id: 'AFTERNOON', label: 'Afternoon (12–5)' },
  { id: 'EVENING', label: 'Evening (5–9)' },
  { id: 'NIGHT', label: 'Night (9–12)' },
];

export const StudyPlansPage: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const {
    studyPlans,
    studyPreferences,
    subjectPriorities,
    deadlines,
    completionStats,
    reminders,
    weeklySummary,
    loadingStudyPlans,
    loadingSubjectPriorities,
    savingPreferences,
    reschedulingPlanId,
    lastRescheduleNotice,
    generatingPlan,
    language,
    selectedSubjectId,
    error,
  } = useCopilotState();

  const [planType, setPlanType] = useState<StudyPlanType>('DAILY');
  const [dailyHoursOverride, setDailyHoursOverride] = useState<number | null>(null);
  const [targetExamDate, setTargetExamDate] = useState('');
  const [filterTab, setFilterTab] = useState<'ALL' | StudyPlanType>('ALL');
  const [showHoursConfig, setShowHoursConfig] = useState(false);
  const [prefsDraft, setPrefsDraft] = useState<StudyPreferences>(studyPreferences);
  const [prefsSavedBanner, setPrefsSavedBanner] = useState(false);

  const dailyHours = dailyHoursOverride ?? studyPreferences.weekdayHours;

  useEffect(() => {
    void dispatch(fetchStudyPlans());
    void dispatch(fetchStudyPreferences());
    void dispatch(fetchSubjectPriorities());
    void dispatch(fetchDeadlines());
    void dispatch(fetchCompletionStats());
    void dispatch(fetchReminders());
  }, [dispatch]);

  useEffect(() => {
    void dispatch(fetchWeeklySummary(language));
  }, [dispatch, language]);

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

  const refreshPlanTelemetry = () => {
    void dispatch(fetchCompletionStats());
    void dispatch(fetchReminders());
    void dispatch(fetchWeeklySummary(language));
  };

  const handleGenerate = async () => {
    const res = await dispatch(
      generateStudyPlan({
        classSubjectId: selectedSubjectId ?? undefined,
        targetExamDate: targetExamDate || undefined,
        language,
        planType,
        days: planType === 'DAILY' ? 1 : 7,
        dailyHours,
      }),
    );
    if (generateStudyPlan.fulfilled.match(res)) {
      refreshPlanTelemetry();
    }
  };

  const handleToggleWindow = (win: StudyWindow) => {
    setPrefsDraft((prev) => {
      const exists = prev.preferredWindows.includes(win);
      if (exists && prev.preferredWindows.length === 1) return prev;
      return {
        ...prev,
        preferredWindows: exists
          ? prev.preferredWindows.filter((w) => w !== win)
          : [...prev.preferredWindows, win],
      };
    });
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await dispatch(updateStudyPreferences(prefsDraft));
    if (updateStudyPreferences.fulfilled.match(res)) {
      setPrefsSavedBanner(true);
      setTimeout(() => setPrefsSavedBanner(false), 2500);
    }
  };

  const filteredPlans = studyPlans.filter((plan) => {
    if (filterTab === 'ALL') return true;
    const inferredType: StudyPlanType =
      plan.verifiedBasis?.planType ||
      (plan.scheduleItems.every((i) => i.dayOffset === 1) &&
      plan.scheduleItems.some((i) => i.timeSlot)
        ? 'DAILY'
        : 'WEEKLY');
    return inferredType === filterTab;
  });

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-surface text-on-surface space-y-5">
      {/* Header & Generator Controls */}
      <header className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl px-5 py-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <Link
              to="/student/copilot"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to AI Copilot
            </Link>
            <h1 className="font-headline-sm text-xl font-semibold text-on-surface">
              Daily &amp; Weekly Study Plans
            </h1>
            <p className="text-xs text-on-surface-variant">
              Adaptive schedules anchored to your available study hours, weak topics &amp; deadlines
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setPrefsDraft(studyPreferences);
                setShowHoursConfig((v) => !v);
              }}
              aria-expanded={showHoursConfig}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                showHoursConfig
                  ? 'bg-primary-fixed text-on-primary-fixed border-primary/40'
                  : 'bg-surface-container-low text-on-surface border-outline-variant/70 hover:bg-surface-container'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Available Study Hours ({studyPreferences.weekdayHours}h / {studyPreferences.weekendHours}h)</span>
            </button>

            <LanguageToggle
              value={language}
              onChange={(lang) => dispatch(setLanguage(lang))}
              disabled={generatingPlan}
            />
          </div>
        </div>

        {/* Collapsible Available Study Hours Configuration */}
        {showHoursConfig && (
          <form
            onSubmit={handleSavePreferences}
            className="p-4 rounded-xl bg-surface-container-low/70 border border-outline-variant/60 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-primary" />
                <h2 className="text-sm font-semibold text-on-surface">
                  Configure Available Study Hours &amp; Auto-Rescheduling
                </h2>
              </div>
              {prefsSavedBanner && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <Check className="w-3.5 h-3.5" />
                  Study hours saved
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-medium text-on-surface-variant block">
                  Weekday Hours / Day
                </span>
                <input
                  type="number"
                  min={0.5}
                  max={12}
                  step={0.5}
                  value={prefsDraft.weekdayHours}
                  onChange={(e) =>
                    setPrefsDraft((p) => ({ ...p, weekdayHours: Number(e.target.value) || 1 }))
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-on-surface-variant block">
                  Weekend Hours / Day
                </span>
                <input
                  type="number"
                  min={0.5}
                  max={12}
                  step={0.5}
                  value={prefsDraft.weekendHours}
                  onChange={(e) =>
                    setPrefsDraft((p) => ({ ...p, weekendHours: Number(e.target.value) || 1 }))
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-on-surface-variant block">
                  Max Focus Block
                </span>
                <select
                  value={prefsDraft.maxSessionMinutes}
                  onChange={(e) =>
                    setPrefsDraft((p) => ({ ...p, maxSessionMinutes: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface"
                >
                  <option value={25}>25 min (Pomodoro)</option>
                  <option value={45}>45 min (Standard)</option>
                  <option value={60}>60 min (Deep Work)</option>
                  <option value={90}>90 min (Extended)</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-on-surface-variant block">
                  Preferred Study Windows
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {STUDY_WINDOWS.map((win) => {
                    const active = prefsDraft.preferredWindows.includes(win.id);
                    return (
                      <button
                        key={win.id}
                        type="button"
                        onClick={() => handleToggleWindow(win.id)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                          active
                            ? 'bg-primary text-on-primary border-primary'
                            : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant'
                        }`}
                      >
                        {win.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs text-on-surface cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefsDraft.autoRescheduleMissed}
                    onChange={(e) =>
                      setPrefsDraft((p) => ({ ...p, autoRescheduleMissed: e.target.checked }))
                    }
                    className="rounded border-outline-variant text-primary focus:ring-primary"
                  />
                  <span>Auto-reschedule missed tasks</span>
                </label>

                <button
                  type="submit"
                  disabled={savingPreferences}
                  className="px-4 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-on-primary-fixed-variant disabled:opacity-60"
                >
                  {savingPreferences ? 'Saving...' : 'Save Study Hours'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Plan Generator Toolbar */}
        <div className="pt-3 border-t border-outline-variant/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="radiogroup"
              aria-label="Study plan cadence"
              className="inline-flex items-center rounded-lg bg-surface-container-low p-1 border border-outline-variant/70"
            >
              <button
                type="button"
                role="radio"
                aria-checked={planType === 'DAILY'}
                onClick={() => setPlanType('DAILY')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  planType === 'DAILY'
                    ? 'bg-primary text-on-primary shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Daily Plan (Today)
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={planType === 'WEEKLY'}
                onClick={() => setPlanType('WEEKLY')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  planType === 'WEEKLY'
                    ? 'bg-primary text-on-primary shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <CalendarRange className="w-3.5 h-3.5" />
                Weekly Plan (7 Days)
              </button>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-on-surface-variant">
              <span>Study Budget:</span>
              <select
                value={dailyHours}
                onChange={(e) => setDailyHoursOverride(Number(e.target.value))}
                aria-label="Daily study hours"
                className="px-2.5 py-1.5 rounded-lg bg-surface border border-outline-variant text-xs font-medium text-on-surface focus:outline-none focus:border-primary"
              >
                <option value={1}>1 hr / day</option>
                <option value={2}>2 hrs / day</option>
                <option value={3}>3 hrs / day</option>
                <option value={4}>4 hrs / day</option>
                <option value={6}>6 hrs / day</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-on-surface-variant">
              <span>Target Date:</span>
              <input
                type="date"
                value={targetExamDate}
                onChange={(e) => setTargetExamDate(e.target.value)}
                aria-label="Target exam date"
                className="px-2.5 py-1.5 rounded-lg bg-surface border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-primary"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={generatingPlan}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-on-primary-fixed-variant transition-colors disabled:opacity-60"
          >
            <CalendarPlus className="w-4 h-4" />
            <span>
              {generatingPlan
                ? 'Generating...'
                : planType === 'DAILY'
                ? "Generate Today's Plan"
                : 'Generate 7-Day Weekly Plan'}
            </span>
          </button>
        </div>
      </header>

      {/* Reschedule Notice Banner */}
      {lastRescheduleNotice && (
        <div className="px-4 py-2.5 rounded-xl bg-primary-fixed/60 border border-primary/30 text-xs font-medium text-on-primary-fixed flex items-center justify-between gap-2">
          <span>{lastRescheduleNotice}</span>
          <button
            type="button"
            onClick={() => dispatch(clearRescheduleNotice())}
            className="text-primary font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Reminders, Deadlines, Task Completion & Weekly Summary */}
      <RemindersAndSummaryPanel
        completionStats={completionStats}
        deadlines={deadlines}
        reminders={reminders}
        weeklySummary={weeklySummary}
      />

      {/* Subject Prioritization Panel */}
      <SubjectPriorityPanel
        data={subjectPriorities}
        loading={loadingSubjectPriorities}
        savingOverride={savingPreferences}
        onRefresh={() => void dispatch(fetchSubjectPriorities())}
        onChangeOverride={(id, level) => void handleSubjectOverride(id, level)}
      />

      {/* Filter Tabs */}
      {studyPlans.length > 0 && (
        <div className="flex items-center gap-2">
          {(['ALL', 'DAILY', 'WEEKLY'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilterTab(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                filterTab === tab
                  ? 'bg-primary-fixed text-on-primary-fixed border-primary/40'
                  : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant/70 hover:text-on-surface'
              }`}
            >
              {tab === 'ALL' ? 'All Plans' : tab === 'DAILY' ? 'Daily Plans' : 'Weekly Plans'}
            </button>
          ))}
        </div>
      )}

      {error && (
        <ErrorState message={error} onRetry={() => void dispatch(fetchStudyPlans())} />
      )}

      {loadingStudyPlans && studyPlans.length === 0 ? (
        <LoadingSkeleton rows={3} />
      ) : filteredPlans.length === 0 ? (
        <EmptyState
          icon="event_note"
          title={studyPlans.length === 0 ? 'No study plans yet' : `No ${filterTab.toLowerCase()} plans yet`}
          description="Configure your available study hours and generate a Daily Focus plan or a 7-Day Weekly roadmap."
          actionText={planType === 'DAILY' ? "Generate Today's Plan" : 'Generate 7-Day Weekly Plan'}
          onAction={handleGenerate}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {filteredPlans.map((plan) => {
            const total = plan.scheduleItems.length;
            const completed = plan.scheduleItems.filter((item) => item.completed).length;
            const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
            const planCadence: StudyPlanType =
              plan.verifiedBasis?.planType ||
              (plan.scheduleItems.every((i) => i.dayOffset === 1) &&
              plan.scheduleItems.some((i) => i.timeSlot)
                ? 'DAILY'
                : 'WEEKLY');
            const isRescheduling = reschedulingPlanId === plan.id;

            return (
              <article
                key={plan.id}
                className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-5 flex flex-col gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-headline-sm text-base font-semibold text-on-surface">
                        {plan.title}
                      </h2>
                      <StatusBadge
                        label={planCadence}
                        variant={planCadence === 'DAILY' ? 'warning' : 'info'}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-on-surface-variant">
                      {plan.targetExamDate && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          Target: {plan.targetExamDate}
                        </span>
                      )}
                      {plan.verifiedBasis && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Verified Basis: {plan.verifiedBasis.attendancePct ?? 'N/A'}% attendance ·{' '}
                          {plan.verifiedBasis.evaluatedContents} units
                        </span>
                      )}
                    </div>
                  </div>
                  <StatusBadge
                    label={plan.status}
                    variant={plan.status === 'COMPLETED' ? 'success' : 'neutral'}
                  />
                </div>

                {/* Progress Bar */}
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-on-surface-variant">
                      Progress ({completed}/{total} tasks)
                    </span>
                    <span className="font-semibold text-on-surface">{pct}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-surface-container-high overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Reschedule Actions for Active Plans */}
                {plan.status === 'ACTIVE' && completed < total && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isRescheduling}
                      onClick={async () => {
                        await dispatch(
                          rescheduleStudyPlan({ planId: plan.id, mode: 'MISSED_ONLY' }),
                        );
                        refreshPlanTelemetry();
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-container-low hover:bg-surface-container border border-outline-variant/60 text-xs font-medium text-on-surface disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${isRescheduling ? 'animate-spin' : ''}`} />
                      Reschedule Missed
                    </button>
                    <button
                      type="button"
                      disabled={isRescheduling}
                      onClick={async () => {
                        await dispatch(
                          rescheduleStudyPlan({ planId: plan.id, mode: 'REBALANCE_ALL' }),
                        );
                        refreshPlanTelemetry();
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-container-low hover:bg-surface-container border border-outline-variant/60 text-xs font-medium text-primary disabled:opacity-50"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      Rebalance to Study Hours
                    </button>
                  </div>
                )}

                {/* Weak Topics Focus */}
                {plan.weakTopics.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {plan.weakTopics.map((wt) => (
                      <span
                        key={wt.topicId}
                        className="px-2.5 py-1 rounded-md bg-surface-container-low border border-outline-variant/60 text-[11px] font-medium text-on-surface"
                        title={wt.reason}
                      >
                        {wt.title} ({wt.masteryScore}%)
                      </span>
                    ))}
                  </div>
                )}

                {/* Checklist */}
                <div className="space-y-2">
                  {plan.scheduleItems.map((item, idx) => (
                    <label
                      key={item.id ?? `${plan.id}-day-${idx}`}
                      className="flex items-start gap-3 p-3 rounded-lg bg-surface border border-outline-variant/60 cursor-pointer hover:bg-surface-container-low transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={item.completed}
                        onChange={async () => {
                          await dispatch(
                            toggleStudyPlanItem({
                              planId: plan.id,
                              itemIndex: idx,
                              scheduleItems: plan.scheduleItems,
                            }),
                          );
                          refreshPlanTelemetry();
                        }}
                        className="mt-0.5 rounded border-outline-variant text-primary focus:ring-primary"
                      />
                      <div className="flex-1 min-w-0">
                        <p
                          className={`text-sm font-medium ${
                            item.completed
                              ? 'line-through text-on-surface-variant'
                              : 'text-on-surface'
                          }`}
                        >
                          {item.timeSlot ? (
                            <span className="inline-block mr-1.5 px-1.5 py-0.5 rounded bg-primary-fixed text-on-primary-fixed-variant text-[11px] font-semibold">
                              {item.timeSlot}
                            </span>
                          ) : (
                            <span className="mr-1 font-semibold">Day {item.dayOffset}:</span>
                          )}
                          {item.title}
                          {item.rescheduledFromDay && (
                            <span className="ml-2 inline-block px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                              Moved from Day {item.rescheduledFromDay}
                            </span>
                          )}
                        </p>
                        {item.notes && (
                          <p className="text-xs text-on-surface-variant mt-0.5">{item.notes}</p>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs text-on-surface-variant shrink-0">
                        <Clock className="w-3.5 h-3.5" />
                        {item.durationMin}m
                      </span>
                    </label>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
