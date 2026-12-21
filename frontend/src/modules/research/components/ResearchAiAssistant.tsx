import React, { useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  Lightbulb,
  Loader2,
  Presentation,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { MarkdownViewer } from '../../../components/MarkdownViewer';
import type { ResearchAiAssistResult, ResearchAiMode } from '../types/research.types';

interface ResearchAiAssistantProps {
  projectAbstract: string;
  citationCount: number;
  canSaveNote: boolean;
  onRunAssist: (payload: {
    mode: ResearchAiMode;
    documentText?: string;
    focusPrompt?: string;
    includeProjectCitations?: boolean;
  }) => Promise<ResearchAiAssistResult>;
  onSaveAsNote: (payload: { title: string; markdownBody: string; tags: string[] }) => Promise<void>;
}

const MODES: Array<{
  id: ResearchAiMode;
  label: string;
  description: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'summarize_text',
    label: 'Summarize Excerpt',
    description: 'Distill key objectives, methods, and limitations from pasted manuscript text.',
    icon: Sparkles,
  },
  {
    id: 'research_ideas',
    label: 'Brainstorm Directions',
    description: 'Generate exploratory methodology improvements & ablation hypotheses.',
    icon: Lightbulb,
  },
  {
    id: 'presentation_outline',
    label: 'Defense Slide Outline',
    description: 'Structure a 10-slide defense deck grounded in milestones & verified citations.',
    icon: Presentation,
  },
];

export const ResearchAiAssistant: React.FC<ResearchAiAssistantProps> = ({
  projectAbstract,
  citationCount,
  canSaveNote,
  onRunAssist,
  onSaveAsNote,
}) => {
  const [mode, setMode] = useState<ResearchAiMode>('summarize_text');
  const [documentText, setDocumentText] = useState<string>(projectAbstract);
  const [focusPrompt, setFocusPrompt] = useState<string>('');
  const [includeCitations, setIncludeCitations] = useState<boolean>(true);
  const [running, setRunning] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [result, setResult] = useState<ResearchAiAssistResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);

    if (mode === 'summarize_text' && documentText.trim().length < 50) {
      setError(
        'PDF contains scanned images or text is under 50 characters — paste a key excerpt or abstract to summarize.',
      );
      return;
    }

    setRunning(true);
    try {
      const res = await onRunAssist({
        mode,
        documentText: documentText.trim() || undefined,
        focusPrompt: focusPrompt.trim() || undefined,
        includeProjectCitations: includeCitations,
      });
      setResult(res);
    } catch (err: any) {
      setError(err?.message || 'AI assistant failed to process request');
    } finally {
      setRunning(false);
    }
  };

  const handleSaveNote = async () => {
    if (!result) return;
    setSavingNote(true);
    try {
      const label = MODES.find((m) => m.id === result.mode)?.label || 'AI Studio Output';
      await onSaveAsNote({
        title: `[AI Draft] ${label} — ${new Date().toLocaleDateString()}`,
        markdownBody: result.markdown,
        tags: ['ai-draft', result.mode],
      });
      setSavedNotice(true);
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Integrity Banner */}
      <div className="rounded-2xl border border-primary/25 bg-primary-fixed/40 px-5 py-3.5 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-primary shrink-0 mt-0.5" />
        <div className="text-body-sm text-on-surface">
          <span className="font-bold">Zero Citation Fabrication Policy:</span> The Research AI
          Studio summarizes only your provided excerpt and references exclusively the{' '}
          <span className="font-semibold">{citationCount} verified citation(s)</span> attached to
          this project. All outputs are tagged as exploratory AI-assisted drafts.
        </div>
      </div>

      {/* Mode Selector */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {MODES.map((m) => {
          const Icon = m.icon;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`text-left rounded-2xl border p-4 transition-all ${
                active
                  ? 'bg-primary text-on-primary border-primary shadow-sm'
                  : 'bg-surface-container-lowest border-outline-variant/50 text-on-surface hover:border-primary/40'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold text-sm">
                <Icon className="w-4 h-4" />
                {m.label}
              </div>
              <p
                className={`text-xs mt-1.5 ${
                  active ? 'text-on-primary/85' : 'text-on-surface-variant'
                }`}
              >
                {m.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* Prompt Form */}
      <form
        onSubmit={handleRun}
        className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-5 space-y-4"
      >
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-label-sm font-semibold text-on-surface">
              {mode === 'summarize_text'
                ? 'Document Excerpt / Abstract to Summarize (min 50 chars)'
                : 'Project Abstract / Context Excerpt'}
            </label>
            <button
              type="button"
              onClick={() => setDocumentText(projectAbstract)}
              className="text-xs text-primary font-semibold hover:underline"
            >
              Reset to Project Abstract
            </button>
          </div>
          <textarea
            rows={5}
            value={documentText}
            onChange={(e) => setDocumentText(e.target.value)}
            placeholder="Paste paper excerpt, abstract, or methodology section here..."
            className="w-full rounded-xl border border-outline-variant bg-white p-3 text-body-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <input
            type="text"
            value={focusPrompt}
            onChange={(e) => setFocusPrompt(e.target.value)}
            placeholder="Optional focus (e.g. emphasize hardware latency constraints)..."
            className="rounded-xl border border-outline-variant bg-white px-3.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
          />

          <label className="flex items-center gap-2 text-xs font-medium text-on-surface cursor-pointer">
            <input
              type="checkbox"
              checked={includeCitations}
              onChange={(e) => setIncludeCitations(e.target.checked)}
              className="h-4 w-4 rounded border-outline-variant text-primary"
            />
            Ground output in project&apos;s {citationCount} verified Crossref/OpenAlex citation(s)
          </label>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-error/30 bg-error-container px-4 py-3 text-xs text-on-error-container">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={running}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-on-primary text-label-md font-semibold hover:bg-primary-container disabled:opacity-60"
          >
            {running ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Generating Draft...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Run Research Assistant
              </>
            )}
          </button>
        </div>
      </form>

      {/* AI Output */}
      {result && (
        <div className="bg-surface-container-lowest border border-outline-variant/50 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-outline-variant/30">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
                AI-Assisted Draft
              </span>
              <span className="text-xs text-on-surface-variant">
                Model: <span className="font-mono">{result.model}</span> · Grounded in{' '}
                {result.verifiedCitationCount} verified citation(s)
              </span>
            </div>

            {canSaveNote && (
              <button
                type="button"
                disabled={savingNote || savedNotice}
                onClick={handleSaveNote}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-primary text-primary text-xs font-semibold hover:bg-primary-fixed/40 disabled:opacity-60"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                {savedNotice ? 'Saved to Research Notes' : savingNote ? 'Saving...' : 'Save as Note'}
              </button>
            )}
          </div>

          <p className="text-xs text-on-surface-variant italic">{result.disclaimer}</p>
          <MarkdownViewer content={result.markdown} />
        </div>
      )}
    </div>
  );
};
