import React from 'react';
import { NavLink } from 'react-router-dom';

interface OptimizerSubNavProps {
  mode?: 'hod' | 'faculty';
  title: string;
  subtitle: string;
  activeRunId?: string;
  error?: string | null;
  actionNotice?: string | null;
  onDismissError?: () => void;
  onDismissNotice?: () => void;
  rightActions?: React.ReactNode;
}

export const OptimizerSubNav: React.FC<OptimizerSubNavProps> = ({
  mode = 'hod',
  title,
  subtitle,
  activeRunId,
  error,
  actionNotice,
  onDismissError,
  onDismissNotice,
  rightActions,
}) => {
  const hodTabs = [
    {
      label: 'Optimizer Dashboard',
      to: '/hod/timetable-optimizer',
      icon: 'auto_awesome',
      end: true,
    },
    {
      label: 'Schedule Workbench',
      to: activeRunId
        ? `/hod/timetable-optimizer/workbench/${activeRunId}`
        : '/hod/timetable-optimizer/workbench',
      icon: 'edit_calendar',
      end: false,
    },
    {
      label: 'Rooms & Availability',
      to: '/hod/timetable-optimizer/rooms',
      icon: 'meeting_room',
      end: true,
    },
    {
      label: 'Substitutions',
      to: '/hod/timetable-optimizer/substitutions',
      icon: 'swap_horiz',
      end: true,
    },
  ];

  const facultyTabs = [
    {
      label: 'My Availability Matrix',
      to: '/faculty/timetable-preferences',
      icon: 'event_available',
      end: true,
    },
    {
      label: 'My Substitutions',
      to: '/faculty/substitutions',
      icon: 'swap_horiz',
      end: true,
    },
  ];

  const tabs = mode === 'faculty' ? facultyTabs : hodTabs;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-4 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-surface-container px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
              Deterministic CSP Engine
            </span>
            <span className="text-outline-variant">•</span>
            <span className="text-[11px] font-medium text-on-surface-variant">
              {mode === 'faculty' ? 'Faculty Constraints & Coverages' : 'Zero-Clash Scheduling'}
            </span>
          </div>
          <h1 className="font-headline-md text-on-surface">{title}</h1>
          <p className="text-body-sm text-on-surface-variant">{subtitle}</p>
        </div>
        {rightActions && <div className="flex flex-wrap items-center gap-2">{rightActions}</div>}
      </div>

      <nav
        aria-label="Timetable Optimizer Navigation"
        className="flex flex-wrap items-center gap-1.5 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-1.5"
      >
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              `inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                isActive
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
              }`
            }
          >
            <span className="material-symbols-outlined text-[16px]">{tab.icon}</span>
            <span>{tab.label}</span>
          </NavLink>
        ))}
      </nav>

      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-error/30 bg-error-container px-4 py-3 text-xs text-on-error-container"
        >
          <div className="flex items-start gap-2.5">
            <span className="material-symbols-outlined text-[18px] text-error">error</span>
            <span className="pt-0.5 font-medium">{error}</span>
          </div>
          {onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              className="rounded p-0.5 text-on-error-container/70 hover:bg-error/10 hover:text-on-error-container"
              aria-label="Dismiss error"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          )}
        </div>
      )}

      {actionNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800"
        >
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[18px] text-emerald-600">
              check_circle
            </span>
            <span className="font-medium">{actionNotice}</span>
          </div>
          {onDismissNotice && (
            <button
              type="button"
              onClick={onDismissNotice}
              className="rounded p-0.5 text-emerald-700/70 hover:bg-emerald-100 hover:text-emerald-900"
              aria-label="Dismiss notification"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
