import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { registerFeatureReducers } from '../../../shared/store/reducerRegistry';
import {
  InfeasibleScheduleError,
  timetableOptimizerApi,
} from '../services/timetableOptimizerApi';
import type {
  AcademicRoom,
  AlternativeSlotOption,
  ConflictDiagnostics,
  CreateRoomPayload,
  CreateSubstitutionPayload,
  CreateTimetableRunPayload,
  DepartmentReferenceData,
  FacultyAvailability,
  FacultySubstitution,
  RoomType,
  SubstituteCandidate,
  TimetableGenerationRun,
  UpdateRoomPayload,
  UpdateSlotPayload,
  UpsertAvailabilityPayload,
  ValidateMovePayload,
  ValidateMoveResult,
} from '../types/timetableOptimizer.types';

export interface TimetableOptimizerState {
  references: DepartmentReferenceData;
  rooms: AcademicRoom[];
  availability: FacultyAvailability[];
  runs: TimetableGenerationRun[];
  activeRun: TimetableGenerationRun | null;
  publishedRun: TimetableGenerationRun | null;
  substitutions: FacultySubstitution[];
  substituteCandidates: SubstituteCandidate[];
  selectedSlotId: string | null;
  alternatives: AlternativeSlotOption[];
  moveValidation: ValidateMoveResult | null;
  feasibilityDiagnostics: ConflictDiagnostics | null;
  feasibilityModalOpen: boolean;

  loadingReferences: boolean;
  loadingRooms: boolean;
  savingRoom: boolean;
  loadingAvailability: boolean;
  savingAvailability: boolean;
  loadingRuns: boolean;
  generatingRun: boolean;
  loadingRunDetail: boolean;
  validatingMove: boolean;
  updatingSlot: boolean;
  loadingAlternatives: boolean;
  publishing: boolean;
  loadingSubstitutions: boolean;
  loadingCandidates: boolean;
  savingSubstitution: boolean;

  error: string | null;
  actionNotice: string | null;
}

const initialState: TimetableOptimizerState = {
  references: {
    departmentId: '',
    classes: [],
    subjects: [],
    faculty: [],
  },
  rooms: [],
  availability: [],
  runs: [],
  activeRun: null,
  publishedRun: null,
  substitutions: [],
  substituteCandidates: [],
  selectedSlotId: null,
  alternatives: [],
  moveValidation: null,
  feasibilityDiagnostics: null,
  feasibilityModalOpen: false,

  loadingReferences: false,
  loadingRooms: false,
  savingRoom: false,
  loadingAvailability: false,
  savingAvailability: false,
  loadingRuns: false,
  generatingRun: false,
  loadingRunDetail: false,
  validatingMove: false,
  updatingSlot: false,
  loadingAlternatives: false,
  publishing: false,
  loadingSubstitutions: false,
  loadingCandidates: false,
  savingSubstitution: false,

  error: null,
  actionNotice: null,
};

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export const fetchDepartmentReferences = createAsyncThunk(
  'timetableOptimizer/fetchDepartmentReferences',
  async (fallbackDepartmentId: string | undefined, { rejectWithValue }) => {
    try {
      return await timetableOptimizerApi.loadDepartmentReferences(fallbackDepartmentId);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load department references'));
    }
  },
);

export const fetchRooms = createAsyncThunk(
  'timetableOptimizer/fetchRooms',
  async (
    params: { departmentId?: string; roomType?: RoomType; activeOnly?: boolean } | undefined,
    { rejectWithValue },
  ) => {
    try {
      return await timetableOptimizerApi.listRooms(params);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load rooms'));
    }
  },
);

export const createRoom = createAsyncThunk(
  'timetableOptimizer/createRoom',
  async (payload: CreateRoomPayload, { rejectWithValue }) => {
    try {
      return await timetableOptimizerApi.createRoom(payload);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to create room'));
    }
  },
);

export const updateRoom = createAsyncThunk(
  'timetableOptimizer/updateRoom',
  async (
    { roomId, payload }: { roomId: string; payload: UpdateRoomPayload },
    { rejectWithValue },
  ) => {
    try {
      return await timetableOptimizerApi.updateRoom(roomId, payload);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to update room'));
    }
  },
);

export const fetchAvailability = createAsyncThunk(
  'timetableOptimizer/fetchAvailability',
  async (params: { departmentId?: string } | undefined, { rejectWithValue }) => {
    try {
      return await timetableOptimizerApi.listAvailability(params);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load faculty availability'));
    }
  },
);

export const saveAvailability = createAsyncThunk(
  'timetableOptimizer/saveAvailability',
  async (
    {
      facultyUid,
      payload,
      isSelf,
    }: { facultyUid?: string; payload: UpsertAvailabilityPayload; isSelf?: boolean },
    { rejectWithValue },
  ) => {
    try {
      if (isSelf || !facultyUid) {
        return await timetableOptimizerApi.upsertOwnAvailability(payload);
      }
      return await timetableOptimizerApi.upsertFacultyAvailability(facultyUid, payload);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to save faculty availability'));
    }
  },
);

export const fetchRuns = createAsyncThunk(
  'timetableOptimizer/fetchRuns',
  async (
    params: { departmentId?: string; semesterNumber?: number } | undefined,
    { rejectWithValue },
  ) => {
    try {
      return await timetableOptimizerApi.listRuns(params);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load solver runs'));
    }
  },
);

export const fetchRunById = createAsyncThunk(
  'timetableOptimizer/fetchRunById',
  async (runId: string, { rejectWithValue }) => {
    try {
      return await timetableOptimizerApi.getRunById(runId);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load run details'));
    }
  },
);

export const fetchPublishedRunComparison = createAsyncThunk(
  'timetableOptimizer/fetchPublishedRunComparison',
  async (runId: string, { rejectWithValue }) => {
    try {
      return await timetableOptimizerApi.getRunById(runId);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load published run for comparison'));
    }
  },
);

export const generateTimetableRun = createAsyncThunk<
  TimetableGenerationRun,
  CreateTimetableRunPayload,
  { rejectValue: { message: string; diagnostics?: ConflictDiagnostics; run?: TimetableGenerationRun } }
>('timetableOptimizer/generateTimetableRun', async (payload, { rejectWithValue }) => {
  try {
    return await timetableOptimizerApi.createRun(payload);
  } catch (err) {
    if (err instanceof InfeasibleScheduleError) {
      return rejectWithValue({
        message: err.message,
        diagnostics: err.diagnostics,
        run: err.run,
      });
    }
    return rejectWithValue({
      message: getErrorMessage(err, 'Failed to generate timetable run'),
    });
  }
});

export const validateSlotMove = createAsyncThunk(
  'timetableOptimizer/validateSlotMove',
  async (
    { runId, payload }: { runId: string; payload: ValidateMovePayload },
    { rejectWithValue },
  ) => {
    try {
      return await timetableOptimizerApi.validateMove(runId, payload);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to validate slot move'));
    }
  },
);

export const updateRunSlot = createAsyncThunk(
  'timetableOptimizer/updateRunSlot',
  async (
    { runId, slotId, payload }: { runId: string; slotId: string; payload: UpdateSlotPayload },
    { rejectWithValue },
  ) => {
    try {
      return await timetableOptimizerApi.updateSlot(runId, slotId, payload);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to update timetable slot'));
    }
  },
);

export const fetchSlotAlternatives = createAsyncThunk(
  'timetableOptimizer/fetchSlotAlternatives',
  async ({ runId, slotId }: { runId: string; slotId: string }, { rejectWithValue }) => {
    try {
      return await timetableOptimizerApi.getAlternatives(runId, slotId);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to fetch swap alternatives'));
    }
  },
);

export const publishTimetableRun = createAsyncThunk(
  'timetableOptimizer/publishTimetableRun',
  async (runId: string, { rejectWithValue }) => {
    try {
      return await timetableOptimizerApi.publishRun(runId);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to publish timetable version'));
    }
  },
);

export const rollbackTimetableRun = createAsyncThunk(
  'timetableOptimizer/rollbackTimetableRun',
  async (runId: string, { rejectWithValue }) => {
    try {
      return await timetableOptimizerApi.rollbackRun(runId);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to rollback timetable version'));
    }
  },
);

export const fetchSubstitutions = createAsyncThunk(
  'timetableOptimizer/fetchSubstitutions',
  async (
    params: { date?: string; classId?: string; departmentId?: string } | undefined,
    { rejectWithValue },
  ) => {
    try {
      return await timetableOptimizerApi.listSubstitutions(params);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load substitutions'));
    }
  },
);

export const fetchSubstitutionCandidates = createAsyncThunk(
  'timetableOptimizer/fetchSubstitutionCandidates',
  async (
    params: {
      date: string;
      classId: string;
      subjectId: string;
      periodNumber: number;
      absentFacultyUid?: string;
    },
    { rejectWithValue },
  ) => {
    try {
      return await timetableOptimizerApi.getSubstitutionSuggestions(params);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to load substitute faculty suggestions'));
    }
  },
);

export const createSubstitution = createAsyncThunk(
  'timetableOptimizer/createSubstitution',
  async (payload: CreateSubstitutionPayload, { rejectWithValue }) => {
    try {
      return await timetableOptimizerApi.createSubstitution(payload);
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to assign substitution'));
    }
  },
);

export const deleteSubstitution = createAsyncThunk(
  'timetableOptimizer/deleteSubstitution',
  async (substitutionId: string, { rejectWithValue }) => {
    try {
      await timetableOptimizerApi.deleteSubstitution(substitutionId);
      return substitutionId;
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, 'Failed to cancel substitution'));
    }
  },
);

const timetableOptimizerSlice = createSlice({
  name: 'timetableOptimizer',
  initialState,
  reducers: {
    setSelectedSlotId(state, action: PayloadAction<string | null>) {
      state.selectedSlotId = action.payload;
      state.moveValidation = null;
      if (!action.payload) {
        state.alternatives = [];
      }
    },
    clearMoveValidation(state) {
      state.moveValidation = null;
    },
    openFeasibilityModal(state, action: PayloadAction<ConflictDiagnostics>) {
      state.feasibilityDiagnostics = action.payload;
      state.feasibilityModalOpen = true;
    },
    closeFeasibilityModal(state) {
      state.feasibilityModalOpen = false;
    },
    clearOptimizerError(state) {
      state.error = null;
    },
    clearActionNotice(state) {
      state.actionNotice = null;
    },
  },
  extraReducers: (builder) => {
    builder
      // Department references
      .addCase(fetchDepartmentReferences.pending, (state) => {
        state.loadingReferences = true;
      })
      .addCase(fetchDepartmentReferences.fulfilled, (state, action) => {
        state.loadingReferences = false;
        state.references = action.payload;
      })
      .addCase(fetchDepartmentReferences.rejected, (state) => {
        state.loadingReferences = false;
      })

      // Rooms
      .addCase(fetchRooms.pending, (state) => {
        state.loadingRooms = true;
        state.error = null;
      })
      .addCase(fetchRooms.fulfilled, (state, action) => {
        state.loadingRooms = false;
        state.rooms = Array.isArray(action.payload) ? action.payload : [];
      })
      .addCase(fetchRooms.rejected, (state, action) => {
        state.loadingRooms = false;
        state.error = (action.payload as string) || 'Failed to load rooms';
      })
      .addCase(createRoom.pending, (state) => {
        state.savingRoom = true;
        state.error = null;
      })
      .addCase(createRoom.fulfilled, (state, action) => {
        state.savingRoom = false;
        state.rooms = [action.payload, ...state.rooms];
        state.actionNotice = `Room ${action.payload.roomCode} added.`;
      })
      .addCase(createRoom.rejected, (state, action) => {
        state.savingRoom = false;
        state.error = (action.payload as string) || 'Failed to add room';
      })
      .addCase(updateRoom.pending, (state) => {
        state.savingRoom = true;
        state.error = null;
      })
      .addCase(updateRoom.fulfilled, (state, action) => {
        state.savingRoom = false;
        state.rooms = state.rooms.map((r) => (r.id === action.payload.id ? action.payload : r));
        state.actionNotice = `Room ${action.payload.roomCode} updated.`;
      })
      .addCase(updateRoom.rejected, (state, action) => {
        state.savingRoom = false;
        state.error = (action.payload as string) || 'Failed to update room';
      })

      // Availability
      .addCase(fetchAvailability.pending, (state) => {
        state.loadingAvailability = true;
        state.error = null;
      })
      .addCase(fetchAvailability.fulfilled, (state, action) => {
        state.loadingAvailability = false;
        state.availability = Array.isArray(action.payload) ? action.payload : [];
      })
      .addCase(fetchAvailability.rejected, (state, action) => {
        state.loadingAvailability = false;
        state.error = (action.payload as string) || 'Failed to load availability';
      })
      .addCase(saveAvailability.pending, (state) => {
        state.savingAvailability = true;
        state.error = null;
      })
      .addCase(saveAvailability.fulfilled, (state, action) => {
        state.savingAvailability = false;
        const idx = state.availability.findIndex((a) => a.facultyUid === action.payload.facultyUid);
        if (idx >= 0) {
          state.availability[idx] = action.payload;
        } else {
          state.availability.push(action.payload);
        }
        state.actionNotice = 'Faculty availability constraints saved.';
      })
      .addCase(saveAvailability.rejected, (state, action) => {
        state.savingAvailability = false;
        state.error = (action.payload as string) || 'Failed to save availability';
      })

      // Runs
      .addCase(fetchRuns.pending, (state) => {
        state.loadingRuns = true;
        state.error = null;
      })
      .addCase(fetchRuns.fulfilled, (state, action) => {
        state.loadingRuns = false;
        state.runs = Array.isArray(action.payload) ? action.payload : [];
      })
      .addCase(fetchRuns.rejected, (state, action) => {
        state.loadingRuns = false;
        state.error = (action.payload as string) || 'Failed to load runs';
      })
      .addCase(fetchRunById.pending, (state) => {
        state.loadingRunDetail = true;
        state.error = null;
      })
      .addCase(fetchRunById.fulfilled, (state, action) => {
        state.loadingRunDetail = false;
        state.activeRun = action.payload;
        state.selectedSlotId = null;
        state.alternatives = [];
        state.moveValidation = null;
      })
      .addCase(fetchRunById.rejected, (state, action) => {
        state.loadingRunDetail = false;
        state.error = (action.payload as string) || 'Failed to load run details';
      })
      .addCase(fetchPublishedRunComparison.fulfilled, (state, action) => {
        state.publishedRun = action.payload;
      })

      // Generate run
      .addCase(generateTimetableRun.pending, (state) => {
        state.generatingRun = true;
        state.error = null;
        state.feasibilityDiagnostics = null;
      })
      .addCase(generateTimetableRun.fulfilled, (state, action) => {
        state.generatingRun = false;
        state.runs = [action.payload, ...state.runs];
        state.activeRun = action.payload;
        state.actionNotice = `Generated Timetable v${action.payload.versionNumber} (${action.payload.status}).`;
      })
      .addCase(generateTimetableRun.rejected, (state, action) => {
        state.generatingRun = false;
        const payload = action.payload;
        if (payload?.diagnostics) {
          state.feasibilityDiagnostics = payload.diagnostics;
          state.feasibilityModalOpen = true;
          if (payload.run) {
            state.runs = [payload.run, ...state.runs.filter((r) => r.id !== payload.run?.id)];
          }
        } else {
          state.error = payload?.message || 'Failed to generate timetable run';
        }
      })

      // Validate Move & Slot Update
      .addCase(validateSlotMove.pending, (state) => {
        state.validatingMove = true;
      })
      .addCase(validateSlotMove.fulfilled, (state, action) => {
        state.validatingMove = false;
        state.moveValidation = action.payload;
      })
      .addCase(validateSlotMove.rejected, (state, action) => {
        state.validatingMove = false;
        state.error = (action.payload as string) || 'Failed to validate move';
      })
      .addCase(updateRunSlot.pending, (state) => {
        state.updatingSlot = true;
        state.error = null;
      })
      .addCase(updateRunSlot.fulfilled, (state, action) => {
        state.updatingSlot = false;
        if (state.activeRun) {
          const updatedSlot = action.payload.slot;
          const nextSlots = action.payload.slots
            ? action.payload.slots
            : (state.activeRun.slots || []).map((s) =>
                s.id === updatedSlot.id ? updatedSlot : s,
              );
          state.activeRun = {
            ...state.activeRun,
            ...action.payload.run,
            slots: nextSlots,
          };
        }
        state.moveValidation = null;
        state.actionNotice = 'Timetable slot updated.';
      })
      .addCase(updateRunSlot.rejected, (state, action) => {
        state.updatingSlot = false;
        state.error = (action.payload as string) || 'Failed to update slot';
      })

      // Alternatives
      .addCase(fetchSlotAlternatives.pending, (state) => {
        state.loadingAlternatives = true;
        state.alternatives = [];
      })
      .addCase(fetchSlotAlternatives.fulfilled, (state, action) => {
        state.loadingAlternatives = false;
        state.alternatives = action.payload.alternatives || [];
      })
      .addCase(fetchSlotAlternatives.rejected, (state, action) => {
        state.loadingAlternatives = false;
        state.error = (action.payload as string) || 'Failed to fetch alternative slots';
      })

      // Publish & Rollback
      .addCase(publishTimetableRun.pending, (state) => {
        state.publishing = true;
        state.error = null;
      })
      .addCase(publishTimetableRun.fulfilled, (state, action) => {
        state.publishing = false;
        const published = action.payload;
        state.runs = state.runs.map((r) => {
          if (r.id === published.id) return published;
          if (
            r.departmentId === published.departmentId &&
            r.semesterNumber === published.semesterNumber &&
            r.status === 'PUBLISHED'
          ) {
            return { ...r, status: 'SUPERSEDED' };
          }
          return r;
        });
        if (state.activeRun?.id === published.id) {
          state.activeRun = { ...state.activeRun, ...published };
        }
        state.publishedRun = published;
        state.actionNotice = `Version v${published.versionNumber} published atomically to live schedules.`;
      })
      .addCase(publishTimetableRun.rejected, (state, action) => {
        state.publishing = false;
        state.error = (action.payload as string) || 'Failed to publish timetable version';
      })
      .addCase(rollbackTimetableRun.pending, (state) => {
        state.publishing = true;
        state.error = null;
      })
      .addCase(rollbackTimetableRun.fulfilled, (state, action) => {
        state.publishing = false;
        const restored = action.payload;
        state.runs = state.runs.map((r) => {
          if (r.id === restored.id) return restored;
          if (
            r.departmentId === restored.departmentId &&
            r.semesterNumber === restored.semesterNumber &&
            r.status === 'PUBLISHED'
          ) {
            return { ...r, status: 'SUPERSEDED' };
          }
          return r;
        });
        if (state.activeRun?.id === restored.id) {
          state.activeRun = { ...state.activeRun, ...restored };
        }
        state.publishedRun = restored;
        state.actionNotice = `Rolled back live schedule to Version v${restored.versionNumber}.`;
      })
      .addCase(rollbackTimetableRun.rejected, (state, action) => {
        state.publishing = false;
        state.error = (action.payload as string) || 'Failed to rollback version';
      })

      // Substitutions
      .addCase(fetchSubstitutions.pending, (state) => {
        state.loadingSubstitutions = true;
        state.error = null;
      })
      .addCase(fetchSubstitutions.fulfilled, (state, action) => {
        state.loadingSubstitutions = false;
        state.substitutions = Array.isArray(action.payload) ? action.payload : [];
      })
      .addCase(fetchSubstitutions.rejected, (state, action) => {
        state.loadingSubstitutions = false;
        state.error = (action.payload as string) || 'Failed to load substitutions';
      })
      .addCase(fetchSubstitutionCandidates.pending, (state) => {
        state.loadingCandidates = true;
      })
      .addCase(fetchSubstitutionCandidates.fulfilled, (state, action) => {
        state.loadingCandidates = false;
        state.substituteCandidates = Array.isArray(action.payload) ? action.payload : [];
      })
      .addCase(fetchSubstitutionCandidates.rejected, (state, action) => {
        state.loadingCandidates = false;
        state.error = (action.payload as string) || 'Failed to load substitute suggestions';
      })
      .addCase(createSubstitution.pending, (state) => {
        state.savingSubstitution = true;
        state.error = null;
      })
      .addCase(createSubstitution.fulfilled, (state, action) => {
        state.savingSubstitution = false;
        state.substitutions = [action.payload, ...state.substitutions];
        state.actionNotice = 'Faculty substitution assigned.';
      })
      .addCase(createSubstitution.rejected, (state, action) => {
        state.savingSubstitution = false;
        state.error = (action.payload as string) || 'Failed to assign substitution';
      })
      .addCase(deleteSubstitution.fulfilled, (state, action) => {
        state.substitutions = state.substitutions.filter((s) => s.id !== action.payload);
        state.actionNotice = 'Substitution removed.';
      })
      .addCase(deleteSubstitution.rejected, (state, action) => {
        state.error = (action.payload as string) || 'Failed to remove substitution';
      });
  },
});

export const {
  setSelectedSlotId,
  clearMoveValidation,
  openFeasibilityModal,
  closeFeasibilityModal,
  clearOptimizerError,
  clearActionNotice,
} = timetableOptimizerSlice.actions;

export const timetableOptimizerReducer = timetableOptimizerSlice.reducer;

// Self-register slice with the shared dynamic Redux registry
registerFeatureReducers({
  timetableOptimizer: timetableOptimizerReducer,
});

export function selectTimetableOptimizer(state: unknown): TimetableOptimizerState {
  const root = state as { timetableOptimizer?: TimetableOptimizerState } | undefined;
  return root?.timetableOptimizer ?? initialState;
}
