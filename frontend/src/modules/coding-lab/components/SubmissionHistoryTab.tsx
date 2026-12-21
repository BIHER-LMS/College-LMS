import React, { useState } from 'react';
import { EmptyState } from '../../student/components/EmptyState';
import { StatusBadge, type SharedStatusVariant } from '../../../shared/components/StatusBadge';
import { codingLabApi } from '../services/codingLabApi';
import {
  LANGUAGE_LABELS,
  type CodingSubmissionDetail,
  type CodingSubmissionListItem,
  type CodingVerdict,
} from '../types';

interface SubmissionHistoryTabProps {
  submissions: CodingSubmissionListItem[];
  loading: boolean;
  onRefresh: () => void;
}

function getVariant(status: CodingVerdict): SharedStatusVariant {
  if (status === 'ACCEPTED') return 'success';
  if (status === 'WRONG_ANSWER' || status === 'TIME_LIMIT_EXCEEDED' || status === 'MEMORY_LIMIT_EXCEEDED') {
    return 'warning';
  }
  if (status === 'COMPILATION_ERROR' || status === 'RUNTIME_ERROR') return 'error';
  return 'neutral';
}

export const SubmissionHistoryTab: React.FC<SubmissionHistoryTabProps> = ({
  submissions,
  loading,
  onRefresh,
}) => {
  const [selected, setSelected] = useState<CodingSubmissionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const handleInspect = async (id: string) => {
    setDetailLoading(true);
    try {
      const detail = await codingLabApi.getSubmission(id);
      setSelected(detail);
    } catch {
      setSelected(null);
    } finally {
      setDetailLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-2 animate-pulse p-2">
        {[0, 1, 2].map((idx) => (
          <div key={idx} className="h-12 bg-surface-container-low rounded border border-outline-variant" />
        ))}
      </div>
    );
  }

  if (submissions.length === 0) {
    return (
      <EmptyState
        icon="history"
        title="No submissions yet"
        description="Submit your code when ready to record your graded attempt, runtime telemetry, and score."
        actionText="Refresh"
        onAction={onRefresh}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
          Submission History ({submissions.length})
        </h4>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
        >
          <span className="material-symbols-outlined text-[15px]">refresh</span>
          Refresh
        </button>
      </div>

      <div className="overflow-x-auto border border-outline-variant rounded-lg">
        <table className="w-full text-xs text-left">
          <thead className="bg-surface-container-low text-on-surface-variant border-b border-outline-variant">
            <tr>
              <th className="px-3 py-2 font-semibold">Status</th>
              <th className="px-3 py-2 font-semibold">Language</th>
              <th className="px-3 py-2 font-semibold">Tests</th>
              <th className="px-3 py-2 font-semibold">Score</th>
              <th className="px-3 py-2 font-semibold">Runtime</th>
              <th className="px-3 py-2 font-semibold">Submitted</th>
              <th className="px-3 py-2 font-semibold text-right">Code</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant bg-surface-container-lowest">
            {submissions.map((s) => (
              <tr key={s.id} className="hover:bg-surface-container-low/50">
                <td className="px-3 py-2">
                  <StatusBadge label={s.status.replace(/_/g, ' ')} variant={getVariant(s.status)} />
                </td>
                <td className="px-3 py-2 font-medium text-on-surface">
                  {LANGUAGE_LABELS[s.language]}
                </td>
                <td className="px-3 py-2 text-on-surface-variant">
                  {s.passedTests}/{s.totalTests}
                </td>
                <td className="px-3 py-2 font-semibold text-on-surface">{s.score}</td>
                <td className="px-3 py-2 font-mono text-on-surface-variant">
                  {s.execTimeMs !== null ? `${s.execTimeMs} ms` : '—'}
                </td>
                <td className="px-3 py-2 text-on-surface-variant">
                  {new Date(s.createdAt).toLocaleString()}
                </td>
                <td className="px-3 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => handleInspect(s.id)}
                    className="text-primary font-medium hover:underline"
                  >
                    View
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {detailLoading && (
        <div className="text-xs text-on-surface-variant p-2">Loading submission snapshot...</div>
      )}

      {selected && !detailLoading && (
        <div className="p-3 rounded-lg border border-outline-variant bg-surface space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <StatusBadge label={selected.status.replace(/_/g, ' ')} variant={getVariant(selected.status)} />
              <span className="text-xs font-semibold text-on-surface">
                {LANGUAGE_LABELS[selected.language]} • {selected.passedTests}/{selected.totalTests} tests
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-xs text-on-surface-variant hover:text-on-surface"
            >
              Close
            </button>
          </div>
          <pre className="p-3 rounded bg-slate-900 text-slate-100 text-xs font-mono overflow-auto max-h-60 whitespace-pre-wrap">
            {selected.sourceCode}
          </pre>
          {selected.stderr && (
            <pre className="p-2.5 rounded bg-error-container/40 border border-error/30 text-on-error-container text-xs font-mono overflow-auto max-h-36 whitespace-pre-wrap">
              {selected.stderr}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};

export default SubmissionHistoryTab;
