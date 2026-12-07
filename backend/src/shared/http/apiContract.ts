import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/response';

export interface PaginationParams {
  page: number;
  limit: number;
  skip: number;
}

export interface PaginatedPayload<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export function parsePagination(req: Request, defaultLimit = 20, maxLimit = 50): PaginationParams {
  const rawPage = Number(req.query.page ?? 1);
  const rawLimit = Number(req.query.limit ?? defaultLimit);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(Math.floor(rawLimit), maxLimit) : defaultLimit;
  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

export function sendPaginated<T>(
  res: Response,
  items: T[],
  total: number,
  params: PaginationParams,
  statusCode = 200,
): void {
  const payload: PaginatedPayload<T> = {
    items,
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
  sendSuccess(res, payload, statusCode);
}
