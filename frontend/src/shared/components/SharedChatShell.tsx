import React, { useState } from 'react';
import { MarkdownViewer } from '../../components/MarkdownViewer';
import { StatusBadge } from './StatusBadge';

export interface SharedChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  verifiedDataBadge?: string;
  isAiGenerated?: boolean;
  toolsExecuted?: Array<{ toolName: string; status: string }>;
  timestamp?: string;
}

interface SharedChatShellProps {
  title: string;
  subtitle?: string;
  messages: SharedChatMessage[];
  isStreaming?: boolean;
  quickPrompts?: string[];
  placeholder?: string;
  onSendMessage: (text: string) => void;
  headerActions?: React.ReactNode;
}

export const SharedChatShell: React.FC<SharedChatShellProps> = ({
  title,
  subtitle,
  messages,
  isStreaming = false,
  quickPrompts = [],
  placeholder = 'Ask a question...',
  onSendMessage,
  headerActions,
}) => {
  const [draft, setDraft] = useState('');

  const submit = () => {
    const clean = draft.trim();
    if (!clean || isStreaming) return;
    setDraft('');
    onSendMessage(clean);
  };

  return (
    <div className="flex flex-col h-full bg-surface-container-lowest border border-outline-variant/60 rounded-xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-outline-variant/50 bg-surface-container-low flex items-center justify-between gap-3">
        <div>
          <h2 className="font-headline-sm text-on-surface">{title}</h2>
          {subtitle && <p className="text-body-sm text-on-surface-variant">{subtitle}</p>}
        </div>
        {headerActions}
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4" aria-live="polite">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-3xl rounded-xl px-4 py-3 ${
                msg.role === 'user'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container-low text-on-surface border border-outline-variant/40'
              }`}
            >
              {msg.role === 'assistant' && (
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  {msg.verifiedDataBadge && (
                    <StatusBadge label={msg.verifiedDataBadge} variant="success" />
                  )}
                  {msg.isAiGenerated !== false && (
                    <StatusBadge label="AI Synthesis" variant="info" />
                  )}
                  {msg.toolsExecuted?.map((t, idx) => (
                    <StatusBadge
                      key={`${t.toolName}-${idx}`}
                      label={t.toolName}
                      variant={t.status === 'success' ? 'neutral' : 'warning'}
                    />
                  ))}
                </div>
              )}

              {msg.role === 'user' ? (
                <p className="text-body-md whitespace-pre-wrap">{msg.content}</p>
              ) : (
                <MarkdownViewer content={msg.content} isLoading={isStreaming && !msg.content} />
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="p-4 border-t border-outline-variant/50 bg-surface">
        {quickPrompts.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-3">
            {quickPrompts.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={isStreaming}
                onClick={() => onSendMessage(chip)}
                className="text-xs px-3 py-1.5 rounded-full bg-surface-container text-on-surface hover:bg-primary-fixed transition-colors disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder={placeholder}
            rows={2}
            className="flex-1 resize-none rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-primary"
          />
          <button
            type="button"
            disabled={isStreaming || !draft.trim()}
            onClick={submit}
            className="px-4 py-2.5 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container disabled:opacity-50 transition-colors"
          >
            {isStreaming ? 'Generating...' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  );
};
