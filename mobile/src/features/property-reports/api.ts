import { isAxiosError } from 'axios';
import { publicInteractionClient } from '@/features/public-interactions/client';
import type { PropertyReportPayload, PropertyReportResult } from '@/features/property-reports/types';
import { isPropertyReportObjectId, validatePropertyReport } from '@/features/property-reports/validation';

interface ApiEnvelope<T> {
  success: boolean;
  statusCode: number;
  data: T;
  message?: string;
}

function recordFrom(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' ? value as Record<string, unknown> : undefined;
}

function serverMessage(error: unknown): string | undefined {
  if (!isAxiosError(error)) return undefined;
  const body = recordFrom(error.response?.data);
  const message = body?.message;
  if (typeof message === 'string' && message.trim()) return message;
  if (Array.isArray(message) && message.every((entry) => typeof entry === 'string')) return message.join(', ');
  return undefined;
}

function normalizeResult(value: unknown): PropertyReportResult {
  const report = recordFrom(value);
  if (!report || !isPropertyReportObjectId(report.id) || report.status !== 'open') {
    throw new Error('The server returned an invalid report confirmation.');
  }
  return { id: report.id.toLowerCase(), status: 'open' };
}

/** Public reporting never has account or visitor-session credentials attached. */
export async function submitPropertyReport(payload: PropertyReportPayload): Promise<PropertyReportResult> {
  const validation = validatePropertyReport(payload.targetId, {
    category: payload.category,
    details: payload.details,
    reporterName: payload.reporterName ?? '',
    reporterEmail: payload.reporterEmail ?? '',
    reporterPhone: payload.reporterPhone ?? '',
  });
  if (payload.targetType !== 'property' || !validation.value) {
    throw new Error('The property report is invalid.');
  }
  const response = await publicInteractionClient.post<ApiEnvelope<PropertyReportResult>>('/reports', validation.value);
  return normalizeResult(response.data.data);
}

export function propertyReportErrorMessage(error: unknown): string {
  if (!isAxiosError(error)) {
    return error instanceof Error && error.message === 'The property report is invalid.'
      ? error.message
      : 'Unable to submit the report. Please try again.';
  }
  const status = error.response?.status;
  const message = serverMessage(error);
  if (status === 400) return message ?? 'Please check the report details and try again.';
  if (status === 404) return 'This property can no longer be reported.';
  if (status === 409) return message ?? 'A recent report for this item was already submitted.';
  if (status === 429) return 'Too many report attempts. Please wait and try again later.';
  if (status === 503) return 'Reporting is temporarily unavailable. Please try again later.';
  if (!error.response) {
    return error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT'
      ? 'The report request timed out. Please try again.'
      : 'Unable to reach the server. Check your internet connection and try again.';
  }
  return message ?? 'Unable to submit the report. Please try again.';
}
