import { ApiClientError, httpClient } from '../../../shared/api/httpClient';
import type {
  AcademicRoom,
  AlternativesResponse,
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
  UpdateSlotResult,
  UpsertAvailabilityPayload,
  ValidateMovePayload,
  ValidateMoveResult,
} from '../types/timetableOptimizer.types';

const BASE = '/timetable-optimizer';

export class InfeasibleScheduleError extends Error {
  public readonly diagnostics: ConflictDiagnostics;
  public readonly run?: TimetableGenerationRun;

  constructor(message: string, diagnostics: ConflictDiagnostics, run?: TimetableGenerationRun) {
    super(message);
    this.name = 'InfeasibleScheduleError';
    this.diagnostics = diagnostics;
    this.run = run;
  }
}

export function broadcastTimetableSync(runId?: string): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('aura_timetable_sync');
      channel.postMessage({
        type: 'TIMETABLE_CHANGED',
        source: 'timetable-optimizer',
        runId,
        timestamp: Date.now(),
      });
      channel.close();
    }
  } catch {
    // BroadcastChannel unavailable in non-browser or restricted environments
  }
}

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      sp.set(key, String(value));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

function normalizeDiagnostics(raw: unknown, fallbackMessage?: string): ConflictDiagnostics {
  if (!raw || typeof raw !== 'object') {
    return {
      summary: fallbackMessage || 'Constraints cannot be satisfied simultaneously.',
      reasons: fallbackMessage
        ? [{ code: 'INFEASIBLE', message: fallbackMessage, severity: 'HARD' }]
        : [],
      suggestions: [],
    };
  }
  const obj = raw as Record<string, unknown>;
  const reasons = Array.isArray(obj.reasons)
    ? obj.reasons.map((item) => {
        if (typeof item === 'string') {
          return { code: 'CONSTRAINT_CONFLICT', message: item, severity: 'HARD' as const };
        }
        return item as ConflictDiagnostics['reasons'] extends Array<infer T> ? T : never;
      })
    : Array.isArray(obj.conflicts)
      ? obj.conflicts.map((item) =>
          typeof item === 'string'
            ? { code: 'CONSTRAINT_CONFLICT', message: item, severity: 'HARD' as const }
            : (item as NonNullable<ConflictDiagnostics['reasons']>[number]),
        )
      : fallbackMessage
        ? [{ code: 'INFEASIBLE', message: fallbackMessage, severity: 'HARD' as const }]
        : [];

  const suggestions = Array.isArray(obj.suggestions)
    ? obj.suggestions.map((item) =>
        typeof item === 'string'
          ? { label: 'Suggested Action', description: item }
          : (item as NonNullable<ConflictDiagnostics['suggestions']>[number]),
      )
    : [];

  return {
    summary:
      (typeof obj.summary === 'string' && obj.summary) ||
      fallbackMessage ||
      'Solver pre-flight detected one or more conflicting scheduling constraints.',
    reasons,
    suggestions,
  };
}

export const timetableOptimizerApi = {
  // ── Rooms ───────────────────────────────────────────────────────────────
  listRooms: (params?: {
    departmentId?: string;
    roomType?: RoomType;
    activeOnly?: boolean;
  }): Promise<AcademicRoom[]> => {
    const qs = buildQuery({
      departmentId: params?.departmentId,
      roomType: params?.roomType,
      activeOnly: params?.activeOnly,
    });
    return httpClient.get<AcademicRoom[]>(`${BASE}/rooms${qs}`);
  },

  createRoom: (payload: CreateRoomPayload): Promise<AcademicRoom> => {
    return httpClient.post<AcademicRoom>(`${BASE}/rooms`, payload);
  },

  updateRoom: (roomId: string, payload: UpdateRoomPayload): Promise<AcademicRoom> => {
    return httpClient.patch<AcademicRoom>(`${BASE}/rooms/${encodeURIComponent(roomId)}`, payload);
  },

  // ── Faculty Availability ────────────────────────────────────────────────
  listAvailability: (params?: { departmentId?: string }): Promise<FacultyAvailability[]> => {
    const qs = buildQuery({ departmentId: params?.departmentId });
    return httpClient.get<FacultyAvailability[]>(`${BASE}/availability${qs}`);
  },

  upsertOwnAvailability: (payload: UpsertAvailabilityPayload): Promise<FacultyAvailability> => {
    return httpClient.put<FacultyAvailability>(`${BASE}/availability`, payload);
  },

  upsertFacultyAvailability: (
    facultyUid: string,
    payload: UpsertAvailabilityPayload,
  ): Promise<FacultyAvailability> => {
    return httpClient.put<FacultyAvailability>(
      `${BASE}/availability/${encodeURIComponent(facultyUid)}`,
      payload,
    );
  },

  // ── Solver Runs & Versions ──────────────────────────────────────────────
  listRuns: (params?: {
    departmentId?: string;
    semesterNumber?: number;
  }): Promise<TimetableGenerationRun[]> => {
    const qs = buildQuery({
      departmentId: params?.departmentId,
      semesterNumber: params?.semesterNumber,
    });
    return httpClient.get<TimetableGenerationRun[]>(`${BASE}/runs${qs}`);
  },

  getRunById: (runId: string): Promise<TimetableGenerationRun> => {
    return httpClient.get<TimetableGenerationRun>(`${BASE}/runs/${encodeURIComponent(runId)}`);
  },

  createRun: async (payload: CreateTimetableRunPayload): Promise<TimetableGenerationRun> => {
    try {
      const run = await httpClient.post<TimetableGenerationRun>(`${BASE}/runs`, payload);
      if (run.status === 'INFEASIBLE') {
        const diag = normalizeDiagnostics(
          run.conflictDiagnostics,
          'Solver pre-flight check marked this schedule configuration as infeasible.',
        );
        throw new InfeasibleScheduleError(diag.summary || 'Schedule infeasible', diag, run);
      }
      return run;
    } catch (err) {
      if (err instanceof InfeasibleScheduleError) {
        throw err;
      }
      if (err instanceof ApiClientError && (err.status === 422 || err.code === 'INFEASIBLE')) {
        const diag = normalizeDiagnostics(null, err.message);
        throw new InfeasibleScheduleError(err.message, diag);
      }
      throw err;
    }
  },

  // ── Workbench Slot Operations ───────────────────────────────────────────
  validateMove: (runId: string, payload: ValidateMovePayload): Promise<ValidateMoveResult> => {
    return httpClient.post<ValidateMoveResult>(
      `${BASE}/runs/${encodeURIComponent(runId)}/validate-move`,
      payload,
    );
  },

  updateSlot: (
    runId: string,
    slotId: string,
    payload: UpdateSlotPayload,
  ): Promise<UpdateSlotResult> => {
    return httpClient.patch<UpdateSlotResult>(
      `${BASE}/runs/${encodeURIComponent(runId)}/slots/${encodeURIComponent(slotId)}`,
      payload,
    );
  },

  getAlternatives: (runId: string, slotId: string): Promise<AlternativesResponse> => {
    const qs = buildQuery({ slotId });
    return httpClient.get<AlternativesResponse>(
      `${BASE}/runs/${encodeURIComponent(runId)}/alternatives${qs}`,
    );
  },

  // ── Publish & Rollback ──────────────────────────────────────────────────
  publishRun: async (runId: string): Promise<TimetableGenerationRun> => {
    const res = await httpClient.post<TimetableGenerationRun>(
      `${BASE}/runs/${encodeURIComponent(runId)}/publish`,
    );
    broadcastTimetableSync(runId);
    return res;
  },

  rollbackRun: async (runId: string): Promise<TimetableGenerationRun> => {
    const res = await httpClient.post<TimetableGenerationRun>(
      `${BASE}/runs/${encodeURIComponent(runId)}/rollback`,
    );
    broadcastTimetableSync(runId);
    return res;
  },

  // ── Faculty Substitutions ───────────────────────────────────────────────
  listSubstitutions: (params?: {
    date?: string;
    classId?: string;
    departmentId?: string;
  }): Promise<FacultySubstitution[]> => {
    const qs = buildQuery({
      date: params?.date,
      classId: params?.classId,
      departmentId: params?.departmentId,
    });
    return httpClient.get<FacultySubstitution[]>(`${BASE}/substitutions${qs}`);
  },

  createSubstitution: (payload: CreateSubstitutionPayload): Promise<FacultySubstitution> => {
    return httpClient.post<FacultySubstitution>(`${BASE}/substitutions`, payload);
  },

  deleteSubstitution: (substitutionId: string): Promise<{ deleted: boolean }> => {
    return httpClient.delete<{ deleted: boolean }>(
      `${BASE}/substitutions/${encodeURIComponent(substitutionId)}`,
    );
  },

  getSubstitutionSuggestions: async (params: {
    date: string;
    classId: string;
    subjectId: string;
    periodNumber: number;
    absentFacultyUid?: string;
  }): Promise<SubstituteCandidate[]> => {
    const qs = buildQuery({
      date: params.date,
      classId: params.classId,
      subjectId: params.subjectId,
      periodNumber: params.periodNumber,
      absentFacultyUid: params.absentFacultyUid,
    });
    try {
      return await httpClient.get<SubstituteCandidate[]>(
        `${BASE}/substitutions/suggestions${qs}`,
      );
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 404) {
        return [];
      }
      throw err;
    }
  },

  // ── Department Reference Loader (Reuses HOD Read APIs) ──────────────────
  loadDepartmentReferences: async (
    fallbackDepartmentId = '',
  ): Promise<DepartmentReferenceData> => {
    const [deptRes, classesRes, subjectsRes, facultyRes] = await Promise.all([
      httpClient.get<{ id?: string; name?: string }>('/hod/department').catch(() => null),
      httpClient
        .get<Array<{ id: string; name: string; currentSemester?: number; studentCount?: number }>>(
          '/hod/classes',
        )
        .catch(() => []),
      httpClient
        .get<
          Array<{
            id: string;
            name: string;
            code: string;
            credits: number;
            semesterNumber: number;
          }>
        >('/hod/subjects')
        .catch(() => []),
      httpClient
        .get<Array<{ uid: string; name: string; email: string; designation?: string }>>(
          '/hod/faculty',
        )
        .catch(() => []),
    ]);

    return {
      departmentId: deptRes?.id || fallbackDepartmentId,
      departmentName: deptRes?.name,
      classes: Array.isArray(classesRes) ? classesRes : [],
      subjects: Array.isArray(subjectsRes) ? subjectsRes : [],
      faculty: Array.isArray(facultyRes) ? facultyRes : [],
    };
  },
};
