import React from 'react';
import { Link } from 'react-router-dom';
import type { ConflictDiagnostics } from '../types/timetableOptimizer.types';

interface FeasibilityErrorModalProps {
  isOpen: boolean;
  diagnostics: ConflictDiagnostics | null;
  onClose: () => void;
}

export const FeasibilityErrorModal: React.FC<FeasibilityErrorModalProps> = ({
  isOpen,
  diagnostics,
  onClose,
}) => {
  if (!isOpen || !diagnostics) return null;

  const reasons = diagnostics.reasons || [];
  const suggestions = diagnostics.suggestions || [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feasibility-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-error/30 bg-surface-container-lowest shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-outline-variant/40 bg-error-container/50 px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-error text-on-error">
              <span className="material-symbols-outlined text-[22px]">rule_folder</span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-on-error-container">
                Pre-Flight Pigeonhole Feasibility Check Failed
              </span>
              <h2
                id="feasibility-modal-title"
                className="font-headline-sm text-on-surface"
              >
                Schedule Generation Infeasible
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-on-surface-variant hover:bg-surface-container-low"
            aria-label="Close feasibility diagnostics"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="rounded-xl border border-outline-variant/40 bg-surface-container-low p-4 text-sm text-on-surface">
            <p className="font-medium leading-relaxed">
              {diagnostics.summary ||
                'The deterministic CSP solver detected mathematical or resource conflicts that make a zero-clash schedule impossible under current inputs.'}
            </p>
          </div>

          {reasons.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                Conflicting Constraints ({reasons.length})
              </h3>
              <div className="space-y-2">
                {reasons.map((reason, idx) => (
                  <div
                    key={`${reason.code}-${idx}`}
                    className="flex items-start gap-3 rounded-xl border border-error/25 bg-error-container/25 p-3.5"
                  >
                    <span className="material-symbols-outlined mt-0.5 text-[18px] text-error">
                      warning
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-error/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-on-error-container">
                          {reason.code}
                        </span>
                        {reason.entityType && (
                          <span className="text-[11px] font-semibold text-on-surface-variant">
                            {reason.entityType}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs font-medium text-on-surface">{reason.message}</p>
                      {reason.details && (
                        <p className="mt-1 text-[11px] text-on-surface-variant">{reason.details}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Recommended Actions
            </h3>
            {suggestions.length > 0 ? (
              <div className="space-y-2">
                {suggestions.map((item, idx) => (
                  <div
                    key={`${item.label}-${idx}`}
                    className="flex items-start gap-3 rounded-xl border border-primary/20 bg-primary-fixed/30 p-3.5"
                  >
                    <span className="material-symbols-outlined mt-0.5 text-[18px] text-primary">
                      lightbulb
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-on-primary-fixed">{item.label}</p>
                      <p className="mt-0.5 text-xs text-on-surface-variant">{item.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <ul className="list-disc space-y-1.5 pl-5 text-xs text-on-surface-variant">
                <li>
                  Ensure every subject in this semester has an assigned faculty member under Classes
                  &amp; Subjects.
                </li>
                <li>
                  Verify enough active <code className="font-mono">LECTURE</code> and{' '}
                  <code className="font-mono">LAB</code> rooms exist for parallel class hours.
                </li>
                <li>
                  Check faculty unavailable slots and weekly period caps in Rooms &amp; Availability.
                </li>
                <li>Remove conflicting locked seed slots or adjust lab block length.</li>
              </ul>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/40 bg-surface-container-low px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/hod/timetable-optimizer/rooms"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-xs font-semibold text-on-surface hover:bg-surface-container"
            >
              <span className="material-symbols-outlined text-[15px]">meeting_room</span>
              Open Rooms &amp; Availability
            </Link>
            <Link
              to="/hod/classes"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-xs font-semibold text-on-surface hover:bg-surface-container"
            >
              <span className="material-symbols-outlined text-[15px]">class</span>
              Check Subject Faculty
            </Link>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-container"
          >
            Adjust Configuration
          </button>
        </div>
      </div>
    </div>
  );
};
