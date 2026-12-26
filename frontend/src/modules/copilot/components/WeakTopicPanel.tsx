import React from 'react';
import { Activity, CalendarPlus, HelpCircle, RefreshCw, ShieldAlert } from 'lucide-react';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import type { WeakTopicItem, WeakTopicsSummary } from '../types/copilot.types';

interface WeakTopicPanelProps {
  data: WeakTopicsSummary | null;
  loading: boolean;
  generatingPlan: boolean;
  onRefresh: () => void;
  onBuildDailyPlan: () => void;
  onBuildWeeklyPlan: () => void;
  onStartQuiz: (topic: WeakTopicItem) => void;
}

function getRiskVariant(risk: WeakTopicItem['riskLevel']): 'error' | 'warning' | 'success' {
  if (risk === 'HIGH') return 'error';
  if (risk === 'MEDIUM') return 'warning';
  return 'success';
}

export const WeakTopicPanel: React.FC<WeakTopicPanelProps> = ({
  data,
  loading,
  generatingPlan,
  onRefresh,
  onBuildDailyPlan,
  onBuildWeeklyPlan,
  onStartQuiz,
}) => {
  return (
    <section className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-primary" />
          <h3 className="font-headline-sm text-sm font-semibold text-on-surface">
            Weak-Topic Diagnostics
          </h3>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors disabled:opacity-50"
          title="Refresh telemetry"
          aria-label="Refresh weak topic diagnostics"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Deterministic Telemetry Summary */}
      {data && (
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/50">
            <span className="text-on-surface-variant block">Attendance</span>
            <span className="font-semibold text-on-surface text-sm">
              {data.attendancePct !== null && data.attendancePct !== undefined
                ? `${data.attendancePct}%`
                : 'N/A'}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/50">
            <span className="text-on-surface-variant block">Evaluated Units</span>
            <span className="font-semibold text-on-surface text-sm">
              {data.evaluatedContents}
            </span>
          </div>
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-2 animate-pulse">
          <div className="h-14 rounded-lg bg-surface-container-low" />
          <div className="h-14 rounded-lg bg-surface-container-low" />
        </div>
      ) : !data || !data.hasTelemetry || data.topics.length === 0 ? (
        <div className="p-3 rounded-lg bg-surface-container-low border border-outline-variant/50 text-xs text-on-surface-variant leading-relaxed">
          <p className="font-medium text-on-surface mb-0.5">No quizzes or video progress yet</p>
          <p>
            {data?.message ||
              'Complete learning modules or assignments to unlock deterministic weak-topic diagnostics.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5 max-h-64 overflow-y-auto pr-0.5">
          {data.topics.map((topic) => (
            <div
              key={topic.topicId}
              className="p-3 rounded-lg bg-surface border border-outline-variant/60 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-on-surface truncate" title={topic.title}>
                    {topic.title}
                  </p>
                  {topic.subjectName && (
                    <p className="text-[11px] text-on-surface-variant truncate">
                      {topic.subjectName}
                    </p>
                  )}
                </div>
                <StatusBadge label={topic.riskLevel} variant={getRiskVariant(topic.riskLevel)} />
              </div>

              {/* Mastery Progress Bar */}
              <div>
                <div className="flex justify-between text-[11px] text-on-surface-variant mb-1">
                  <span>Mastery</span>
                  <span className="font-semibold text-on-surface">{topic.masteryScore}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-surface-container-high overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      topic.riskLevel === 'HIGH'
                        ? 'bg-error'
                        : topic.riskLevel === 'MEDIUM'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.max(4, Math.min(100, topic.masteryScore))}%` }}
                  />
                </div>
              </div>

              <p className="text-[11px] text-on-surface-variant leading-snug flex items-start gap-1">
                <ShieldAlert className="w-3 h-3 shrink-0 mt-0.5 text-on-surface-variant" />
                <span>{topic.reason}</span>
              </p>

              <button
                type="button"
                onClick={() => onStartQuiz(topic)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-surface-container-low hover:bg-surface-container text-primary border border-outline-variant/60 transition-colors"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                Practice 5 MCQs
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onBuildDailyPlan}
          disabled={generatingPlan}
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-surface-container-low text-primary border border-primary/30 text-xs font-semibold hover:bg-primary-fixed/50 transition-colors disabled:opacity-60"
        >
          <CalendarPlus className="w-3.5 h-3.5" />
          <span>{generatingPlan ? 'Building...' : "Today's Plan"}</span>
        </button>
        <button
          type="button"
          onClick={onBuildWeeklyPlan}
          disabled={generatingPlan}
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-on-primary-fixed-variant transition-colors disabled:opacity-60"
        >
          <CalendarPlus className="w-3.5 h-3.5" />
          <span>{generatingPlan ? 'Building...' : '7-Day Weekly'}</span>
        </button>
      </div>
    </section>
  );
};
