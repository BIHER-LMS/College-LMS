import React, { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useParams } from 'react-router-dom';
import type { AppDispatch } from '../../../store';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import { AlternativeSlotsDrawer } from '../components/AlternativeSlotsDrawer';
import {
  InteractiveTimetableGrid,
  type GridPerspective,
} from '../components/InteractiveTimetableGrid';
import { OptimizerSubNav } from '../components/OptimizerSubNav';
import { VersionDiffModal } from '../components/VersionDiffModal';
import { WorkloadBalanceChart } from '../components/WorkloadBalanceChart';
import {
  clearActionNotice,
  clearOptimizerError,
  fetchAvailability,
  fetchPublishedRunComparison,
  fetchRooms,
  fetchRunById,
  fetchRuns,
  fetchSlotAlternatives,
  publishTimetableRun,
  rollbackTimetableRun,
  selectTimetableOptimizer,
  setSelectedSlotId,
  updateRunSlot,
  validateSlotMove,
} from '../store/timetableOptimizerSlice';
import type {
  AlternativeSlotOption,
  TimetableVersionSlot,
} from '../types/timetableOptimizer.types';
import {
  findPublishedSiblingRun,
  formatFitnessScore,
  getRunStatusVariant,
  getStoredDepartmentId,
} from '../utils/optimizerHelpers';

export const ScheduleWorkbenchPage: React.FC = () => {
  const { runId } = useParams<{ runId?: string }>();
  const navigate = useNavigate();
  const dispatch = useDispatch<AppDispatch>();
  const state = useSelector(selectTimetableOptimizer);

  const storedDeptId = useMemo(() => getStoredDepartmentId(), []);
  const [perspective, setPerspective] = useState<GridPerspective>('class');
  const [selectedEntityId, setSelectedEntityId] = useState<string>('');
  const [diffModalOpen, setDiffModalOpen] = useState(false);

  useEffect(() => {
    dispatch(fetchRuns({ departmentId: storedDeptId || undefined }));
    dispatch(fetchRooms({ departmentId: storedDeptId || undefined }));
    dispatch(fetchAvailability({ departmentId: storedDeptId || undefined }));
  }, [dispatch, storedDeptId]);

  useEffect(() => {
    const targetId =
      runId ||
      state.activeRun?.id ||
      state.runs.find((r) => r.status !== 'INFEASIBLE')?.id;
    if (targetId && state.activeRun?.id !== targetId) {
      dispatch(fetchRunById(targetId));
    }
  }, [dispatch, runId, state.runs, state.activeRun?.id]);

  const activeRun = state.activeRun;
  const slots = useMemo(() => activeRun?.slots || [], [activeRun?.slots]);

  const entityOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const slot of slots) {
      if (perspective === 'class') {
        map.set(slot.classId, slot.className || slot.classId);
      } else if (perspective === 'faculty') {
        map.set(slot.facultyUid, slot.facultyName || slot.facultyUid);
      } else {
        map.set(slot.roomId, slot.roomCode || slot.roomId);
      }
    }
    return Array.from(map.entries())
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [slots, perspective]);

  const effectiveEntityId = useMemo(() => {
    if (entityOptions.length === 0) return '';
    return entityOptions.some((opt) => opt.id === selectedEntityId)
      ? selectedEntityId
      : entityOptions[0].id;
  }, [entityOptions, selectedEntityId]);

  const selectedSlot = useMemo(
    () => slots.find((s) => s.id === state.selectedSlotId) || null,
    [slots, state.selectedSlotId],
  );

  const isReadOnlyRun =
    activeRun?.status === 'PUBLISHED' ||
    activeRun?.status === 'SUPERSEDED' ||
    activeRun?.status === 'INFEASIBLE';

  const handleSelectSlot = (slot: TimetableVersionSlot) => {
    dispatch(setSelectedSlotId(slot.id));
    if (activeRun && !slot.isLocked && !isReadOnlyRun) {
      dispatch(fetchSlotAlternatives({ runId: activeRun.id, slotId: slot.id }));
    }
  };

  const handleToggleLock = (slot: TimetableVersionSlot) => {
    if (!activeRun || isReadOnlyRun) return;
    dispatch(
      updateRunSlot({
        runId: activeRun.id,
        slotId: slot.id,
        payload: { isLocked: !slot.isLocked },
      }),
    );
  };

  const handleValidateHover = (slotId: string, dayOfWeek: number, periodNumber: number) => {
    if (!activeRun || isReadOnlyRun) return;
    dispatch(
      validateSlotMove({
        runId: activeRun.id,
        payload: {
          slotId,
          targetDayOfWeek: dayOfWeek,
          targetPeriodNumber: periodNumber,
        },
      }),
    );
  };

  const handleMoveSlot = async (
    slotId: string,
    targetDayOfWeek: number,
    targetPeriodNumber: number,
  ) => {
    if (!activeRun || isReadOnlyRun) return;
    const res = await dispatch(
      updateRunSlot({
        runId: activeRun.id,
        slotId,
        payload: { dayOfWeek: targetDayOfWeek, periodNumber: targetPeriodNumber },
      }),
    );
    if (updateRunSlot.fulfilled.match(res)) {
      dispatch(fetchSlotAlternatives({ runId: activeRun.id, slotId }));
    }
  };

  const handleApplyAlternative = async (alt: AlternativeSlotOption) => {
    if (!activeRun || !selectedSlot || isReadOnlyRun) return;
    const res = await dispatch(
      updateRunSlot({
        runId: activeRun.id,
        slotId: selectedSlot.id,
        payload: {
          dayOfWeek: alt.dayOfWeek,
          periodNumber: alt.periodNumber,
          roomId: alt.roomId,
        },
      }),
    );
    if (updateRunSlot.fulfilled.match(res)) {
      dispatch(fetchSlotAlternatives({ runId: activeRun.id, slotId: selectedSlot.id }));
    }
  };

  const handleChangeRoom = async (slotId: string, roomId: string) => {
    if (!activeRun || isReadOnlyRun) return;
    await dispatch(
      updateRunSlot({
        runId: activeRun.id,
        slotId,
        payload: { roomId },
      }),
    );
  };

  const handleOpenPublishReview = async () => {
    if (!activeRun) return;
    setDiffModalOpen(true);
    const sibling = findPublishedSiblingRun(state.runs, activeRun);
    if (sibling) {
      await dispatch(fetchPublishedRunComparison(sibling.id));
    }
  };

  const handleConfirmPublish = async (targetId: string) => {
    const res = await dispatch(publishTimetableRun(targetId));
    if (publishTimetableRun.fulfilled.match(res)) {
      setDiffModalOpen(false);
    }
  };

  const publishedSibling = findPublishedSiblingRun(state.runs, activeRun);
  const resolvedPublished =
    publishedSibling && state.publishedRun?.id === publishedSibling.id
      ? state.publishedRun
      : publishedSibling;

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
      <OptimizerSubNav
        title="Schedule Workbench & Conflict Inspector"
        subtitle="Inspect generated drafts, drag or swap unlocked periods with live clash validation, and compare before publishing."
        activeRunId={activeRun?.id}
        error={state.error}
        actionNotice={state.actionNotice}
        onDismissError={() => dispatch(clearOptimizerError())}
        onDismissNotice={() => dispatch(clearActionNotice())}
        rightActions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activeRun?.id || ''}
              onChange={(e) => {
                if (e.target.value) {
                  navigate(`/hod/timetable-optimizer/workbench/${e.target.value}`);
                }
              }}
              className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xs font-semibold text-on-surface"
            >
              <option value="">Select Version Run</option>
              {state.runs
                .filter((r) => r.status !== 'INFEASIBLE')
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    v{r.versionNumber} — Sem {r.semesterNumber} ({r.status})
                  </option>
                ))}
            </select>

            {activeRun &&
              (activeRun.status === 'DRAFT' || activeRun.status === 'VALIDATED') && (
                <button
                  type="button"
                  onClick={handleOpenPublishReview}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary shadow-sm hover:bg-primary-container"
                >
                  <span className="material-symbols-outlined text-[16px]">publish</span>
                  Compare &amp; Publish
                </button>
              )}

            {activeRun?.status === 'SUPERSEDED' && (
              <button
                type="button"
                disabled={state.publishing}
                onClick={() => dispatch(rollbackTimetableRun(activeRun.id))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[16px]">history</span>
                Rollback to This Version
              </button>
            )}
          </div>
        }
      />

      {state.loadingRunDetail ? (
        <div className="flex items-center justify-center rounded-xl border border-outline-variant/40 bg-surface-container-lowest py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      ) : !activeRun ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-12 text-center shadow-sm">
          <span className="material-symbols-outlined mb-2 text-4xl text-outline">edit_calendar</span>
          <h2 className="font-headline-sm text-lg text-on-surface">No Active Run Selected</h2>
          <p className="mt-1 max-w-md text-xs text-on-surface-variant">
            Generate a draft timetable from the Optimizer Dashboard or select an existing version
            from the dropdown above.
          </p>
        </div>
      ) : (
        <>
          {/* Run Status & Perspective Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-headline-sm text-base font-bold text-on-surface">
                Version v{activeRun.versionNumber}
              </span>
              <StatusBadge
                label={activeRun.status}
                variant={getRunStatusVariant(activeRun.status)}
              />
              <span className="text-xs text-on-surface-variant">
                Semester {activeRun.semesterNumber}
              </span>
              <span className="text-outline-variant">•</span>
              <span className="text-xs font-semibold text-on-surface">
                Fitness: {formatFitnessScore(activeRun.fitnessScore)}
              </span>
              <span className="text-outline-variant">•</span>
              <span
                className={`text-xs font-semibold ${
                  activeRun.hardConflictCount > 0 ? 'text-error' : 'text-emerald-700'
                }`}
              >
                {activeRun.hardConflictCount} Hard Clashes
              </span>
              <span className="text-outline-variant">•</span>
              <span className="text-xs text-on-surface-variant">
                Soft Penalty: {activeRun.softPenaltyScore}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-outline-variant/50 bg-surface-container-low p-1">
                {(['class', 'faculty', 'room'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPerspective(mode)}
                    className={`rounded-md px-3 py-1 text-xs font-semibold capitalize transition-colors ${
                      perspective === mode
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    By {mode}
                  </button>
                ))}
              </div>

              <select
                value={effectiveEntityId}
                onChange={(e) => setSelectedEntityId(e.target.value)}
                className="min-w-[200px] rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-xs font-semibold text-on-surface"
              >
                {entityOptions.length === 0 ? (
                  <option value="">No entities</option>
                ) : (
                  entityOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {isReadOnlyRun && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
              This version is <strong>{activeRun.status}</strong> and locked for audit integrity.
              Generate a new draft run if you want to make edits.
            </div>
          )}

          {/* Grid + Side Inspector */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="xl:col-span-8">
              <InteractiveTimetableGrid
                slots={slots}
                workingDays={activeRun.solverConfig?.workingDays ?? 5}
                periodsPerDay={activeRun.solverConfig?.periodsPerDay ?? 7}
                perspective={perspective}
                selectedEntityId={effectiveEntityId}
                selectedSlotId={state.selectedSlotId}
                alternatives={state.alternatives}
                moveValidation={state.moveValidation}
                updatingSlot={state.updatingSlot}
                readOnly={isReadOnlyRun}
                onSelectSlot={handleSelectSlot}
                onToggleLock={handleToggleLock}
                onValidateHover={handleValidateHover}
                onMoveSlot={handleMoveSlot}
              />
            </div>

            <div className="xl:col-span-4">
              <AlternativeSlotsDrawer
                selectedSlot={selectedSlot}
                alternatives={state.alternatives}
                rooms={state.rooms}
                moveValidation={state.moveValidation}
                loadingAlternatives={state.loadingAlternatives}
                updatingSlot={state.updatingSlot}
                readOnly={isReadOnlyRun}
                onApplyAlternative={handleApplyAlternative}
                onChangeRoom={handleChangeRoom}
                onToggleLock={handleToggleLock}
                onClose={() => dispatch(setSelectedSlotId(null))}
              />
            </div>
          </div>

          {/* Workload & Room Utilization */}
          <WorkloadBalanceChart
            slots={slots}
            availability={state.availability}
            rooms={state.rooms}
            workingDays={activeRun.solverConfig?.workingDays ?? 5}
            periodsPerDay={activeRun.solverConfig?.periodsPerDay ?? 7}
          />
        </>
      )}

      <VersionDiffModal
        isOpen={diffModalOpen}
        candidateRun={activeRun}
        publishedRun={resolvedPublished}
        publishing={state.publishing}
        onConfirmPublish={handleConfirmPublish}
        onClose={() => setDiffModalOpen(false)}
      />
    </div>
  );
};
