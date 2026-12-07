import prisma from '../../config/database';
import { memoryCache } from '../../lib/cache';
import { logger } from '../../utils/logger';
import { AppError } from '../../utils/errors';
import { ErrorCodes } from '../../utils/response';

export interface AiUsageRecordInput {
  collegeId: string;
  userUid: string;
  feature: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  status: 'SUCCESS' | 'FALLBACK' | 'ERROR';
}

const DEFAULT_DAILY_USER_TOKEN_LIMIT = 50_000;
const DEFAULT_DAILY_COLLEGE_TOKEN_LIMIT = 1_500_000;

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export class AiQuotaService {
  async assertWithinQuota(collegeId: string, userUid: string): Promise<void> {
    const day = todayKey();
    const userKey = `ai_quota:u:${collegeId}:${userUid}:${day}`;
    const collegeKey = `ai_quota:c:${collegeId}:${day}`;

    const userUsed = memoryCache.get<number>(userKey) ?? 0;
    const collegeUsed = memoryCache.get<number>(collegeKey) ?? 0;

    if (userUsed >= DEFAULT_DAILY_USER_TOKEN_LIMIT) {
      throw new AppError(
        429,
        ErrorCodes.RATE_LIMITED,
        'Daily personal AI token budget exceeded. Try again tomorrow.',
      );
    }

    if (collegeUsed >= DEFAULT_DAILY_COLLEGE_TOKEN_LIMIT) {
      throw new AppError(
        429,
        ErrorCodes.RATE_LIMITED,
        'Institutional daily AI capacity reached. Try again later.',
      );
    }
  }

  async recordUsage(input: AiUsageRecordInput): Promise<void> {
    const totalTokens = Math.max(0, input.promptTokens + input.completionTokens);
    const day = todayKey();
    const userKey = `ai_quota:u:${input.collegeId}:${input.userUid}:${day}`;
    const collegeKey = `ai_quota:c:${input.collegeId}:${day}`;

    memoryCache.set(userKey, (memoryCache.get<number>(userKey) ?? 0) + totalTokens, 86_400);
    memoryCache.set(collegeKey, (memoryCache.get<number>(collegeKey) ?? 0) + totalTokens, 86_400);

    try {
      const repo = (prisma as any).aiUsageLog;
      if (repo?.create) {
        await repo.create({
          data: {
            college_id: input.collegeId,
            user_uid: input.userUid,
            feature: input.feature.slice(0, 40),
            model: input.model.slice(0, 80),
            prompt_tokens: input.promptTokens,
            completion_tokens: input.completionTokens,
            latency_ms: input.latencyMs,
            status: input.status,
          },
        });
      }
    } catch (err: any) {
      logger.warn('AI usage log write skipped', { error: err?.message });
    }
  }
}

export const aiQuotaService = new AiQuotaService();
