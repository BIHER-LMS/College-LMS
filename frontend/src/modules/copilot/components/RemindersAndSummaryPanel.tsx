import React from 'react';
import { Bell, CalendarClock, CheckCircle2, Clock, Sparkles, TrendingUp } from 'lucide-react';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import type {
  CompletionStats,
  CopilotDeadlinesSummary,
  StudyReminder,
  WeeklyStudySummary,
} from '../types/copilot.types';

interface RemindersAndSummaryPanelProps {
  completionStats: CompletionStats | null;
  deadlines: CopilotDeadlinesSummary | null;
  reminders: StudyReminder[];
  weeklySummary: WeeklyStudySummary | null;
}

function getSeverityVariant(severity: StudyReminder['severity']): 'error' | 'warning' | 'info' {
  if (severity === 'URGENT') return 'error';
  if (severity === 'WARNING') return 'warning';
  return 'info';
}

export const RemindersAndSummaryPanel: React.FC<RemindersAndSummaryPanelProps> = ({
  completionStats,
  deadlines,
  reminders,
  weeklySummary,
}) => {
  return (
    <div className="space-y-4">
      {/* Study Task Completion Tracking Strip */}
      {completionStats && (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-3.5">
            <div className="flex items-center justify-between text-xs text-on-surface-variant mb-1">
              <span>Tasks Completed</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-lg font-bold text-on-surface">
              {completionStats.completedTasks}
              <span className="text-xs font-medium text-on-surface-variant">
                /{completionStats.totalTasks}
              </span>
            </p>
          </div>

          <div className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-3.5">
            <div className="flex items-center justify-between text-xs text-on-surface-variant mb-1">
              <span>Completion Rate</span>
              <TrendingUp className="w-4 h-4 text-primary" />
            </div>
            <p className="text-lg font-bold text-on-surface">
              {completionStats.completionRatePct}%
            </p>
          </div>

          <div className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-3.5">
            <div className="flex items-center justify-between text-xs text-on-surface-variant mb-1">
              <span>Focused Minutes</span>
              <Clock className="w-4 h-4 text-primary" />
            </div>
            <p className="text-lg font-bold text-on-surface">
              {completionStats.minutesCompleted}
              <span className="text-xs font-medium text-on-surface-variant">
                /{completionStats.minutesPlanned}m
              </span>
            </p>
          </div>

          <div className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-3.5">
            <div className="flex items-center justify-between text-xs text-on-surface-variant mb-1">
              <span>Today&apos;s Progress</span>
              <CalendarClock className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-lg font-bold text-on-surface">
              {completionStats.todayTasksCompleted}
              <span className="text-xs font-medium text-on-surface-variant">
                /{completionStats.todayTasksTotal}
              </span>
            </p>
          </div>
        </section>
      )}

      {/* Weekly Summary Banner */}
      {weeklySummary && (
        <section className="bg-primary-fixed/40 border border-primary/25 rounded-xl p-4 flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 max-w-3xl">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-semibold text-on-surface">
                Weekly Study Summary ({weeklySummary.weekRangeLabel})
              </h3>
            </div>
            <p className="text-xs text-on-surface leading-relaxed">{weeklySummary.message}</p>
            {weeklySummary.topFocusSubjects.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {weeklySummary.topFocusSubjects.map((s) => (
                  <StatusBadge key={s} label={`Focus: ${s}`} variant="info" />
                ))}
              </div>
            )}
          </div>
          {weeklySummary.daysToSemesterEnd !== null && weeklySummary.daysToSemesterEnd >= 0 && (
            <div className="px-3 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant/60 text-center">
              <p className="text-[10px] uppercase tracking-wider font-semibold text-on-surface-variant">
                Exam / Sem End
              </p>
              <p className="text-base font-bold text-primary">
                {weeklySummary.daysToSemesterEnd}d left
              </p>
            </div>
          )}
        </section>
      )}

      {/* Reminders & Upcoming Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-primary" />
            <h3 className="font-headline-sm text-sm font-semibold text-on-surface">
              Study Reminders
            </h3>
          </div>
          {reminders.length === 0 ? (
            <p className="text-xs text-on-surface-variant">
              You&apos;re all caught up! No urgent reminders right now.
            </p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
              {reminders.map((rem) => (
                <div
                  key={rem.id}
                  className="p-2.5 rounded-lg bg-surface border border-outline-variant/50 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-on-surface">{rem.title}</p>
                    <p className="text-[11px] text-on-surface-variant">{rem.detail}</p>
                  </div>
                  <StatusBadge label={rem.severity} variant={getSeverityVariant(rem.severity)} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-primary" />
              <h3 className="font-headline-sm text-sm font-semibold text-on-surface">
                Exams &amp; Assignment Deadlines
              </h3>
            </div>
            {deadlines && (
              <span className="text-[11px] font-medium text-on-surface-variant">
                {deadlines.submittedAssignmentsCount} submitted
              </span>
            )}
          </div>

          {!deadlines ||
          (deadlines.upcomingAssignments.length === 0 &&
            deadlines.overdueAssignments.length === 0) ? (
            <p className="text-xs text-on-surface-variant">
              No pending assignments found for your enrolled class.
            </p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
              {[...deadlines.overdueAssignments, ...deadlines.upcomingAssignments]
                .slice(0, 6)
                .map((d) => (
                  <div
                    key={d.id}
                    className="p-2.5 rounded-lg bg-surface border border-outline-variant/50 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-on-surface truncate">{d.title}</p>
                      <p className="text-[11px] text-on-surface-variant truncate">
                        {d.subjectName ? `${d.subjectName} · ` : ''}
                        Due {d.dueDate}
                      </p>
                    </div>
                    <StatusBadge
                      label={
                        d.isOverdue
                          ? 'OVERDUE'
                          : d.daysLeft === 0
                          ? 'TODAY'
                          : `${d.daysLeft}d left`
                      }
                      variant={
                        d.isOverdue ? 'error' : d.daysLeft <= 3 ? 'warning' : 'neutral'
                      }
                    />
                  </div>
                ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
