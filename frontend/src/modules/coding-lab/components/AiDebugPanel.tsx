import React from 'react';
import { MarkdownViewer } from '../../../components/MarkdownViewer';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import type { CodingAiDebugResponse } from '../types';

interface AiDebugPanelProps {
  loading: boolean;
  response: CodingAiDebugResponse | null;
  error: string | null;
  onRequestHint: (mode: 'hint' | 'explain') => void;
}

export const AiDebugPanel: React.FC<AiDebugPanelProps> = ({
  loading,
  response,
  error,
  onRequestHint,
}) => {
  return (
    <div className="flex flex-col gap-3 p-4 bg-surface-container-lowest border border-outline-variant rounded-lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px] text-primary">psychology</span>
          <div>
            <h3 className="text-sm font-semibold text-on-surface">Socratic AI Debug Coach</h3>
            <p className="text-[11px] text-on-surface-variant">
              Guides your reasoning without spoiling full solutions or hidden tests.
            </p>
          </div>
        </div>
        {response && (
          <div className="flex items-center gap-1.5">
            <StatusBadge
              label={response.provider === 'groq' ? 'AI Coach' : 'Self-Check Guide'}
              variant={response.provider === 'groq' ? 'info' : 'neutral'}
            />
            {response.cached && <StatusBadge label="Cached" variant="neutral" />}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={loading}
          onClick={() => onRequestHint('hint')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-primary text-on-primary hover:bg-primary-container disabled:opacity-50 transition-colors"
        >
          <span className="material-symbols-outlined text-[15px]">lightbulb</span>
          <span>{loading ? 'Analyzing...' : 'Get Debug Hint'}</span>
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => onRequestHint('explain')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-outline-variant bg-surface-container-low text-on-surface hover:bg-surface-container disabled:opacity-50 transition-colors"
        >
          <span className="material-symbols-outlined text-[15px]">menu_book</span>
          <span>Explain My Code</span>
        </button>
      </div>

      {error && (
        <div className="p-2.5 rounded bg-error-container/50 border border-error/30 text-xs text-on-error-container">
          {error}
        </div>
      )}

      {loading && (
        <div className="animate-pulse space-y-2 py-2">
          <div className="h-3 bg-surface-container rounded w-3/4" />
          <div className="h-3 bg-surface-container rounded w-full" />
          <div className="h-3 bg-surface-container rounded w-5/6" />
        </div>
      )}

      {!loading && response && (
        <div className="p-3 rounded-lg bg-surface border border-outline-variant text-sm overflow-auto max-h-80">
          <MarkdownViewer content={response.hint} />
          {response.guardrailApplied && (
            <p className="mt-2 pt-2 border-t border-outline-variant text-[11px] text-on-surface-variant flex items-center gap-1">
              <span className="material-symbols-outlined text-[14px] text-primary">shield</span>
              <span>Socratic guardrail withheld full solution code to support learning.</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default AiDebugPanel;
