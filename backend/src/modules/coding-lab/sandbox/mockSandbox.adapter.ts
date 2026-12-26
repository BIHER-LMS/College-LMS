import { compareOutputs, truncateOutput } from './outputEvaluator';
import {
  SANDBOX_LIMITS,
  type SandboxBatchRequest,
  type SandboxProvider,
  type SandboxRawCaseResult,
} from './sandbox.interface';

/**
 * Deterministic offline Sandbox adapter for CI / Vitest / local dev without Judge0 Docker VM.
 * NEVER executes student code via `eval`, `vm`, or `child_process`.
 */
export class MockSandboxAdapter implements SandboxProvider {
  public readonly name = 'mock' as const;

  async executeBatch(request: SandboxBatchRequest): Promise<SandboxRawCaseResult[]> {
    const code = request.sourceCode;
    const trimmed = code.trim();

    // Explicit Java class mismatch check (only if non-Main public class is un-normalizable; simulate tip)
    const hasSyntaxError =
      /SYNTAX_ERROR|COMPILE_ERROR/i.test(code) ||
      (request.language === 'python' && /def\s+\w+\([^)]*$/.test(trimmed)) ||
      (request.language === 'java' && /\bclass\s*$/.test(trimmed));

    if (hasSyntaxError) {
      return request.cases.map(() => ({
        statusId: 6,
        statusDescription: 'Compilation Error',
        stdout: null,
        stderr: null,
        compileOutput:
          request.language === 'java'
            ? 'Main.java:1: error: class, interface, or enum expected'
            : `${request.language}: syntax error near unexpected token`,
        message: null,
        timeSeconds: 0.01,
        memoryKb: 1024,
      }));
    }

    // Fork bomb / PID limit simulation
    if (/fork\s*\(\s*\)|os\.fork/i.test(code)) {
      return request.cases.map(() => ({
        statusId: 11,
        statusDescription: 'Runtime Error (NZEC)',
        stdout: null,
        stderr: 'Resource temporarily unavailable (max_processes_and_or_threads=64 reached)',
        compileOutput: null,
        message: 'Process limit exceeded',
        timeSeconds: 0.12,
        memoryKb: 16_384,
      }));
    }

    // Infinite loop / TLE simulation
    if (/while\s*\(\s*true\s*\)|while\s+True\s*:|for\s*\(\s*;\s*;\s*\)/i.test(code)) {
      return request.cases.map(() => ({
        statusId: 5,
        statusDescription: 'Time Limit Exceeded',
        stdout: null,
        stderr: null,
        compileOutput: null,
        message: `CPU time limit (${SANDBOX_LIMITS.DEFAULT_CPU_TIME_SECONDS}s) exceeded`,
        timeSeconds: SANDBOX_LIMITS.DEFAULT_CPU_TIME_SECONDS,
        memoryKb: 24_576,
      }));
    }

    // Memory limit exceeded simulation
    if (/MLE_TEST|allocate_huge_memory/i.test(code)) {
      return request.cases.map(() => ({
        statusId: 12,
        statusDescription: 'Runtime Error (Other)',
        stdout: null,
        stderr: 'MemoryError: Cannot allocate memory (limit 262144 KB)',
        compileOutput: null,
        message: 'Memory limit exceeded',
        timeSeconds: 0.35,
        memoryKb: SANDBOX_LIMITS.MAX_MEMORY_KB,
      }));
    }

    // Huge stdout loop simulation (verifies 16 KB truncation)
    if (/HUGE_STDOUT/i.test(code)) {
      const giant = 'x'.repeat(32_000);
      return request.cases.map(() => ({
        statusId: 3,
        statusDescription: 'Accepted',
        stdout: truncateOutput(giant),
        stderr: null,
        compileOutput: null,
        message: null,
        timeSeconds: 0.08,
        memoryKb: 12_000,
      }));
    }

    // Deterministic runtime error simulation
    if (/RUNTIME_ERROR|1\s*\/\s*0|raise\s+RuntimeError/i.test(code)) {
      return request.cases.map(() => ({
        statusId: 11,
        statusDescription: 'Runtime Error (NZEC)',
        stdout: null,
        stderr:
          request.language === 'python'
            ? 'Traceback (most recent call last):\n  File "main.py", line 1\nZeroDivisionError: division by zero'
            : 'Floating point exception (core dumped)',
        compileOutput: null,
        message: 'Exited with non-zero status',
        timeSeconds: 0.02,
        memoryKb: 8_192,
      }));
    }

    // Simulate simple literal stdout markers for tests: e.g., `// MOCK_STDOUT: hello` or `print("...")`
    const mockStdoutMatch = code.match(/(?:MOCK_STDOUT:\s*)(.+)/);
    const pythonPrintMatch =
      request.language === 'python' ? code.match(/^print\((['"])([\s\S]*?)\1\)\s*$/) : null;

    // Pass-through marker simulating a solution that outputs each case's expectedStdout
    const isPassingSolution = /MOCK_PASS/i.test(code);

    return request.cases.map((tc) => {
      let stdout: string;
      if (isPassingSolution && tc.expectedStdout !== undefined) {
        stdout = tc.expectedStdout;
      } else if (mockStdoutMatch) {
        stdout = mockStdoutMatch[1].trim();
      } else if (pythonPrintMatch) {
        stdout = pythonPrintMatch[2];
      } else if (/ECHO_STDIN/i.test(code)) {
        stdout = tc.stdin;
      } else if (/MOCK_WRONG/i.test(code)) {
        stdout = '__wrong_output__';
      } else if (tc.stdin && tc.expectedStdout === undefined) {
        // Custom stdin preview
        stdout = `[mock-${request.language}] received ${tc.stdin.length} bytes of stdin:\n${tc.stdin}`;
      } else {
        stdout = tc.stdin ? tc.stdin.trim() : '';
      }

      const matchesExpected =
        tc.expectedStdout === undefined || compareOutputs(stdout, tc.expectedStdout);

      return {
        statusId: matchesExpected ? 3 : 4,
        statusDescription: matchesExpected ? 'Accepted' : 'Wrong Answer',
        stdout,
        stderr: null,
        compileOutput: null,
        message: null,
        timeSeconds: 0.014,
        memoryKb: 9_420,
      };
    });
  }
}
