import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { researchApi } from '../services/researchApi';
import type {
  CitationLookupResponse,
  CreateResearchProjectPayload,
  DepartmentResearchOverview,
  ProjectScope,
  ProjectStatus,
  ResearchDepartmentOption,
  ResearchDirectoryUser,
  ResearchProjectDetail,
  ResearchProjectSummary,
} from '../types/research.types';

export interface ResearchState {
  projects: ResearchProjectSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  activeProject: ResearchProjectDetail | null;
  departments: ResearchDepartmentOption[];
  defaultDepartmentId: string | null;
  directoryUsers: ResearchDirectoryUser[];
  myClassStudents: ResearchDirectoryUser[];
  departmentOverview: DepartmentResearchOverview | null;
  citationLookup: CitationLookupResponse | null;
  loadingProjects: boolean;
  loadingDetail: boolean;
  creatingProject: boolean;
  lookingUpCitations: boolean;
  error: string | null;
}

const initialState: ResearchState = {
  projects: [],
  pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
  activeProject: null,
  departments: [],
  defaultDepartmentId: null,
  directoryUsers: [],
  myClassStudents: [],
  departmentOverview: null,
  citationLookup: null,
  loadingProjects: false,
  loadingDetail: false,
  creatingProject: false,
  lookingUpCitations: false,
  error: null,
};

export const fetchResearchProjects = createAsyncThunk(
  'research/fetchProjects',
  async (params: { scope?: ProjectScope; status?: ProjectStatus | ''; search?: string; page?: number } = {}) => {
    return researchApi.listProjects(params);
  },
);

export const fetchResearchProjectDetail = createAsyncThunk(
  'research/fetchProjectDetail',
  async (projectId: string) => {
    return researchApi.getProjectDetail(projectId);
  },
);

export const createResearchProject = createAsyncThunk(
  'research/createProject',
  async (payload: CreateResearchProjectPayload) => {
    return researchApi.createProject(payload);
  },
);

export const fetchResearchLookups = createAsyncThunk('research/fetchLookups', async () => {
  const [deptRes, dirUsers, myClassStudents] = await Promise.all([
    researchApi.getDepartments(),
    researchApi.getDirectory({ role: 'ALL' }),
    researchApi.getDirectory({ role: 'STUDENT', myClassOnly: true }).catch(() => []),
  ]);
  return {
    departments: deptRes.departments,
    defaultDepartmentId: deptRes.defaultDepartmentId,
    directoryUsers: dirUsers,
    myClassStudents,
  };
});

export const fetchDepartmentResearchOverview = createAsyncThunk(
  'research/fetchDepartmentOverview',
  async () => {
    return researchApi.getDepartmentOverview();
  },
);

export const lookupScholarlyCitations = createAsyncThunk(
  'research/lookupCitations',
  async (params: { doi?: string; q?: string }) => {
    return researchApi.lookupCitations(params);
  },
);

const researchSlice = createSlice({
  name: 'research',
  initialState,
  reducers: {
    clearActiveProject(state) {
      state.activeProject = null;
    },
    setActiveProject(state, action: PayloadAction<ResearchProjectDetail>) {
      state.activeProject = action.payload;
    },
    clearResearchError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchResearchProjects.pending, (state) => {
        state.loadingProjects = true;
        state.error = null;
      })
      .addCase(fetchResearchProjects.fulfilled, (state, action) => {
        state.loadingProjects = false;
        state.projects = action.payload.items;
        state.pagination = action.payload.pagination;
      })
      .addCase(fetchResearchProjects.rejected, (state, action) => {
        state.loadingProjects = false;
        state.error = action.error.message || 'Failed to load research projects';
      })

      .addCase(fetchResearchProjectDetail.pending, (state) => {
        state.loadingDetail = true;
        state.error = null;
      })
      .addCase(fetchResearchProjectDetail.fulfilled, (state, action) => {
        state.loadingDetail = false;
        state.activeProject = action.payload;
      })
      .addCase(fetchResearchProjectDetail.rejected, (state, action) => {
        state.loadingDetail = false;
        state.error = action.error.message || 'Failed to load project workspace';
      })

      .addCase(createResearchProject.pending, (state) => {
        state.creatingProject = true;
        state.error = null;
      })
      .addCase(createResearchProject.fulfilled, (state, action) => {
        state.creatingProject = false;
        state.projects = [action.payload, ...state.projects];
        state.pagination.total += 1;
      })
      .addCase(createResearchProject.rejected, (state, action) => {
        state.creatingProject = false;
        state.error = action.error.message || 'Failed to create research project';
      })

      .addCase(fetchResearchLookups.fulfilled, (state, action) => {
        state.departments = action.payload.departments;
        state.defaultDepartmentId = action.payload.defaultDepartmentId;
        state.directoryUsers = action.payload.directoryUsers;
        state.myClassStudents = action.payload.myClassStudents;
      })

      .addCase(fetchDepartmentResearchOverview.fulfilled, (state, action) => {
        state.departmentOverview = action.payload;
      })

      .addCase(lookupScholarlyCitations.pending, (state) => {
        state.lookingUpCitations = true;
        state.error = null;
      })
      .addCase(lookupScholarlyCitations.fulfilled, (state, action) => {
        state.lookingUpCitations = false;
        state.citationLookup = action.payload;
      })
      .addCase(lookupScholarlyCitations.rejected, (state, action) => {
        state.lookingUpCitations = false;
        state.error = action.error.message || 'Citation lookup failed';
      });
  },
});

export const { clearActiveProject, setActiveProject, clearResearchError } = researchSlice.actions;
export default researchSlice.reducer;
