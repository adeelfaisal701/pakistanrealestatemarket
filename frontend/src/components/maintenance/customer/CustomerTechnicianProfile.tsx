"use client";

import { useCallback, useEffect, useState } from "react";
import { MapPin, Phone, ShieldCheck, Wrench } from "lucide-react";
import apiClient, { getApiErrorMessage, type ApiEnvelope } from "@/lib/api-client";
import type { CustomerMaintenanceRequest } from "@/types/maintenance";
import { ErrorBanner, LoadingState } from "@/components/maintenance/MaintenanceShared";
import { PcBackLink, PcCard, PropertyCareSurface, pc } from "@/components/property-care/PropertyCareUI";
import { cn } from "@/lib/utils";

export function CustomerTechnicianProfile({ requestId }: { requestId: string }) {
  const [request, setRequest] = useState<CustomerMaintenanceRequest | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const { data } = await apiClient.get<ApiEnvelope<CustomerMaintenanceRequest>>(`/maintenance/requests/${encodeURIComponent(requestId)}`);
      setRequest(data.data);
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    }
  }, [requestId]);

  useEffect(() => { void load(); }, [load]);

  if (error) return <div className="space-y-4"><PcBackLink href={`/care/requests/${requestId}`} label="Request" /><ErrorBanner message={error} onRetry={() => void load()} /></div>;
  if (!request) return <LoadingState label="Loading technician profile…" />;
  const technician = request.technician;

  return (
    <PropertyCareSurface>
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-5 sm:px-6">
        <PcBackLink href={`/care/requests/${requestId}`} label="Request details" />
        {!technician ? (
          <PcCard>
            <h1 className="text-xl font-black text-[#0f2747]">Technician confirmation pending</h1>
            <p className="mt-2 text-sm text-[#475569]">The accepted technician profile will appear here after the job offer is accepted.</p>
          </PcCard>
        ) : (
          <PcCard>
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              {technician.avatarUrl ? (
                <img src={technician.avatarUrl} alt="" className="h-24 w-24 rounded-3xl object-cover" />
              ) : (
                <span className="flex h-24 w-24 items-center justify-center rounded-3xl bg-gradient-to-br from-[#1660d0] to-[#0b2c5f] text-2xl font-black text-white">
                  {technician.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="font-mono text-xs text-[#64748b]">{request.reference}</p>
                <h1 className="text-2xl font-black text-[#0f2747]">{technician.name}</h1>
                {technician.verified && <p className="mt-1 flex items-center gap-1 text-sm font-bold text-emerald-700"><ShieldCheck className="h-4 w-4" /> Verified Ghar Safar technician</p>}
                <div className="mt-4 space-y-2 text-sm text-[#334155]">
                  <p className="flex items-start gap-2"><Wrench className="mt-0.5 h-4 w-4 text-[#1660d0]" /><span>{technician.services.join(" · ") || "Property Care technician"}</span></p>
                  {technician.skills.length > 0 && <p><span className="font-bold">Skills:</span> {technician.skills.join(", ")}</p>}
                  <p className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 text-[#1660d0]" /><span>{technician.serviceAreas.join(", ") || technician.city || "Service area confirmed for this request"}</span></p>
                </div>
                {technician.phone && <a href={`tel:${technician.phone}`} className={cn(pc.primaryBtn, "mt-5 inline-flex")}><Phone className="h-4 w-4" /> Call technician</a>}
              </div>
            </div>
          </PcCard>
        )}
      </div>
    </PropertyCareSurface>
  );
}
