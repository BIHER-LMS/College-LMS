import { httpClient } from '../../../shared/api/httpClient';
import type {
  CodingAiDebugResponse,
  CodingAssignmentAnalytics,
  CodingAssignmentDetail,
  CodingAssignmentListItem,
  CodingDifficulty,
  CodingLanguage,
  CodingSubmissionDetail,
  CodingSubmissionListItem,
  CodingSubmissionResultDTO,
  CreateCodingAssignmentPayload,
  PaginatedResult,
  UpdateCodingAssignmentPayload,
} from '../types';

const BASE = '/coding-lab';

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export const codingLabApi = {
  listAssignments(params?: {
    difficulty?: CodingDifficulty;
    classSubjectId?: string;
    search?: string;
    includeUnpublished?: boolean;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResult<CodingAssignmentListItem>> {
    return httpClient.get<PaginatedResult<CodingAssignmentListItem>>(
      `${BASE}/assignments${buildQuery(params || {})}`,
    );
  },

  getAssignment(id: string): Promise<CodingAssignmentDetail> {
    return httpClient.get<CodingAssignmentDetail>(`${BASE}/assignments/${id}`, {
      skipDedupe: true,
    });
  },

  createAssignment(payload: CreateCodingAssignmentPayload): Promise<CodingAssignmentDetail> {
    return httpClient.post<CodingAssignmentDetail>(`${BASE}/assignments`, payload);
  },

  updateAssignment(
    id: string,
    payload: UpdateCodingAssignmentPayload,
  ): Promise<CodingAssignmentDetail> {
    return httpClient.patch<CodingAssignmentDetail>(`${BASE}/assignments/${id}`, payload);
  },

  runPractice(payload: {
    assignmentId: string;
    language: CodingLanguage;
    sourceCode: string;
    customStdin?: string;
  }): Promise<CodingSubmissionResultDTO> {
    return httpClient.post<CodingSubmissionResultDTO>(`${BASE}/run`, payload);
  },

  submitSolution(
    assignmentId: string,
    payload: { language: CodingLanguage; sourceCode: string },
  ): Promise<CodingSubmissionResultDTO> {
    return httpClient.post<CodingSubmissionResultDTO>(
      `${BASE}/assignments/${assignmentId}/submit`,
      payload,
    );
  },

  listSubmissions(
    assignmentId: string,
    params?: {
      includePractice?: boolean;
      language?: CodingLanguage;
      page?: number;
      limit?: number;
    },
  ): Promise<PaginatedResult<CodingSubmissionListItem>> {
    return httpClient.get<PaginatedResult<CodingSubmissionListItem>>(
      `${BASE}/assignments/${assignmentId}/submissions${buildQuery(params || {})}`,
      { skipDedupe: true },
    );
  },

  getSubmission(submissionId: string): Promise<CodingSubmissionDetail> {
    return httpClient.get<CodingSubmissionDetail>(`${BASE}/submissions/${submissionId}`, {
      skipDedupe: true,
    });
  },

  requestAiDebug(payload: {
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
  }): Promise<CodingAiDebugResponse> {
    return httpClient.post<CodingAiDebugResponse>(`${BASE}/ai/debug`, payload);
  },

  getAnalytics(assignmentId: string): Promise<CodingAssignmentAnalytics> {
    return httpClient.get<CodingAssignmentAnalytics>(`${BASE}/assignments/${assignmentId}/analytics`, {
      skipDedupe: true,
    });
  },
};
