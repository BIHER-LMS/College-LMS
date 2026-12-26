import type {
  CodingLanguage,
  CodingTestResultDTO,
  CodingVerdict,
} from '../codingLab.validation';
import {
  SANDBOX_LIMITS,
  type SandboxRawCaseResult,
} from './sandbox.interface';

const TRUNCATION_SUFFIX = '\n... [output truncated at 16 KB]';

/**
 * Cleanly truncates stdout/stderr to <= 16 KB UTF-8 without splitting multi-byte chars.
 */
export function truncateOutput(raw: string | null | undefined, maxBytes = SANDBOX_LIMITS.MAX_OUTPUT_BYTES): string {
  if (!raw) return '';
  const cleaned = raw.replace(/\0/g, '');
  if (Buffer.byteLength(cleaned, 'utf8') <= maxBytes) {
    return cleaned;
  }

  const budget = Math.max(0, maxBytes - Buffer.byteLength(TRUNCATION_SUFFIX, 'utf8'));
  const buf = Buffer.from(cleaned, 'utf8').subarray(0, budget);
  // Decode cleanly, stripping any incomplete trailing UTF-8 replacement character if split mid-sequence
  const sliced = buf.toString('utf8').replace(/\uFFFD$/, '');
  return `${sliced}${TRUNCATION_SUFFIX}`;
}

/**
 * Normalizes program output for deterministic comparison:
 * - Converts CRLF / CR line endings to LF
 * - Strips trailing horizontal whitespace on each line
 * - Removes trailing blank lines / trailing newlines
 */
export function normalizeStdout(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/\0/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n+$/g, '');
}

export function compareOutputs(actual: string | null | undefined, expected: string | null | undefined): boolean {
  return normalizeStdout(actual) === normalizeStdout(expected);
}

/**
 * Maps Judge0 CE status IDs & stderr/message signatures into CodingVerdict.
 * Judge0 CE statuses:
 *  1: In Queue, 2: Processing, 3: Accepted, 4: Wrong Answer,
 *  5: Time Limit Exceeded, 6: Compilation Error,
 *  7..12: Runtime Errors (SIGSEGV, SIGXFSZ, SIGFPE, SIGABRT, NZEC, Other),
 *  13: Internal Error, 14: Exec Format Error
 */
export function classifyVerdict(raw: SandboxRawCaseResult): CodingVerdict {
  const desc = (raw.statusDescription || '').toLowerCase();
  const msg = `${raw.message || ''}\n${raw.stderr || ''}`.toLowerCase();

  if (raw.statusId === 6 || desc.includes('compilation')) {
    return 'COMPILATION_ERROR';
  }
  if (raw.statusId === 5 || desc.includes('time limit')) {
    return 'TIME_LIMIT_EXCEEDED';
  }
  if (
    desc.includes('memory limit') ||
    msg.includes('out of memory') ||
    msg.includes('memoryerror') ||
    msg.includes('cannot allocate memory') ||
    msg.includes('mle')
  ) {
    return 'MEMORY_LIMIT_EXCEEDED';
  }
  if (raw.statusId === 13 || raw.statusId === 14) {
    return 'RUNTIME_ERROR';
  }
  if (raw.statusId >= 7 && raw.statusId <= 12) {
    return 'RUNTIME_ERROR';
  }
  if (raw.statusId === 4) {
    return 'WRONG_ANSWER';
  }
  if (raw.statusId === 3) {
    return 'ACCEPTED';
  }
  if (raw.statusId === 1 || raw.statusId === 2) {
    return 'SANDBOX_BUSY';
  }
  return 'RUNTIME_ERROR';
}

export interface TestCaseSpec {
  ordinal: number;
  stdin: string;
  expectedStdout: string;
  isHidden: boolean;
  points: number;
  explanation?: string | null;
}

export interface EvaluatedSubmission {
  status: CodingVerdict;
  passedTests: number;
  totalTests: number;
  score: number;
  maxScore: number;
  execTimeMs: number | null;
  memoryKb: number | null;
  stderr: string | null;
  stdout: string | null;
  results: CodingTestResultDTO[];
}

/**
 * Strictly redacts hidden test case inputs, expected outputs, actual outputs,
 * and explanations before returning any DTO to a student client.
 */
export function redactTestResult(
  result: CodingTestResultDTO,
  allowHiddenDetails = false,
): CodingTestResultDTO {
  if (result.isHidden && !allowHiddenDetails) {
    return {
      ordinal: result.ordinal,
      isHidden: true,
      passed: result.passed,
      runtimeMs: result.runtimeMs,
      memoryKb: result.memoryKb,
    };
  }
  return result;
}

/**
 * Normalizes Java source code so public classes match `Main.java` convention
 * when the student writes a single top-level public class with a different name.
 * Leaves already-valid `public class Main` untouched.
 */
export function normalizeJavaSource(sourceCode: string, language: CodingLanguage): string {
  if (language !== 'java') return sourceCode;
  if (/\bpublic\s+class\s+Main\b/.test(sourceCode)) {
    return sourceCode;
  }
  return sourceCode.replace(/\bpublic\s+class\s+[A-Za-z_][A-Za-z0-9_]*\b/, 'public class Main');
}

/**
 * Evaluates raw sandbox outputs against test cases and computes deterministic
 * verdict, weighted score, telemetry, and strictly redacted results.
 */
export function evaluateTestResults(params: {
  testCases: TestCaseSpec[];
  rawResults: SandboxRawCaseResult[];
  maxScore: number;
  revealHiddenDetails?: boolean;
}): EvaluatedSubmission {
  const { testCases, rawResults, maxScore, revealHiddenDetails = false } = params;

  const totalPoints = testCases.reduce((sum, tc) => sum + Math.max(0, tc.points), 0);
  let earnedPoints = 0;
  let passedTests = 0;
  let maxTimeMs = 0;
  let maxMemoryKb = 0;
  let hasTimeData = false;
  let hasMemoryData = false;
  let firstStderr: string | null = null;
  let firstStdout: string | null = null;
  let overallStatus: CodingVerdict = 'ACCEPTED';

  const statusPriority: Record<CodingVerdict, number> = {
    ACCEPTED: 0,
    WRONG_ANSWER: 1,
    RUNTIME_ERROR: 2,
    MEMORY_LIMIT_EXCEEDED: 3,
    TIME_LIMIT_EXCEEDED: 4,
    COMPILATION_ERROR: 5,
    SANDBOX_BUSY: 6,
  };

  const results: CodingTestResultDTO[] = testCases.map((tc, index) => {
    const raw = rawResults[index];
    if (!raw) {
      if (statusPriority.SANDBOX_BUSY > statusPriority[overallStatus]) {
        overallStatus = 'SANDBOX_BUSY';
      }
      return redactTestResult(
        {
          ordinal: tc.ordinal,
          isHidden: tc.isHidden,
          passed: false,
          runtimeMs: 0,
          stdin: tc.stdin,
          expected: tc.expectedStdout,
          actual: '',
          explanation: tc.explanation ?? null,
        },
        revealHiddenDetails,
      );
    }

    const runtimeMs = raw.timeSeconds !== null && Number.isFinite(raw.timeSeconds)
      ? Math.max(0, Math.round(raw.timeSeconds * 1000))
      : 0;
    const memoryKb = raw.memoryKb !== null && Number.isFinite(raw.memoryKb)
      ? Math.max(0, Math.round(raw.memoryKb))
      : 0;

    if (raw.timeSeconds !== null) {
      hasTimeData = true;
      if (runtimeMs > maxTimeMs) maxTimeMs = runtimeMs;
    }
    if (raw.memoryKb !== null) {
      hasMemoryData = true;
      if (memoryKb > maxMemoryKb) maxMemoryKb = memoryKb;
    }

    const combinedErr = truncateOutput(
      [raw.compileOutput, raw.stderr, raw.message && raw.statusId !== 3 ? raw.message : null]
        .filter((s) => typeof s === 'string' && s.trim().length > 0)
        .join('\n'),
    );

    if (!firstStderr && combinedErr) {
      firstStderr = combinedErr;
    }

    const safeStdout = truncateOutput(raw.stdout);
    if (!firstStdout && !tc.isHidden && safeStdout) {
      firstStdout = safeStdout;
    }

    let caseVerdict = classifyVerdict(raw);
    let passed = false;

    if (caseVerdict === 'ACCEPTED') {
      // Perform our own deterministic whitespace-safe comparison against expectedStdout
      if (compareOutputs(raw.stdout, tc.expectedStdout)) {
        passed = true;
        passedTests++;
        earnedPoints += Math.max(0, tc.points);
      } else {
        caseVerdict = 'WRONG_ANSWER';
      }
    }

    if (statusPriority[caseVerdict] > statusPriority[overallStatus]) {
      overallStatus = caseVerdict;
    }

    const fullResult: CodingTestResultDTO = {
      ordinal: tc.ordinal,
      isHidden: tc.isHidden,
      passed,
      runtimeMs,
      memoryKb,
      stdin: tc.stdin,
      expected: tc.expectedStdout,
      actual: safeStdout,
      explanation: tc.explanation ?? null,
    };

    return redactTestResult(fullResult, revealHiddenDetails);
  });

  // Never leak hidden test stdout through top-level stderr/stdout when a hidden test triggered WA
  const score =
    totalPoints > 0
      ? Math.round(((earnedPoints / totalPoints) * maxScore) * 100) / 100
      : passedTests === testCases.length && testCases.length > 0
        ? maxScore
        : 0;

  return {
    status: testCases.length === 0 ? 'ACCEPTED' : overallStatus,
    passedTests,
    totalTests: testCases.length,
    score,
    maxScore,
    execTimeMs: hasTimeData ? maxTimeMs : null,
    memoryKb: hasMemoryData ? maxMemoryKb : null,
    stdout: firstStdout,
    stderr: firstStderr,
    results,
  };
}
