import { useRef } from "react";
import { isAxiosError } from "axios";
import { getApiErrorMessage } from "@/lib/api-client";

export type AccountKind = "agent" | "agency";
export interface CreditPackage {
  key: "featured" | "prime" | "elite";
  name: string;
  description: string;
  durationDays: number;
  cost: number | null;
  active: boolean;
  version: number;
}
export interface CreditEntry {
  id: string;
  operation: "assignment" | "adjustment" | "revocation" | "activation" | "promotion_revoked";
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  reason: string;
  occurredAt: string;
  actorId?: string;
  key?: string;
  advertisementId?: string;
  originalTransactionId?: string;
  promotionExpiresAt?: string;
}
export interface PromotionTerm {
  package: CreditPackage["key"];
  status: "active" | "suspended" | "expired" | "revoked" | "inactive";
  expiresAt: string | null;
  remainingMs: number;
  changesEnabled: false;
  creditAdjustment: null;
  eligibleCreditReturn: null;
  targetPackages: (CreditPackage & { direction: "upgrade" | "downgrade" })[];
  policyMessage: string;
}
export interface CreditHistory extends Page<CreditEntry> { balance: number }
export interface Page<T> { items: T[]; page: number; hasMore: boolean }

export function creditError(error: unknown) {
  const details = isAxiosError(error) ? error.response?.data?.errors : undefined;
  const message = getApiErrorMessage(error);
  return Number.isSafeInteger(details?.requiredCredits) && Number.isSafeInteger(details?.availableCredits)
    ? message + " Required " + details.requiredCredits + " credits. Available " + details.availableCredits + "."
    : message;
}

export function useCreditRequestKey() {
  const pending = useRef<{ fingerprint: string; key: string } | undefined>(undefined);
  return {
    forInput(input: unknown) {
      const fingerprint = JSON.stringify(input);
      if (pending.current?.fingerprint === fingerprint) return pending.current.key;
      const key = crypto.randomUUID();
      pending.current = { fingerprint, key };
      return key;
    },
    complete() { pending.current = undefined; },
  };
}
