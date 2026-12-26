import React, { useEffect, useMemo, useRef, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { python } from '@codemirror/lang-python';
import { cpp } from '@codemirror/lang-cpp';
import { java } from '@codemirror/lang-java';
import { oneDark } from '@codemirror/theme-one-dark';
import type { Extension } from '@codemirror/state';
import {
  DEFAULT_STARTER_CODE,
  LANGUAGE_LABELS,
  getDraftStorageKey,
  type CodingLanguage,
} from '../types';

interface CodeMirrorPaneProps {
  uid: string;
  assignmentId: string;
  allowedLanguages: CodingLanguage[];
  language: CodingLanguage;
  starterCodeMap: Partial<Record<CodingLanguage, string>>;
  value: string;
  onChange: (nextCode: string) => void;
  onLanguageChange: (nextLang: CodingLanguage) => void;
  onRunShortcut?: () => void;
}

export const CodeMirrorPane: React.FC<CodeMirrorPaneProps> = ({
  uid,
  assignmentId,
  allowedLanguages,
  language,
  starterCodeMap,
  value,
  onChange,
  onLanguageChange,
  onRunShortcut,
}) => {
  const [darkTheme, setDarkTheme] = useState(true);
  const [savedLabel, setSavedLabel] = useState<'saved' | 'saving' | 'idle'>('idle');
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const extensions = useMemo<Extension[]>(() => {
    switch (language) {
      case 'python':
        return [python()];
      case 'c':
      case 'cpp':
        return [cpp()];
      case 'java':
        return [java()];
      default:
        return [python()];
    }
  }, [language]);

  // Persist unsaved buffer to localStorage every 500ms (survives refresh / sandbox outage)
  useEffect(() => {
    if (!assignmentId) return;
    setSavedLabel('saving');
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    debounceRef.current = setTimeout(() => {
      try {
        const key = getDraftStorageKey(uid, assignmentId, language);
        localStorage.setItem(key, value);
        setSavedLabel('saved');
      } catch {
        setSavedLabel('idle');
      }
    }, 500);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [uid, assignmentId, language, value]);

  const handleReset = () => {
    const starter = starterCodeMap[language] ?? DEFAULT_STARTER_CODE[language];
    onChange(starter);
    try {
      localStorage.setItem(getDraftStorageKey(uid, assignmentId, language), starter);
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && onRunShortcut) {
      event.preventDefault();
      onRunShortcut();
    }
  };

  return (
    <div
      className="flex flex-col h-full bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden"
      onKeyDown={handleKeyDown}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-surface-container-low border-b border-outline-variant">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px] text-primary">code</span>
          <label htmlFor="coding-lang-select" className="sr-only">
            Programming language
          </label>
          <select
            id="coding-lang-select"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value as CodingLanguage)}
            className="text-xs font-semibold bg-surface-container-lowest text-on-surface border border-outline-variant rounded px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            {allowedLanguages.map((lang) => (
              <option key={lang} value={lang}>
                {LANGUAGE_LABELS[lang]}
              </option>
            ))}
          </select>

          {language === 'java' && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-amber-50 text-amber-800 border border-amber-200">
              <span className="material-symbols-outlined text-[13px]">info</span>
              Use <code className="font-mono font-semibold">public class Main</code>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-on-surface-variant hidden sm:inline">
            {savedLabel === 'saving' ? 'Saving draft...' : savedLabel === 'saved' ? 'Draft saved' : ''}
          </span>
          <button
            type="button"
            onClick={() => setDarkTheme((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs text-on-surface-variant hover:text-on-surface border border-outline-variant rounded bg-surface-container-lowest transition-colors"
            title="Toggle editor theme"
          >
            <span className="material-symbols-outlined text-[15px]">
              {darkTheme ? 'light_mode' : 'dark_mode'}
            </span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs text-on-surface-variant hover:text-on-surface border border-outline-variant rounded bg-surface-container-lowest transition-colors"
            title="Copy code"
          >
            <span className="material-symbols-outlined text-[15px]">content_copy</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs text-on-surface-variant hover:text-error border border-outline-variant rounded bg-surface-container-lowest transition-colors"
            title="Reset to starter code"
          >
            <span className="material-symbols-outlined text-[15px]">restart_alt</span>
            <span className="hidden md:inline">Reset</span>
          </button>
        </div>
      </div>

      {/* CodeMirror 6 Editor Canvas */}
      <div className="flex-1 min-h-[280px] overflow-auto">
        <CodeMirror
          value={value}
          height="100%"
          minHeight="280px"
          theme={darkTheme ? oneDark : 'light'}
          extensions={extensions}
          onChange={(nextVal) => onChange(nextVal)}
          basicSetup={{
            lineNumbers: true,
            highlightActiveLineGutter: true,
            foldGutter: true,
            autocompletion: true,
            bracketMatching: true,
            closeBrackets: true,
            indentOnInput: true,
            tabSize: language === 'python' ? 4 : 2,
          }}
        />
      </div>

      <div className="px-3 py-1.5 bg-surface-container-low border-t border-outline-variant flex items-center justify-between text-[11px] text-on-surface-variant">
        <span>Press Ctrl+Enter to run custom/sample tests</span>
        <span>{new TextEncoder().encode(value).length.toLocaleString()} / 65,536 bytes</span>
      </div>
    </div>
  );
};

export default CodeMirrorPane;
