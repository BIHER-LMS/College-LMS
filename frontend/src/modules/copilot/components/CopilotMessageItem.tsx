import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Check,
  Copy,
  Database,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { MarkdownViewer } from '../../../components/MarkdownViewer';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import type { CopilotMessage } from '../types/copilot.types';

interface CopilotMessageItemProps {
  message: CopilotMessage;
  onRetry?: (payload: NonNullable<CopilotMessage['retryPayload']>) => void;
}

export const CopilotMessageItem: React.FC<CopilotMessageItemProps> = ({
  message,
  onRetry,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!message.content) return;
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="flex items-start gap-2.5 max-w-[85%] sm:max-w-2xl">
          <div className="rounded-xl rounded-tr-xs bg-primary text-on-primary px-4 py-2.5 shadow-xs">
            <p className="text-body-md whitespace-pre-wrap leading-relaxed">{message.content}</p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-surface-container-high border border-outline-variant/60 flex items-center justify-center shrink-0 text-on-surface">
            <User className="w-4 h-4" />
          </div>
        </div>
      </div>
    );
  }

  const flags = message.verifiedDataFlags;
  const isFallback = flags?.provider === 'fallback' || flags?.isFallback;
  const hasVerifiedData =
    flags?.hasVerifiedLmsData ||
    (flags?.verifiedSources && flags.verifiedSources.length > 0) ||
    (message.citations && message.citations.length > 0);

  return (
    <div className="flex justify-start">
      <div className="flex items-start gap-2.5 max-w-[92%] sm:max-w-3xl w-full">
        <div className="w-8 h-8 rounded-lg bg-primary-fixed border border-primary/20 flex items-center justify-center shrink-0 text-primary">
          <Bot className="w-4 h-4" />
        </div>

        <div className="flex-1 min-w-0 rounded-xl rounded-tl-xs bg-surface-container-lowest border border-outline-variant/70 px-4 py-3 shadow-2xs">
          {/* Distinction Badges: Verified LMS Record vs AI Study Suggestion */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {hasVerifiedData && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Verified LMS Record
                </span>
              )}
              {isFallback ? (
                <StatusBadge label="Deterministic Fallback" variant="warning" />
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary-fixed text-on-primary-fixed-variant border border-primary/20">
                  <Sparkles className="w-3 h-3" />
                  AI Study Suggestion
                </span>
              )}
              {flags?.isNonPersisted && (
                <StatusBadge label="Not saved" variant="warning" />
              )}
            </div>

            {message.content && !message.isStreaming && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 text-xs text-on-surface-variant hover:text-on-surface px-2 py-0.5 rounded hover:bg-surface-container-low transition-colors"
                title="Copy response"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            )}
          </div>

          {/* Verified Telemetry Snapshot Strip */}
          {(flags?.attendancePct !== undefined && flags.attendancePct !== null) ||
          (flags?.upcomingDeadlinesCount !== undefined && flags.upcomingDeadlinesCount !== null) ? (
            <div className="mb-3 flex flex-wrap items-center gap-3 px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/50 text-xs text-on-surface">
              <span className="inline-flex items-center gap-1 font-semibold text-primary">
                <Database className="w-3.5 h-3.5" />
                Live LMS Telemetry:
              </span>
              {flags?.attendancePct !== undefined && flags.attendancePct !== null && (
                <span>
                  Attendance: <strong>{flags.attendancePct}%</strong>
                </span>
              )}
              {flags?.upcomingDeadlinesCount !== undefined && flags.upcomingDeadlinesCount !== null && (
                <span>
                  Upcoming Deadlines: <strong>{flags.upcomingDeadlinesCount}</strong>
                </span>
              )}
            </div>
          ) : null}

          {/* Main Content / Streaming Indicator */}
          {message.isStreaming && !message.content ? (
            <div className="flex items-center gap-2 py-2 text-sm text-on-surface-variant">
              <span className="inline-flex gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" />
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce [animation-delay:120ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce [animation-delay:240ms]" />
              </span>
              <span>Checking your LMS records and composing response...</span>
            </div>
          ) : (
            <div className="prose-sm max-w-none text-on-surface">
              <MarkdownViewer content={message.content} />
            </div>
          )}

          {/* Citations */}
          {message.citations && message.citations.length > 0 && (
            <div className="mt-3 pt-2.5 border-t border-outline-variant/50">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                Verified Sources
              </p>
              <div className="flex flex-wrap gap-1.5">
                {message.citations.map((c, idx) => (
                  <span
                    key={c.id ?? `${c.title}-${idx}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-container-low border border-outline-variant/60 text-xs text-on-surface"
                  >
                    <BookOpen className="w-3 h-3 text-primary" />
                    <span className="font-medium">{c.title}</span>
                    {c.subjectName && (
                      <span className="text-on-surface-variant">· {c.subjectName}</span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Error & Retry */}
          {message.error && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-error-container/60 border border-error/30 text-xs text-on-error-container">
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {message.error}
              </span>
              {message.retryPayload && onRetry && (
                <button
                  type="button"
                  onClick={() => onRetry(message.retryPayload!)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container-lowest border border-error/40 text-error font-semibold hover:bg-error hover:text-on-error transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  Retry
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
