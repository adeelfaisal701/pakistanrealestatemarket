"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AdminPromotionRevocation } from "./AdminPromotionRevocation";
import { CreditHistory } from "@/components/crm/CreditHistory";
import apiClient, { type ApiEnvelope } from "@/lib/api-client";
import { creditError, useCreditRequestKey, type AccountKind, type CreditHistory as History, type CreditPackage, type Page } from "@/lib/promotion-credits";

interface Account { id: string; name: string; balance: number; managerId: string | null }
const base = "/admin/promotion-credits";
const field = "block rounded-md border border-slate-600 bg-slate-900 p-2 text-white";
const button = "rounded-md border border-slate-500 px-3 py-2 disabled:opacity-50";

export function AdminPromotionCredits() {
  const [inspectionId, setInspectionId] = useState<string>();
  const [kind, setKind] = useState<AccountKind>("agent");
  const [search, setSearch] = useState("");
  const [accounts, setAccounts] = useState<Page<Account>>();
  const [accountPage, setAccountPage] = useState(1);
  const [selected, setSelected] = useState<Account>();
  const [history, setHistory] = useState<History>();
  const [historyPage, setHistoryPage] = useState(1);
  const [packages, setPackages] = useState<CreditPackage[]>([]);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const selectedId = selected?.id;
  const key = useCreditRequestKey();

  useEffect(() => {
    const controller = new AbortController();
    apiClient.get<ApiEnvelope<Page<Account>>>(base + "/accounts/" + kind, {
      params: { search, page: accountPage }, signal: controller.signal,
    }).then(({ data }) => setAccounts(data.data)).catch((failure) => {
      if (!controller.signal.aborted) setError(creditError(failure));
    });
    return () => controller.abort();
  }, [kind, search, accountPage, reload]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    apiClient.get<ApiEnvelope<History>>(base + "/accounts/" + kind + "/" + selectedId, {
      params: { page: historyPage }, signal: controller.signal,
    }).then(({ data }) => setHistory(data.data)).catch((failure) => {
      if (!controller.signal.aborted) setError(creditError(failure));
    });
    return () => controller.abort();
  }, [kind, selectedId, historyPage, reload]);

  useEffect(() => {
    const controller = new AbortController();
    apiClient.get<ApiEnvelope<CreditPackage[]>>(base + "/packages", { signal: controller.signal })
      .then(({ data }) => setPackages(data.data)).catch((failure) => {
        if (!controller.signal.aborted) setError(creditError(failure));
      });
    return () => controller.abort();
  }, [reload]);

  async function run(work: () => Promise<void>, success: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
      setNotice(success);
      setReload((current) => current + 1);
    } catch (failure) {
      setError(creditError(failure));
    } finally {
      setBusy(false);
    }
  }

  function selectAccount(account?: Account) {
    setSelected(account);
    setHistory(undefined);
    setHistoryPage(1);
  }

  function adjust(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = { operation: String(data.get("operation")), amount: Number(data.get("amount")), reason: String(data.get("reason")).trim() };
    void run(async () => {
      await apiClient.post(base + "/accounts/" + kind + "/" + selectedId, {
        ...payload, key: key.forInput({ kind, selectedId, ...payload }),
      });
      key.complete();
      setHistoryPage(1);
      form.reset();
    }, "Credit transaction recorded.");
  }

  function designate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const agentId = String(new FormData(event.currentTarget).get("agentId")).trim();
    void run(async () => {
      await apiClient.patch(base + "/accounts/agency/" + selectedId + "/manager", { agentId });
      setSelected((account) => account ? { ...account, managerId: agentId } : undefined);
    }, "Agency credit manager designated.");
  }

  function savePackage(event: FormEvent<HTMLFormElement>, option: CreditPackage) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const cost = Number(data.get("cost"));
    void run(async () => {
      await apiClient.patch(base + "/packages/" + option.key, { cost, active: data.has("active") });
    }, "Package configuration saved.");
  }

  return (
    <section className="space-y-5 text-slate-100">
      <h1 className="text-2xl font-bold">Promotion Credits</h1>
      {error && <p role="alert" className="text-red-300">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <details className="space-y-3 rounded-lg border border-slate-600 p-4">
        <summary>Package pricing and availability</summary>
        <p>Enter approved credit prices before enabling a package.</p>
        {packages.map((option) => <form key={option.key + ":" + option.version} className="flex flex-wrap items-end gap-3" onSubmit={(event) => savePackage(event, option)}>
          <strong>{option.name} ({option.durationDays} days)</strong>
          <label>Credit cost<input name="cost" type="number" defaultValue={option.cost ?? ""} min={1} max={Number.MAX_SAFE_INTEGER} step={1} required className={field} /></label>
          <label><input name="active" type="checkbox" defaultChecked={option.active} /> Available</label>
          <button disabled={busy} className={button}>Save {option.name}</button>
        </form>)}
      </details>
      <AdminPromotionRevocation key={inspectionId ?? "inspect"} initialId={inspectionId} onRevoked={() => setReload((current) => current + 1)} />
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
        event.preventDefault();
        setSearch(String(new FormData(event.currentTarget).get("search")).trim());
        setAccountPage(1);
        setReload((current) => current + 1);
      }}>
        <label>Account type<select value={kind} className={field} disabled={busy} onChange={(event) => {
          setKind(event.target.value as AccountKind); setAccountPage(1); setAccounts(undefined); selectAccount();
        }}><option value="agent">Agents</option><option value="agency">Agencies</option></select></label>
        <label>Search by name<input name="search" maxLength={100} className={field} /></label>
        <button disabled={busy} className={button}>Search</button>
      </form>
      {!accounts ? <p role="status">Loading accounts…</p> : <>
        <ul className="grid gap-2 sm:grid-cols-2">{accounts.items.map((account) => <li key={account.id}>
          <button type="button" className={button + " w-full text-left"} disabled={busy} onClick={() => selectAccount(account)}>
            <span className="block">{account.name} · {account.balance.toLocaleString()} credits</span>
            <span className="block break-all text-xs">{account.id}</span>
          </button>
        </li>)}</ul>
        {!accounts.items.length && <p>No matching accounts.</p>}
        <div className="flex gap-3">
          <button className={button} disabled={accountPage === 1 || busy} onClick={() => setAccountPage(accountPage - 1)}>Previous accounts</button>
          <button className={button} disabled={!accounts.hasMore || busy} onClick={() => setAccountPage(accountPage + 1)}>Next accounts</button>
        </div>
      </>}
      {selected && <article key={selected.id} className="space-y-4 rounded-lg border border-slate-600 p-4">
        <h2 className="text-xl font-semibold">{selected.name}</h2>
        {history && <p>{history.balance.toLocaleString()} available credits</p>}
        {kind === "agency" && <form onSubmit={designate} className="flex flex-wrap items-end gap-3">
          <label>Credit manager agent ID<input key={selected.managerId} name="agentId" defaultValue={selected.managerId ?? ""} className={field} pattern="[0-9a-fA-F]{24}" required /></label>
          <button className={button} disabled={busy}>Designate credit manager</button>
        </form>}
        <form onSubmit={adjust} className="flex flex-wrap items-end gap-3">
          <label>Operation<select name="operation" className={field}>
            <option value="assignment">Assign credits</option><option value="adjustment">Adjust balance</option><option value="revocation">Revoke credits</option>
          </select></label>
          <label>Credits<input name="amount" type="number" min={-Number.MAX_SAFE_INTEGER} max={Number.MAX_SAFE_INTEGER} step={1} required className={field} /></label>
          <label>Reason<input name="reason" required maxLength={500} className={field} /></label>
          <button className={button} disabled={busy || (kind === "agency" && !selected.managerId)}>Record transaction</button>
        </form>
        <p className="text-sm">Use positive amounts for assignments and revocations. Adjustments accept positive or negative amounts.</p>
        {history && <CreditHistory history={history} setPage={setHistoryPage} busy={busy} onInspectAdvertisement={setInspectionId} />}
      </article>}
    </section>
  );
}
