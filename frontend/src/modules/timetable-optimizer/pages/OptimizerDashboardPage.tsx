import React, { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import type { AppDispatch } from '../../../store';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import { FeasibilityErrorModal } from '../components/FeasibilityErrorModal';
import { OptimizerSubNav } from '../components/OptimizerSubNav';
import { VersionDiffModal } from '../components/VersionDiffModal';
import {
  clearActionNotice,
  clearOptimizerError,
  closeFeasibilityModal,
  fetchAvailability,
  fetchDepartmentReferences,
  fetchPublishedRunComparison,
  fetchRooms,
  fetchRunById,
  fetchRuns,
  generateTimetableRun,
  openFeasibilityModal,
  publishTimetableRun,
  rollbackTimetableRun,
  selectTimetableOptimizer,
} from '../store/timetableOptimizerSlice';
import {
  DAY_LABELS,
  type LockedSlotSeed,
  type TimetableGenerationRun,
} from '../types/timetableOptimizer.types';
import {
  findPublishedSiblingRun,
  formatFitnessScore,
  getRunStatusVariant,
  getStoredDepartmentId,
} from '../utils/optimizerHelpers';

export const OptimizerDashboardPage: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const state = useSelector(selectTimetableOptimizer);

  const storedDeptId = useMemo(() => getStoredDepartmentId(), []);
  const [departmentId, setDepartmentId] = useState(storedDeptId);
  const [semesterNumber, setSemesterNumber] = useState(3);
  const [workingDays, setWorkingDays] = useState(5);
  const [periodsPerDay, setPeriodsPerDay] = useState(7);
  const [labBlockLength, setLabBlockLength] = useState(3);
  const [minimizeGaps, setMinimizeGaps] = useState(5);
  const [balanceDailyLoad, setBalanceDailyLoad] = useState(4);
  const [respectPreferredSlots, setRespectPreferredSlots] = useState(3);
  const [lockedSlots, setLockedSlots] = useState<LockedSlotSeed[]>([]);
  const [showConfigPanel, setShowConfigPanel] = useState(true);

  const [seedDraft, setSeedDraft] = useState<LockedSlotSeed>({
    classId: '',
    subjectId: '',
    facultyUid: '',
    roomId: '',
    dayOfWeek: 1,
    periodNumber: 1,
  });

  const [diffModalOpen, setDiffModalOpen] = useState(false);
  const [diffCandidateId, setDiffCandidateId] = useState<string | null>(null);
  const [semesterFilter, setSemesterFilter] = useState<string>('ALL');

  useEffect(() => {
    dispatch(fetchDepartmentReferences(storedDeptId));
    dispatch(fetchRuns({ departmentId: storedDeptId || undefined }));
    dispatch(fetchRooms({ departmentId: storedDeptId || undefined }));
    dispatch(fetchAvailability({ departmentId: storedDeptId || undefined }));
  }, [dispatch, storedDeptId]);

  const effectiveDeptId = departmentId || state.references.departmentId;

  const resolvedSeedDraft = useMemo<LockedSlotSeed>(
    () => ({
      classId: seedDraft.classId || state.references.classes[0]?.id || '',
      subjectId: seedDraft.subjectId || state.references.subjects[0]?.id || '',
      facultyUid: seedDraft.facultyUid || state.references.faculty[0]?.uid || '',
      roomId: seedDraft.roomId || state.rooms.find((r) => r.isActive)?.id || '',
      dayOfWeek: seedDraft.dayOfWeek,
      periodNumber: seedDraft.periodNumber,
    }),
    [seedDraft, state.references, state.rooms],
  );

  const publishedLatest = useMemo(
    () => state.runs.find((r) => r.status === 'PUBLISHED') || null,
    [state.runs],
  );

  const latestValidRun = useMemo(
    () => state.runs.find((r) => r.status !== 'INFEASIBLE') || null,
    [state.runs],
  );

  const filteredRuns = useMemo(() => {
    if (semesterFilter === 'ALL') return state.runs;
    return state.runs.filter((r) => String(r.semesterNumber) === semesterFilter);
  }, [state.runs, semesterFilter]);

  const availableSemesters = useMemo(() => {
    const set = new Set<number>(state.runs.map((r) => r.semesterNumber));
    return Array.from(set).sort((a, b) => a - b);
  }, [state.runs]);

  const handleAddLockedSlot = () => {
    if (
      !resolvedSeedDraft.classId ||
      !resolvedSeedDraft.subjectId ||
      !resolvedSeedDraft.facultyUid ||
      !resolvedSeedDraft.roomId
    ) {
      return;
    }
    setLockedSlots((prev) => [...prev, { ...resolvedSeedDraft }]);
  };

  const handleRemoveLockedSlot = (index: number) => {
    setLockedSlots((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleGenerateRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveDeptId) return;

    const action = await dispatch(
      generateTimetableRun({
        departmentId: effectiveDeptId,
        semesterNumber,
        workingDays,
        periodsPerDay,
        labBlockLength,
        lockedSlots,
        softWeights: {
          minimizeGaps,
          balanceDailyLoad,
          respectPreferredSlots,
        },
      }),
    );

    if (generateTimetableRun.fulfilled.match(action)) {
      navigate(`/hod/timetable-optimizer/workbench/${action.payload.id}`);
    }
  };

  const handleOpenPublishDiff = async (run: TimetableGenerationRun) => {
    setDiffCandidateId(run.id);
    setDiffModalOpen(true);
    await dispatch(fetchRunById(run.id));
    const sibling = findPublishedSiblingRun(state.runs, run);
    if (sibling) {
      await dispatch(fetchPublishedRunComparison(sibling.id));
    }
  };

  const handleConfirmPublish = async (runId: string) => {
    const res = await dispatch(publishTimetableRun(runId));
    if (publishTimetableRun.fulfilled.match(res)) {
      setDiffModalOpen(false);
      setDiffCandidateId(null);
    }
  };

  const diffCandidateRun =
    state.activeRun?.id === diffCandidateId
      ? state.activeRun
      : state.runs.find((r) => r.id === diffCandidateId) || null;
  const diffPublishedSibling = findPublishedSiblingRun(state.runs, diffCandidateRun);
  const resolvedPublishedForDiff =
    diffPublishedSibling && state.publishedRun?.id === diffPublishedSibling.id
      ? state.publishedRun
      : diffPublishedSibling;

  const activeRoomCount = state.rooms.filter((r) => r.isActive).length;

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
      <OptimizerSubNav
        title="Intelligent Timetable Optimizer"
        subtitle="Deterministic constraint-satisfaction scheduling, versioned drafts, and atomic live publishing."
        activeRunId={state.activeRun?.id || latestValidRun?.id}
        error={state.error}
        actionNotice={state.actionNotice}
        onDismissError={() => dispatch(clearOptimizerError())}
        onDismissNotice={() => dispatch(clearActionNotice())}
        rightActions={
          <button
            type="button"
            onClick={() => setShowConfigPanel((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary shadow-sm hover:bg-primary-container"
          >
            <span className="material-symbols-outlined text-[16px]">
              {showConfigPanel ? 'expand_less' : 'bolt'}
            </span>
            <span>{showConfigPanel ? 'Hide Solver Config' : 'New Optimizer Run'}</span>
          </button>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-4 shadow-sm">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Live Published
            </span>
            <span className="material-symbols-outlined text-[18px] text-emerald-600">
              verified
            </span>
          </div>
          <div className="mt-2 font-headline-sm text-2xl font-bold text-on-surface">
            {publishedLatest ? `v${publishedLatest.versionNumber}` : 'None'}
          </div>
          <p className="mt-1 text-xs text-on-surface-variant">
            {publishedLatest
              ? `Semester ${publishedLatest.semesterNumber} • ${formatFitnessScore(publishedLatest.fitnessScore)} fitness`
              : 'No published optimizer version yet'}
          </p>
        </div>

        <div className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-4 shadow-sm">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Latest Fitness
            </span>
            <span className="material-symbols-outlined text-[18px] text-primary">analytics</span>
          </div>
          <div className="mt-2 font-headline-sm text-2xl font-bold text-on-surface">
            {latestValidRun ? formatFitnessScore(latestValidRun.fitnessScore) : '—'}
          </div>
          <p className="mt-1 text-xs text-on-surface-variant">
            {latestValidRun
              ? `${latestValidRun.hardConflictCount} hard clashes • ${latestValidRun.softPenaltyScore} soft penalty`
              : 'Run solver to compute fitness'}
          </p>
        </div>

        <div className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-4 shadow-sm">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Active Rooms
            </span>
            <span className="material-symbols-outlined text-[18px] text-tertiary">
              meeting_room
            </span>
          </div>
          <div className="mt-2 font-headline-sm text-2xl font-bold text-on-surface">
            {activeRoomCount}
          </div>
          <p className="mt-1 text-xs text-on-surface-variant">
            {state.rooms.filter((r) => r.isActive && r.roomType === 'LAB').length} labs •{' '}
            {state.rooms.filter((r) => r.isActive && r.roomType === 'LECTURE').length} lecture halls
          </p>
        </div>

        <div className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-4 shadow-sm">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Faculty Constraints
            </span>
            <span className="material-symbols-outlined text-[18px] text-primary">badge</span>
          </div>
          <div className="mt-2 font-headline-sm text-2xl font-bold text-on-surface">
            {state.availability.length}
          </div>
          <p className="mt-1 text-xs text-on-surface-variant">
            {state.references.faculty.length} department faculty in roster
          </p>
        </div>
      </div>

      {/* Solver Configuration Form */}
      {showConfigPanel && (
        <form
          onSubmit={handleGenerateRun}
          className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/30 pb-4">
            <div>
              <h2 className="font-headline-sm text-lg text-on-surface">
                Configure Deterministic Solver Run
              </h2>
              <p className="text-xs text-on-surface-variant">
                Runs Pigeonhole feasibility pre-flight, MRV + Forward-Checking CSP backtracking, and
                soft-constraint local search.
              </p>
            </div>
            <Link
              to="/hod/timetable-optimizer/rooms"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
            >
              <span className="material-symbols-outlined text-[16px]">tune</span>
              Manage Rooms &amp; Faculty Caps
            </Link>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-on-surface-variant">
                Department ID
              </label>
              <input
                type="text"
                required
                value={effectiveDeptId}
                onChange={(e) => setDepartmentId(e.target.value)}
                placeholder="Department UUID"
                className="w-full rounded-lg border border-outline-variant bg-surface-container-low/40 px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-on-surface-variant">
                Semester Number
              </label>
              <select
                value={semesterNumber}
                onChange={(e) => setSemesterNumber(Number(e.target.value))}
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
              >
                {Array.from({ length: 12 }, (_, idx) => idx + 1).map((sem) => (
                  <option key={sem} value={sem}>
                    Semester {sem}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-on-surface-variant">
                Working Days / Week
              </label>
              <select
                value={workingDays}
                onChange={(e) => setWorkingDays(Number(e.target.value))}
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
              >
                <option value={5}>5 Days (Mon – Fri)</option>
                <option value={6}>6 Days (Mon – Sat)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-on-surface-variant">
                Periods / Day
              </label>
              <input
                type="number"
                min={5}
                max={10}
                value={periodsPerDay}
                onChange={(e) => setPeriodsPerDay(Number(e.target.value))}
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-on-surface-variant">
                Contiguous Lab Block
              </label>
              <select
                value={labBlockLength}
                onChange={(e) => setLabBlockLength(Number(e.target.value))}
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
              >
                <option value={2}>2 Consecutive Periods</option>
                <option value={3}>3 Consecutive Periods</option>
                <option value={4}>4 Consecutive Periods</option>
              </select>
            </div>
          </div>

          {/* Soft Weights */}
          <div className="mt-5 grid grid-cols-1 gap-4 rounded-xl border border-outline-variant/30 bg-surface-container-low/50 p-4 md:grid-cols-3">
            <div>
              <div className="flex justify-between text-xs font-semibold text-on-surface">
                <span>Minimize Schedule Gaps</span>
                <span className="text-primary">{minimizeGaps} / 10</span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                value={minimizeGaps}
                onChange={(e) => setMinimizeGaps(Number(e.target.value))}
                className="mt-2 w-full accent-primary"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs font-semibold text-on-surface">
                <span>Balance Daily Faculty Load</span>
                <span className="text-primary">{balanceDailyLoad} / 10</span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                value={balanceDailyLoad}
                onChange={(e) => setBalanceDailyLoad(Number(e.target.value))}
                className="mt-2 w-full accent-primary"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs font-semibold text-on-surface">
                <span>Respect Preferred Slots</span>
                <span className="text-primary">{respectPreferredSlots} / 10</span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                value={respectPreferredSlots}
                onChange={(e) => setRespectPreferredSlots(Number(e.target.value))}
                className="mt-2 w-full accent-primary"
              />
            </div>
          </div>

          {/* Locked Seed Slots Builder */}
          <div className="mt-5 rounded-xl border border-outline-variant/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">
                  Locked Seed Slots ({lockedSlots.length})
                </h3>
                <p className="text-[11px] text-on-surface-variant">
                  Pin fixed seminars, electives, or mandatory periods before optimization.
                </p>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-7">
              <select
                value={resolvedSeedDraft.classId}
                onChange={(e) => setSeedDraft((p) => ({ ...p, classId: e.target.value }))}
                className="rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 text-xs"
              >
                <option value="">Select Class</option>
                {state.references.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={resolvedSeedDraft.subjectId}
                onChange={(e) => setSeedDraft((p) => ({ ...p, subjectId: e.target.value }))}
                className="rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 text-xs"
              >
                <option value="">Select Subject</option>
                {state.references.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>

              <select
                value={resolvedSeedDraft.facultyUid}
                onChange={(e) => setSeedDraft((p) => ({ ...p, facultyUid: e.target.value }))}
                className="rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 text-xs"
              >
                <option value="">Select Faculty</option>
                {state.references.faculty.map((f) => (
                  <option key={f.uid} value={f.uid}>
                    {f.name}
                  </option>
                ))}
              </select>

              <select
                value={resolvedSeedDraft.roomId}
                onChange={(e) => setSeedDraft((p) => ({ ...p, roomId: e.target.value }))}
                className="rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 text-xs"
              >
                <option value="">Select Room</option>
                {state.rooms
                  .filter((r) => r.isActive)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.roomCode} ({r.roomType})
                    </option>
                  ))}
              </select>

              <select
                value={resolvedSeedDraft.dayOfWeek}
                onChange={(e) =>
                  setSeedDraft((p) => ({ ...p, dayOfWeek: Number(e.target.value) }))
                }
                className="rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 text-xs"
              >
                {Array.from({ length: workingDays }, (_, idx) => idx + 1).map((d) => (
                  <option key={d} value={d}>
                    {DAY_LABELS[d]}
                  </option>
                ))}
              </select>

              <select
                value={resolvedSeedDraft.periodNumber}
                onChange={(e) =>
                  setSeedDraft((p) => ({ ...p, periodNumber: Number(e.target.value) }))
                }
                className="rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 text-xs"
              >
                {Array.from({ length: periodsPerDay }, (_, idx) => idx + 1).map((p) => (
                  <option key={p} value={p}>
                    Period {p}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleAddLockedSlot}
                disabled={
                  !resolvedSeedDraft.classId ||
                  !resolvedSeedDraft.subjectId ||
                  !resolvedSeedDraft.facultyUid ||
                  !resolvedSeedDraft.roomId
                }
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-primary/40 bg-primary-fixed/40 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary-fixed disabled:opacity-45"
              >
                <span className="material-symbols-outlined text-[16px]">lock</span>
                Add Lock
              </button>
            </div>

            {lockedSlots.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {lockedSlots.map((seed, idx) => {
                  const clsName =
                    state.references.classes.find((c) => c.id === seed.classId)?.name ||
                    seed.classId;
                  const subjCode =
                    state.references.subjects.find((s) => s.id === seed.subjectId)?.code ||
                    seed.subjectId;
                  const facName =
                    state.references.faculty.find((f) => f.uid === seed.facultyUid)?.name ||
                    seed.facultyUid;
                  const roomCode =
                    state.rooms.find((r) => r.id === seed.roomId)?.roomCode || seed.roomId;

                  return (
                    <span
                      key={`${seed.classId}-${seed.dayOfWeek}-${seed.periodNumber}-${idx}`}
                      className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-medium text-amber-900"
                    >
                      <span>
                        {clsName} • {subjCode} • {facName} • {roomCode} ({DAY_LABELS[seed.dayOfWeek]}{' '}
                        P{seed.periodNumber})
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveLockedSlot(idx)}
                        className="rounded-full text-amber-800 hover:text-error"
                        aria-label="Remove locked seed slot"
                      >
                        <span className="material-symbols-outlined text-[14px]">close</span>
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
            <button
              type="submit"
              disabled={state.generatingRun || !effectiveDeptId}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-xs font-semibold text-on-primary shadow-sm hover:bg-primary-container disabled:opacity-50"
            >
              {state.generatingRun ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span>Running Feasibility &amp; CSP Solver...</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-[18px]">play_arrow</span>
                  <span>Generate Draft Schedule</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Version History List */}
      <section className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/30 pb-4">
          <div>
            <h2 className="font-headline-sm text-lg text-on-surface">
              Optimization Runs &amp; Version History
            </h2>
            <p className="text-xs text-on-surface-variant">
              Draft versions never affect live student or faculty schedules until explicitly
              published.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={semesterFilter}
              onChange={(e) => setSemesterFilter(e.target.value)}
              className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-xs text-on-surface"
            >
              <option value="ALL">All Semesters</option>
              {availableSemesters.map((sem) => (
                <option key={sem} value={String(sem)}>
                  Semester {sem}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => dispatch(fetchRuns({ departmentId: effectiveDeptId || undefined }))}
              className="inline-flex items-center gap-1 rounded-lg border border-outline-variant px-3 py-1.5 text-xs font-semibold text-on-surface hover:bg-surface-container-low"
            >
              <span className="material-symbols-outlined text-[15px]">refresh</span>
              Refresh
            </button>
          </div>
        </div>

        {state.loadingRuns ? (
          <div className="flex items-center justify-center py-12">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : filteredRuns.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <span className="material-symbols-outlined mb-2 text-4xl text-outline">
              calendar_view_week
            </span>
            <h3 className="font-headline-sm text-base text-on-surface">No Optimizer Runs Yet</h3>
            <p className="mt-1 max-w-md text-xs text-on-surface-variant">
              Configure your semester parameters above and run the deterministic CSP solver to
              generate your first conflict-free draft timetable.
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-outline-variant/40 bg-surface-container-low text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                  <th className="px-3 py-2.5">Version</th>
                  <th className="px-3 py-2.5">Semester</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Fitness</th>
                  <th className="px-3 py-2.5">Hard Clashes</th>
                  <th className="px-3 py-2.5">Soft Penalty</th>
                  <th className="px-3 py-2.5">Created</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/30">
                {filteredRuns.map((run) => (
                  <tr key={run.id} className="hover:bg-surface-container-low/40">
                    <td className="px-3 py-3 font-bold text-on-surface">v{run.versionNumber}</td>
                    <td className="px-3 py-3 text-on-surface-variant">
                      Sem {run.semesterNumber} ({run.solverConfig?.workingDays ?? 5}d ×{' '}
                      {run.solverConfig?.periodsPerDay ?? 7}p)
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge label={run.status} variant={getRunStatusVariant(run.status)} />
                    </td>
                    <td className="px-3 py-3 font-semibold text-on-surface">
                      {formatFitnessScore(run.fitnessScore)}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`font-bold ${
                          run.hardConflictCount > 0 ? 'text-error' : 'text-emerald-700'
                        }`}
                      >
                        {run.hardConflictCount}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-on-surface-variant">{run.softPenaltyScore}</td>
                    <td className="px-3 py-3 text-on-surface-variant">
                      {new Date(run.createdAt).toLocaleString()}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {run.status === 'INFEASIBLE' ? (
                          <button
                            type="button"
                            onClick={() =>
                              dispatch(
                                openFeasibilityModal(
                                  run.conflictDiagnostics || {
                                    summary: `Version v${run.versionNumber} could not be solved under the configured hard constraints.`,
                                  },
                                ),
                              )
                            }
                            className="rounded-lg border border-error/40 bg-error-container/40 px-2.5 py-1 text-[11px] font-semibold text-on-error-container hover:bg-error-container"
                          >
                            Diagnostics
                          </button>
                        ) : (
                          <Link
                            to={`/hod/timetable-optimizer/workbench/${run.id}`}
                            className="rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1 text-[11px] font-semibold text-on-surface hover:bg-surface-container-low"
                          >
                            Workbench
                          </Link>
                        )}

                        {(run.status === 'DRAFT' || run.status === 'VALIDATED') && (
                          <button
                            type="button"
                            onClick={() => handleOpenPublishDiff(run)}
                            className="rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-on-primary hover:bg-primary-container"
                          >
                            Compare &amp; Publish
                          </button>
                        )}

                        {run.status === 'SUPERSEDED' && (
                          <button
                            type="button"
                            disabled={state.publishing}
                            onClick={() => dispatch(rollbackTimetableRun(run.id))}
                            className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                          >
                            Rollback
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <FeasibilityErrorModal
        isOpen={state.feasibilityModalOpen}
        diagnostics={state.feasibilityDiagnostics}
        onClose={() => dispatch(closeFeasibilityModal())}
      />

      <VersionDiffModal
        isOpen={diffModalOpen}
        candidateRun={diffCandidateRun}
        publishedRun={resolvedPublishedForDiff}
        publishing={state.publishing}
        onConfirmPublish={handleConfirmPublish}
        onClose={() => {
          setDiffModalOpen(false);
          setDiffCandidateId(null);
        }}
      />
    </div>
  );
};
