import React from 'react';
import type { CopilotLanguage } from '../types/copilot.types';

interface LanguageOption {
  value: CopilotLanguage;
  label: string;
  shortHint: string;
}

const LANGUAGE_OPTIONS: LanguageOption[] = [
  { value: 'en', label: 'English', shortHint: 'Standard Academic' },
  { value: 'ta', label: 'தமிழ்', shortHint: 'Tamil Script' },
  { value: 'ta-Latn', label: 'Tanglish', shortHint: 'Mixed Tamil + EN' },
];

interface LanguageToggleProps {
  value: CopilotLanguage;
  onChange: (lang: CopilotLanguage) => void;
  disabled?: boolean;
  compact?: boolean;
}

export const LanguageToggle: React.FC<LanguageToggleProps> = ({
  value,
  onChange,
  disabled = false,
  compact = false,
}) => {
  return (
    <div
      role="radiogroup"
      aria-label="Copilot response language"
      className="inline-flex items-center rounded-lg bg-surface-container-low p-1 border border-outline-variant/70"
    >
      {LANGUAGE_OPTIONS.map((option) => {
        const selected = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            title={option.shortHint}
            onClick={() => onChange(option.value)}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              selected
                ? 'bg-primary text-on-primary shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
            } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
          >
            {compact ? option.label : option.label}
          </button>
        );
      })}
    </div>
  );
};
