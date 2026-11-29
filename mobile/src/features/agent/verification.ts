import { apiClient } from '@/lib/api-client';
import { encodeBytes } from '@/features/property-care/private-image';

export type VerificationKind = 'agent' | 'agency';
export const verificationLabels = {
  not_submitted: 'Not submitted', pending: 'Pending review', verified: 'Verified', rejected: 'Rejected',
};

export interface VerificationState {
  eligible: boolean;
  name?: string;
  status: keyof typeof verificationLabels;
  attempts: { revision: number; submittedAt: string; reviewedAt?: string; information: string; reason?: string }[];
}

export async function verificationEvidence(kind: VerificationKind, revision: number, signal: AbortSignal) {
  if ((kind !== 'agent' && kind !== 'agency') || !Number.isSafeInteger(revision) || revision < 1) {
    throw new Error('Invalid verification evidence reference.');
  }
  const response = await apiClient.get<ArrayBuffer>(`/verification/${kind}/documents/${revision}`, {
    signal,
    responseType: 'arraybuffer',
    headers: { Accept: 'image/jpeg,image/png,image/webp', 'Cache-Control': 'no-store' },
  });
  const mime = String(response.headers['content-type'] ?? '').split(';')[0].toLowerCase();
  const bytes = new Uint8Array(response.data);
  if (signal.aborted || !['image/jpeg', 'image/png', 'image/webp'].includes(mime) || !bytes.length) {
    throw new Error('Verification evidence could not be displayed.');
  }
  return `data:${mime};base64,${encodeBytes(bytes)}`;
}
