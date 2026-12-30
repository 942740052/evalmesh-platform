import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodTypeAny } from 'zod';
import { ERROR_CODES, type ApiResponse, type ErrorCode } from '@evalmesh/shared';
import { genId, nowIso } from '../utils/id.js';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      openProject?: {
        id: string;
        code: string;
        name: string;
      };
    }
  }
}

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incomingId = req.header('x-request-id');
  req.requestId = incomingId && incomingId.trim().length > 0 ? incomingId.trim() : genId('req');
  res.setHeader('X-Request-Id', req.requestId);
  next();
}

export function sendSuccess<T>(req: Request, res: Response, data: T, statusCode = 200): void {
  const payload: ApiResponse<T> = {
    code: ERROR_CODES.OK,
    message: 'success',
    data,
    requestId: req.requestId,
    timestamp: nowIso(),
  };
  res.status(statusCode).json(payload);
}

export function validateBody<T extends ZodTypeAny>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    const body: ApiResponse<null> = {
      code: err.code,
      message: err.message,
      data: null,
      requestId: req.requestId ?? genId('req'),
      timestamp: nowIso(),
      ...(err.details !== undefined ? { details: err.details } : {}),
    };
    res.status(err.statusCode).json(body);
    return;
  }

  if (err instanceof ZodError) {
    const body: ApiResponse<null> = {
      code: ERROR_CODES.VALIDATION_ERROR,
      message: '请求参数校验失败',
      data: null,
      requestId: req.requestId ?? genId('req'),
      timestamp: nowIso(),
      details: err.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    };
    res.status(400).json(body);
    return;
  }

  const isProd = process.env.NODE_ENV === 'production';
  if (err instanceof Error) {
    console.error(`[EvalMesh Error][${req.requestId ?? '-'}]`, err.message);
  }
  const message =
    !isProd && err instanceof Error ? err.message : '服务器内部处理异常，请稍后重试';
  const body: ApiResponse<null> = {
    code: ERROR_CODES.INTERNAL_ERROR,
    message,
    data: null,
    requestId: req.requestId ?? genId('req'),
    timestamp: nowIso(),
  };
  res.status(500).json(body);
}
