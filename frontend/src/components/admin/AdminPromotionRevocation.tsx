"use client";

import { useEffect, useState, type FormEvent } from "react";
import { PromotionTermDetails } from "@/components/crm/PromotionTermDetails";
import apiClient, { type ApiEnvelope } from "@/lib/api-client";
import { creditError, useCreditRequestKey, type PromotionTerm } from "@/lib/promotion-credits";

interface AdminPromotion extends PromotionTerm {
  activationId: string;
  canRevoke: boolean;
  revokedAt?: string;
  revokedBy?: string;
  revocationTransactionId?: string;
}

const field = "block rounded-md border border-slate-600 bg-slate-900 p-2 text-white";
const button = "rounded-md border border-slate-500 px-3 py-2 disabled:opacity-50";

export function AdminPromotionRevocation({ initialId, onRevoked }: { initialId?: string; onRevoked: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [id, setId] = useState(initialId ?? "");
  const [promotion, setPromotion] = useState<AdminPromotion | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const key = useCreditRequestKey();

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    apiClient.get<ApiEnvelope<{ promotion: AdminPromotion | null }>>(
      "/admin/promotion-credits/advertisements/" + id + "/promotion", { signal: controller.signal },
    ).then(({ data }) => {
      if (!controller.signal.aborted) setPromotion(data.data.promotion);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(creditError(failure));
    });
    return () => controller.abort();
  }, [id, attempt]);

  function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selected = String(new FormData(event.currentTarget).get("advertisementId")).trim();
    setPromotion(undefined);
    setError("");
    setNotice("");
    setId(selected);
    setAttempt((current) => current + 1);
  }

  async function revoke(event: FormEvent<HTMLFormElement>, current: AdminPromotion) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const reason = String(form.get("reason")).trim();
    if (!reason || !form.has("acknowledge") || !window.confirm("Revoke this promotion without returning credits?")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const endpoint = "/admin/promotion-credits/advertisements/" + id;
      const payload = { activationId: current.activationId, reason, acknowledgeNoCreditReturn: true };
      await apiClient.post(endpoint + "/revoke", { ...payload, key: key.forInput({ id, ...payload }) });
      key.complete();
      setNotice("Promotion revoked. The credit balance is unchanged.");
      setPromotion(undefined);
      onRevoked();
      const { data } = await apiClient.get<ApiEnvelope<{ promotion: AdminPromotion | null }>>(endpoint + "/promotion");
      setPromotion(data.data.promotion);
    } catch (failure) {
      setError(creditError(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <details open={Boolean(initialId) || undefined} className="space-y-3 rounded-lg border border-slate-600 p-4">
      <summary>Inspect or revoke a listing promotion</summary>
      <form className="flex flex-wrap items-end gap-3" onSubmit={inspect}>
        <label>Advertisement ID<input name="advertisementId" defaultValue={initialId ?? ""} pattern="[0-9a-fA-F]{24}" className={field} required /></label>
        <button className={button} disabled={busy}>Inspect promotion</button>
      </form>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert" className="text-red-300">{error}</p>}
      {id && promotion === undefined && !error && <p role="status">Loading promotion…</p>}
      {promotion === null && <p>No recorded promotion on this advertisement.</p>}
      {promotion && <>
        <PromotionTermDetails promotion={promotion} />
        <p className="break-all text-xs">Original activation {promotion.activationId}</p>
        {promotion.revokedAt && <p>Revoked {new Date(promotion.revokedAt).toLocaleString()} by {promotion.revokedBy}</p>}
        {promotion.revocationTransactionId && <p className="break-all text-xs">Ledger reference {promotion.revocationTransactionId}</p>}
        {promotion.canRevoke && <form key={promotion.activationId} className="space-y-3" onSubmit={(event) => void revoke(event, promotion)}>
          <label>Reason<textarea name="reason" required maxLength={500} className={field} /></label>
          <label className="block"><input type="checkbox" name="acknowledge" required /> Confirm that no credits will be returned</label>
          <button className={button} disabled={busy}>{busy ? "Revoking…" : "Revoke promotion"}</button>
        </form>}
      </>}
    </details>
  );
}
