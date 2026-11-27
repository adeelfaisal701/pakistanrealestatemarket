"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import apiClient, { getApiErrorMessage, type ApiEnvelope } from "@/lib/api-client";

interface Requirement {
  id: string;
  purpose: "buy" | "rent";
  propertyType: string;
  city?: string;
  area?: string;
  minBudget?: number;
  maxBudget?: number;
  minArea?: number;
  maxArea?: number;
  areaUnit?: string;
  bedrooms?: number;
  bathrooms?: number;
}

interface Page {
  items: Requirement[];
  nextCursor: string | null;
}

function range(min?: number, max?: number) {
  const format = (value: number) => value.toLocaleString("en-PK");
  if (min != null && max != null) return min === max ? format(min) : format(min) + " – " + format(max);
  if (min != null) return "From " + format(min);
  if (max != null) return "Up to " + format(max);
  return "";
}

export function RequirementCard({ item, detail = false }: { item: Requirement; detail?: boolean }) {
  const location = [item.area, item.city].filter(Boolean).join(", ");
  return (
    <article className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-lg font-bold text-slate-900 dark:text-white">Looking to {item.purpose} · {item.propertyType}</h2>
      {location && <p className="text-sm text-slate-600 dark:text-slate-300">{location}</p>}
      {(item.minBudget != null || item.maxBudget != null) && <p className="text-sm text-slate-600 dark:text-slate-300">Budget in PKR · {range(item.minBudget, item.maxBudget)}</p>}
      {detail && (item.minArea != null || item.maxArea != null) && <p className="text-sm text-slate-600 dark:text-slate-300">Area · {range(item.minArea, item.maxArea)} {item.areaUnit}</p>}
      {detail && item.bedrooms != null && <p className="text-sm text-slate-600 dark:text-slate-300">Bedrooms · {item.bedrooms}</p>}
      {detail && item.bathrooms != null && <p className="text-sm text-slate-600 dark:text-slate-300">Bathrooms · {item.bathrooms}</p>}
      {!detail && <Link href={"/requirements/" + encodeURIComponent(item.id)} className="inline-flex min-h-11 items-center rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white">View details</Link>}
    </article>
  );
}

export function MarketplaceRequirementsList() {
  const [items, setItems] = useState<Requirement[]>([]);
  const [cursor, setCursor] = useState<string | null>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signedIn, setSignedIn] = useState(false);

  const load = useCallback(async (next?: string | null) => {
    setLoading(true);
    setError("");
    try {
      const response = await apiClient.get<ApiEnvelope<Page>>("/requirements/marketplace", { params: next ? { cursor: next } : undefined });
      setItems(current => next ? [...current, ...response.data.data.items] : response.data.data.items);
      setCursor(response.data.data.nextCursor);
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setSignedIn(Boolean(localStorage.getItem("auth_token")));
    void load();
  }, [load]);

  return (
    <main className="mx-auto min-h-[70vh] max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl font-black text-slate-900 dark:text-white">Buyer Requirements</h1><p className="mt-1 text-slate-600 dark:text-slate-300">Published property needs from marketplace buyers.</p></div>
        {signedIn && <Link href="/requirement-conversations" className="min-h-11 rounded-xl border border-emerald-600 px-4 py-2.5 text-sm font-bold text-emerald-700">My conversations</Link>}
      </div>
      {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{error}<button type="button" className="ml-3 font-bold underline" onClick={() => void load()}>Retry</button></div>}
      {!loading && !error && !items.length && <p className="rounded-xl border border-slate-200 p-8 text-center text-slate-600">There are no published requirements yet.</p>}
      <div className="grid gap-4 sm:grid-cols-2">{items.map(item => <RequirementCard key={item.id} item={item} />)}</div>
      {loading && <p role="status" className="text-center text-slate-600">Loading requirements…</p>}
      {cursor && !loading && <button type="button" className="min-h-11 rounded-xl border border-slate-300 px-5 py-2 font-bold" onClick={() => void load(cursor)}>Load more</button>}
    </main>
  );
}

export function RequirementDetail({ id }: { id: string }) {
  const [item, setItem] = useState<Requirement>();
  const [phone, setPhone] = useState<string | null>();
  const [conversationId, setConversationId] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setSignedIn(Boolean(localStorage.getItem("auth_token")));
    void apiClient.get<ApiEnvelope<Requirement>>("/requirements/marketplace/" + encodeURIComponent(id), { signal: controller.signal })
      .then(response => setItem(response.data.data))
      .catch(requestError => { if (!controller.signal.aborted) setError(getApiErrorMessage(requestError)); });
    return () => controller.abort();
  }, [id]);

  async function contact() {
    setBusy(true); setError("");
    try {
      const response = await apiClient.get<ApiEnvelope<{ phone: string | null }>>("/requirements/marketplace/" + encodeURIComponent(id) + "/contact");
      setPhone(response.data.data.phone);
    } catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setBusy(false); }
  }

  async function chat() {
    setBusy(true); setError("");
    try {
      const response = await apiClient.post<ApiEnvelope<{ id: string }>>("/requirements/conversations/" + encodeURIComponent(id));
      setConversationId(response.data.data.id);
    } catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setBusy(false); }
  }

  if (!item && !error) return <main className="min-h-[70vh] p-8 text-center" role="status">Loading requirement…</main>;
  return (
    <main className="mx-auto min-h-[70vh] max-w-3xl space-y-5 px-4 py-8 sm:px-6">
      <Link href="/requirements" className="font-semibold text-emerald-700">Back to requirements</Link>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{error}</p>}
      {item && <RequirementCard item={item} detail />}
      {item && signedIn ? <div className="flex flex-wrap gap-3">
        <button type="button" disabled={busy} className="min-h-11 rounded-xl border border-slate-300 px-4 py-2 font-bold" onClick={() => void contact()}>{busy ? "Loading…" : "Show phone number"}</button>
        <button type="button" disabled={busy} className="min-h-11 rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white" onClick={() => void chat()}>{busy ? "Opening…" : "Message buyer"}</button>
      </div> : item ? <Link href={"/login?returnTo=" + encodeURIComponent("/requirements/" + id)} className="inline-flex min-h-11 items-center rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white">Sign in to contact the buyer</Link> : null}
      {phone !== undefined && <p className="rounded-xl border border-slate-200 p-4">{phone ? <>Buyer phone · <a className="font-bold text-emerald-700" href={"tel:" + phone}>{phone}</a></> : "No phone number is available."}</p>}
      {conversationId && <Link href={"/requirement-conversations/" + encodeURIComponent(conversationId)} className="inline-flex min-h-11 items-center rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white">Open conversation</Link>}
    </main>
  );
}
