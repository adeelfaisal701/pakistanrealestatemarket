import type { Profile } from '@/features/auth/types';
export interface AgentProfile extends Profile { isVerified?: boolean; verificationStatus?: string }
export interface Features {
  bedrooms?: number; bathrooms?: number; parkingSpaces?: number;
  servantQuarter?: boolean; furnished?: boolean; electricityMeter?: boolean; gasConnection?: boolean; waterSupply?: boolean;
  rooms?: Record<string, number>; outdoor?: Record<string, number>;
  interior?: string[]; furnishing?: string; community?: string[]; nearby?: string[];
}
export interface ListingInput {
  title: string; description: string; purpose: string; propertyType: string; price: number;
  areaSize: number; areaUnit: string; location: { city: string; area: string }; features?: Features;
  submissionMode?: 'inventory' | 'advertise';
}
export interface ListingAvailability {
  publishedAt?: string; expiresAt: string; lastAvailabilityConfirmedAt: string | null; nextAvailabilityConfirmationAt: string;
  actionUnavailableReason?: string | null;
  active: boolean; expired: boolean; confirmationDue: boolean; pendingAction: 'renew' | 'confirm_availability' | null;
}
export interface AvailabilityHistory {
  history: { id: string; type: string; occurredAt: string; actorRole: string; expiresAt: string | null }[];
}
export interface Listing extends ListingInput {
  _id: string; id?: string; agentId?: string | { _id: string }; images?: string[]; status: string;
  inventoryStatus?: string; advertisementStatus?: string; advertisementId?: string; agentArchived?: boolean;
  availability?: ListingAvailability | null; adminFlagged?: boolean;
  adminHidden?: boolean; adminRemoved?: boolean; moderationNotes?: string; advertisementNotes?: string; createdAt?: string;
}
export interface Advertisement { canResume?: boolean; promotion?: { package: string; status: string } | null; availability?: ListingAvailability | null; id: string; propertyId: string; status: string; approvedAt?: string; moderationNotes?: string; property?: Listing }
export interface Metrics { propertyViews: number; peopleReached: number; callClicks: number; whatsappClicks: number }
export interface Analytics { totals: Metrics; daily: (Metrics & { date: string })[]; properties: (Metrics & { propertyId: string; propertyTitle: string })[]; definition: string }
export interface Activity { id: string; title: string; description: string; occurredAt: string; href?: string }
export interface Lead { _id: string; clientName: string; clientPhone: string; clientEmail?: string; propertyId?: string; propertyTitle?: string; conversationId?: string; status: string; source?: string; budget?: number; interestedCity?: string; notes?: string; createdAt?: string }
export type LeadInput = Omit<Lead, '_id' | 'conversationId' | 'createdAt'>;
export interface Conversation { id: string; propertyId?: string; visitorName: string; latestMessagePreview?: string; unreadForAgent: number; status: string; property?: Listing }
export interface Message { id: string; conversationId: string; senderType: string; content: string; createdAt: string; readAt?: string | null }
export interface MessagePage { messages: Message[]; hasMore: boolean; nextBefore: string | null }
export interface Agency { name: string; description: string; agencyType: string; officeAddress: string; city: string; phone: string; email: string; website: string; logoUrl?: string; coverImageUrl?: string; galleryUrls: string[]; agentCount: number; agents: { id?: string; _id?: string; name: string }[] }
export type Requirement = import('./requirement-ranking').ClientRequirement;
export interface Offer { id: string; status: string; message: string; createdAt: string; conversationId?: string; property?: Listing; requirement?: Requirement }
export interface LocationShare { id: string; createdAt: string; expiresAt: string; revokedAt: string | null }
export interface LocalImage { uri: string; name: string; type: string; size: number }
