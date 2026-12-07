import rateLimit from 'express-rate-limit';
import type { Request } from 'express';
import { env } from '../../config/env';

function userOrIpKey(req: Request): string {
  const authReq = req as any;
  return authReq.user?.firebaseUid || authReq.firebaseUid || req.ip || 'anonymous';
}

export function createFeatureRateLimiter(options: {
  windowMs?: number;
  max: number;
  message?: string;
}) {
  return rateLimit({
    windowMs: options.windowMs ?? 60_000,
    max: env.NODE_ENV === 'development' || env.NODE_ENV === 'test' ? 10_000 : options.max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: userOrIpKey,
    skip: () => env.NODE_ENV === 'test',
    message: {
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: options.message || 'Feature rate limit exceeded. Please slow down.',
      },
    },
  });
}

export const aiChatRateLimiter = createFeatureRateLimiter({
  max: 15,
  message: 'AI assistant limit (15/min) exceeded. Please wait briefly.',
});

export const codingRunRateLimiter = createFeatureRateLimiter({
  max: 10,
  message: 'Code execution rate limit (10/min) exceeded.',
});

export const heavyComputeRateLimiter = createFeatureRateLimiter({
  max: 5,
  message: 'Optimization / generation rate limit (5/min) exceeded.',
});
