import {
  PROPERTY_REPORT_CATEGORIES,
  type PropertyReportCategory,
  type PropertyReportDraft,
  type PropertyReportValidationResult,
} from '@/features/property-reports/types';

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isPropertyReportObjectId(value: unknown): value is string {
  return typeof value === 'string' && OBJECT_ID.test(value);
}

export function isPropertyReportCategory(value: unknown): value is PropertyReportCategory {
  return typeof value === 'string' && PROPERTY_REPORT_CATEGORIES.some((category) => category.value === value);
}

export function validatePropertyReport(
  propertyId: string,
  draft: PropertyReportDraft,
): PropertyReportValidationResult {
  const errors: PropertyReportValidationResult['errors'] = {};
  const details = draft.details.trim();
  const reporterName = draft.reporterName.trim();
  const reporterEmail = draft.reporterEmail.trim();
  const reporterPhone = draft.reporterPhone.trim();

  if (!isPropertyReportObjectId(propertyId)) {
    errors.propertyId = 'This property cannot be reported because its link is invalid.';
  }
  if (!isPropertyReportCategory(draft.category)) {
    errors.category = 'Choose a report reason.';
  }
  if (details.length < 10 || details.length > 5000) {
    errors.details = 'Enter between 10 and 5,000 characters.';
  }
  if (reporterName.length > 120) {
    errors.reporterName = 'Your name can contain up to 120 characters.';
  }
  if (reporterEmail && (reporterEmail.length > 254 || !EMAIL.test(reporterEmail))) {
    errors.reporterEmail = 'Enter a valid email address up to 254 characters.';
  }
  if (reporterPhone.length > 40) {
    errors.reporterPhone = 'Your phone number can contain up to 40 characters.';
  }
  if (Object.keys(errors).length) return { errors };

  return {
    errors,
    value: {
      targetType: 'property',
      targetId: propertyId.toLowerCase(),
      category: draft.category as PropertyReportCategory,
      details,
      ...(reporterName ? { reporterName } : {}),
      ...(reporterEmail ? { reporterEmail } : {}),
      ...(reporterPhone ? { reporterPhone } : {}),
    },
  };
}
