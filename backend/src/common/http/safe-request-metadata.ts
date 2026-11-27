import { randomUUID } from 'crypto';
import type { Request, Response } from 'express';

export function safeRequestPath(request: Pick<Request, 'path'>): string {
  const path = typeof request.path === 'string' ? request.path : '/';
  return path.startsWith('/') ? path : '/';
}

export function requestCorrelationId(
  request: Pick<Request, 'headers'>,
  response?: Pick<Response, 'setHeader'>,
): string {
  const supplied = request.headers['x-request-id'];
  const candidate = Array.isArray(supplied) ? supplied[0] : supplied;
  const id = typeof candidate === 'string' && /^[A-Za-z0-9._:-]{8,128}$/.test(candidate)
    ? candidate
    : randomUUID();
  response?.setHeader('X-Request-Id', id);
  return id;
}
