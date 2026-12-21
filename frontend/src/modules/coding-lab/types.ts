export type CodingLanguage = 'python' | 'c' | 'cpp' | 'java';
export type CodingDifficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type CodingVerdict =
  | 'ACCEPTED'
  | 'WRONG_ANSWER'
  | 'TIME_LIMIT_EXCEEDED'
  | 'MEMORY_LIMIT_EXCEEDED'
  | 'COMPILATION_ERROR'
  | 'RUNTIME_ERROR'
  | 'SANDBOX_BUSY';

export interface CodingTestCaseDTO {
  id?: string;
  ordinal: number;
  stdin: string;
  expectedStdout: string;
  isHidden: boolean;
  points: number;
  explanation?: string | null;
}

export interface CodingTestResultDTO {
  ordinal: number;
  isHidden: boolean;
  passed: boolean;
  runtimeMs: number;
  memoryKb?: number;
  stdin?: string;
  expected?: string;
  actual?: string;
  explanation?: string | null;
}

export interface CodingSubmissionResultDTO {
  submissionId?: string;
  isPractice?: boolean;
  status: CodingVerdict;
  passedTests: number;
  totalTests: number;
  score: number;
  maxScore?: number;
  execTimeMs: number | null;
  memoryKb: number | null;
  stdout?: string | null;
  stderr: string | null;
  results: CodingTestResultDTO[];
}

export interface CodingAssignmentListItem {
  id: string;
  collegeId: string;
  classSubjectId: string | null;
  facultyUid: string;
  title: string;
  slug: string;
  difficulty: CodingDifficulty;
  allowedLanguages: CodingLanguage[];
  timeLimitMs: number;
  memoryLimitKb: number;
  maxScore: number;
  dueDate: string | null;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
  testCaseCount?: number;
  bestScore?: number | null;
  bestStatus?: CodingVerdict | null;
}

export interface CodingAssignmentDetail extends CodingAssignmentListItem {
  problemMarkdown: string;
  starterCode: Partial<Record<CodingLanguage, string>>;
  testCases: CodingTestCaseDTO[];
  hiddenTestCount: number;
}

export interface CodingSubmissionListItem {
  id: string;
  assignmentId: string;
  studentUid: string;
  language: CodingLanguage;
  isPractice: boolean;
  status: CodingVerdict;
  passedTests: number;
  totalTests: number;
  score: number;
  execTimeMs: number | null;
  memoryKb: number | null;
  createdAt: string;
}

export interface CodingSubmissionDetail extends CodingSubmissionListItem {
  sourceCode: string;
  customStdin: string | null;
  stdout: string | null;
  stderr: string | null;
  aiDebugHint: string | null;
}

export interface CodingAiDebugResponse {
  hint: string;
  mode: 'hint' | 'explain';
  cached: boolean;
  provider: 'groq' | 'fallback';
  guardrailApplied: boolean;
}

export interface CodingAssignmentAnalytics {
  assignmentId: string;
  totalSubmissions: number;
  uniqueStudentsAttempted: number;
  uniqueStudentsAccepted: number;
  completionRate: number;
  averageScore: number;
  averageRuntimeMs: number;
  averageMemoryKb: number;
  languageBreakdown: Record<CodingLanguage, number>;
  statusBreakdown: Record<string, number>;
  studentSummary: Array<{
    studentUid: string;
    attempts: number;
    bestScore: number;
    bestStatus: CodingVerdict;
    primaryLanguage: CodingLanguage;
    lastSubmittedAt: string;
  }>;
}

export interface CreateCodingAssignmentPayload {
  classSubjectId?: string | null;
  title: string;
  slug: string;
  difficulty: CodingDifficulty;
  problemMarkdown: string;
  allowedLanguages: CodingLanguage[];
  starterCode: Partial<Record<CodingLanguage, string>>;
  timeLimitMs: number;
  memoryLimitKb: number;
  maxScore: number;
  dueDate?: string | null;
  isPublished: boolean;
  testCases: Array<{
    ordinal: number;
    stdin: string;
    expectedStdout: string;
    isHidden: boolean;
    points: number;
    explanation?: string | null;
  }>;
}

export interface UpdateCodingAssignmentPayload {
  classSubjectId?: string | null;
  title?: string;
  difficulty?: CodingDifficulty;
  problemMarkdown?: string;
  allowedLanguages?: CodingLanguage[];
  starterCode?: Partial<Record<CodingLanguage, string>>;
  timeLimitMs?: number;
  memoryLimitKb?: number;
  maxScore?: number;
  dueDate?: string | null;
  isPublished?: boolean;
  testCases?: Array<{
    ordinal: number;
    stdin: string;
    expectedStdout: string;
    isHidden: boolean;
    points: number;
    explanation?: string | null;
  }>;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export const LANGUAGE_LABELS: Record<CodingLanguage, string> = {
  python: 'Python 3',
  c: 'C (GCC)',
  cpp: 'C++ (G++)',
  java: 'Java (OpenJDK)',
};

export const DEFAULT_STARTER_CODE: Record<CodingLanguage, string> = {
  python: `import sys

def solve() -> None:
    data = sys.stdin.read().strip()
    # Write your solution here
    print(data)

if __name__ == "__main__":
    solve()
`,
  c: `#include <stdio.h>

int main(void) {
    // Write your C solution here
    return 0;
}
`,
  cpp: `#include <iostream>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    // Write your C++ solution here
    return 0;
}
`,
  java: `import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        // Write your Java solution here (keep class named Main)
    }
}
`,
};

export function getDraftStorageKey(uid: string, assignmentId: string, language: CodingLanguage): string {
  return `coding_lab_draft:${uid || 'anon'}:${assignmentId}:${language}`;
}
