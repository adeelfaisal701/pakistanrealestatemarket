"use client";

import { useState } from "react";
import apiClient, { getApiErrorMessage, type ApiEnvelope } from "@/lib/api-client";

export interface ListingAvailabilitySummary {
  expiresAt: string;
  lastAvailabilityConfirmedAt: string | null;
  nextAvailabilityConfirmationAt: string;
  active: boolean;
  expired: boolean;
  confirmationDue: boolean;
  pendingAction: "renew" | "confirm_availability" | null;
}

interface AvailabilityEvent {
  id: string;
  type: string;
  occurredAt: string;
  actorRole: string;
  actorId: string | null;
  expiresAt: string | null;
}

const formatDate = (value: string) => new Date(value).toLocaleString();

export function ListingAvailability({ propertyId, availability, canManage = false, onChange }: {
  propertyId: string;
  availability?: ListingAvailabilitySummary | null;
  canManage?: boolean;
  onChange?: (availability: ListingAvailabilitySummary, renewed: boolean) => void;
}) {
  const [history, setHistory] = useState<AvailabilityEvent[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const current = availability;
  const path = "/properties/" + encodeURIComponent(propertyId);
  if (!current) return null;

  async function loadHistory() {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiClient.get<ApiEnvelope<{ history: AvailabilityEvent[] }>>(path + "/availability-history");
      setHistory(response.data.data.history);
    } catch (error) {
      setMessage(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function act(action: "renew" | "confirm-availability") {
    setBusy(true);
    setMessage("");
    try {
      const response = action === "renew"
        ? await apiClient.post<ApiEnvelope<{ availability: ListingAvailabilitySummary }>>(path + "/renew")
        : await apiClient.patch<ApiEnvelope<{ availability: ListingAvailabilitySummary }>>(path + "/availability/confirm");
      onChange?.(response.data.data.availability, action === "renew");
      setHistory(null);
      setMessage(action === "renew" ? "Listing renewed." : "Availability confirmed.");
    } catch (error) {
      setMessage(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const status = current.expired ? "Expired" : current.confirmationDue ? "Confirmation Due" : current.active ? "Active" : "Inactive";
  const action = current.pendingAction === "renew" ? "renew" : current.pendingAction === "confirm_availability" ? "confirm-availability" : null;
  const button = "rounded-md border border-slate-500 px-2 py-1 font-medium disabled:opacity-50";
  return (
    <div className="space-y-1.5 text-xs text-slate-400 max-md:text-slate-600">
      <p className="font-semibold">{status}</p>
      <p>Expiry {formatDate(current.expiresAt)}</p>
      <p>Last confirmed {current.lastAvailabilityConfirmedAt ? formatDate(current.lastAvailabilityConfirmedAt) : "—"}</p>
      {current.active && <p>Next confirmation {formatDate(current.nextAvailabilityConfirmationAt)}</p>}
      <div className="flex flex-wrap gap-2">
        {canManage && action && (
          <button type="button" className={button} disabled={busy} onClick={() => void act(action)}>
            {action === "renew" ? "Renew listing" : "Confirm availability"}
          </button>
        )}
        <button type="button" className={button} disabled={busy} onClick={() => history ? setHistory(null) : void loadHistory()}>
          {history ? "Hide availability history" : "View availability history"}
        </button>
      </div>
      {busy && <p role="status">Working…</p>}
      {message && <p role="status">{message}</p>}
      {history && (history.length ? (
        <ul className="space-y-1">
          {history.map((event) => (
            <li key={event.id}>
              <span className="capitalize">{event.type.replaceAll("_", " ")}</span>
              {" · "}{formatDate(event.occurredAt)}{" · "}{event.actorRole}
              {event.actorId ? " " + event.actorId : ""}
              {event.expiresAt ? " · Expiry " + formatDate(event.expiresAt) : ""}
            </li>
          ))}
        </ul>
      ) : <p>No availability events yet.</p>)}
    </div>
  );
}
