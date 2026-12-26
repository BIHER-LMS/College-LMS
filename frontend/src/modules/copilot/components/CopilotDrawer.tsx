import React, { useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { Maximize2, Send, Sparkles, Square, X } from 'lucide-react';
import type { AppDispatch } from '../../../store';
import { useCopilotState, useCopilotStream } from '../hooks/useCopilotStream';
import { setDrawerOpen, setLanguage } from '../store/copilotSlice';
import { CopilotMessageItem } from './CopilotMessageItem';
import { LanguageToggle } from './LanguageToggle';

const DRAWER_QUICK_PROMPTS = [
  'Summarize my weak topics & attendance',
  'Build a 7-day revision plan',
  'Deadlock Banker algorithm Tanglish-la explain pannu',
];

export const CopilotDrawer: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const {
    drawerOpen,
    activeConversationId,
    messagesByConversation,
    language,
    isStreaming,
  } = useCopilotState();
  const { sendMessage, stopStream } = useCopilotStream();
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const messages = activeConversationId
    ? messagesByConversation[activeConversationId] || []
    : [];

  useEffect(() => {
    if (drawerOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [drawerOpen, messages.length, isStreaming]);

  if (!drawerOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || isStreaming) return;
    const text = draft;
    setDraft('');
    void sendMessage(text);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-on-background/35 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="AI Academic Copilot Quick Drawer"
    >
      <div className="w-full max-w-lg bg-surface h-full shadow-2xl border-l border-outline-variant flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 bg-surface-container-lowest border-b border-outline-variant/70 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary-fixed text-primary flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-headline-sm text-sm font-semibold text-on-surface">
                AI Academic Copilot
              </h2>
              <p className="text-[11px] text-on-surface-variant">
                Verified LMS Context · Multilingual
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                dispatch(setDrawerOpen(false));
                navigate('/student/copilot');
              }}
              className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors"
              title="Open full workspace"
              aria-label="Open full Copilot workspace"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => dispatch(setDrawerOpen(false))}
              className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors"
              aria-label="Close Copilot drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Language Strip */}
        <div className="px-4 py-2 bg-surface-container-low/70 border-b border-outline-variant/50 flex items-center justify-between">
          <span className="text-xs font-medium text-on-surface-variant">Response Language</span>
          <LanguageToggle
            value={language}
            onChange={(lang) => dispatch(setLanguage(lang))}
            disabled={isStreaming}
            compact
          />
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4" aria-live="polite">
          {messages.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm font-medium text-on-surface">
                Ask anything about your courses, attendance, or study plan.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {DRAWER_QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="px-3 py-1.5 rounded-full text-xs bg-surface-container-lowest border border-outline-variant text-on-surface hover:border-primary hover:text-primary transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <CopilotMessageItem
                key={msg.id}
                message={msg}
                onRetry={(payload) => void sendMessage(payload.message, payload)}
              />
            ))
          )}
          <div ref={endRef} />
        </div>

        {/* Input */}
        <form
          onSubmit={handleSubmit}
          className="p-3 bg-surface-container-lowest border-t border-outline-variant/70 flex items-center gap-2"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ask in English, தமிழ், or Tanglish..."
            className="flex-1 px-3.5 py-2 rounded-lg bg-surface border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary"
          />
          {isStreaming ? (
            <button
              type="button"
              onClick={stopStream}
              className="px-3 py-2 rounded-lg bg-error text-on-error text-xs font-semibold inline-flex items-center gap-1"
            >
              <Square className="w-3.5 h-3.5" />
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draft.trim()}
              className="px-3.5 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              Send
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
