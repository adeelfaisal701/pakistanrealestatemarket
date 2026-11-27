export type VisitorConversationStatus = 'active' | 'closed';
export type VisitorMessageSender = 'visitor' | 'buyer' | 'agent';

export interface VisitorSession {
  visitorSessionToken: string;
  expiresAt: string;
}

export interface VisitorConversationIdentity {
  visitorName: string;
  visitorEmail?: string;
  visitorPhone?: string;
}

export interface VisitorConversationProperty {
  id: string;
  title: string;
  images: string[];
  location: { area: string; city: string };
  price?: number;
  purpose?: string;
  propertyType?: string;
  areaSize?: number;
  areaUnit?: string;
  availability: string;
}

export interface VisitorConversationAgent {
  name?: string;
  agencyName?: string;
  city?: string;
  avatarUrl?: string;
  isVerified?: boolean;
}

export interface VisitorConversation {
  id: string;
  propertyId: string;
  visitorName: string;
  status: VisitorConversationStatus;
  latestMessagePreview: string;
  latestMessageSender: VisitorMessageSender | null;
  lastMessageAt?: string;
  unreadForAgent: number;
  unreadForVisitor: number;
  createdAt?: string;
  property?: VisitorConversationProperty;
  agent?: VisitorConversationAgent;
}

export interface VisitorMessage {
  id: string;
  conversationId: string;
  senderType: VisitorMessageSender;
  content: string;
  createdAt: string;
  readAt: string | null;
  deliveryStatus: 'sent';
}

export interface VisitorMessagesPage {
  messages: VisitorMessage[];
  hasMore: boolean;
  nextBefore: string | null;
}

export interface StoredVisitorConversation {
  propertyId: string;
  token: string;
  expiresAt: string;
  conversationId?: string;
}

export interface IdentityValidationResult {
  value?: VisitorConversationIdentity;
  errors: {
    visitorName?: string;
    visitorEmail?: string;
    visitorPhone?: string;
  };
}

export interface MessageValidationResult {
  value?: string;
  error?: string;
}
