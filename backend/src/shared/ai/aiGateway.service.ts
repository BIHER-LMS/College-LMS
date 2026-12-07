import type { Response } from 'express';
import type { z } from 'zod';
import { AppError } from '../../utils/errors';
import { ErrorCodes } from '../../utils/response';
import { logger } from '../../utils/logger';
import { sanitizeConversationHistory, wrapUntrustedInput } from './moderation.service';
import { aiQuotaService } from './aiQuota.service';

export type AiTaskCategory =
  | 'copilot_chat'
  | 'copilot_summarize'
  | 'coding_hint'
  | 'exam_question_gen'
  | 'research_summarize'
  | 'research_review';

export interface AiCompletionRequest<T = string> {
  task: AiTaskCategory;
  tenantId: string;
  userId: string;
  systemPrompt: string;
  userPrompt: string;
  history?: Array<{ role: string; content: string }>;
  jsonSchema?: z.ZodType<T>;
  modelOverride?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface AiCompletionResult<T = string> {
  content: string;
  parsed?: T;
  provider: 'groq' | 'fallback';
  model: string;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
  latencyMs: number;
}

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';

export class AiGatewayService {
  private consecutiveFailures = 0;
  private circuitOpenUntil = 0;
  private readonly failureThreshold = 5;
  private readonly circuitCooldownMs = 30_000;

  public isConfigured(): boolean {
    const key = process.env.GROQ_API_KEY;
    return Boolean(key && !key.startsWith('your-'));
  }

  public isCircuitOpen(): boolean {
    if (this.consecutiveFailures < this.failureThreshold) return false;
    if (Date.now() > this.circuitOpenUntil) {
      this.consecutiveFailures = 0;
      return false;
    }
    return true;
  }

  public resetCircuitForTests(): void {
    this.consecutiveFailures = 0;
    this.circuitOpenUntil = 0;
  }

  private recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.circuitOpenUntil = 0;
  }

  private recordFailure(): void {
    this.consecutiveFailures++;
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.circuitOpenUntil = Date.now() + this.circuitCooldownMs;
      logger.warn('AI Gateway circuit opened due to upstream failures', {
        cooldownMs: this.circuitCooldownMs,
      });
    }
  }

  private buildMessages(req: AiCompletionRequest<any>) {
    const safeHistory = sanitizeConversationHistory(req.history);
    return [
      { role: 'system', content: req.systemPrompt },
      ...safeHistory,
      { role: 'user', content: wrapUntrustedInput('user_prompt', req.userPrompt) },
    ];
  }

  private async fetchWithRetry(
    body: Record<string, unknown>,
    timeoutMs: number,
    externalSignal?: AbortSignal,
  ): Promise<globalThis.Response> {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey || apiKey.startsWith('your-')) {
      throw new AppError(503, 'AI_UNAVAILABLE', 'AI provider key is not configured');
    }

    let attempt = 0;
    const maxRetries = 2;

    while (true) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(new Error('AI request timed out')), timeoutMs);
      const onExternalAbort = () => controller.abort(externalSignal?.reason);
      externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

      try {
        const res = await fetch(GROQ_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        clearTimeout(timeout);
        externalSignal?.removeEventListener('abort', onExternalAbort);

        if ((res.status === 429 || res.status === 502 || res.status === 503) && attempt < maxRetries) {
          attempt++;
          await new Promise((r) => setTimeout(r, 400 * attempt));
          continue;
        }
        return res;
      } catch (err) {
        clearTimeout(timeout);
        externalSignal?.removeEventListener('abort', onExternalAbort);
        if (externalSignal?.aborted) {
          throw new AppError(499, 'REQUEST_CANCELLED', 'Client aborted AI request');
        }
        if (attempt < maxRetries) {
          attempt++;
          await new Promise((r) => setTimeout(r, 400 * attempt));
          continue;
        }
        throw err;
      }
    }
  }

  async complete<T = string>(req: AiCompletionRequest<T>): Promise<AiCompletionResult<T>> {
    const start = Date.now();
    await aiQuotaService.assertWithinQuota(req.tenantId, req.userId);

    if (!this.isConfigured()) {
      throw new AppError(503, 'AI_UNAVAILABLE', 'AI provider is not configured');
    }
    if (this.isCircuitOpen()) {
      throw new AppError(503, 'AI_CIRCUIT_OPEN', 'AI service temporarily paused due to upstream errors');
    }

    const model = req.modelOverride || process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
    const messages = this.buildMessages(req);

    try {
      const res = await this.fetchWithRetry(
        {
          model,
          messages,
          temperature: req.temperature ?? 0.2,
          max_tokens: req.maxTokens ?? 1200,
          ...(req.jsonSchema ? { response_format: { type: 'json_object' } } : {}),
        },
        req.timeoutMs ?? 15_000,
        req.signal,
      );

      if (!res.ok) {
        this.recordFailure();
        throw new AppError(502, 'AI_PROVIDER_ERROR', `Upstream AI returned HTTP ${res.status}`);
      }

      const data = (await res.json()) as any;
      const rawContent = String(data?.choices?.[0]?.message?.content || '').trim();
      const promptTokens = Number(data?.usage?.prompt_tokens || 0);
      const completionTokens = Number(data?.usage?.completion_tokens || 0);
      const latencyMs = Date.now() - start;

      this.recordSuccess();

      let parsed: T | undefined;
      if (req.jsonSchema) {
        const cleanedJson = rawContent
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        let candidate: unknown;
        try {
          candidate = JSON.parse(cleanedJson);
        } catch {
          throw new AppError(502, 'AI_INVALID_OUTPUT', 'AI returned malformed JSON payload');
        }
        const check = req.jsonSchema.safeParse(candidate);
        if (!check.success) {
          throw new AppError(
            502,
            'AI_INVALID_OUTPUT',
            'AI structured output failed schema validation',
            check.error.errors.map((e) => ({ field: e.path.join('.'), message: e.message })),
          );
        }
        parsed = check.data;
      }

      await aiQuotaService.recordUsage({
        collegeId: req.tenantId,
        userUid: req.userId,
        feature: req.task,
        model,
        promptTokens,
        completionTokens,
        latencyMs,
        status: 'SUCCESS',
      });

      return {
        content: rawContent,
        parsed,
        provider: 'groq',
        model,
        usage: {
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
        },
        latencyMs,
      };
    } catch (err: any) {
      if (!(err instanceof AppError) || err.statusCode >= 500) {
        this.recordFailure();
      }
      await aiQuotaService.recordUsage({
        collegeId: req.tenantId,
        userUid: req.userId,
        feature: req.task,
        model,
        promptTokens: 0,
        completionTokens: 0,
        latencyMs: Date.now() - start,
        status: 'ERROR',
      });
      throw err;
    }
  }

  /**
   * Streams SSE tokens from Groq directly to an Express Response with client abort handling.
   */
  async streamSse(
    req: AiCompletionRequest<string>,
    res: Response,
  ): Promise<{ fullText: string; provider: 'groq' | 'fallback'; model: string }> {
    const start = Date.now();
    await aiQuotaService.assertWithinQuota(req.tenantId, req.userId);

    if (!this.isConfigured() || this.isCircuitOpen()) {
      throw new AppError(503, 'AI_UNAVAILABLE', 'Streaming AI provider unavailable');
    }

    const model = req.modelOverride || process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
    const abortCtrl = new AbortController();
    res.on('close', () => abortCtrl.abort(new Error('Client closed SSE stream')));

    const upstream = await this.fetchWithRetry(
      {
        model,
        messages: this.buildMessages(req),
        temperature: req.temperature ?? 0.25,
        max_tokens: req.maxTokens ?? 1500,
        stream: true,
      },
      req.timeoutMs ?? 25_000,
      abortCtrl.signal,
    );

    if (!upstream.ok || !upstream.body) {
      this.recordFailure();
      throw new AppError(502, 'AI_PROVIDER_ERROR', `Upstream stream returned HTTP ${upstream.status}`);
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    let fullText = '';
    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload);
            const delta = parsed?.choices?.[0]?.delta?.content;
            if (typeof delta === 'string' && delta.length > 0) {
              fullText += delta;
              res.write(`data: ${JSON.stringify({ type: 'delta', text: delta })}\n\n`);
            }
          } catch {
            // Skip malformed SSE keepalive frame
          }
        }
      }

      this.recordSuccess();
      res.write(`data: ${JSON.stringify({ type: 'done', latencyMs: Date.now() - start })}\n\n`);
      res.end();

      await aiQuotaService.recordUsage({
        collegeId: req.tenantId,
        userUid: req.userId,
        feature: req.task,
        model,
        promptTokens: Math.ceil(req.userPrompt.length / 4),
        completionTokens: Math.ceil(fullText.length / 4),
        latencyMs: Date.now() - start,
        status: 'SUCCESS',
      });

      return { fullText, provider: 'groq', model };
    } catch (err) {
      this.recordFailure();
      throw err;
    }
  }
}

export const aiGatewayService = new AiGatewayService();
