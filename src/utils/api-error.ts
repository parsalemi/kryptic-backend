import type { Response } from 'express';

export interface ApiErrorPayload {
  status: number;
  code: string;
  message: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
): void {
  res.status(status).json({ code, message });
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === '23505'
  );
}

// Only deliberate ApiErrors keep their user-facing code and message.
// Everything else is treated as an internal failure without leaking details.
export function toErrorPayload(error: unknown): ApiErrorPayload {
  if (error instanceof ApiError) {
    return {
      status: error.status,
      code: error.code,
      message: error.message,
    };
  }
  if (typeof error === 'object' && error !== null) {
    const type = (error as { type?: unknown }).type;
    if (type === 'entity.too.large') {
      return {
        status: 413,
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload is too large',
      };
    }
    if (type === 'entity.parse.failed') {
      return {
        status: 400,
        code: 'INVALID_REQUEST',
        message: 'Invalid request data',
      };
    }
  }
  return {
    status: 500,
    code: 'INTERNAL_SERVER_ERROR',
    message: 'Internal server error',
  };
}
