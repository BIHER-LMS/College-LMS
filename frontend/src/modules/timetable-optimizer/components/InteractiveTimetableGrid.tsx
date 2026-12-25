import React, { useMemo, useState } from 'react';
import {
  DAY_LABELS,
  DAY_SHORT_LABELS,
  type AlternativeSlotOption,
  type TimetableVersionSlot,
  type ValidateMoveResult,
} from '../types/timetableOptimizer.types';

export type GridPerspective = 'class' | 'faculty' | 'room';

interface InteractiveTimetableGridProps {
  slots: TimetableVersionSlot[];
  workingDays: number;
  periodsPerDay: number;
  perspective: GridPerspective;
  selectedEntityId: string;
  selectedSlotId: string | null;
  alternatives: AlternativeSlotOption[];
  moveValidation: ValidateMoveResult | null;
  updatingSlot?: boolean;
  readOnly?: boolean;
  onSelectSlot: (slot: TimetableVersionSlot) => void;
  onToggleLock: (slot: TimetableVersionSlot) => void;
  onValidateHover?: (slotId: string, dayOfWeek: number, periodNumber: number) => void;
  onMoveSlot: (slotId: string, targetDayOfWeek: number, targetPeriodNumber: number) => void;
}

export const InteractiveTimetableGrid: React.FC<InteractiveTimetableGridProps> = ({
  slots,
  workingDays,
  periodsPerDay,
  perspective,
  selectedEntityId,
  selectedSlotId,
  alternatives,
  moveValidation,
  updatingSlot = false,
  readOnly = false,
  onSelectSlot,
  onToggleLock,
  onValidateHover,
  onMoveSlot,
}) => {
  const [draggingSlotId, setDraggingSlotId] = useState<string | null>(null);
  const [moveSourceSlotId, setMoveSourceSlotId] = useState<string | null>(null);
  const [hoveredCoord, setHoveredCoord] = useState<{ day: number; period: number } | null>(null);

  const activeSourceId = draggingSlotId || moveSourceSlotId || selectedSlotId;
  const activeSourceSlot = useMemo(
    () => slots.find((s) => s.id === activeSourceId) || null,
    [slots, activeSourceId],
  );

  const filteredSlots = useMemo(() => {
    if (!selectedEntityId) return [];
    return slots.filter((slot) => {
      if (perspective === 'class') return slot.classId === selectedEntityId;
      if (perspective === 'faculty') return slot.facultyUid === selectedEntityId;
      return slot.roomId === selectedEntityId;
    });
  }, [slots, perspective, selectedEntityId]);

  const slotMap = useMemo(() => {
    const map = new Map<string, TimetableVersionSlot[]>();
    for (const slot of filteredSlots) {
      const key = `${slot.dayOfWeek}:${slot.periodNumber}`;
      const existing = map.get(key) || [];
      existing.push(slot);
      map.set(key, existing);
    }
    return map;
  }, [filteredSlots]);

  const alternativeCoordMap = useMemo(() => {
    const map = new Map<string, AlternativeSlotOption>();
    for (const alt of alternatives) {
      if (alt.isConflictFree) {
        map.set(`${alt.dayOfWeek}:${alt.periodNumber}`, alt);
      }
    }
    return map;
  }, [alternatives]);

  // Fast client-side clash detector for instant drag/move preview alongside server /validate-move
  const getCellConstraintState = (
    day: number,
    period: number,
    cellSlots: TimetableVersionSlot[],
  ): 'none' | 'current' | 'valid' | 'warning' | 'conflict' => {
    if (!activeSourceSlot) return 'none';
    if (activeSourceSlot.dayOfWeek === day && activeSourceSlot.periodNumber === period) {
      return 'current';
    }
    if (activeSourceSlot.isLocked) {
      return 'none';
    }

    // Check if hovered cell has an authoritative server validation response
    if (
      hoveredCoord &&
      hoveredCoord.day === day &&
      hoveredCoord.period === period &&
      moveValidation
    ) {
      if (!moveValidation.valid || moveValidation.hardConflicts.length > 0) {
        return 'conflict';
      }
      if (moveValidation.softWarnings.length > 0) {
        return 'warning';
      }
      return 'valid';
    }

    // Check known conflict-free alternative from server
    if (alternativeCoordMap.has(`${day}:${period}`)) {
      return 'valid';
    }

    // If cell already has a locked slot, cannot move into it
    if (cellSlots.some((s) => s.isLocked)) {
      return 'conflict';
    }

    // Check across ALL run slots whether moving activeSourceSlot here violates faculty, room, or class uniqueness
    const conflictingPeer = slots.find((other) => {
      if (other.id === activeSourceSlot.id) return false;
      if (other.dayOfWeek !== day || other.periodNumber !== period) return false;
      return (
        other.facultyUid === activeSourceSlot.facultyUid ||
        other.roomId === activeSourceSlot.roomId ||
        other.classId === activeSourceSlot.classId
      );
    });

    if (conflictingPeer) {
      return 'conflict';
    }

    return moveSourceSlotId || draggingSlotId ? 'valid' : 'none';
  };

  const days = Array.from({ length: Math.max(5, Math.min(7, workingDays)) }, (_, idx) => idx + 1);
  const periods = Array.from({ length: Math.max(5, Math.min(12, periodsPerDay)) }, (_, idx) => idx + 1);

  const handleCellAction = (day: number, period: number, cellSlots: TimetableVersionSlot[]) => {
    const sourceId = moveSourceSlotId;
    if (sourceId && !readOnly) {
      const sourceSlot = slots.find((s) => s.id === sourceId);
      if (
        sourceSlot &&
        !sourceSlot.isLocked &&
        !(sourceSlot.dayOfWeek === day && sourceSlot.periodNumber === period)
      ) {
        const state = getCellConstraintState(day, period, cellSlots);
        if (state !== 'conflict') {
          onMoveSlot(sourceId, day, period);
          setMoveSourceSlotId(null);
          setHoveredCoord(null);
          return;
        }
      }
    }
    if (cellSlots.length > 0) {
      onSelectSlot(cellSlots[0]);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Grid Interaction Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-outline-variant/40 bg-surface-container-low px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Conflict-Free Target
          </span>
          <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
            <span className="h-2.5 w-2.5 rounded-full bg-error" />
            Hard Clash (Faculty / Room / Locked)
          </span>
          <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Soft Preference Warning
          </span>
        </div>

        <div className="flex items-center gap-2">
          {moveSourceSlotId && (
            <div className="flex items-center gap-2 rounded-lg bg-primary-fixed px-2.5 py-1 text-[11px] font-semibold text-on-primary-fixed">
              <span>Click any green cell to relocate slot</span>
              <button
                type="button"
                onClick={() => setMoveSourceSlotId(null)}
                className="rounded px-1.5 py-0.5 text-[10px] uppercase hover:bg-primary/15"
              >
                Cancel
              </button>
            </div>
          )}
          {updatingSlot && (
            <span className="inline-flex items-center gap-1.5 text-primary font-semibold">
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              Updating...
            </span>
          )}
        </div>
      </div>

      {/* Days x Periods Table */}
      <div className="overflow-x-auto rounded-xl border border-outline-variant/40 bg-surface-container-lowest shadow-sm">
        <table className="w-full min-w-[760px] border-collapse text-left">
          <thead>
            <tr className="border-b border-outline-variant/40 bg-surface-container-low">
              <th className="w-28 px-3 py-3 text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                Day / Period
              </th>
              {periods.map((period) => (
                <th
                  key={period}
                  className="border-l border-outline-variant/30 px-2.5 py-3 text-center text-[11px] font-bold uppercase tracking-wider text-on-surface-variant"
                >
                  Period {period}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/30">
            {days.map((day) => (
              <tr key={day} className="align-top">
                <td className="bg-surface-container-low/50 px-3 py-4">
                  <div className="font-headline-sm text-xs font-bold text-on-surface">
                    {DAY_LABELS[day] || `Day ${day}`}
                  </div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    {DAY_SHORT_LABELS[day] || `D${day}`}
                  </div>
                </td>

                {periods.map((period) => {
                  const cellSlots = slotMap.get(`${day}:${period}`) || [];
                  const constraintState = getCellConstraintState(day, period, cellSlots);
                  const isHovered = hoveredCoord?.day === day && hoveredCoord?.period === period;

                  let cellGlowClass = 'bg-surface-container-lowest hover:bg-surface-container-low/50';
                  if (constraintState === 'current') {
                    cellGlowClass = 'bg-primary-fixed/40 ring-2 ring-inset ring-primary';
                  } else if (constraintState === 'valid') {
                    cellGlowClass =
                      'bg-emerald-50/75 ring-2 ring-inset ring-emerald-500/80 hover:bg-emerald-100/70';
                  } else if (constraintState === 'conflict') {
                    cellGlowClass =
                      'bg-error-container/55 ring-2 ring-inset ring-error/80 cursor-not-allowed';
                  } else if (constraintState === 'warning') {
                    cellGlowClass = 'bg-amber-50/80 ring-2 ring-inset ring-amber-500';
                  }

                  return (
                    <td
                      key={`${day}-${period}`}
                      onClick={() => handleCellAction(day, period, cellSlots)}
                      onDragOver={(e) => {
                        if (!readOnly && draggingSlotId) {
                          e.preventDefault();
                          if (!isHovered) {
                            setHoveredCoord({ day, period });
                            onValidateHover?.(draggingSlotId, day, period);
                          }
                        }
                      }}
                      onMouseEnter={() => {
                        if (moveSourceSlotId && !isHovered) {
                          setHoveredCoord({ day, period });
                          onValidateHover?.(moveSourceSlotId, day, period);
                        }
                      }}
                      onMouseLeave={() => {
                        if (isHovered && !draggingSlotId) {
                          setHoveredCoord(null);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (!readOnly && draggingSlotId) {
                          const state = getCellConstraintState(day, period, cellSlots);
                          if (state !== 'conflict') {
                            onMoveSlot(draggingSlotId, day, period);
                          }
                        }
                        setDraggingSlotId(null);
                        setHoveredCoord(null);
                      }}
                      className={`min-w-[130px] border-l border-outline-variant/30 p-2 transition-all ${cellGlowClass}`}
                    >
                      {cellSlots.length === 0 ? (
                        <div className="flex min-h-[82px] flex-col items-center justify-center rounded-lg border border-dashed border-outline-variant/50 p-2 text-center">
                          {constraintState === 'valid' ? (
                            <span className="text-[11px] font-semibold text-emerald-700">
                              Drop / Place Here
                            </span>
                          ) : constraintState === 'conflict' ? (
                            <span className="text-[11px] font-semibold text-error">
                              Clash Blocked
                            </span>
                          ) : (
                            <span className="text-[10px] font-medium text-outline">Free Slot</span>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {cellSlots.map((slot) => {
                            const isSelected = selectedSlotId === slot.id;
                            const isMovingThis = moveSourceSlotId === slot.id;

                            return (
                              <div
                                key={slot.id}
                                draggable={!readOnly && !slot.isLocked}
                                onDragStart={(e) => {
                                  if (readOnly || slot.isLocked) {
                                    e.preventDefault();
                                    return;
                                  }
                                  setDraggingSlotId(slot.id);
                                  onSelectSlot(slot);
                                }}
                                onDragEnd={() => {
                                  setDraggingSlotId(null);
                                  setHoveredCoord(null);
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (moveSourceSlotId && moveSourceSlotId !== slot.id) {
                                    handleCellAction(day, period, cellSlots);
                                    return;
                                  }
                                  onSelectSlot(slot);
                                }}
                                className={`group relative flex min-h-[82px] flex-col justify-between rounded-lg border p-2.5 transition-all ${
                                  isSelected || isMovingThis
                                    ? 'border-primary bg-primary-fixed/40 shadow-sm ring-1 ring-primary'
                                    : slot.isLabBlock
                                      ? 'border-tertiary/30 bg-tertiary-fixed/35 hover:border-tertiary'
                                      : 'border-outline-variant/50 bg-surface-container-lowest hover:border-primary/60'
                                } ${!readOnly && !slot.isLocked ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}`}
                              >
                                <div className="flex items-start justify-between gap-1">
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1">
                                      <span className="truncate text-xs font-bold text-on-surface">
                                        {slot.subjectCode || slot.subjectName || 'Subject'}
                                      </span>
                                      {slot.isLabBlock && (
                                        <span className="rounded bg-tertiary px-1 py-0.5 text-[9px] font-bold uppercase text-on-tertiary">
                                          LAB
                                        </span>
                                      )}
                                    </div>
                                    {slot.subjectName && slot.subjectCode && (
                                      <p className="truncate text-[10px] text-on-surface-variant">
                                        {slot.subjectName}
                                      </p>
                                    )}
                                  </div>

                                  {!readOnly && (
                                    <div className="flex items-center gap-0.5">
                                      {!slot.isLocked && (
                                        <button
                                          type="button"
                                          title="Click to pick a new target cell"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onSelectSlot(slot);
                                            setMoveSourceSlotId((prev) =>
                                              prev === slot.id ? null : slot.id,
                                            );
                                          }}
                                          className={`rounded p-0.5 text-[14px] transition-colors ${
                                            isMovingThis
                                              ? 'bg-primary text-on-primary'
                                              : 'text-on-surface-variant opacity-0 group-hover:opacity-100 hover:bg-surface-container'
                                          }`}
                                          aria-label="Relocate slot"
                                        >
                                          <span className="material-symbols-outlined text-[14px]">
                                            open_with
                                          </span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        title={slot.isLocked ? 'Unlock slot' : 'Lock slot'}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onToggleLock(slot);
                                        }}
                                        className={`rounded p-0.5 transition-colors ${
                                          slot.isLocked
                                            ? 'text-amber-700 hover:bg-amber-100'
                                            : 'text-on-surface-variant opacity-0 group-hover:opacity-100 hover:bg-surface-container'
                                        }`}
                                        aria-label={slot.isLocked ? 'Unlock slot' : 'Lock slot'}
                                      >
                                        <span className="material-symbols-outlined text-[14px]">
                                          {slot.isLocked ? 'lock' : 'lock_open'}
                                        </span>
                                      </button>
                                    </div>
                                  )}
                                </div>

                                <div className="mt-2 flex flex-col gap-0.5 text-[10px] text-on-surface-variant">
                                  {perspective !== 'faculty' && (
                                    <span className="truncate font-medium">
                                      {slot.facultyName || slot.facultyUid}
                                    </span>
                                  )}
                                  {perspective !== 'class' && (
                                    <span className="truncate font-medium">
                                      {slot.className || slot.classId}
                                    </span>
                                  )}
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="truncate font-mono text-[10px] font-semibold text-primary">
                                      {slot.roomCode || slot.roomId}
                                    </span>
                                    {slot.isLocked && (
                                      <span className="rounded bg-amber-100 px-1 text-[9px] font-bold text-amber-800">
                                        LOCKED
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
