export const PROPERTY_REPORT_CATEGORIES = [
  { value: 'fake_property', label: 'Fake property' },
  { value: 'incorrect_price', label: 'Incorrect price' },
  { value: 'fraudulent_agent', label: 'Fraudulent agent' },
  { value: 'sold_or_rented', label: 'Already sold or rented' },
  { value: 'misleading_photos', label: 'Misleading photos' },
  { value: 'duplicate_advertisement', label: 'Duplicate advertisement' },
  { value: 'suspicious_behavior', label: 'Suspicious behavior' },
  { value: 'other', label: 'Other' },
] as const;

export type PropertyReportCategory = (typeof PROPERTY_REPORT_CATEGORIES)[number]['value'];

export interface PropertyReportDraft {
  category: string;
  details: string;
  reporterName: string;
  reporterEmail: string;
  reporterPhone: string;
}

export interface PropertyReportPayload {
  targetType: 'property';
  targetId: string;
  category: PropertyReportCategory;
  details: string;
  reporterName?: string;
  reporterEmail?: string;
  reporterPhone?: string;
}

export interface PropertyReportResult {
  id: string;
  status: 'open';
}

export interface PropertyReportValidationResult {
  value?: PropertyReportPayload;
  errors: {
    propertyId?: string;
    category?: string;
    details?: string;
    reporterName?: string;
    reporterEmail?: string;
    reporterPhone?: string;
  };
}
