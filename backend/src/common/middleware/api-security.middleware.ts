import type { NextFunction, Request, Response } from 'express';
import { requestCorrelationId } from '../http/safe-request-metadata';

export function createApiSecurityMiddleware(enableHsts: boolean) {
  return (request: Request, response: Response, next: NextFunction) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    );
    response.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    // Private endpoints are safe by default. Explicit public media headers set
    // by controllers may replace this value later in the response lifecycle.
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Pragma', 'no-cache');
    if (enableHsts) {
      response.setHeader('Strict-Transport-Security', 'max-age=31536000');
    }
    requestCorrelationId(request, response);
    next();
  };
}
