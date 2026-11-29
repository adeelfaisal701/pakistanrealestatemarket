"use client";
import { marketplaceLabel } from '@/lib/marketplace-label';

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import apiClient, { getApiErrorMessage, type ApiEnvelope } from "@/lib/api-client";
import { downloadVerificationDocument, verificationStatusLabels, type VerificationRequest, type VerificationKind } from "@/lib/verification";

export function AgentVerification({ kind }: { kind: VerificationKind }) {
  const [request, setRequest] = useState<VerificationRequest>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const endpoint = "/verification/" + kind;

  useEffect(() => {
    const controller = new AbortController();
    apiClient.get<ApiEnvelope<VerificationRequest>>(endpoint, { signal: controller.signal })
      .then(({ data }) => setRequest(data.data))
      .catch((failure) => { if (!controller.signal.aborted) setError(getApiErrorMessage(failure)); });
    return () => controller.abort();
  }, [endpoint, retry]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("document");
    if (!(file instanceof File) || !file.size || file.size > 4 * 1024 * 1024) {
      setError("Choose one image up to 4 MB.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await apiClient.post<ApiEnvelope<VerificationRequest>>(endpoint, data, { headers: { "Content-Type": "multipart/form-data" } });
      setRequest(response.data.data);
      form.reset();
      setNotice("Submitted for review.");
    } catch (failure) {
      setError(getApiErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  const latest = request?.attempts.at(-1);
  return (
    <section className="mx-auto max-w-2xl space-y-4 rounded-xl border border-slate-300 p-5 dark:border-slate-700">
      <h1 className="text-2xl font-bold">Verification</h1>
      <nav className="flex gap-4" aria-label="Verification type">
        <Link key="agent" href="/agent/verification" aria-current={kind === "agent" ? "page" : undefined} className="underline">Agent verification</Link>
        <Link key="agency" href="/agent/verification?kind=agency" aria-current={kind === "agency" ? "page" : undefined} className="underline">Agency verification</Link>
      </nav>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!request && !error && <p role="status">Loading verification…</p>}
      {!request && error && <button type="button" className="underline" onClick={() => { setError(""); setRetry(retry + 1); }}>Retry</button>}
      {request?.eligible === false && <p>An admin must designate you as the verification applicant for your agency.</p>}
      {request?.eligible && <>
        <p className="font-semibold">{marketplaceLabel(request.name)} · {verificationStatusLabels[request.status]}</p>
        {latest && <p>Submitted {new Date(latest.submittedAt).toLocaleString()}</p>}
        {latest?.reviewedAt && <p>Reviewed {new Date(latest.reviewedAt).toLocaleString()}</p>}
        {latest?.reason && <p>Rejection reason · {latest.reason}</p>}
        {latest && <button type="button" className="underline" onClick={() => void downloadVerificationDocument(endpoint + "/documents/" + latest.revision).catch((failure) => setError(getApiErrorMessage(failure)))}>Download submitted document</button>}
        {(request.status === "rejected" || request.status === "not_submitted") && (
          <form onSubmit={submit} className="space-y-4">
            <p>{kind === "agency" ? "Upload proof of business registration or an agency authorization letter." : "Upload a professional credential or agency affiliation letter."} Redact unrelated personal details. JPEG, PNG, or WebP, up to 4 MB.</p>
            <label className="block">Supporting information
              <textarea name="information" defaultValue={latest?.information ?? ""} required maxLength={500} className="block w-full rounded-md border p-2" />
            </label>
            <label className="block">Supporting document
              <input name="document" type="file" required accept="image/jpeg,image/png,image/webp" className="block" />
            </label>
            <button disabled={busy} className="rounded-md bg-emerald-700 px-4 py-2 text-white disabled:opacity-50">
              {busy ? "Submitting…" : request.status === "rejected" ? "Resubmit verification" : "Submit verification"}
            </button>
          </form>
        )}
      </>}
    </section>
  );
}
