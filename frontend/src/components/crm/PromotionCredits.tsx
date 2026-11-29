"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import apiClient, { type ApiEnvelope } from "@/lib/api-client";
import { creditError, useCreditRequestKey, type AccountKind, type CreditHistory as History, type CreditPackage, type Page, type PromotionTerm } from "@/lib/promotion-credits";
import { CreditHistory } from "./CreditHistory";
import { PromotionTermDetails } from "./PromotionTermDetails";

interface Advertisement { id: string; title: string; package: string | null; promotion: PromotionTerm | null }
const input = "block w-full rounded-md border border-slate-500 bg-transparent p-2";

export function PromotionCredits({ kind, advertisementId }: { kind: AccountKind; advertisementId?: string }) {
  const endpoint = "/promotion-credits/" + kind;
  const [focused, setFocused] = useState<{ promotion: PromotionTerm | null }>();
  const [history, setHistory] = useState<History>();
  const [advertisements, setAds] = useState<Page<Advertisement>>();
  const [packages, setPackages] = useState<CreditPackage[]>([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [adsPage, setAdsPage] = useState(1);
  const [selectedAd, setSelectedAd] = useState("");
  const [selectedPackage, setSelectedPackage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const key = useCreditRequestKey();
  const choice = packages.find((item) => item.key === selectedPackage && item.active);
  const ad = advertisements?.items.find((item) => item.id === selectedAd && !item.package);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const [ledger, ads, options] = await Promise.all([
        apiClient.get<ApiEnvelope<History>>(endpoint, { params: { page: historyPage }, signal }),
        apiClient.get<ApiEnvelope<Page<Advertisement>>>(endpoint + "/advertisements", { params: { page: adsPage }, signal }),
        apiClient.get<ApiEnvelope<CreditPackage[]>>("/promotion-credits/packages", { signal }),
      ]);
      if (signal?.aborted) return;
      setHistory(ledger.data.data);
      setAds(ads.data.data);
      setPackages(options.data.data);
      if (advertisementId) {
        const { data } = await apiClient.get<ApiEnvelope<{ promotion: PromotionTerm | null }>>(endpoint + "/advertisements/" + advertisementId + "/promotion", { signal });
        if (!signal?.aborted) setFocused(data.data);
      }
    } catch (failure) {
      if (!signal?.aborted) setError(creditError(failure));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [endpoint, historyPage, adsPage, advertisementId]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function activate() {
    if (!choice || !ad) return;
    if (!window.confirm("Spend " + choice.cost + " credits to activate " + choice.name + "? The promotion ends by the listing expiry.")) return;
    setBusy(true);
    setError("");
    setNotice("");
    const payload = { advertisementId: ad.id, package: choice.key, packageVersion: choice.version };
    try {
      await apiClient.post(endpoint + "/activate", { ...payload, key: key.forInput(payload) });
      key.complete();
      setSelectedAd("");
      setNotice("Promotion activated.");
      await load();
    } catch (failure) {
      setError(creditError(failure));
    } finally {
      setBusy(false);
    }
  }

  const adQuery = advertisementId ? "advertisementId=" + encodeURIComponent(advertisementId) : "";
  return (
    <section className="mx-auto max-w-3xl space-y-5 rounded-xl border border-slate-500 p-5">
      <h1 className="text-2xl font-bold">Promotion Credits</h1>
      <nav className="flex gap-4" aria-label="Credit account">
        <Link href={"/agent/promotion-credits" + (adQuery ? "?" + adQuery : "")} className="underline" aria-current={kind === "agent" ? "page" : undefined}>Agent credits</Link>
        <Link href={"/agent/promotion-credits?kind=agency" + (adQuery ? "&" + adQuery : "")} className="underline" aria-current={kind === "agency" ? "page" : undefined}>Agency credits</Link>
      </nav>
      {loading && <p role="status">Loading credits…</p>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <button type="button" className="underline" disabled={loading || busy} onClick={() => { setError(""); void load(); }}>Refresh</button>
      {history && <>
        <p className="text-lg font-semibold">{history.balance.toLocaleString()} available credits</p>
        {focused && <section className="space-y-2 rounded-lg border border-slate-500 p-3">
          <h2 className="font-semibold">Selected advertisement promotion</h2>
          {focused.promotion ? <PromotionTermDetails promotion={focused.promotion} showPolicy /> : <p>No promotion on this advertisement.</p>}
        </section>}
        <h2 className="text-lg font-semibold">Promotion packages</h2>
        <p>Promotion terms are capped at the listing expiry.</p>
        <ul>{packages.map((option) => <li key={option.key}>
          <strong>{option.name}</strong> · {option.active && option.cost !== null ? option.cost.toLocaleString() + " credits" : "Unavailable"} · {option.durationDays} days standard. {option.description}
        </li>)}</ul>
        {advertisements && <>
          <ul className="space-y-1">{advertisements.items.map((item) => <li key={item.id}>
            <p>{item.title}</p>
            {item.promotion ? <>
              <PromotionTermDetails promotion={item.promotion} />
              <Link className="text-sm underline" href={"/agent/promotion-credits?kind=" + kind + "&advertisementId=" + encodeURIComponent(item.id)}>Promotion details</Link>
            </> : <p>Eligible</p>}
          </li>)}</ul>
          {!advertisements.items.length && <p>No eligible advertisements on this page.</p>}
          <div className="flex gap-3">
            <button type="button" className="underline disabled:opacity-50" disabled={busy || loading || adsPage === 1} onClick={() => setAdsPage(adsPage - 1)}>Previous ads</button>
            <button type="button" className="underline disabled:opacity-50" disabled={busy || loading || !advertisements.hasMore} onClick={() => setAdsPage(adsPage + 1)}>Next ads</button>
          </div>
        </>}
        <label>Advertisement<select value={selectedAd} className={input} disabled={busy || loading} onChange={(event) => setSelectedAd(event.target.value)}>
          <option value="">Select an eligible advertisement</option>
          {advertisements?.items.filter((item) => !item.package).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select></label>
        <label>Package<select value={selectedPackage} className={input} disabled={busy || loading} onChange={(event) => setSelectedPackage(event.target.value)}>
          <option value="">Select an available package</option>
          {packages.filter((item) => item.active).map((item) => <option key={item.key} value={item.key}>{item.name} · {item.cost} credits</option>)}
        </select></label>
        {choice?.cost != null && choice.cost > history.balance && <p>Insufficient credits. {choice.cost} required and {history.balance} available.</p>}
        <button type="button" className="rounded-md bg-emerald-700 px-4 py-2 text-white disabled:opacity-50"
          disabled={busy || loading || !ad || choice?.cost == null || choice.cost > history.balance} onClick={() => void activate()}>
          {busy ? "Activating…" : choice ? "Activate " + choice.name + " for " + choice.cost + " credits" : "Activate promotion"}
        </button>
        <CreditHistory history={history} setPage={setHistoryPage} busy={busy || loading} />
      </>}
    </section>
  );
}
