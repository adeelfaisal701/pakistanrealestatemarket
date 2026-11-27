"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import apiClient, { getApiErrorMessage, type ApiEnvelope } from "@/lib/api-client";

interface Conversation {
  id: string;
  requirementId: string;
  isOwner: boolean;
  propertyType: string;
  purpose: "buy" | "rent";
  createdAt: string;
}

interface Message {
  id: string;
  text: string;
  createdAt: string;
  isMine: boolean;
}

function requestId() {
  return globalThis.crypto.randomUUID();
}

export function ConversationInbox() {
  const [items, setItems] = useState<Conversation[]>([]);
  const [cursor, setCursor] = useState<string | null>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (next?: string | null) => {
    setLoading(true); setError("");
    try {
      const response = await apiClient.get<ApiEnvelope<{ items: Conversation[]; nextCursor: string | null }>>("/requirements/conversations", { params: next ? { cursor: next } : undefined });
      setItems(current => next ? [...current, ...response.data.data.items] : response.data.data.items);
      setCursor(response.data.data.nextCursor);
    } catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  return (
    <main className="mx-auto min-h-[70vh] max-w-3xl space-y-5 px-4 py-8 sm:px-6">
      <div><Link href="/requirements" className="font-semibold text-emerald-700">Back to requirements</Link><h1 className="mt-3 text-3xl font-black">Requirement conversations</h1></div>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{error}<button className="ml-3 font-bold underline" onClick={() => void load()} type="button">Retry</button></p>}
      {!loading && !error && !items.length && <p className="rounded-xl border p-6 text-slate-600">You have no available requirement conversations.</p>}
      {items.map(item => <article key={item.id} className="space-y-2 rounded-xl border border-slate-200 p-4">
        <h2 className="font-bold">{item.propertyType} · {item.purpose === "rent" ? "Rent" : "Buy"}</h2>
        <p className="text-sm text-slate-600">{item.isOwner ? "Your requirement" : "Buyer requirement"} · {new Date(item.createdAt).toLocaleString()}</p>
        <Link href={"/requirement-conversations/" + encodeURIComponent(item.id)} className="inline-flex min-h-11 items-center rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white">Open conversation</Link>
      </article>)}
      {loading && <p role="status">Loading conversations…</p>}
      {cursor && !loading && <button type="button" className="min-h-11 rounded-xl border px-4 font-bold" onClick={() => void load(cursor)}>Load more</button>}
    </main>
  );
}

export function ConversationThread({ id }: { id: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [cursor, setCursor] = useState<string | null>();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const attempt = useRef<{ text: string; requestId: string } | null>(null);

  const load = useCallback(async (next?: string | null) => {
    setLoading(true); setError("");
    try {
      const response = await apiClient.get<ApiEnvelope<{ items: Message[]; nextCursor: string | null }>>("/requirements/conversations/" + encodeURIComponent(id) + "/messages", { params: next ? { cursor: next } : undefined });
      setMessages(current => next ? [...current, ...response.data.data.items] : response.data.data.items);
      setCursor(response.data.data.nextCursor);
    } catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  async function send() {
    const text = draft.trim();
    if (!text) return;
    const body = attempt.current?.text === text ? attempt.current : { text, requestId: requestId() };
    attempt.current = body;
    setLoading(true); setError("");
    try {
      await apiClient.post("/requirements/conversations/" + encodeURIComponent(id) + "/messages", body);
      attempt.current = null;
      setDraft("");
      await load();
    } catch (requestError) { setError(getApiErrorMessage(requestError)); setLoading(false); }
  }

  return (
    <main className="mx-auto min-h-[70vh] max-w-3xl space-y-5 px-4 py-8 sm:px-6">
      <div><Link href="/requirement-conversations" className="font-semibold text-emerald-700">Back to conversations</Link><h1 className="mt-3 text-3xl font-black">Requirement chat</h1></div>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{error}<button className="ml-3 font-bold underline" onClick={() => void load()} type="button">Retry</button></p>}
      {cursor && <button type="button" className="min-h-11 rounded-xl border px-4 font-bold" onClick={() => void load(cursor)}>Load earlier messages</button>}
      <div className="space-y-3">{[...messages].reverse().map(message => <article key={message.id} className={"max-w-[85%] rounded-xl p-4 " + (message.isMine ? "ml-auto bg-emerald-50" : "bg-slate-100")}>
        <p className="text-xs font-bold text-slate-600">{message.isMine ? "You" : "Other participant"}</p><p className="mt-1 whitespace-pre-wrap">{message.text}</p><p className="mt-2 text-xs text-slate-500">{new Date(message.createdAt).toLocaleString()}</p>
      </article>)}</div>
      {!loading && !messages.length && <p className="rounded-xl border p-5 text-slate-600">No messages yet.</p>}
      <label className="block font-semibold">Message<textarea value={draft} maxLength={2000} onChange={event => setDraft(event.target.value)} className="mt-2 min-h-28 w-full rounded-xl border p-3 font-normal" /></label>
      <button type="button" disabled={loading || !draft.trim()} className="min-h-11 rounded-xl bg-emerald-600 px-5 font-bold text-white disabled:opacity-50" onClick={() => void send()}>{loading ? "Loading…" : "Send message"}</button>
    </main>
  );
}
