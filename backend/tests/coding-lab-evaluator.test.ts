import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  truncateOutput,
  normalizeStdout,
  compareOutputs,
  normalizeJavaSource,
  classifyVerdict,
  redactTestResult,
  evaluateTestResults,
} from '../src/modules/coding-lab/sandbox/outputEvaluator';
import { Judge0Adapter } from '../src/modules/coding-lab/sandbox/judge0.adapter';
import { MockSandboxAdapter } from '../src/modules/coding-lab/sandbox/mockSandbox.adapter';
import { SANDBOX_LIMITS } from '../src/modules/coding-lab/sandbox/sandbox.interface';

describe('Coding Lab Output Evaluator & Sandbox Adapters', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  describe('outputEvaluator', () => {
    it('truncates outputs strictly to <= 16 KB with clean marker', () => {
      const huge = 'A'.repeat(40_000);
      const truncated = truncateOutput(huge);
      expect(Buffer.byteLength(truncated, 'utf8')).toBeLessThanOrEqual(SANDBOX_LIMITS.MAX_OUTPUT_BYTES);
      expect(truncated).toContain('[output truncated at 16 KB]');
    });

    it('normalizes CRLF and trailing whitespace for deterministic comparison', () => {
      expect(normalizeStdout('hello   \r\nworld\t\r\n\r\n')).toBe('hello\nworld');
      expect(compareOutputs('42  \r\n', '42\n')).toBe(true);
      expect(compareOutputs('42\n0', '42\n1')).toBe(false);
    });

    it('normalizes Java public class name to Main when needed', () => {
      const renamed = normalizeJavaSource('public class Solution { public static void main(String[] a){} }', 'java');
      expect(renamed).toContain('public class Main');
      const untouched = normalizeJavaSource('public class Main { }', 'java');
      expect(untouched).toBe('public class Main { }');
      const python = normalizeJavaSource('public class Solution {}', 'python');
      expect(python).toBe('public class Solution {}');
    });

    it('maps Judge0 status IDs and memory messages into exact verdicts', () => {
      expect(
        classifyVerdict({ statusId: 3, statusDescription: 'Accepted', stdout: '1', stderr: null, compileOutput: null, message: null, timeSeconds: 0.01, memoryKb: 5000 }),
      ).toBe('ACCEPTED');
      expect(
        classifyVerdict({ statusId: 5, statusDescription: 'Time Limit Exceeded', stdout: null, stderr: null, compileOutput: null, message: null, timeSeconds: 2, memoryKb: 5000 }),
      ).toBe('TIME_LIMIT_EXCEEDED');
      expect(
        classifyVerdict({ statusId: 6, statusDescription: 'Compilation Error', stdout: null, stderr: null, compileOutput: 'err', message: null, timeSeconds: null, memoryKb: null }),
      ).toBe('COMPILATION_ERROR');
      expect(
        classifyVerdict({ statusId: 11, statusDescription: 'Runtime Error (NZEC)', stdout: null, stderr: 'MemoryError: out of memory', compileOutput: null, message: null, timeSeconds: 0.1, memoryKb: 262144 }),
      ).toBe('MEMORY_LIMIT_EXCEEDED');
      expect(
        classifyVerdict({ statusId: 11, statusDescription: 'Runtime Error (NZEC)', stdout: null, stderr: 'ZeroDivisionError', compileOutput: null, message: null, timeSeconds: 0.02, memoryKb: 4000 }),
      ).toBe('RUNTIME_ERROR');
      expect(
        classifyVerdict({ statusId: 2, statusDescription: 'Processing', stdout: null, stderr: null, compileOutput: null, message: null, timeSeconds: null, memoryKb: null }),
      ).toBe('SANDBOX_BUSY');
    });

    it('strictly redacts hidden test case I/O for student responses', () => {
      const redacted = redactTestResult(
        {
          ordinal: 3,
          isHidden: true,
          passed: true,
          runtimeMs: 14,
          memoryKb: 9200,
          stdin: 'TOP_SECRET_INPUT',
          expected: 'TOP_SECRET_OUTPUT',
          actual: 'TOP_SECRET_OUTPUT',
          explanation: 'Confidential edge case',
        },
        false,
      );
      expect(redacted).toEqual({
        ordinal: 3,
        isHidden: true,
        passed: true,
        runtimeMs: 14,
        memoryKb: 9200,
      });
      expect(JSON.stringify(redacted)).not.toContain('TOP_SECRET');
    });

    it('evaluates weighted scores and aggregates verdict priority correctly', () => {
      const evaluated = evaluateTestResults({
        testCases: [
          { ordinal: 1, stdin: '2 3', expectedStdout: '5', isHidden: false, points: 20 },
          { ordinal: 2, stdin: 'secret-in', expectedStdout: 'secret-out', isHidden: true, points: 80 },
        ],
        rawResults: [
          { statusId: 3, statusDescription: 'Accepted', stdout: '5\n', stderr: null, compileOutput: null, message: null, timeSeconds: 0.012, memoryKb: 8192 },
          { statusId: 3, statusDescription: 'Accepted', stdout: 'wrong-secret', stderr: null, compileOutput: null, message: null, timeSeconds: 0.019, memoryKb: 10240 },
        ],
        maxScore: 100,
        revealHiddenDetails: false,
      });

      expect(evaluated.status).toBe('WRONG_ANSWER');
      expect(evaluated.passedTests).toBe(1);
      expect(evaluated.totalTests).toBe(2);
      expect(evaluated.score).toBe(20);
      expect(evaluated.execTimeMs).toBe(19);
      expect(evaluated.memoryKb).toBe(10240);
      expect(evaluated.results[0].stdin).toBe('2 3');
      expect(evaluated.results[1]).not.toHaveProperty('stdin');
      expect(evaluated.results[1]).not.toHaveProperty('expected');
      expect(evaluated.results[1]).not.toHaveProperty('actual');
    });
  });

  describe('MockSandboxAdapter', () => {
    const adapter = new MockSandboxAdapter();

    it('handles passing code, fork bomb, infinite loop, MLE, syntax error, and huge stdout', async () => {
      const pass = await adapter.executeBatch({
        language: 'python',
        sourceCode: '# MOCK_PASS',
        cases: [{ stdin: '5', expectedStdout: '25' }],
      });
      expect(pass[0].statusId).toBe(3);

      const forkBomb = await adapter.executeBatch({
        language: 'c',
        sourceCode: 'int main() { while(1) fork(); }',
        cases: [{ stdin: '' }],
      });
      expect(classifyVerdict(forkBomb[0])).toBe('RUNTIME_ERROR');

      const infiniteLoop = await adapter.executeBatch({
        language: 'cpp',
        sourceCode: 'int main() { while(true); }',
        cases: [{ stdin: '' }],
      });
      expect(classifyVerdict(infiniteLoop[0])).toBe('TIME_LIMIT_EXCEEDED');

      const mle = await adapter.executeBatch({
        language: 'python',
        sourceCode: '# MLE_TEST',
        cases: [{ stdin: '' }],
      });
      expect(classifyVerdict(mle[0])).toBe('MEMORY_LIMIT_EXCEEDED');

      const syntax = await adapter.executeBatch({
        language: 'java',
        sourceCode: '// SYNTAX_ERROR',
        cases: [{ stdin: '' }],
      });
      expect(classifyVerdict(syntax[0])).toBe('COMPILATION_ERROR');

      const huge = await adapter.executeBatch({
        language: 'python',
        sourceCode: '# HUGE_STDOUT',
        cases: [{ stdin: '' }],
      });
      expect(Buffer.byteLength(huge[0].stdout || '', 'utf8')).toBeLessThanOrEqual(SANDBOX_LIMITS.MAX_OUTPUT_BYTES);
    });
  });

  describe('Judge0Adapter (HTTP REST + Zero-Trust Constraints)', () => {
    it('sends base64 payload with network disabled, PID/file limits, and normalized Java Main class', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          status: { id: 3, description: 'Accepted' },
          stdout: Buffer.from('Hello\n').toString('base64'),
          stderr: null,
          compile_output: null,
          time: '0.042',
          memory: 14200,
        }),
      });
      global.fetch = mockFetch as any;

      const adapter = new Judge0Adapter({
        baseUrl: 'https://judge0.example.test',
        apiKey: 'secret-token',
      });

      const results = await adapter.executeBatch({
        language: 'java',
        sourceCode: 'public class MyApp { public static void main(String[] args) {} }',
        cases: [{ stdin: 'abc' }],
        cpuTimeLimitMs: 99_000, // Should clamp down to MAX_CPU_TIME_SECONDS (5s)
        memoryLimitKb: 999_999, // Should clamp down to MAX_MEMORY_KB (262144 KB)
      });

      expect(results).toHaveLength(1);
      expect(results[0].stdout).toBe('Hello\n');
      expect(results[0].timeSeconds).toBeCloseTo(0.042);

      const [url, init] = mockFetch.mock.calls[0];
      expect(url).toContain('https://judge0.example.test/submissions?base64_encoded=true&wait=true');
      expect(init.headers['X-Auth-Token']).toBe('secret-token');

      const body = JSON.parse(init.body);
      expect(body.enable_network).toBe(false);
      expect(body.max_processes_and_or_threads).toBe(64);
      expect(body.max_file_size).toBe(4096);
      expect(body.cpu_time_limit).toBe(SANDBOX_LIMITS.MAX_CPU_TIME_SECONDS);
      expect(body.memory_limit).toBe(SANDBOX_LIMITS.MAX_MEMORY_KB);
      expect(Buffer.from(body.source_code, 'base64').toString('utf8')).toContain('public class Main');
    });

    it('submits and polls Judge0 batch endpoint for multi-case grading', async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 201,
          json: async () => [{ token: 't1' }, { token: 't2' }],
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            submissions: [
              { token: 't1', status: { id: 3, description: 'Accepted' }, stdout: Buffer.from('10').toString('base64'), time: '0.01', memory: 8000 },
              { token: 't2', status: { id: 4, description: 'Wrong Answer' }, stdout: Buffer.from('9').toString('base64'), time: '0.02', memory: 8100 },
            ],
          }),
        });
      global.fetch = mockFetch as any;

      const adapter = new Judge0Adapter({ baseUrl: 'https://judge0.example.test' });
      const results = await adapter.executeBatch({
        language: 'python',
        sourceCode: 'print(input())',
        cases: [
          { stdin: '10', expectedStdout: '10' },
          { stdin: '8', expectedStdout: '10' },
        ],
      });

      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(mockFetch.mock.calls[0][0]).toContain('/submissions/batch');
      expect(results[0].stdout).toBe('10');
      expect(results[1].statusId).toBe(4);
    });

    it('throws typed 503 SANDBOX_BUSY on HTTP 429 or 503 saturation', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        json: async () => ({}),
      }) as any;

      const adapter = new Judge0Adapter({ baseUrl: 'https://judge0.example.test' });
      await expect(
        adapter.executeBatch({
          language: 'python',
          sourceCode: 'print(1)',
          cases: [{ stdin: '' }],
        }),
      ).rejects.toMatchObject({ statusCode: 503, code: 'SANDBOX_BUSY' });
    });

    it('throws 503 SANDBOX_BUSY on AbortError timeout', async () => {
      global.fetch = vi.fn().mockImplementation(async (_url, init: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        });
      }) as any;

      const adapter = new Judge0Adapter({ baseUrl: 'https://judge0.example.test', timeoutMs: 30 });
      await expect(
        adapter.executeBatch({
          language: 'python',
          sourceCode: 'print(1)',
          cases: [{ stdin: '' }],
        }),
      ).rejects.toMatchObject({ statusCode: 503, code: 'SANDBOX_BUSY' });
    });
  });
});
