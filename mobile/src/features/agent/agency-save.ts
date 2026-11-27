import { getApiErrorMessage } from '@/lib/api-client';
import type { Agency, AgentProfile, LocalImage } from './types';

export type AgencySaveResult = {
  saved: Agency;
  confirmation: 'patch' | 'reconciled';
  profile?: AgentProfile;
  refreshError?: string;
};

export class AgencySaveUncertainError extends Error {
  constructor(
    readonly patchError: string,
    readonly refreshed?: Agency,
    readonly reconciliationError?: string,
  ) {
    super(`Agency update outcome is uncertain and the selected files are blocked from retry.${reconciliationError ? ` Agency refresh also failed: ${reconciliationError}` : ' Review the refreshed agency profile before discarding the local attempt.'}`);
    this.name = 'AgencySaveUncertainError';
  }
}

const definiteRejectionStatuses = new Set([400, 401, 403, 404, 409, 413, 422, 429]);

export function isDefiniteAgencySaveRejection(error: unknown): boolean {
  const status = (error as { response?: { status?: number } }).response?.status;
  return typeof status === 'number' && definiteRejectionStatuses.has(status);
}

export function agencyUpdateMatches(fields: Record<string, string>, files: Record<string, LocalImage[]>, agency: Agency): boolean {
  if (Object.values(files).some(items => items.length > 0)) return false;
  for (const [key, raw] of Object.entries(fields)) {
    if (key === 'galleryUrls') {
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (!Array.isArray(parsed) || parsed.some(value => typeof value !== 'string')) return false;
        const expected = [...new Set(parsed)];
        if (expected.length !== agency.galleryUrls.length || expected.some((value, index) => value !== agency.galleryUrls[index])) return false;
      } catch { return false; }
      continue;
    }
    if (!['name', 'description', 'agencyType', 'officeAddress', 'city', 'phone', 'email', 'website'].includes(key)) return false;
    const expected = key === 'email' ? raw.trim().toLowerCase() : raw.trim();
    if (String(agency[key as keyof Agency] ?? '') !== expected) return false;
  }
  return true;
}

export async function saveAgencyWithProfileRefresh(
  save: () => Promise<Agency>,
  refreshProfile: () => Promise<AgentProfile>,
  reconciliation: { read: () => Promise<Agency>; confirms: (agency: Agency) => boolean },
): Promise<AgencySaveResult> {
  let saved: Agency;
  let confirmation: AgencySaveResult['confirmation'] = 'patch';
  try {
    saved = await save();
  } catch (error) {
    if (isDefiniteAgencySaveRejection(error)) throw error;
    let refreshed: Agency | undefined;
    let reconciliationError: string | undefined;
    try { refreshed = await reconciliation.read(); }
    catch (refreshError) { reconciliationError = getApiErrorMessage(refreshError); }
    if (!refreshed || !reconciliation.confirms(refreshed)) {
      throw new AgencySaveUncertainError(getApiErrorMessage(error), refreshed, reconciliationError);
    }
    saved = refreshed;
    confirmation = 'reconciled';
  }
  try {
    return { saved, confirmation, profile: await refreshProfile() };
  } catch (error) {
    return { saved, confirmation, refreshError: getApiErrorMessage(error) };
  }
}
