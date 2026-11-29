import apiClient from "@/lib/api-client";

export type VerificationKind = "agent" | "agency";
export type VerificationStatus = "not_submitted" | "pending" | "verified" | "rejected";

export interface VerificationRequest {
  id: string;
  kind: VerificationKind;
  applicantId: string;
  name?: string;
  eligible?: boolean;
  status: VerificationStatus;
  revision: number;
  attempts: Array<{
    revision: number;
    name: string;
    information: string;
    profile?: { officeAddress?: string; city?: string; phone?: string; email?: string; website?: string };
    submittedAt: string;
    decision?: "verified" | "rejected";
    reviewedAt?: string;
    reviewerId?: string;
    reason?: string;
  }>;
}

export const verificationStatusLabels: Record<VerificationStatus, string> = {
  not_submitted: "Not submitted",
  pending: "Pending review",
  verified: "Verified",
  rejected: "Rejected",
};

export async function downloadVerificationDocument(path: string) {
  const response = await apiClient.get<Blob>(path, { responseType: "blob" });
  const url = URL.createObjectURL(response.data);
  try {
    const fileType = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
    const link = document.createElement("a");
    link.href = url;
    link.download = "verification-document." + (fileType[response.data.type as keyof typeof fileType] ?? "image");
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
