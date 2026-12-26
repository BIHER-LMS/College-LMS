import React from 'react';
import { ArrowUpDown, RefreshCw } from 'lucide-react';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import type {
  ManualSubjectPriority,
  SubjectPrioritizationSummary,
  SubjectPriorityTier,
} from '../types/copilot.types';

interface SubjectPriorityPanelProps {
  data: SubjectPrioritizationSummary | null;
  loading: boolean;
  savingOverride?: boolean;
  onRefresh: () => void;
  onChangeOverride: (classSubjectId: string, level: ManualSubjectPriority | 'AUTO') => void;
}

function getTierVariant(tier: SubjectPriorityTier): 'error' | 'warning' | 'info' | 'neutral' {
  if (tier === 'CRITICAL') return 'error';
  if (tier === 'HIGH') return 'warning';
  if (tier === 'MEDIUM') return 'info';
  return 'neutral';
}

export const SubjectPriorityPanel: React.FC<SubjectPriorityPanelProps> = ({
  data,
  loading,
  savingOverride = false,
  onRefresh,
  onChangeOverride,
}) => {
  return (
    <section className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ArrowUpDown className="w-4 h-4 text-primary" />
          <h3 className="font-headline-sm text-sm font-semibold text-on-surface">
            Subject Prioritization
          </h3>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors disabled:opacity-50"
          title="Refresh subject priorities"
          aria-label="Refresh subject priorities"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {loading && !data ? (
        <div className="space-y-2 animate-pulse">
          <div className="h-14 rounded-lg bg-surface-container-low" />
          <div className="h-14 rounded-lg bg-surface-container-low" />
        </div>
      ) : !data || !data.hasTelemetry || data.subjects.length === 0 ? (
        <p className="text-xs text-on-surface-variant p-3 rounded-lg bg-surface-container-low border border-outline-variant/50">
          Enroll in class subjects or start learning modules to see deterministic subject priority rankings.
        </p>
      ) : (
        <div className="space-y-2.5 max-h-72 overflow-y-auto pr-0.5">
          {data.subjects.map((sub, idx) => (
            <div
              key={sub.classSubjectId}
              className="p-3 rounded-lg bg-surface border border-outline-variant/60 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-on-surface truncate">
                    #{idx + 1} · {sub.subjectName}
                  </p>
                  <p className="text-[11px] text-on-surface-variant truncate">
                    {sub.reasons.join(' · ')}
                  </p>
                </div>
                <StatusBadge label={sub.priorityTier} variant={getTierVariant(sub.priorityTier)} />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex-1">
                  <div className="h-1.5 w-full rounded-full bg-surface-container-high overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        sub.priorityTier === 'CRITICAL'
                          ? 'bg-error'
                          : sub.priorityTier === 'HIGH'
                          ? 'bg-amber-500'
                          : 'bg-primary'
                      }`}
                      style={{ width: `${sub.priorityScore}%` }}
                    />
                  </div>
                </div>
                <select
                  aria-label={`Priority override for ${sub.subjectName}`}
                  disabled={savingOverride}
                  value={sub.manualOverride ?? 'AUTO'}
                  onChange={(e) =>
                    onChangeOverride(
                      sub.classSubjectId,
                      e.target.value as ManualSubjectPriority | 'AUTO',
                    )
                  }
                  className="px-2 py-1 rounded-md bg-surface-container-lowest border border-outline-variant text-[11px] font-medium text-on-surface focus:outline-none focus:border-primary"
                >
                  <option value="AUTO">Auto ({sub.priorityScore})</option>
                  <option value="HIGH">Pin High</option>
                  <option value="MEDIUM">Set Medium</option>
                  <option value="LOW">Set Low</option>
                </select>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
