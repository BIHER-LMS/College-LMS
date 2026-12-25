import React, { useState } from 'react';
import {
  DAY_LABELS,
  type AcademicRoom,
  type AlternativeSlotOption,
  type TimetableVersionSlot,
  type ValidateMoveResult,
} from '../types/timetableOptimizer.types';

interface AlternativeSlotsDrawerProps {
  selectedSlot: TimetableVersionSlot | null;
  alternatives: AlternativeSlotOption[];
  rooms: AcademicRoom[];
  moveValidation: ValidateMoveResult | null;
  loadingAlternatives: boolean;
  updatingSlot: boolean;
  readOnly?: boolean;
  onApplyAlternative: (alt: AlternativeSlotOption) => void;
  onChangeRoom: (slotId: string, roomId: string) => void;
  onToggleLock: (slot: TimetableVersionSlot) => void;
  onClose: () => void;
}

export const AlternativeSlotsDrawer: React.FC<AlternativeSlotsDrawerProps> = ({
  selectedSlot,
  alternatives,
  rooms,
  moveValidation,
  loadingAlternatives,
  updatingSlot,
  readOnly = false,
  onApplyAlternative,
  onChangeRoom,
  onToggleLock,
  onClose,
}) => {
  const [pickedRoomId, setPickedRoomId] = useState<string>('');

  if (!selectedSlot) {
    return (
      <aside className="flex flex-col items-center justify-center rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-6 text-center shadow-sm">
        <span className="material-symbols-outlined mb-2 text-3xl text-outline">touch_app</span>
        <h3 className="font-headline-sm text-sm text-on-surface">Slot Conflict Inspector</h3>
        <p className="mt-1 text-xs text-on-surface-variant">
          Click any scheduled period in the grid to inspect lock state, room assignment, and
          conflict-free swap alternatives.
        </p>
      </aside>
    );
  }

  const effectiveRoomId = pickedRoomId || selectedSlot.roomId;
  const activeRooms = rooms.filter((r) => r.isActive);

  return (
    <aside className="flex flex-col gap-4 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-5 shadow-sm">
      <div className="flex items-start justify-between gap-2 border-b border-outline-variant/30 pb-3">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
            Selected Period
          </span>
          <h3 className="font-headline-sm text-base text-on-surface">
            {selectedSlot.subjectCode || selectedSlot.subjectName || 'Scheduled Subject'}
          </h3>
          <p className="text-xs text-on-surface-variant">
            {DAY_LABELS[selectedSlot.dayOfWeek] || `Day ${selectedSlot.dayOfWeek}`} • Period{' '}
            {selectedSlot.periodNumber}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-on-surface-variant hover:bg-surface-container-low"
          aria-label="Close slot inspector"
        >
          <span className="material-symbols-outlined text-[18px]">close</span>
        </button>
      </div>

      {/* Metadata */}
      <dl className="grid grid-cols-2 gap-2.5 rounded-xl bg-surface-container-low p-3 text-xs">
        <div>
          <dt className="text-[10px] font-semibold uppercase text-on-surface-variant">Class</dt>
          <dd className="mt-0.5 font-semibold text-on-surface">
            {selectedSlot.className || selectedSlot.classId}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase text-on-surface-variant">Faculty</dt>
          <dd className="mt-0.5 font-semibold text-on-surface">
            {selectedSlot.facultyName || selectedSlot.facultyUid}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase text-on-surface-variant">Room</dt>
          <dd className="mt-0.5 font-mono font-semibold text-primary">
            {selectedSlot.roomCode || selectedSlot.roomId}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase text-on-surface-variant">Flags</dt>
          <dd className="mt-0.5 flex flex-wrap gap-1">
            <span className="rounded bg-surface-container px-1.5 py-0.5 text-[10px] font-semibold text-on-surface">
              {selectedSlot.isLocked ? 'Locked' : 'Unlocked'}
            </span>
            {selectedSlot.isLabBlock && (
              <span className="rounded bg-tertiary-fixed px-1.5 py-0.5 text-[10px] font-semibold text-on-tertiary-fixed">
                Lab Block
              </span>
            )}
          </dd>
        </div>
      </dl>

      {/* Lock Toggle & Room Override */}
      {!readOnly && (
        <div className="space-y-3 border-b border-outline-variant/30 pb-4">
          <button
            type="button"
            disabled={updatingSlot}
            onClick={() => onToggleLock(selectedSlot)}
            className={`flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
              selectedSlot.isLocked
                ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container-low'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">
              {selectedSlot.isLocked ? 'lock_open' : 'lock'}
            </span>
            <span>{selectedSlot.isLocked ? 'Unlock This Period' : 'Lock Period in Place'}</span>
          </button>

          {activeRooms.length > 0 && !selectedSlot.isLocked && (
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold text-on-surface-variant">
                Reassign Room
              </label>
              <div className="flex gap-2">
                <select
                  value={effectiveRoomId}
                  onChange={(e) => setPickedRoomId(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
                >
                  {activeRooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.roomCode} ({room.roomType}, cap {room.capacity})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={updatingSlot || effectiveRoomId === selectedSlot.roomId}
                  onClick={() => onChangeRoom(selectedSlot.id, effectiveRoomId)}
                  className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary disabled:opacity-50"
                >
                  Apply
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Live /validate-move Feedback */}
      {moveValidation && (
        <div
          className={`rounded-xl border p-3 text-xs ${
            moveValidation.valid
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-error/30 bg-error-container/50 text-on-error-container'
          }`}
        >
          <div className="flex items-center gap-1.5 font-bold">
            <span className="material-symbols-outlined text-[16px]">
              {moveValidation.valid ? 'check_circle' : 'block'}
            </span>
            <span>{moveValidation.valid ? 'Move Validated (Zero Clash)' : 'Clash Detected'}</span>
          </div>
          {moveValidation.hardConflicts.length > 0 && (
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px]">
              {moveValidation.hardConflicts.map((c, idx) => (
                <li key={`${c.code}-${idx}`}>{c.message}</li>
              ))}
            </ul>
          )}
          {moveValidation.softWarnings.length > 0 && (
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] text-amber-800">
              {moveValidation.softWarnings.map((w, idx) => (
                <li key={`${w.code}-${idx}`}>{w.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Conflict-Free Alternatives */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
            Conflict-Free Swap Options
          </h4>
          {loadingAlternatives && (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          )}
        </div>

        {selectedSlot.isLocked ? (
          <p className="rounded-lg bg-surface-container-low p-3 text-xs text-on-surface-variant">
            This slot is locked. Unlock it first to evaluate swap alternatives.
          </p>
        ) : !loadingAlternatives && alternatives.length === 0 ? (
          <p className="rounded-lg bg-surface-container-low p-3 text-xs text-on-surface-variant">
            No conflict-free alternative slots available for this assignment under current faculty
            and room constraints.
          </p>
        ) : (
          <div className="space-y-2">
            {alternatives.map((alt, idx) => (
              <div
                key={`${alt.dayOfWeek}-${alt.periodNumber}-${alt.roomId}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-on-surface">
                    {DAY_LABELS[alt.dayOfWeek] || `Day ${alt.dayOfWeek}`} • Period{' '}
                    {alt.periodNumber}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-on-surface-variant">
                    <span className="font-mono font-semibold text-primary">
                      {alt.roomCode || alt.roomId}
                    </span>
                    <span
                      className={`font-semibold ${
                        alt.softPenaltyDelta <= 0 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      Penalty {alt.softPenaltyDelta >= 0 ? `+${alt.softPenaltyDelta}` : alt.softPenaltyDelta}
                    </span>
                  </div>
                  {alt.reason && (
                    <p className="mt-0.5 text-[10px] text-on-surface-variant">{alt.reason}</p>
                  )}
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    disabled={updatingSlot}
                    onClick={() => onApplyAlternative(alt)}
                    className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Move
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
