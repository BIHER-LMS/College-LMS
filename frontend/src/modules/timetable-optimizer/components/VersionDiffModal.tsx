import React, { useMemo, useState } from 'react';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import { formatFitnessScore, getRunStatusVariant } from '../utils/optimizerHelpers';
import {
  DAY_SHORT_LABELS,
  type TimetableGenerationRun,
  type TimetableVersionSlot,
} from '../types/timetableOptimizer.types';

interface VersionDiffModalProps {
  isOpen: boolean;
  candidateRun: TimetableGenerationRun | null;
  publishedRun: TimetableGenerationRun | null;
  publishing?: boolean;
  onConfirmPublish: (runId: string) => void;
  onClose: () => void;
}

type DiffKind = 'ADDED' | 'MODIFIED' | 'REMOVED' | 'UNCHANGED';

interface SlotDiffRow {
  key: string;
  classLabel: string;
  dayOfWeek: number;
  periodNumber: number;
  kind: DiffKind;
  prev?: TimetableVersionSlot;
  next?: TimetableVersionSlot;
}

function slotSignature(slot?: TimetableVersionSlot): string {
  if (!slot) return '';
  return `${slot.subjectId}|${slot.facultyUid}|${slot.roomId}`;
}

export const VersionDiffModal: React.FC<VersionDiffModalProps> = ({
  isOpen,
  candidateRun,
  publishedRun,
  publishing = false,
  onConfirmPublish,
  onClose,
}) => {
  const [filter, setFilter] = useState<'CHANGED' | 'ALL' | 'ADDED' | 'REMOVED'>('CHANGED');

  const diffRows = useMemo<SlotDiffRow[]>(() => {
    if (!candidateRun) return [];
    const nextSlots = candidateRun.slots || [];
    const prevSlots = publishedRun?.slots || [];

    const prevMap = new Map<string, TimetableVersionSlot>();
    for (const slot of prevSlots) {
      prevMap.set(`${slot.classId}:${slot.dayOfWeek}:${slot.periodNumber}`, slot);
    }

    const nextMap = new Map<string, TimetableVersionSlot>();
    for (const slot of nextSlots) {
      nextMap.set(`${slot.classId}:${slot.dayOfWeek}:${slot.periodNumber}`, slot);
    }

    const allKeys = new Set<string>([...prevMap.keys(), ...nextMap.keys()]);
    const rows: SlotDiffRow[] = [];

    for (const key of allKeys) {
      const prev = prevMap.get(key);
      const next = nextMap.get(key);
      const sample = next || prev;
      if (!sample) continue;

      let kind: DiffKind = 'UNCHANGED';
      if (!prev && next) kind = 'ADDED';
      else if (prev && !next) kind = 'REMOVED';
      else if (slotSignature(prev) !== slotSignature(next)) kind = 'MODIFIED';

      rows.push({
        key,
        classLabel: sample.className || sample.classId,
        dayOfWeek: sample.dayOfWeek,
        periodNumber: sample.periodNumber,
        kind,
        prev,
        next,
      });
    }

    return rows.sort((a, b) => {
      if (a.classLabel !== b.classLabel) return a.classLabel.localeCompare(b.classLabel);
      if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
      return a.periodNumber - b.periodNumber;
    });
  }, [candidateRun, publishedRun]);

  if (!isOpen || !candidateRun) return null;

  const counts = diffRows.reduce(
    (acc, row) => {
      acc[row.kind] += 1;
      return acc;
    },
    { ADDED: 0, MODIFIED: 0, REMOVED: 0, UNCHANGED: 0 } as Record<DiffKind, number>,
  );

  const visibleRows = diffRows.filter((row) => {
    if (filter === 'ALL') return true;
    if (filter === 'CHANGED') return row.kind !== 'UNCHANGED';
    return row.kind === filter;
  });

  const publishBlocked =
    candidateRun.hardConflictCount > 0 || candidateRun.status === 'INFEASIBLE';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="version-diff-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-outline-variant/50 bg-surface-container-lowest shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-outline-variant/40 bg-surface-container-low px-6 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                Atomic Publish Review
              </span>
              <StatusBadge
                label={candidateRun.status}
                variant={getRunStatusVariant(candidateRun.status)}
              />
            </div>
            <h2 id="version-diff-title" className="mt-1 font-headline-sm text-on-surface">
              Compare Version v{candidateRun.versionNumber}{' '}
              {publishedRun
                ? `vs Live Published v${publishedRun.versionNumber}`
                : '(Initial Live Publish)'}
            </h2>
            <p className="text-xs text-on-surface-variant">
              Publishing atomically updates production{' '}
              <code className="font-mono">class_timetables</code> &amp;{' '}
              <code className="font-mono">faculty_timetables</code> and purges cached schedules.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-on-surface-variant hover:bg-surface-container"
            aria-label="Close diff preview"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 gap-3 border-b border-outline-variant/30 px-6 py-4 sm:grid-cols-5">
          <div className="rounded-xl bg-surface-container-low p-3">
            <span className="text-[10px] font-bold uppercase text-on-surface-variant">
              Fitness Score
            </span>
            <div className="mt-0.5 font-headline-sm text-base text-on-surface">
              {formatFitnessScore(candidateRun.fitnessScore)}
            </div>
          </div>
          <div className="rounded-xl bg-surface-container-low p-3">
            <span className="text-[10px] font-bold uppercase text-on-surface-variant">
              Hard Clashes
            </span>
            <div
              className={`mt-0.5 font-headline-sm text-base ${
                candidateRun.hardConflictCount > 0 ? 'text-error' : 'text-emerald-700'
              }`}
            >
              {candidateRun.hardConflictCount}
            </div>
          </div>
          <div className="rounded-xl bg-emerald-50 p-3">
            <span className="text-[10px] font-bold uppercase text-emerald-700">Added</span>
            <div className="mt-0.5 font-headline-sm text-base text-emerald-800">{counts.ADDED}</div>
          </div>
          <div className="rounded-xl bg-amber-50 p-3">
            <span className="text-[10px] font-bold uppercase text-amber-700">Modified</span>
            <div className="mt-0.5 font-headline-sm text-base text-amber-800">
              {counts.MODIFIED}
            </div>
          </div>
          <div className="rounded-xl bg-error-container/40 p-3">
            <span className="text-[10px] font-bold uppercase text-on-error-container">Removed</span>
            <div className="mt-0.5 font-headline-sm text-base text-on-error-container">
              {counts.REMOVED}
            </div>
          </div>
        </div>

        {/* Overwrite Protection Warning */}
        {publishBlocked && (
          <div className="mx-6 mt-4 flex items-start gap-2.5 rounded-xl border border-error/40 bg-error-container p-3.5 text-xs text-on-error-container">
            <span className="material-symbols-outlined text-[18px] text-error">gpp_maybe</span>
            <div>
              <p className="font-bold">Publish Blocked by Zero-Clash Safety Guard</p>
              <p className="mt-0.5">
                Live production timetables cannot be overwritten while{' '}
                <strong>{candidateRun.hardConflictCount}</strong> hard conflict(s) remain or while
                status is <strong>{candidateRun.status}</strong>.
              </p>
            </div>
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 pt-4">
          <div className="flex flex-wrap gap-1.5">
            {(['CHANGED', 'ALL', 'ADDED', 'REMOVED'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  filter === tab
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                {tab === 'CHANGED'
                  ? `Changed (${counts.ADDED + counts.MODIFIED + counts.REMOVED})`
                  : tab === 'ALL'
                    ? `All (${diffRows.length})`
                    : tab === 'ADDED'
                      ? `Added (${counts.ADDED})`
                      : `Removed (${counts.REMOVED})`}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-on-surface-variant">
            {counts.UNCHANGED} unchanged slot(s)
          </span>
        </div>

        {/* Diff Table */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {visibleRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-outline-variant p-8 text-center text-xs text-on-surface-variant">
              {candidateRun.slots?.length
                ? 'No differences matching this filter.'
                : 'Slot details were not loaded yet for comparison. Open this version in Workbench or verify slots before publishing.'}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-outline-variant/40">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-outline-variant/40 bg-surface-container-low text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                    <th className="px-3 py-2.5">Change</th>
                    <th className="px-3 py-2.5">Class</th>
                    <th className="px-3 py-2.5">Slot</th>
                    <th className="px-3 py-2.5">Previous Published</th>
                    <th className="px-3 py-2.5">New Version v{candidateRun.versionNumber}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/30">
                  {visibleRows.map((row) => (
                    <tr key={row.key} className="hover:bg-surface-container-low/40">
                      <td className="px-3 py-2.5">
                        <StatusBadge
                          label={row.kind}
                          variant={
                            row.kind === 'ADDED'
                              ? 'success'
                              : row.kind === 'MODIFIED'
                                ? 'warning'
                                : row.kind === 'REMOVED'
                                  ? 'error'
                                  : 'neutral'
                          }
                        />
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-on-surface">{row.classLabel}</td>
                      <td className="px-3 py-2.5 text-on-surface-variant">
                        {DAY_SHORT_LABELS[row.dayOfWeek] || `D${row.dayOfWeek}`} • P{row.periodNumber}
                      </td>
                      <td className="px-3 py-2.5 text-on-surface-variant">
                        {row.prev ? (
                          <div>
                            <div className="font-semibold text-on-surface">
                              {row.prev.subjectCode || row.prev.subjectName || row.prev.subjectId}
                            </div>
                            <div className="text-[11px]">
                              {row.prev.facultyName || row.prev.facultyUid} •{' '}
                              <span className="font-mono">{row.prev.roomCode || row.prev.roomId}</span>
                            </div>
                          </div>
                        ) : (
                          <span className="italic text-outline">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {row.next ? (
                          <div>
                            <div className="font-semibold text-on-surface">
                              {row.next.subjectCode || row.next.subjectName || row.next.subjectId}
                            </div>
                            <div className="text-[11px] text-on-surface-variant">
                              {row.next.facultyName || row.next.facultyUid} •{' '}
                              <span className="font-mono text-primary">
                                {row.next.roomCode || row.next.roomId}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <span className="italic text-outline">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/40 bg-surface-container-low px-6 py-3.5">
          <p className="text-[11px] text-on-surface-variant">
            {publishedRun
              ? `Prior live v${publishedRun.versionNumber} will remain archived as SUPERSEDED for instant 1-click rollback.`
              : 'You can roll back anytime from Version History after publishing.'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-outline-variant bg-surface-container-lowest px-4 py-2 text-xs font-semibold text-on-surface hover:bg-surface-container"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={publishBlocked || publishing}
              onClick={() => onConfirmPublish(candidateRun.id)}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary shadow-sm hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50"
            >
              {publishing && (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
              )}
              <span>Publish Version v{candidateRun.versionNumber}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
