import { createSlice, createAsyncThunk, type PayloadAction } from '@reduxjs/toolkit';
import { codingLabApi } from '../services/codingLabApi';
import type {
  CodingAiDebugResponse,
  CodingAssignmentAnalytics,
  CodingAssignmentDetail,
  CodingAssignmentListItem,
  CodingDifficulty,
  CodingLanguage,
  CodingSubmissionListItem,
  CodingSubmissionResultDTO,
} from '../types';

export interface CodingLabState {
  assignments: CodingAssignmentListItem[];
  assignmentsLoading: boolean;
  assignmentsError: string | null;
  totalAssignments: number;
  activeAssignment: CodingAssignmentDetail | null;
  activeAssignmentLoading: boolean;
  activeLanguage: CodingLanguage;
  customStdin: string;
  runLoading: boolean;
  submitLoading: boolean;
  lastResult: CodingSubmissionResultDTO | null;
  executionError: string | null;
  submissions: CodingSubmissionListItem[];
  submissionsLoading: boolean;
  aiDebugLoading: boolean;
  aiDebugResponse: CodingAiDebugResponse | null;
  aiDebugError: string | null;
  analytics: CodingAssignmentAnalytics | null;
  analyticsLoading: boolean;
}

const initialState: CodingLabState = {
  assignments: [],
  assignmentsLoading: false,
  assignmentsError: null,
  totalAssignments: 0,
  activeAssignment: null,
  activeAssignmentLoading: false,
  activeLanguage: 'python',
  customStdin: '',
  runLoading: false,
  submitLoading: false,
  lastResult: null,
  executionError: null,
  submissions: [],
  submissionsLoading: false,
  aiDebugLoading: false,
  aiDebugResponse: null,
  aiDebugError: null,
  analytics: null,
  analyticsLoading: false,
};

export const fetchCodingAssignments = createAsyncThunk(
  'codingLab/fetchAssignments',
  async (
    params: { difficulty?: CodingDifficulty; search?: string; includeUnpublished?: boolean } | undefined,
    { rejectWithValue },
  ) => {
    try {
      return await codingLabApi.listAssignments(params);
    } catch (err: any) {
      return rejectWithValue(err?.message || 'Failed to load coding assignments');
    }
  },
);

export const fetchCodingAssignmentDetail = createAsyncThunk(
  'codingLab/fetchAssignmentDetail',
  async (id: string, { rejectWithValue }) => {
    try {
      return await codingLabApi.getAssignment(id);
    } catch (err: any) {
      return rejectWithValue(err?.message || 'Failed to load assignment details');
    }
  },
);

export const runCodingPractice = createAsyncThunk(
  'codingLab/runPractice',
  async (
    payload: {
      assignmentId: string;
      language: CodingLanguage;
      sourceCode: string;
      customStdin?: string;
    },
    { rejectWithValue },
  ) => {
    try {
      return await codingLabApi.runPractice(payload);
    } catch (err: any) {
      return rejectWithValue(
        err?.code === 'SANDBOX_BUSY'
          ? 'Sandbox is currently busy — your code is safely saved locally. Please retry in a few seconds.'
          : err?.message || 'Code execution failed',
      );
    }
  },
);

export const submitCodingSolution = createAsyncThunk(
  'codingLab/submitSolution',
  async (
    payload: { assignmentId: string; language: CodingLanguage; sourceCode: string },
    { rejectWithValue },
  ) => {
    try {
      return await codingLabApi.submitSolution(payload.assignmentId, {
        language: payload.language,
        sourceCode: payload.sourceCode,
      });
    } catch (err: any) {
      return rejectWithValue(
        err?.code === 'SANDBOX_BUSY'
          ? 'Sandbox is currently busy — your code is safely saved locally. Please retry in a few seconds.'
          : err?.message || 'Submission failed',
      );
    }
  },
);

export const fetchCodingSubmissions = createAsyncThunk(
  'codingLab/fetchSubmissions',
  async (assignmentId: string, { rejectWithValue }) => {
    try {
      return await codingLabApi.listSubmissions(assignmentId);
    } catch (err: any) {
      return rejectWithValue(err?.message || 'Failed to load submission history');
    }
  },
);

export const requestCodingAiDebug = createAsyncThunk(
  'codingLab/requestAiDebug',
  async (
    payload: {
      assignmentId: string;
      language: CodingLanguage;
      sourceCode: string;
      mode: 'hint' | 'explain';
      stderr?: string | null;
      failedHiddenCount: number;
      failedPublicSummary?: Array<{
        ordinal: number;
        expectedPreview?: string;
        actualPreview?: string;
      }>;
      submissionId?: string;
    },
    { rejectWithValue },
  ) => {
    try {
      return await codingLabApi.requestAiDebug(payload);
    } catch (err: any) {
      return rejectWithValue(err?.message || 'Unable to generate AI debugging hint');
    }
  },
);

export const fetchCodingAnalytics = createAsyncThunk(
  'codingLab/fetchAnalytics',
  async (assignmentId: string, { rejectWithValue }) => {
    try {
      return await codingLabApi.getAnalytics(assignmentId);
    } catch (err: any) {
      return rejectWithValue(err?.message || 'Failed to load assignment analytics');
    }
  },
);

export const codingLabSlice = createSlice({
  name: 'codingLab',
  initialState,
  reducers: {
    setActiveLanguage(state, action: PayloadAction<CodingLanguage>) {
      state.activeLanguage = action.payload;
    },
    setCustomStdin(state, action: PayloadAction<string>) {
      state.customStdin = action.payload;
    },
    clearExecutionResult(state) {
      state.lastResult = null;
      state.executionError = null;
    },
    clearAiDebug(state) {
      state.aiDebugResponse = null;
      state.aiDebugError = null;
    },
    resetWorkspace(state) {
      state.activeAssignment = null;
      state.lastResult = null;
      state.executionError = null;
      state.submissions = [];
      state.aiDebugResponse = null;
      state.aiDebugError = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCodingAssignments.pending, (state) => {
        state.assignmentsLoading = true;
        state.assignmentsError = null;
      })
      .addCase(fetchCodingAssignments.fulfilled, (state, action) => {
        state.assignmentsLoading = false;
        state.assignments = action.payload.items;
        state.totalAssignments = action.payload.pagination.total;
      })
      .addCase(fetchCodingAssignments.rejected, (state, action) => {
        state.assignmentsLoading = false;
        state.assignmentsError = String(action.payload || 'Failed to load assignments');
      })
      .addCase(fetchCodingAssignmentDetail.pending, (state) => {
        state.activeAssignmentLoading = true;
        state.executionError = null;
      })
      .addCase(fetchCodingAssignmentDetail.fulfilled, (state, action) => {
        state.activeAssignmentLoading = false;
        state.activeAssignment = action.payload;
        if (
          action.payload.allowedLanguages.length > 0 &&
          !action.payload.allowedLanguages.includes(state.activeLanguage)
        ) {
          state.activeLanguage = action.payload.allowedLanguages[0];
        }
      })
      .addCase(fetchCodingAssignmentDetail.rejected, (state, action) => {
        state.activeAssignmentLoading = false;
        state.executionError = String(action.payload || 'Failed to load problem');
      })
      .addCase(runCodingPractice.pending, (state) => {
        state.runLoading = true;
        state.executionError = null;
      })
      .addCase(runCodingPractice.fulfilled, (state, action) => {
        state.runLoading = false;
        state.lastResult = action.payload;
      })
      .addCase(runCodingPractice.rejected, (state, action) => {
        state.runLoading = false;
        state.executionError = String(action.payload || 'Practice run failed');
      })
      .addCase(submitCodingSolution.pending, (state) => {
        state.submitLoading = true;
        state.executionError = null;
      })
      .addCase(submitCodingSolution.fulfilled, (state, action) => {
        state.submitLoading = false;
        state.lastResult = action.payload;
      })
      .addCase(submitCodingSolution.rejected, (state, action) => {
        state.submitLoading = false;
        state.executionError = String(action.payload || 'Submission failed');
      })
      .addCase(fetchCodingSubmissions.pending, (state) => {
        state.submissionsLoading = true;
      })
      .addCase(fetchCodingSubmissions.fulfilled, (state, action) => {
        state.submissionsLoading = false;
        state.submissions = action.payload.items;
      })
      .addCase(fetchCodingSubmissions.rejected, (state) => {
        state.submissionsLoading = false;
      })
      .addCase(requestCodingAiDebug.pending, (state) => {
        state.aiDebugLoading = true;
        state.aiDebugError = null;
      })
      .addCase(requestCodingAiDebug.fulfilled, (state, action) => {
        state.aiDebugLoading = false;
        state.aiDebugResponse = action.payload;
      })
      .addCase(requestCodingAiDebug.rejected, (state, action) => {
        state.aiDebugLoading = false;
        state.aiDebugError = String(action.payload || 'AI coach error');
      })
      .addCase(fetchCodingAnalytics.pending, (state) => {
        state.analyticsLoading = true;
      })
      .addCase(fetchCodingAnalytics.fulfilled, (state, action) => {
        state.analyticsLoading = false;
        state.analytics = action.payload;
      })
      .addCase(fetchCodingAnalytics.rejected, (state) => {
        state.analyticsLoading = false;
      });
  },
});

export const {
  setActiveLanguage,
  setCustomStdin,
  clearExecutionResult,
  clearAiDebug,
  resetWorkspace,
} = codingLabSlice.actions;

export default codingLabSlice.reducer;
