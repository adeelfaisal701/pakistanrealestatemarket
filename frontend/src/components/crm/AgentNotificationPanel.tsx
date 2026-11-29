"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import apiClient, { getApiErrorMessage, type ApiEnvelope } from "@/lib/api-client";

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  link?: string;
  readAt: string | null;
}

export function AgentNotificationPanel() {
  const [items, setItems] = useState<NotificationItem[]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [reading, setReading] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    void apiClient.get<ApiEnvelope<{ items: NotificationItem[] }>>("/notifications", {
      signal: controller.signal,
    }).then(({ data }) => {
      if (!controller.signal.aborted) setItems(data.data.items);
    }).catch((requestError: unknown) => {
      if (!controller.signal.aborted) setError(getApiErrorMessage(requestError));
    });
    return () => controller.abort();
  }, [attempt]);

  async function markRead(id: string) {
    setReading(id);
    setError("");
    try {
      const { data } = await apiClient.patch<ApiEnvelope<{ readAt: string }>>(`/notifications/${id}/read`);
      setItems((current) => current?.map((item) => item.id === id ? { ...item, readAt: data.data.readAt } : item));
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setReading(undefined);
    }
  }

  return (
    <section aria-label="Notifications">
      <h2 className="font-semibold text-white">Notifications</h2>
      {error && <p role="alert" className="mt-2">{error}</p>}
      {!items && (error ? (
        <button type="button" className="mt-2 min-h-11 underline" onClick={() => { setError(""); setAttempt(attempt + 1); }}>Retry</button>
      ) : <p role="status" className="mt-2">Loading notifications…</p>)}
      {items?.length === 0 && <p className="mt-2">No notifications.</p>}
      {!!items?.length && (
        <ul className="mt-2 max-h-[60vh] space-y-2 overflow-y-auto">
          {items.map((item) => (
            <li key={item.id} className="break-words rounded-lg bg-[#14243B] p-3">
              <p className="font-semibold text-white">{item.title}</p>
              <p className="mt-1">{item.message}</p>
              {(item.link === "/agent/verification?kind=agent" || item.link === "/agent/verification?kind=agency" ||
                item.link === "/agent/promotion-credits?kind=agent" || item.link === "/agent/promotion-credits?kind=agency") && (
                <Link href={item.link} className="mr-3 inline-flex min-h-11 items-center underline" onClick={() => { if (!item.readAt) void markRead(item.id); }}>{item.link.startsWith("/agent/verification") ? "Open verification" : "Open Promotion Credits"}</Link>
              )}
              {!item.readAt && <button type="button" disabled={!!reading} className="min-h-11 underline" onClick={() => void markRead(item.id)}>{reading === item.id ? "Marking read…" : "Mark read"}</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
