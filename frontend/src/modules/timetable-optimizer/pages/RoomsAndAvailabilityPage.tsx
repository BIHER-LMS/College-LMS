import React, { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { auth } from '../../../config/firebase';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import type { AppDispatch } from '../../../store';
import { OptimizerSubNav } from '../components/OptimizerSubNav';
import {
  clearActionNotice,
  clearOptimizerError,
  createRoom,
  fetchAvailability,
  fetchDepartmentReferences,
  fetchRooms,
  saveAvailability,
  selectTimetableOptimizer,
  updateRoom,
} from '../store/timetableOptimizerSlice';
import {
  DAY_LABELS,
  DAY_SHORT_LABELS,
  type AcademicRoom,
  type DayPeriodCoord,
  type RoomType,
} from '../types/timetableOptimizer.types';
import { getStoredDepartmentId } from '../utils/optimizerHelpers';

interface RoomsAndAvailabilityPageProps {
  mode?: 'hod' | 'faculty';
}

type CellPreference = 'NEUTRAL' | 'PREFERRED' | 'UNAVAILABLE';

function hasCoord(list: DayPeriodCoord[], day: number, period: number): boolean {
  return list.some((c) => c.dayOfWeek === day && c.periodNumber === period);
}

export const RoomsAndAvailabilityPage: React.FC<RoomsAndAvailabilityPageProps> = ({
  mode = 'hod',
}) => {
  const dispatch = useDispatch<AppDispatch>();
  const state = useSelector(selectTimetableOptimizer);
  const storedDeptId = useMemo(() => getStoredDepartmentId(), []);

  const [activeTab, setActiveTab] = useState<'rooms' | 'availability'>(
    mode === 'faculty' ? 'availability' : 'rooms',
  );

  // Room filter & modal state
  const [roomSearch, setRoomSearch] = useState('');
  const [roomTypeFilter, setRoomTypeFilter] = useState<'ALL' | RoomType>('ALL');
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<AcademicRoom | null>(null);
  const [roomForm, setRoomForm] = useState({
    roomCode: '',
    building: '',
    roomType: 'LECTURE' as RoomType,
    capacity: 60,
    equipmentInput: '',
    isActive: true,
  });

  // Faculty availability matrix state
  const [selectedFacultyUid, setSelectedFacultyUid] = useState<string>('');
  const [draftByFaculty, setDraftByFaculty] = useState<
    Record<
      string,
      {
        maxPeriodsPerDay: number;
        maxPeriodsPerWeek: number;
        maxConsecutive: number;
        unavailableSlots: DayPeriodCoord[];
        preferredSlots: DayPeriodCoord[];
      }
    >
  >({});
  const [matrixDays, setMatrixDays] = useState(5);
  const [matrixPeriods, setMatrixPeriods] = useState(7);

  useEffect(() => {
    if (mode === 'hod') {
      dispatch(fetchDepartmentReferences(storedDeptId));
      dispatch(fetchRooms({ departmentId: storedDeptId || undefined }));
      dispatch(fetchAvailability({ departmentId: storedDeptId || undefined }));
    } else {
      dispatch(fetchAvailability());
    }
  }, [dispatch, mode, storedDeptId]);

  const facultyDirectory = useMemo(() => {
    const map = new Map<
      string,
      { uid: string; name: string; email?: string; designation?: string }
    >();
    for (const fac of state.references.faculty) {
      map.set(fac.uid, fac);
    }
    for (const av of state.availability) {
      if (!map.has(av.facultyUid)) {
        map.set(av.facultyUid, {
          uid: av.facultyUid,
          name: av.facultyName || av.facultyUid,
          email: av.facultyEmail,
          designation: av.designation,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [state.references.faculty, state.availability]);

  const effectiveFacultyUid = useMemo(() => {
    if (mode === 'faculty') {
      return auth.currentUser?.uid || state.availability[0]?.facultyUid || '__self__';
    }
    if (facultyDirectory.some((f) => f.uid === selectedFacultyUid)) {
      return selectedFacultyUid;
    }
    return facultyDirectory[0]?.uid || '';
  }, [mode, facultyDirectory, state.availability, selectedFacultyUid]);

  const currentAvailability = useMemo(() => {
    const draft = draftByFaculty[effectiveFacultyUid];
    if (draft) return draft;
    const record =
      mode === 'faculty'
        ? state.availability.find((a) => a.facultyUid === effectiveFacultyUid) ||
          state.availability[0]
        : state.availability.find((a) => a.facultyUid === effectiveFacultyUid);
    return {
      maxPeriodsPerDay: record?.maxPeriodsPerDay ?? 4,
      maxPeriodsPerWeek: record?.maxPeriodsPerWeek ?? 18,
      maxConsecutive: record?.maxConsecutive ?? 2,
      unavailableSlots: record?.unavailableSlots || [],
      preferredSlots: record?.preferredSlots || [],
    };
  }, [draftByFaculty, effectiveFacultyUid, mode, state.availability]);

  const {
    maxPeriodsPerDay,
    maxPeriodsPerWeek,
    maxConsecutive,
    unavailableSlots,
    preferredSlots,
  } = currentAvailability;

  const updateCurrentDraft = (
    patch: Partial<{
      maxPeriodsPerDay: number;
      maxPeriodsPerWeek: number;
      maxConsecutive: number;
      unavailableSlots: DayPeriodCoord[];
      preferredSlots: DayPeriodCoord[];
    }>,
  ) => {
    setDraftByFaculty((prev) => ({
      ...prev,
      [effectiveFacultyUid]: {
        ...(prev[effectiveFacultyUid] || currentAvailability),
        ...patch,
      },
    }));
  };

  const filteredRooms = useMemo(() => {
    return state.rooms.filter((room) => {
      if (roomTypeFilter !== 'ALL' && room.roomType !== roomTypeFilter) return false;
      if (roomSearch.trim()) {
        const q = roomSearch.toLowerCase();
        const hay = `${room.roomCode} ${room.building} ${room.equipmentTags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.rooms, roomTypeFilter, roomSearch]);

  const openCreateRoom = () => {
    setEditingRoom(null);
    setRoomForm({
      roomCode: '',
      building: '',
      roomType: 'LECTURE',
      capacity: 60,
      equipmentInput: 'Projector, Whiteboard',
      isActive: true,
    });
    setRoomModalOpen(true);
  };

  const openEditRoom = (room: AcademicRoom) => {
    setEditingRoom(room);
    setRoomForm({
      roomCode: room.roomCode,
      building: room.building,
      roomType: room.roomType,
      capacity: room.capacity,
      equipmentInput: (room.equipmentTags || []).join(', '),
      isActive: room.isActive,
    });
    setRoomModalOpen(true);
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const equipmentTags = roomForm.equipmentInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (editingRoom) {
      const res = await dispatch(
        updateRoom({
          roomId: editingRoom.id,
          payload: {
            roomCode: roomForm.roomCode.trim(),
            building: roomForm.building.trim(),
            roomType: roomForm.roomType,
            capacity: Number(roomForm.capacity),
            equipmentTags,
            isActive: roomForm.isActive,
          },
        }),
      );
      if (updateRoom.fulfilled.match(res)) setRoomModalOpen(false);
    } else {
      const res = await dispatch(
        createRoom({
          departmentId: state.references.departmentId || storedDeptId || undefined,
          roomCode: roomForm.roomCode.trim(),
          building: roomForm.building.trim(),
          roomType: roomForm.roomType,
          capacity: Number(roomForm.capacity),
          equipmentTags,
          isActive: roomForm.isActive,
        }),
      );
      if (createRoom.fulfilled.match(res)) setRoomModalOpen(false);
    }
  };

  const getCellState = (day: number, period: number): CellPreference => {
    if (hasCoord(unavailableSlots, day, period)) return 'UNAVAILABLE';
    if (hasCoord(preferredSlots, day, period)) return 'PREFERRED';
    return 'NEUTRAL';
  };

  const configuredUidSet = useMemo(
    () =>
      new Set(
        state.availability
          .filter((a) => a.isConfigured !== false)
          .map((a) => a.facultyUid),
      ),
    [state.availability],
  );

  const isSelectedConfigured = configuredUidSet.has(effectiveFacultyUid);

  const capValidationError = useMemo(() => {
    if (maxPeriodsPerDay > maxPeriodsPerWeek) {
      return 'Max Periods / Day cannot exceed Max Periods / Week.';
    }
    if (maxConsecutive > maxPeriodsPerDay) {
      return 'Max Consecutive Periods cannot exceed Max Periods / Day.';
    }
    return null;
  }, [maxPeriodsPerDay, maxPeriodsPerWeek, maxConsecutive]);

  const availableMatrixSlots = useMemo(() => {
    const blockedInMatrix = unavailableSlots.filter(
      (s) => s.dayOfWeek <= matrixDays && s.periodNumber <= matrixPeriods,
    ).length;
    return matrixDays * matrixPeriods - blockedInMatrix;
  }, [unavailableSlots, matrixDays, matrixPeriods]);

  const applyBatchCoords = (
    coords: DayPeriodCoord[],
    targetState: CellPreference,
  ) => {
    const coordKeys = new Set(coords.map((c) => `${c.dayOfWeek}:${c.periodNumber}`));
    const filteredPreferred = preferredSlots.filter(
      (c) => !coordKeys.has(`${c.dayOfWeek}:${c.periodNumber}`),
    );
    const filteredUnavailable = unavailableSlots.filter(
      (c) => !coordKeys.has(`${c.dayOfWeek}:${c.periodNumber}`),
    );

    if (targetState === 'PREFERRED') {
      updateCurrentDraft({
        preferredSlots: [...filteredPreferred, ...coords],
        unavailableSlots: filteredUnavailable,
      });
    } else if (targetState === 'UNAVAILABLE') {
      updateCurrentDraft({
        preferredSlots: filteredPreferred,
        unavailableSlots: [...filteredUnavailable, ...coords],
      });
    } else {
      updateCurrentDraft({
        preferredSlots: filteredPreferred,
        unavailableSlots: filteredUnavailable,
      });
    }
  };

  const toggleDayRow = (day: number) => {
    const rowCoords: DayPeriodCoord[] = Array.from({ length: matrixPeriods }, (_, idx) => ({
      dayOfWeek: day,
      periodNumber: idx + 1,
    }));
    const allUnavailable = rowCoords.every((c) => getCellState(c.dayOfWeek, c.periodNumber) === 'UNAVAILABLE');
    const allPreferred = rowCoords.every((c) => getCellState(c.dayOfWeek, c.periodNumber) === 'PREFERRED');
    const nextState: CellPreference = allPreferred
      ? 'UNAVAILABLE'
      : allUnavailable
        ? 'NEUTRAL'
        : 'PREFERRED';
    applyBatchCoords(rowCoords, nextState);
  };

  const togglePeriodColumn = (period: number) => {
    const colCoords: DayPeriodCoord[] = Array.from({ length: matrixDays }, (_, idx) => ({
      dayOfWeek: idx + 1,
      periodNumber: period,
    }));
    const allUnavailable = colCoords.every((c) => getCellState(c.dayOfWeek, c.periodNumber) === 'UNAVAILABLE');
    const allPreferred = colCoords.every((c) => getCellState(c.dayOfWeek, c.periodNumber) === 'PREFERRED');
    const nextState: CellPreference = allPreferred
      ? 'UNAVAILABLE'
      : allUnavailable
        ? 'NEUTRAL'
        : 'PREFERRED';
    applyBatchCoords(colCoords, nextState);
  };

  const cycleCellState = (day: number, period: number) => {
    const current = getCellState(day, period);
    const withoutCoord = (list: DayPeriodCoord[]) =>
      list.filter((c) => !(c.dayOfWeek === day && c.periodNumber === period));

    if (current === 'NEUTRAL') {
      updateCurrentDraft({
        preferredSlots: [...withoutCoord(preferredSlots), { dayOfWeek: day, periodNumber: period }],
        unavailableSlots: withoutCoord(unavailableSlots),
      });
    } else if (current === 'PREFERRED') {
      updateCurrentDraft({
        preferredSlots: withoutCoord(preferredSlots),
        unavailableSlots: [...withoutCoord(unavailableSlots), { dayOfWeek: day, periodNumber: period }],
      });
    } else {
      updateCurrentDraft({
        preferredSlots: withoutCoord(preferredSlots),
        unavailableSlots: withoutCoord(unavailableSlots),
      });
    }
  };

  const handleSaveAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    if (capValidationError) return;
    const deptId = state.references.departmentId || storedDeptId || undefined;
    const res = await dispatch(
      saveAvailability({
        facultyUid: mode === 'faculty' ? undefined : effectiveFacultyUid,
        isSelf: mode === 'faculty',
        payload: {
          departmentId: deptId,
          facultyUid: mode === 'faculty' ? undefined : effectiveFacultyUid,
          maxPeriodsPerDay: Number(maxPeriodsPerDay),
          maxPeriodsPerWeek: Number(maxPeriodsPerWeek),
          maxConsecutive: Number(maxConsecutive),
          unavailableSlots,
          preferredSlots,
        },
      }),
    );
    if (saveAvailability.fulfilled.match(res)) {
      setDraftByFaculty((prev) => {
        const next = { ...prev };
        delete next[effectiveFacultyUid];
        return next;
      });
    }
  };

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
      <OptimizerSubNav
        mode={mode}
        title={
          mode === 'faculty'
            ? 'My Teaching Availability & Preferences'
            : 'Rooms & Faculty Constraint Matrix'
        }
        subtitle={
          mode === 'faculty'
            ? 'Configure your daily workload caps, preferred slots, and unavailable periods for deterministic scheduling.'
            : 'Manage physical lecture/lab room capacities and faculty availability constraints before generating runs.'
        }
        error={state.error}
        actionNotice={state.actionNotice}
        onDismissError={() => dispatch(clearOptimizerError())}
        onDismissNotice={() => dispatch(clearActionNotice())}
        rightActions={
          mode === 'hod' && activeTab === 'rooms' ? (
            <button
              type="button"
              onClick={openCreateRoom}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary shadow-sm hover:bg-primary-container"
            >
              <span className="material-symbols-outlined text-[16px]">add</span>
              Add Academic Room
            </button>
          ) : undefined
        }
      />

      {mode === 'hod' && (
        <div className="inline-flex w-fit rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setActiveTab('rooms')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'rooms'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">meeting_room</span>
            Physical Rooms ({state.rooms.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('availability')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'availability'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">event_available</span>
            Faculty Availability Matrix ({facultyDirectory.length})
          </button>
        </div>
      )}

      {/* TAB 1: ROOMS INVENTORY */}
      {mode === 'hod' && activeTab === 'rooms' && (
        <section className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/30 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={roomSearch}
                onChange={(e) => setRoomSearch(e.target.value)}
                placeholder="Search room code, building, equipment..."
                className="w-64 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
              />
              <select
                value={roomTypeFilter}
                onChange={(e) => setRoomTypeFilter(e.target.value as 'ALL' | RoomType)}
                className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-xs font-semibold text-on-surface"
              >
                <option value="ALL">All Room Types</option>
                <option value="LECTURE">Lecture Halls</option>
                <option value="LAB">Laboratories</option>
                <option value="SEMINAR">Seminar Rooms</option>
              </select>
            </div>
            <span className="text-xs text-on-surface-variant">
              Showing {filteredRooms.length} of {state.rooms.length} room(s)
            </span>
          </div>

          {state.loadingRooms ? (
            <div className="flex items-center justify-center py-12">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            </div>
          ) : filteredRooms.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <span className="material-symbols-outlined mb-2 text-4xl text-outline">
                meeting_room
              </span>
              <h3 className="font-headline-sm text-base text-on-surface">No Rooms Found</h3>
              <p className="mt-1 max-w-md text-xs text-on-surface-variant">
                Register lecture halls and labs with accurate capacities so the CSP solver can
                allocate conflict-free rooms.
              </p>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredRooms.map((room) => (
                <div
                  key={room.id}
                  className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                    room.isActive
                      ? 'border-outline-variant/50 bg-surface-container-lowest'
                      : 'border-outline-variant/30 bg-surface-container-low/60 opacity-75'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-base font-bold text-on-surface">
                          {room.roomCode}
                        </span>
                        <p className="text-xs text-on-surface-variant">{room.building}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge
                          label={room.roomType}
                          variant={
                            room.roomType === 'LAB'
                              ? 'info'
                              : room.roomType === 'SEMINAR'
                                ? 'warning'
                                : 'neutral'
                          }
                        />
                        <StatusBadge
                          label={room.isActive ? 'ACTIVE' : 'INACTIVE'}
                          variant={room.isActive ? 'success' : 'neutral'}
                        />
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-2 text-xs text-on-surface">
                      <span className="material-symbols-outlined text-[16px] text-primary">
                        groups
                      </span>
                      <span>
                        Seating Capacity: <strong>{room.capacity}</strong>
                      </span>
                    </div>

                    {room.equipmentTags.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {room.equipmentTags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-md bg-surface-container px-2 py-0.5 text-[10px] font-medium text-on-surface-variant"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-end gap-2 border-t border-outline-variant/30 pt-3">
                    <button
                      type="button"
                      disabled={state.savingRoom}
                      onClick={() =>
                        dispatch(
                          updateRoom({
                            roomId: room.id,
                            payload: { isActive: !room.isActive },
                          }),
                        )
                      }
                      className="rounded-lg border border-outline-variant px-2.5 py-1 text-[11px] font-semibold text-on-surface hover:bg-surface-container-low"
                    >
                      {room.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditRoom(room)}
                      className="rounded-lg bg-surface-container px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary-fixed"
                    >
                      Edit Room
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: FACULTY AVAILABILITY MATRIX */}
      {(mode === 'faculty' || activeTab === 'availability') && (
        <form
          onSubmit={handleSaveAvailability}
          className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-outline-variant/30 pb-4">
            <div>
              <h2 className="font-headline-sm text-lg text-on-surface">
                {mode === 'faculty'
                  ? 'Personal Availability & Workload Limits'
                  : 'Faculty Constraint & Preference Matrix'}
              </h2>
              <p className="text-xs text-on-surface-variant">
                Click matrix cells to cycle between Neutral, Preferred (soft reward), and
                Unavailable (strict hard block).
              </p>
            </div>

            {mode === 'hod' && (
              <div className="min-w-[280px]">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-semibold uppercase text-on-surface-variant">
                    Select Department Faculty ({configuredUidSet.size}/{facultyDirectory.length}{' '}
                    configured)
                  </label>
                  <StatusBadge
                    label={isSelectedConfigured ? 'Configured' : 'Default'}
                    variant={isSelectedConfigured ? 'success' : 'neutral'}
                  />
                </div>
                <select
                  value={effectiveFacultyUid}
                  onChange={(e) => setSelectedFacultyUid(e.target.value)}
                  className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xs font-semibold text-on-surface focus:border-primary focus:outline-none"
                >
                  {facultyDirectory.length === 0 ? (
                    <option value="">No faculty found</option>
                  ) : (
                    facultyDirectory.map((f) => (
                      <option key={f.uid} value={f.uid}>
                        {f.name} {f.designation ? `(${f.designation})` : ''}{' '}
                        {configuredUidSet.has(f.uid) ? '✓' : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}
          </div>

          {/* Numeric Workload Caps */}
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-on-surface-variant">
                Max Periods / Day
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={maxPeriodsPerDay}
                onChange={(e) => updateCurrentDraft({ maxPeriodsPerDay: Number(e.target.value) })}
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-on-surface-variant">
                Max Periods / Week
              </label>
              <input
                type="number"
                min={1}
                max={42}
                value={maxPeriodsPerWeek}
                onChange={(e) => updateCurrentDraft({ maxPeriodsPerWeek: Number(e.target.value) })}
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-on-surface-variant">
                Max Consecutive Periods
              </label>
              <input
                type="number"
                min={1}
                max={6}
                value={maxConsecutive}
                onChange={(e) => updateCurrentDraft({ maxConsecutive: Number(e.target.value) })}
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-on-surface-variant">
                Matrix Days
              </label>
              <select
                value={matrixDays}
                onChange={(e) => setMatrixDays(Number(e.target.value))}
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
              >
                <option value={5}>5 Days (Mon–Fri)</option>
                <option value={6}>6 Days (Mon–Sat)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-on-surface-variant">
                Matrix Periods
              </label>
              <select
                value={matrixPeriods}
                onChange={(e) => setMatrixPeriods(Number(e.target.value))}
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
              >
                {[6, 7, 8, 9, 10].map((p) => (
                  <option key={p} value={p}>
                    {p} Periods / Day
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Inline Constraint & Capacity Checks */}
          {capValidationError && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-error/30 bg-error-container px-4 py-2.5 text-xs font-medium text-on-error-container">
              <span className="material-symbols-outlined text-[16px] text-error">error</span>
              <span>{capValidationError}</span>
            </div>
          )}
          {!capValidationError && availableMatrixSlots < maxPeriodsPerWeek && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
              <span className="material-symbols-outlined text-[16px] text-amber-600">warning</span>
              <span>
                Only <strong>{availableMatrixSlots}</strong> open slots remain in the matrix,
                which is below the weekly cap of <strong>{maxPeriodsPerWeek}</strong> periods.
              </span>
            </div>
          )}

          {/* Legend & Bulk Presets */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-outline-variant bg-surface-container-lowest" />
                Available (Default)
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                <span className="h-3 w-3 rounded border border-emerald-400 bg-emerald-100" />
                Preferred ({preferredSlots.length})
              </span>
              <span className="inline-flex items-center gap-1.5 text-error">
                <span className="h-3 w-3 rounded border border-error/50 bg-error-container" />
                Unavailable / Blocked ({unavailableSlots.length})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const morningCoords: DayPeriodCoord[] = [];
                  for (let d = 1; d <= matrixDays; d += 1) {
                    for (let p = 1; p <= Math.min(2, matrixPeriods); p += 1) {
                      morningCoords.push({ dayOfWeek: d, periodNumber: p });
                    }
                  }
                  applyBatchCoords(morningCoords, 'UNAVAILABLE');
                }}
                className="rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1 text-[11px] font-semibold text-on-surface hover:bg-surface-container-low"
              >
                Block Mornings (P1–P2)
              </button>
              <button
                type="button"
                onClick={() => {
                  const forenoonCoords: DayPeriodCoord[] = [];
                  for (let d = 1; d <= matrixDays; d += 1) {
                    for (let p = 1; p <= Math.min(4, matrixPeriods); p += 1) {
                      forenoonCoords.push({ dayOfWeek: d, periodNumber: p });
                    }
                  }
                  applyBatchCoords(forenoonCoords, 'PREFERRED');
                }}
                className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                Prefer Forenoon (P1–P4)
              </button>
              <button
                type="button"
                onClick={() => {
                  updateCurrentDraft({ preferredSlots: [], unavailableSlots: [] });
                }}
                className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-on-surface-variant hover:text-error"
              >
                Reset All
              </button>
            </div>
          </div>

          {/* Days x Periods Matrix */}
          <div className="mt-3 overflow-x-auto rounded-xl border border-outline-variant/40">
            <table className="w-full min-w-[640px] border-collapse text-center text-xs">
              <thead>
                <tr className="border-b border-outline-variant/40 bg-surface-container-low">
                  <th className="px-3 py-2.5 text-left text-[11px] font-bold uppercase text-on-surface-variant">
                    Day / Period
                  </th>
                  {Array.from({ length: matrixPeriods }, (_, idx) => idx + 1).map((p) => (
                    <th
                      key={p}
                      className="border-l border-outline-variant/30 px-2 py-2 text-[11px] font-bold uppercase text-on-surface-variant"
                    >
                      <button
                        type="button"
                        onClick={() => togglePeriodColumn(p)}
                        title={`Toggle all days for Period ${p}`}
                        className="rounded px-2 py-0.5 hover:bg-surface-container hover:text-primary"
                      >
                        P{p}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/30">
                {Array.from({ length: matrixDays }, (_, idx) => idx + 1).map((day) => (
                  <tr key={day}>
                    <td className="bg-surface-container-low/50 px-3 py-3 text-left font-semibold text-on-surface">
                      <button
                        type="button"
                        onClick={() => toggleDayRow(day)}
                        title={`Toggle all periods for ${DAY_LABELS[day] || DAY_SHORT_LABELS[day]}`}
                        className="rounded px-1.5 py-0.5 text-left hover:bg-surface-container hover:text-primary"
                      >
                        {DAY_LABELS[day] || DAY_SHORT_LABELS[day]}
                      </button>
                    </td>
                    {Array.from({ length: matrixPeriods }, (_, idx) => idx + 1).map((period) => {
                      const cellState = getCellState(day, period);
                      return (
                        <td key={`${day}-${period}`} className="border-l border-outline-variant/30 p-1.5">
                          <button
                            type="button"
                            onClick={() => cycleCellState(day, period)}
                            className={`flex h-11 w-full flex-col items-center justify-center rounded-lg border text-[11px] font-semibold transition-colors ${
                              cellState === 'PREFERRED'
                                ? 'border-emerald-400 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                : cellState === 'UNAVAILABLE'
                                  ? 'border-error/40 bg-error-container text-on-error-container hover:bg-error-container/80'
                                  : 'border-outline-variant/50 bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[15px]">
                              {cellState === 'PREFERRED'
                                ? 'star'
                                : cellState === 'UNAVAILABLE'
                                  ? 'block'
                                  : 'check'}
                            </span>
                            <span className="text-[9px] uppercase">
                              {cellState === 'PREFERRED'
                                ? 'Prefer'
                                : cellState === 'UNAVAILABLE'
                                  ? 'Blocked'
                                  : 'Open'}
                            </span>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-5 flex justify-end">
            <button
              type="submit"
              disabled={
                state.savingAvailability ||
                Boolean(capValidationError) ||
                (mode === 'hod' && !effectiveFacultyUid)
              }
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-xs font-semibold text-on-primary shadow-sm hover:bg-primary-container disabled:opacity-50"
            >
              {state.savingAvailability && (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
              )}
              <span>Save Availability Constraints</span>
            </button>
          </div>
        </form>
      )}

      {/* Room Create / Edit Modal */}
      {roomModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveRoom}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-outline-variant/50 bg-surface-container-lowest shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-outline-variant/40 bg-surface-container-low px-6 py-4">
              <h2 className="font-headline-sm text-base text-on-surface">
                {editingRoom ? `Edit Room ${editingRoom.roomCode}` : 'Add Academic Room'}
              </h2>
              <button
                type="button"
                onClick={() => setRoomModalOpen(false)}
                className="rounded-lg p-1 text-on-surface-variant hover:bg-surface-container"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="space-y-4 p-6 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block font-semibold text-on-surface-variant">
                    Room Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={roomForm.roomCode}
                    onChange={(e) => setRoomForm((p) => ({ ...p, roomCode: e.target.value }))}
                    placeholder="e.g., CS-204 or LAB-1"
                    className="w-full rounded-lg border border-outline-variant px-3 py-2 text-on-surface focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-on-surface-variant">
                    Building *
                  </label>
                  <input
                    type="text"
                    required
                    value={roomForm.building}
                    onChange={(e) => setRoomForm((p) => ({ ...p, building: e.target.value }))}
                    placeholder="e.g., Turing Block"
                    className="w-full rounded-lg border border-outline-variant px-3 py-2 text-on-surface focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block font-semibold text-on-surface-variant">
                    Room Type
                  </label>
                  <select
                    value={roomForm.roomType}
                    onChange={(e) =>
                      setRoomForm((p) => ({ ...p, roomType: e.target.value as RoomType }))
                    }
                    className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-on-surface"
                  >
                    <option value="LECTURE">LECTURE</option>
                    <option value="LAB">LAB</option>
                    <option value="SEMINAR">SEMINAR</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-on-surface-variant">
                    Capacity *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    required
                    value={roomForm.capacity}
                    onChange={(e) =>
                      setRoomForm((p) => ({ ...p, capacity: Number(e.target.value) }))
                    }
                    className="w-full rounded-lg border border-outline-variant px-3 py-2 text-on-surface"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-on-surface-variant">
                  Equipment Tags (comma separated)
                </label>
                <input
                  type="text"
                  value={roomForm.equipmentInput}
                  onChange={(e) => setRoomForm((p) => ({ ...p, equipmentInput: e.target.value }))}
                  placeholder="Projector, Linux Workstations, Smart Board"
                  className="w-full rounded-lg border border-outline-variant px-3 py-2 text-on-surface"
                />
              </div>

              <label className="inline-flex items-center gap-2 font-semibold text-on-surface">
                <input
                  type="checkbox"
                  checked={roomForm.isActive}
                  onChange={(e) => setRoomForm((p) => ({ ...p, isActive: e.target.checked }))}
                  className="h-4 w-4 accent-primary"
                />
                Room is active and available for scheduling
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-outline-variant/40 bg-surface-container-low px-6 py-3.5">
              <button
                type="button"
                onClick={() => setRoomModalOpen(false)}
                className="rounded-lg border border-outline-variant bg-surface-container-lowest px-4 py-2 text-xs font-semibold text-on-surface"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={state.savingRoom}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-container disabled:opacity-50"
              >
                {state.savingRoom ? 'Saving...' : editingRoom ? 'Save Changes' : 'Create Room'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
