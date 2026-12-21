import { z } from 'zod';

export const CODING_LANGUAGES = ['python', 'c', 'cpp', 'java'] as const;
export type CodingLanguage = (typeof CODING_LANGUAGES)[number];

export const CODING_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'] as const;
export type CodingDifficulty = (typeof CODING_DIFFICULTIES)[number];

export const CODING_VERDICTS = [
  'ACCEPTED',
  'WRONG_ANSWER',
  'TIME_LIMIT_EXCEEDED',
  'MEMORY_LIMIT_EXCEEDED',
  'COMPILATION_ERROR',
  'RUNTIME_ERROR',
  'SANDBOX_BUSY',
] as const;
export type CodingVerdict = (typeof CODING_VERDICTS)[number];

export const MAX_SOURCE_CODE_BYTES = 65_536; // 64 KB
export const MAX_CUSTOM_STDIN_BYTES = 32_768; // 32 KB
export const MAX_OUTPUT_BYTES = 16_384; // 16 KB
export const DEFAULT_TIME_LIMIT_MS = 2_000;
export const MAX_TIME_LIMIT_MS = 5_000;
export const DEFAULT_MEMORY_LIMIT_KB = 262_144; // 256 MB
export const MAX_MEMORY_LIMIT_KB = 262_144; // 256 MB

export const codingLanguageSchema = z.enum(CODING_LANGUAGES);
export const codingDifficultySchema = z.enum(CODING_DIFFICULTIES);

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const codingTestCaseInputSchema = z
  .object({
    ordinal: z.number().int().min(1).max(200),
    stdin: z.string().max(MAX_CUSTOM_STDIN_BYTES).default(''),
    expectedStdout: z.string().max(MAX_OUTPUT_BYTES).default(''),
    isHidden: z.boolean().default(false),
    points: z.number().int().min(0).max(1000).default(10),
    explanation: z.string().max(1000).nullable().optional(),
  })
  .strict();

export const starterCodeMapSchema = z
  .object({
    python: z.string().max(MAX_SOURCE_CODE_BYTES).optional(),
    c: z.string().max(MAX_SOURCE_CODE_BYTES).optional(),
    cpp: z.string().max(MAX_SOURCE_CODE_BYTES).optional(),
    java: z.string().max(MAX_SOURCE_CODE_BYTES).optional(),
  })
  .strict();

export const createCodingAssignmentSchema = z
  .object({
    classSubjectId: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(3).max(200),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(2)
      .max(120)
      .regex(slugRegex, 'Slug must be lowercase alphanumeric words separated by hyphens'),
    difficulty: codingDifficultySchema.default('MEDIUM'),
    problemMarkdown: z.string().trim().min(10).max(100_000),
    allowedLanguages: z.array(codingLanguageSchema).min(1).max(4).default(['python', 'c', 'cpp', 'java']),
    starterCode: starterCodeMapSchema.default({}),
    timeLimitMs: z.number().int().min(200).max(MAX_TIME_LIMIT_MS).default(DEFAULT_TIME_LIMIT_MS),
    memoryLimitKb: z.number().int().min(16_384).max(MAX_MEMORY_LIMIT_KB).default(DEFAULT_MEMORY_LIMIT_KB),
    maxScore: z.number().int().min(1).max(1000).default(100),
    dueDate: z.string().datetime().nullable().optional(),
    isPublished: z.boolean().default(false),
    testCases: z.array(codingTestCaseInputSchema).min(1).max(50),
  })
  .strict()
  .superRefine((data, ctx) => {
    const seen = new Set<number>();
    for (const tc of data.testCases) {
      if (seen.has(tc.ordinal)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['testCases'],
          message: `Duplicate test case ordinal: ${tc.ordinal}`,
        });
      }
      seen.add(tc.ordinal);
    }
  });

export const updateCodingAssignmentSchema = z
  .object({
    classSubjectId: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(3).max(200).optional(),
    difficulty: codingDifficultySchema.optional(),
    problemMarkdown: z.string().trim().min(10).max(100_000).optional(),
    allowedLanguages: z.array(codingLanguageSchema).min(1).max(4).optional(),
    starterCode: starterCodeMapSchema.optional(),
    timeLimitMs: z.number().int().min(200).max(MAX_TIME_LIMIT_MS).optional(),
    memoryLimitKb: z.number().int().min(16_384).max(MAX_MEMORY_LIMIT_KB).optional(),
    maxScore: z.number().int().min(1).max(1000).optional(),
    dueDate: z.string().datetime().nullable().optional(),
    isPublished: z.boolean().optional(),
    testCases: z.array(codingTestCaseInputSchema).min(1).max(50).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.testCases) {
      const seen = new Set<number>();
      for (const tc of data.testCases) {
        if (seen.has(tc.ordinal)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['testCases'],
            message: `Duplicate test case ordinal: ${tc.ordinal}`,
          });
        }
        seen.add(tc.ordinal);
      }
    }
  });

export const codingRunSchema = z
  .object({
    assignmentId: z.string().uuid(),
    language: codingLanguageSchema,
    sourceCode: z
      .string()
      .min(1)
      .max(MAX_SOURCE_CODE_BYTES)
      .refine((v) => Buffer.byteLength(v, 'utf8') <= MAX_SOURCE_CODE_BYTES, {
        message: 'Source code must not exceed 64 KB',
      }),
    customStdin: z
      .string()
      .max(MAX_CUSTOM_STDIN_BYTES)
      .refine((v) => Buffer.byteLength(v, 'utf8') <= MAX_CUSTOM_STDIN_BYTES, {
        message: 'Custom stdin must not exceed 32 KB',
      })
      .optional(),
  })
  .strict();

export const codingSubmitSchema = z
  .object({
    language: codingLanguageSchema,
    sourceCode: z
      .string()
      .min(1)
      .max(MAX_SOURCE_CODE_BYTES)
      .refine((v) => Buffer.byteLength(v, 'utf8') <= MAX_SOURCE_CODE_BYTES, {
        message: 'Source code must not exceed 64 KB',
      }),
  })
  .strict();

export const codingAiDebugSchema = z
  .object({
    assignmentId: z.string().uuid(),
    language: codingLanguageSchema,
    sourceCode: z
      .string()
      .min(1)
      .max(MAX_SOURCE_CODE_BYTES)
      .refine((v) => Buffer.byteLength(v, 'utf8') <= MAX_SOURCE_CODE_BYTES, {
        message: 'Source code must not exceed 64 KB',
      }),
    mode: z.enum(['hint', 'explain']).default('hint'),
    stderr: z.string().max(MAX_OUTPUT_BYTES).nullable().optional(),
    failedHiddenCount: z.number().int().min(0).max(200).default(0),
    failedPublicSummary: z
      .array(
        z
          .object({
            ordinal: z.number().int().min(1),
            expectedPreview: z.string().max(500).optional(),
            actualPreview: z.string().max(500).optional(),
          })
          .strict(),
      )
      .max(10)
      .optional(),
    submissionId: z.string().uuid().optional(),
  })
  .strict();

export const listAssignmentsQuerySchema = z.object({
  difficulty: codingDifficultySchema.optional(),
  classSubjectId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  includeUnpublished: z.coerce.boolean().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const listSubmissionsQuerySchema = z.object({
  includePractice: z.coerce.boolean().optional(),
  language: codingLanguageSchema.optional(),
  status: z.enum(CODING_VERDICTS).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const uuidIdParamSchema = z.object({
  id: z.string().uuid(),
});

// ─── Response DTO Contracts (Section 19) ────────────────────

export interface CodingTestResultDTO {
  ordinal: number;
  isHidden: boolean;
  passed: boolean;
  runtimeMs: number;
  memoryKb?: number;
  stdin?: string;    // Omitted strictly when isHidden === true
  expected?: string; // Omitted strictly when isHidden === true
  actual?: string;   // Omitted strictly when isHidden === true
  explanation?: string | null; // Omitted strictly when isHidden === true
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
  stdout?: string | null; // Truncated <= 16KB (custom stdin runs)
  stderr: string | null;  // Truncated <= 16KB
  results: CodingTestResultDTO[];
}

export interface PublicTestCaseDTO {
  id: string;
  ordinal: number;
  stdin: string;
  expectedStdout: string;
  isHidden: boolean;
  points: number;
  explanation: string | null;
}

export interface CodingAssignmentListItemDTO {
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

export interface CodingAssignmentDetailDTO extends CodingAssignmentListItemDTO {
  problemMarkdown: string;
  starterCode: Partial<Record<CodingLanguage, string>>;
  testCases: PublicTestCaseDTO[];
  hiddenTestCount: number;
}

export interface CodingSubmissionListItemDTO {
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

export interface CodingSubmissionDetailDTO extends CodingSubmissionListItemDTO {
  sourceCode: string;
  customStdin: string | null;
  stdout: string | null;
  stderr: string | null;
  aiDebugHint: string | null;
}

export interface CodingAssignmentAnalyticsDTO {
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

export type CreateCodingAssignmentInput = z.infer<typeof createCodingAssignmentSchema>;
export type UpdateCodingAssignmentInput = z.infer<typeof updateCodingAssignmentSchema>;
export type CodingRunInput = z.infer<typeof codingRunSchema>;
export type CodingSubmitInput = z.infer<typeof codingSubmitSchema>;
export type CodingAiDebugInput = z.infer<typeof codingAiDebugSchema>;
export type ListAssignmentsQuery = z.infer<typeof listAssignmentsQuerySchema>;
export type ListSubmissionsQuery = z.infer<typeof listSubmissionsQuerySchema>;
