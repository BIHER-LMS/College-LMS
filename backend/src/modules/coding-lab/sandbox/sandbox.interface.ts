import type { CodingLanguage, CodingVerdict } from '../codingLab.validation';

/**
 * Standard Judge0 CE language IDs.
 * https://ce.judge0.com/languages
 */
export const JUDGE0_LANGUAGE_IDS: Record<CodingLanguage, number> = {
  python: 71, // Python (3.8.1 / 3.x)
  c: 50,      // C (GCC 9.2.0)
  cpp: 54,    // C++ (GCC 9.2.0)
  java: 62,   // Java (OpenJDK 13.0.1+)
};

/**
 * Zero-Trust Sandbox Resource Ceilings (Section 22)
 */
export const SANDBOX_LIMITS = {
  MAX_CPU_TIME_SECONDS: 5,
  MAX_WALL_TIME_SECONDS: 10,
  DEFAULT_CPU_TIME_SECONDS: 2,
  MAX_MEMORY_KB: 262_144,         // 256 MB
  DEFAULT_MEMORY_KB: 262_144,     // 256 MB
  MAX_PROCESSES_OR_THREADS: 64,   // Blocks fork bombs
  MAX_FILE_SIZE_KB: 4_096,        // 4 MB blocks disk fill
  MAX_OUTPUT_BYTES: 16_384,       // 16 KB stored stdout/stderr cap
  BATCH_TIMEOUT_MS: 8_000,        // <= 8s batch timeout (Section 35)
  MAX_CONCURRENCY: 3,             // Bounded concurrency fallback
} as const;

export interface SandboxRunCase {
  stdin: string;
  expectedStdout?: string;
}

export interface SandboxBatchRequest {
  language: CodingLanguage;
  sourceCode: string;
  cases: SandboxRunCase[];
  cpuTimeLimitMs?: number;
  memoryLimitKb?: number;
  signal?: AbortSignal;
}

export interface SandboxRawCaseResult {
  statusId: number;
  statusDescription: string;
  stdout: string | null;
  stderr: string | null;
  compileOutput: string | null;
  message: string | null;
  timeSeconds: number | null;
  memoryKb: number | null;
}

export interface SandboxEvaluatedCase {
  verdict: CodingVerdict;
  stdout: string;
  stderr: string;
  runtimeMs: number;
  memoryKb: number;
}

export interface SandboxProvider {
  readonly name: 'judge0' | 'mock';
  executeBatch(request: SandboxBatchRequest): Promise<SandboxRawCaseResult[]>;
}
