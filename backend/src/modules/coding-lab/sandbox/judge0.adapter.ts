import { AppError } from '../../../utils/errors';
import { logger } from '../../../utils/logger';
import { normalizeJavaSource } from './outputEvaluator';
import {
  JUDGE0_LANGUAGE_IDS,
  SANDBOX_LIMITS,
  type SandboxBatchRequest,
  type SandboxProvider,
  type SandboxRawCaseResult,
} from './sandbox.interface';

interface Judge0SubmissionPayload {
  source_code: string;
  language_id: number;
  stdin: string;
  cpu_time_limit: number;
  wall_time_limit: number;
  memory_limit: number;
  max_processes_and_or_threads: number;
  max_file_size: number;
  enable_network: boolean;
  redirect_stderr_to_stdout: boolean;
}

interface Judge0ResponseItem {
  token?: string;
  stdout?: string | null;
  stderr?: string | null;
  compile_output?: string | null;
  message?: string | null;
  time?: string | number | null;
  memory?: number | null;
  status?: { id?: number; description?: string };
}

function toBase64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

function fromBase64(encoded: string | null | undefined): string | null {
  if (!encoded) return null;
  try {
    return Buffer.from(encoded, 'base64').toString('utf8');
  } catch {
    return encoded;
  }
}

function mapJudge0Item(item: Judge0ResponseItem): SandboxRawCaseResult {
  const parsedTime =
    item.time === null || item.time === undefined ? null : Number(item.time);
  return {
    statusId: Number(item.status?.id ?? 13),
    statusDescription: String(item.status?.description ?? 'Internal Error'),
    stdout: fromBase64(item.stdout),
    stderr: fromBase64(item.stderr),
    compileOutput: fromBase64(item.compile_output),
    message: item.message ? String(item.message) : null,
    timeSeconds: parsedTime !== null && Number.isFinite(parsedTime) ? parsedTime : null,
    memoryKb: typeof item.memory === 'number' && Number.isFinite(item.memory) ? item.memory : null,
  };
}

function createSandboxBusyError(message = 'Execution sandbox is busy. Please retry shortly.'): AppError {
  return new AppError(503, 'SANDBOX_BUSY', message);
}

/**
 * External Judge0 CE HTTP REST Sandbox Adapter.
 * Strictly communicates over HTTPS with zero local code execution (`child_process` is banned).
 */
export class Judge0Adapter implements SandboxProvider {
  public readonly name = 'judge0' as const;
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly timeoutMs: number;

  constructor(options?: { baseUrl?: string; apiKey?: string; timeoutMs?: number }) {
    const url = options?.baseUrl ?? process.env.JUDGE0_API_URL ?? '';
    this.baseUrl = url.replace(/\/+$/, '');
    this.apiKey = options?.apiKey ?? process.env.JUDGE0_API_KEY;
    this.timeoutMs = Math.min(options?.timeoutMs ?? SANDBOX_LIMITS.BATCH_TIMEOUT_MS, SANDBOX_LIMITS.BATCH_TIMEOUT_MS);
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.apiKey) {
      headers['X-Auth-Token'] = this.apiKey;
      headers['X-RapidAPI-Key'] = this.apiKey;
    }
    return headers;
  }

  private buildPayload(req: SandboxBatchRequest, stdin: string): Judge0SubmissionPayload {
    const normalizedSource = normalizeJavaSource(req.sourceCode, req.language);
    const requestedCpuS = (req.cpuTimeLimitMs ?? SANDBOX_LIMITS.DEFAULT_CPU_TIME_SECONDS * 1000) / 1000;
    const cpuTimeLimit = Math.max(0.2, Math.min(requestedCpuS, SANDBOX_LIMITS.MAX_CPU_TIME_SECONDS));
    const wallTimeLimit = Math.min(cpuTimeLimit * 2.5, SANDBOX_LIMITS.MAX_WALL_TIME_SECONDS);
    const memoryLimit = Math.max(
      16_384,
      Math.min(req.memoryLimitKb ?? SANDBOX_LIMITS.DEFAULT_MEMORY_KB, SANDBOX_LIMITS.MAX_MEMORY_KB),
    );

    return {
      source_code: toBase64(normalizedSource),
      language_id: JUDGE0_LANGUAGE_IDS[req.language],
      stdin: toBase64(stdin),
      cpu_time_limit: cpuTimeLimit,
      wall_time_limit: wallTimeLimit,
      memory_limit: memoryLimit,
      max_processes_and_or_threads: SANDBOX_LIMITS.MAX_PROCESSES_OR_THREADS,
      max_file_size: SANDBOX_LIMITS.MAX_FILE_SIZE_KB,
      enable_network: false,
      redirect_stderr_to_stdout: false,
    };
  }

  private createLinkedController(externalSignal?: AbortSignal): {
    controller: AbortController;
    cleanup: () => void;
  } {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new Error('Judge0 sandbox request timed out'));
    }, this.timeoutMs);

    const onExternalAbort = () => controller.abort(externalSignal?.reason);
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    return {
      controller,
      cleanup: () => {
        clearTimeout(timer);
        externalSignal?.removeEventListener('abort', onExternalAbort);
      },
    };
  }

  async executeBatch(request: SandboxBatchRequest): Promise<SandboxRawCaseResult[]> {
    if (!this.baseUrl) {
      throw createSandboxBusyError('Judge0 sandbox URL is not configured.');
    }

    if (request.cases.length === 0) {
      return [];
    }

    const { controller, cleanup } = this.createLinkedController(request.signal);

    try {
      // Single case uses synchronous wait endpoint for lower latency
      if (request.cases.length === 1) {
        const payload = this.buildPayload(request, request.cases[0].stdin);
        const res = await fetch(`${this.baseUrl}/submissions?base64_encoded=true&wait=true`, {
          method: 'POST',
          headers: this.getHeaders(),
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (res.status === 429 || res.status === 503 || res.status === 502 || res.status === 504) {
          throw createSandboxBusyError();
        }
        if (!res.ok) {
          throw new AppError(502, 'SANDBOX_ERROR', `Sandbox returned HTTP ${res.status}`);
        }

        const item = (await res.json()) as Judge0ResponseItem;
        return [mapJudge0Item(item)];
      }

      // Multi-case batch submission (avoids Vercel 10s serverless timeout on 10+ cases)
      const submissions = request.cases.map((c) => this.buildPayload(request, c.stdin));
      const submitRes = await fetch(`${this.baseUrl}/submissions/batch?base64_encoded=true`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ submissions }),
        signal: controller.signal,
      });

      if (submitRes.status === 429 || submitRes.status === 503 || submitRes.status === 502 || submitRes.status === 504) {
        throw createSandboxBusyError();
      }
      if (!submitRes.ok) {
        throw new AppError(502, 'SANDBOX_ERROR', `Sandbox batch submit returned HTTP ${submitRes.status}`);
      }

      const submitJson = (await submitRes.json()) as Array<{ token?: string }>;
      const tokens = Array.isArray(submitJson)
        ? submitJson.map((x) => x?.token).filter((t): t is string => Boolean(t))
        : [];

      if (tokens.length !== request.cases.length) {
        throw new AppError(502, 'SANDBOX_ERROR', 'Sandbox returned incomplete batch tokens');
      }

      // Bounded polling within the same AbortController budget
      const fields = 'token,stdout,stderr,compile_output,message,time,memory,status';
      let latestItems: Judge0ResponseItem[] = [];
      const pollDelayMs = 350;

      while (!controller.signal.aborted) {
        const pollRes = await fetch(
          `${this.baseUrl}/submissions/batch?tokens=${encodeURIComponent(tokens.join(','))}&base64_encoded=true&fields=${fields}`,
          {
            method: 'GET',
            headers: this.getHeaders(),
            signal: controller.signal,
          },
        );

        if (pollRes.status === 429 || pollRes.status === 503 || pollRes.status === 502 || pollRes.status === 504) {
          throw createSandboxBusyError();
        }
        if (!pollRes.ok) {
          throw new AppError(502, 'SANDBOX_ERROR', `Sandbox batch poll returned HTTP ${pollRes.status}`);
        }

        const pollData = (await pollRes.json()) as { submissions?: Judge0ResponseItem[] };
        latestItems = Array.isArray(pollData?.submissions) ? pollData.submissions : [];

        const stillPending =
          latestItems.length < tokens.length ||
          latestItems.some((item) => {
            const sid = Number(item.status?.id ?? 0);
            return sid === 1 || sid === 2;
          });

        if (!stillPending) {
          return latestItems.map(mapJudge0Item);
        }

        await new Promise<void>((resolve, reject) => {
          const t = setTimeout(resolve, pollDelayMs);
          controller.signal.addEventListener(
            'abort',
            () => {
              clearTimeout(t);
              reject(new Error('Aborted during sandbox poll'));
            },
            { once: true },
          );
        });
      }

      throw createSandboxBusyError('Sandbox execution timed out while waiting for batch results.');
    } catch (err: any) {
      if (err instanceof AppError) {
        throw err;
      }
      if (controller.signal.aborted || err?.name === 'AbortError') {
        logger.warn('Judge0 sandbox request aborted or timed out', {
          language: request.language,
          caseCount: request.cases.length,
        });
        throw createSandboxBusyError('Execution sandbox timed out. Your code is safely preserved.');
      }
      logger.error('Judge0 sandbox request failed', { error: err?.message });
      throw createSandboxBusyError();
    } finally {
      cleanup();
    }
  }
}
