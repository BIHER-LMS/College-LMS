import React, { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import type { AppDispatch } from '../../../store';
import { OptimizerSubNav } from '../components/OptimizerSubNav';
import {
  clearActionNotice,
  clearOptimizerError,
  createSubstitution,
  deleteSubstitution,
  fetchDepartmentReferences,
  fetchSubstitutionCandidates,
  fetchSubstitutions,
  selectTimetableOptimizer,
} from '../store/timetableOptimizerSlice';
import {
  getStoredDepartmentId,
  getSubstitutionStatusVariant,
} from '../utils/optimizerHelpers';

interface SubstitutionsPageProps {
  mode?: 'hod' | 'faculty';
}

function getTodayIso(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60_000);
  return local.toISOString().slice(0, 10);
}

export const SubstitutionsPage: React.FC<SubstitutionsPageProps> = ({ mode = 'hod' }) => {
  const dispatch = useDispatch<AppDispatch>();
  const state = useSelector(selectTimetableOptimizer);
  const storedDeptId = useMemo(() => getStoredDepartmentId(), []);

  const [selectedDate, setSelectedDate] = useState(getTodayIso);
  const [classIdInput, setClassId] = useState('');
  const [subjectIdInput, setSubjectId] = useState('');
  const [periodNumber, setPeriodNumber] = useState(1);
  const [absentFacultyInput, setAbsentFacultyUid] = useState('');
  const [manualSubstituteUid, setManualSubstituteUid] = useState('');
  const [searchedOnce, setSearchedOnce] = useState(false);

  const classId = classIdInput || (mode === 'hod' ? state.references.classes[0]?.id || '' : '');
  const subjectId =
    subjectIdInput || (mode === 'hod' ? state.references.subjects[0]?.id || '' : '');
  const absentFacultyUid =
    absentFacultyInput || (mode === 'hod' ? state.references.faculty[0]?.uid || '' : '');

  useEffect(() => {
    if (mode === 'hod') {
      dispatch(fetchDepartmentReferences(storedDeptId));
    }
    dispatch(
      fetchSubstitutions({
        date: selectedDate,
        departmentId: mode === 'hod' ? storedDeptId || undefined : undefined,
      }),
    );
  }, [dispatch, mode, selectedDate, storedDeptId]);

  const handleFindCandidates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classId || !subjectId || !selectedDate) return;
    setSearchedOnce(true);
    await dispatch(
      fetchSubstitutionCandidates({
        date: selectedDate,
        classId,
        subjectId,
        periodNumber,
        absentFacultyUid: absentFacultyUid || undefined,
      }),
    );
  };

  const handleAssignSubstitute = async (substituteFacultyUid: string) => {
    if (!classId || !subjectId || !absentFacultyUid || !substituteFacultyUid) return;
    await dispatch(
      createSubstitution({
        departmentId: state.references.departmentId || storedDeptId || undefined,
        classId,
        subjectId,
        substitutionDate: selectedDate,
        periodNumber,
        absentFacultyUid,
        substituteFacultyUid,
      }),
    );
  };

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
      <OptimizerSubNav
        mode={mode}
        title={mode === 'faculty' ? 'My Faculty Substitutions' : 'Daily Faculty Substitutions'}
        subtitle={
          mode === 'faculty'
            ? 'Review date-specific class coverage assignments and periods covered on your behalf.'
            : 'Discover conflict-free qualified faculty ranked by lowest weekly load and assign zero-clash substitutions.'
        }
        error={state.error}
        actionNotice={state.actionNotice}
        onDismissError={() => dispatch(clearOptimizerError())}
        onDismissNotice={() => dispatch(clearActionNotice())}
        rightActions={
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-on-surface-variant">Date:</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-xs font-semibold text-on-surface"
            />
          </div>
        }
      />

      {mode === 'hod' && (
        <section className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-6 shadow-sm">
          <div className="border-b border-outline-variant/30 pb-3">
            <h2 className="font-headline-sm text-lg text-on-surface">
              Find Qualified Free Substitute
            </h2>
            <p className="text-xs text-on-surface-variant">
              Checks active published timetables, existing substitutions, and faculty constraints on{' '}
              <strong>{selectedDate}</strong> for zero clashes.
            </p>
          </div>

          <form
            onSubmit={handleFindCandidates}
            className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            <div>
              <label className="mb-1 block text-xs font-semibold text-on-surface-variant">
                Class
              </label>
              <select
                required
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
              >
                <option value="">Select Class</option>
                {state.references.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-on-surface-variant">
                Subject
              </label>
              <select
                required
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
              >
                <option value="">Select Subject</option>
                {state.references.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-on-surface-variant">
                Period Number
              </label>
              <select
                value={periodNumber}
                onChange={(e) => setPeriodNumber(Number(e.target.value))}
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
              >
                {Array.from({ length: 10 }, (_, idx) => idx + 1).map((p) => (
                  <option key={p} value={p}>
                    Period {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-on-surface-variant">
                Absent Faculty
              </label>
              <select
                required
                value={absentFacultyUid}
                onChange={(e) => setAbsentFacultyUid(e.target.value)}
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
              >
                <option value="">Select Absent Faculty</option>
                {state.references.faculty.map((f) => (
                  <option key={f.uid} value={f.uid}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={state.loadingCandidates || !classId || !subjectId}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary shadow-sm hover:bg-primary-container disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[16px]">person_search</span>
                <span>{state.loadingCandidates ? 'Checking...' : 'Find Free Faculty'}</span>
              </button>
            </div>
          </form>

          {/* Ranked Candidates */}
          {searchedOnce && (
            <div className="mt-5 space-y-3 border-t border-outline-variant/30 pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                Suggested Substitute Candidates ({state.substituteCandidates.length})
              </h3>

              {state.loadingCandidates ? (
                <div className="flex items-center justify-center py-6">
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                </div>
              ) : state.substituteCandidates.length > 0 ? (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {state.substituteCandidates.map((cand) => (
                    <div
                      key={cand.facultyUid}
                      className="flex flex-col justify-between rounded-xl border border-emerald-200 bg-emerald-50/40 p-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-on-surface">
                              {cand.facultyName}
                            </div>
                            <div className="text-[11px] text-on-surface-variant">
                              {cand.designation || cand.email || cand.facultyUid}
                            </div>
                          </div>
                          {cand.teachesSubject && (
                            <StatusBadge label="Qualified" variant="success" />
                          )}
                        </div>
                        <div className="mt-2.5 flex flex-wrap gap-3 text-[11px] text-on-surface-variant">
                          <span>
                            Weekly: <strong>{cand.weeklyPeriodsAssigned}</strong>/
                            {cand.maxPeriodsPerWeek}
                          </span>
                          <span>
                            Today: <strong>{cand.dayPeriodsAssigned}</strong>/{cand.maxPeriodsPerDay}
                          </span>
                        </div>
                        {cand.reason && (
                          <p className="mt-1.5 text-[11px] text-emerald-800">{cand.reason}</p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={state.savingSubstitution || !cand.isFreeAtPeriod}
                        onClick={() => handleAssignSubstitute(cand.facultyUid)}
                        className="mt-3 w-full rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {cand.isFreeAtPeriod ? 'Assign Substitute' : 'Busy at This Period'}
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-low p-4 text-xs">
                  <span className="text-on-surface-variant">
                    No ranked suggestions returned for this slot. You can directly assign a
                    department faculty member (server validates zero clashes):
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      value={manualSubstituteUid}
                      onChange={(e) => setManualSubstituteUid(e.target.value)}
                      className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-xs"
                    >
                      <option value="">Select Substitute Faculty</option>
                      {state.references.faculty
                        .filter((f) => f.uid !== absentFacultyUid)
                        .map((f) => (
                          <option key={f.uid} value={f.uid}>
                            {f.name}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={!manualSubstituteUid || state.savingSubstitution}
                      onClick={() => handleAssignSubstitute(manualSubstituteUid)}
                      className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-on-primary disabled:opacity-50"
                    >
                      Assign
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Substitutions Table */}
      <section className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-6 shadow-sm">
        <div className="flex items-center justify-between border-b border-outline-variant/30 pb-3">
          <div>
            <h2 className="font-headline-sm text-lg text-on-surface">
              Scheduled Substitutions ({selectedDate})
            </h2>
            <p className="text-xs text-on-surface-variant">
              Verified clash-free faculty coverage assignments.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              dispatch(
                fetchSubstitutions({
                  date: selectedDate,
                  departmentId: mode === 'hod' ? storedDeptId || undefined : undefined,
                }),
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-outline-variant px-3 py-1.5 text-xs font-semibold text-on-surface hover:bg-surface-container-low"
          >
            <span className="material-symbols-outlined text-[15px]">refresh</span>
            Refresh
          </button>
        </div>

        {state.loadingSubstitutions ? (
          <div className="flex items-center justify-center py-12">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : state.substitutions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <span className="material-symbols-outlined mb-2 text-4xl text-outline">swap_horiz</span>
            <h3 className="font-headline-sm text-base text-on-surface">
              No Substitutions for {selectedDate}
            </h3>
            <p className="mt-1 max-w-md text-xs text-on-surface-variant">
              {mode === 'faculty'
                ? 'You have no substitution assignments recorded for this date.'
                : 'Use the substitution finder above whenever a faculty member is on leave or unavailable.'}
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-outline-variant/40 bg-surface-container-low text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Period</th>
                  <th className="px-3 py-2.5">Class</th>
                  <th className="px-3 py-2.5">Subject</th>
                  <th className="px-3 py-2.5">Absent Faculty</th>
                  <th className="px-3 py-2.5">Substitute Faculty</th>
                  <th className="px-3 py-2.5">Status</th>
                  {mode === 'hod' && <th className="px-3 py-2.5 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/30">
                {state.substitutions.map((sub) => (
                  <tr key={sub.id} className="hover:bg-surface-container-low/40">
                    <td className="px-3 py-3 font-medium text-on-surface">
                      {sub.substitutionDate.slice(0, 10)}
                    </td>
                    <td className="px-3 py-3 font-semibold text-primary">
                      Period {sub.periodNumber}
                    </td>
                    <td className="px-3 py-3 text-on-surface">{sub.className || sub.classId}</td>
                    <td className="px-3 py-3 text-on-surface-variant">
                      {sub.subjectCode || sub.subjectName || sub.subjectId}
                    </td>
                    <td className="px-3 py-3 text-on-surface-variant">
                      {sub.absentFacultyName || sub.absentFacultyUid}
                    </td>
                    <td className="px-3 py-3 font-semibold text-on-surface">
                      {sub.substituteFacultyName || sub.substituteFacultyUid}
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge
                        label={sub.status}
                        variant={getSubstitutionStatusVariant(sub.status)}
                      />
                    </td>
                    {mode === 'hod' && (
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => dispatch(deleteSubstitution(sub.id))}
                          className="rounded-lg border border-error/30 px-2.5 py-1 text-[11px] font-semibold text-error hover:bg-error-container"
                        >
                          Cancel
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
