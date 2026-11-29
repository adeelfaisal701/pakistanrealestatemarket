"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import apiClient, { getApiErrorMessage, type ApiEnvelope } from "@/lib/api-client";
import { downloadVerificationDocument, verificationStatusLabels, type VerificationRequest } from "@/lib/verification";

const field = "block rounded-lg border border-slate-600 bg-slate-900 p-2 text-slate-100";
const button = "rounded-lg border border-slate-600 px-3 py-2 disabled:opacity-50";

export function AdminVerification() {
  const [items, setItems] = useState<VerificationRequest[]>([]);
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("pending");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const { data } = await apiClient.get<ApiEnvelope<{ items: VerificationRequest[]; hasMore: boolean }>>("/admin/verification", {
        params: { kind: kind || undefined, status, page }, signal,
      });
      if (signal?.aborted) return;
      setItems(data.data.items);
      setHasMore(data.data.hasMore);
    } catch (failure) {
      if (!signal?.aborted) {
        setItems([]);
        setHasMore(false);
        setError(getApiErrorMessage(failure));
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [kind, page, status]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function designate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiClient.post("/admin/verification/agency-applicant", Object.fromEntries(data));
      setNotice("Agency applicant designated.");
      form.reset();
    } catch (failure) {
      setError(getApiErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function review(event: FormEvent<HTMLFormElement>, request: VerificationRequest, decision: "verified" | "rejected") {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (decision === "rejected" && !reason) {
      setError("Enter a rejection reason before submitting.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiClient.patch("/admin/verification/" + request.id + "/review", {
        decision, revision: request.revision, ...(decision === "rejected" ? { reason } : {}),
      });
      setNotice(decision === "verified" ? "Request approved." : "Request rejected.");
      await load();
    } catch (failure) {
      setError(getApiErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 text-slate-100">
      <h1 className="text-2xl font-bold">Agent and agency verification</h1>
      <details className="rounded-lg border border-slate-700 p-4">
        <summary>Designate an agency verification applicant</summary>
        <form onSubmit={designate} className="mt-3 flex flex-wrap items-end gap-3">
          <label>Existing agency name<input className={field} name="agencyName" required maxLength={120} /></label>
          <label>Associated agent account ID<input className={field} name="agentId" required pattern="[0-9a-fA-F]{24}" /></label>
          <button className={button} disabled={busy}>Designate applicant</button>
        </form>
      </details>
      <div className="flex flex-wrap items-end gap-3">
        <label>Account type<select className={field} value={kind} disabled={busy} onChange={(event) => { setKind(event.target.value); setPage(1); }}>
          <option value="">All account types</option><option value="agent">Agent</option><option value="agency">Agency</option>
        </select></label>
        <label>Status<select className={field} value={status} disabled={busy} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
          <option value="pending">Pending</option><option value="verified">Verified</option><option value="rejected">Rejected</option>
        </select></label>
        <button type="button" className={button} disabled={busy || loading} onClick={() => { setError(""); void load(); }}>Refresh</button>
      </div>
      {error && <p role="alert" className="text-red-300">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {loading ? <p role="status">Loading requests…</p> : items.length ? items.map((request) => (
        <article key={request.id} className="space-y-3 rounded-lg border border-slate-700 p-4">
          <h2 className="font-semibold">{request.attempts.at(-1)?.name} · {request.kind} · {verificationStatusLabels[request.status]}</h2>
          <p>Applicant {request.applicantId}{request.revision > 1 ? " · Resubmitted" : ""}</p>
          {request.attempts.map((attempt) => (
            <details key={attempt.revision} open={attempt.revision === request.revision} className="rounded border border-slate-700 p-3">
              <summary>Submission {attempt.revision} · {new Date(attempt.submittedAt).toLocaleString()}</summary>
              <p className="whitespace-pre-wrap break-words">{attempt.information}</p>
              {attempt.profile && <p className="break-words">{[attempt.profile.officeAddress, attempt.profile.city, attempt.profile.phone, attempt.profile.email, attempt.profile.website].filter(Boolean).join(" ? ")}</p>}
              {attempt.reviewedAt && <p>{attempt.decision} · {new Date(attempt.reviewedAt).toLocaleString()} · Reviewer {attempt.reviewerId}</p>}
              {attempt.reason && <p>Reason · {attempt.reason}</p>}
              <button type="button" className="underline" onClick={() => void downloadVerificationDocument("/admin/verification/" + request.id + "/documents/" + attempt.revision).catch((failure) => setError(getApiErrorMessage(failure)))}>Download private document</button>
            </details>
          ))}
          {request.status === "pending" && <form className="space-y-2" onSubmit={(event) => {
            const submitter = (event.nativeEvent as SubmitEvent).submitter;
            void review(event, request, submitter?.getAttribute("value") === "verified" ? "verified" : "rejected");
          }}>
            <label>Rejection reason<textarea className={field} name="reason" maxLength={500} /></label>
            <div className="flex gap-2">
              <button type="submit" value="verified" className={button} disabled={busy}>Approve</button>
              <button type="submit" value="rejected" className={button} disabled={busy}>Reject</button>
            </div>
          </form>}
        </article>
      )) : <p>No matching requests.</p>}
      <div className="flex gap-2">
        <button className={button} disabled={page === 1 || loading || busy} onClick={() => setPage(page - 1)}>Previous</button>
        <button className={button} disabled={!hasMore || loading || busy} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </section>
  );
}
