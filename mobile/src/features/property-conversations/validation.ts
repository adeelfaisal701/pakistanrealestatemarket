import type {
  IdentityValidationResult,
  MessageValidationResult,
  VisitorConversationIdentity,
  VisitorMessage,
} from '@/features/property-conversations/types';

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const VISITOR_TOKEN = /^[0-9a-f]{64}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VISITOR_PHONE = /^\+?[0-9]{10,15}$/;
const MESSAGE_CURSOR = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z(?:\|[0-9a-f]{24})?$/i;

export function isConversationObjectId(value: unknown): value is string {
  return typeof value === 'string' && OBJECT_ID.test(value);
}

export function isVisitorSessionToken(value: unknown): value is string {
  return typeof value === 'string' && VISITOR_TOKEN.test(value);
}

export function isValidVisitorExpiry(value: unknown, now = Date.now()): value is string {
  if (typeof value !== 'string') return false;
  const expiry = new Date(value).getTime();
  return Number.isFinite(expiry) && expiry > now;
}

export function isMessageCursor(value: unknown): value is string {
  return typeof value === 'string' && MESSAGE_CURSOR.test(value);
}

export function canStartVisitorConversation(availabilityStatus: string | null | undefined): boolean {
  return availabilityStatus === 'available';
}

export function validateVisitorIdentity(input: VisitorConversationIdentity): IdentityValidationResult {
  const visitorName = input.visitorName.trim();
  const visitorEmail = input.visitorEmail?.trim() ?? '';
  const visitorPhone = input.visitorPhone?.trim() ?? '';
  const errors: IdentityValidationResult['errors'] = {};

  if (visitorName.length < 2 || visitorName.length > 100) {
    errors.visitorName = 'Enter a name between 2 and 100 characters.';
  }
  if (visitorEmail && (visitorEmail.length > 254 || !EMAIL.test(visitorEmail))) {
    errors.visitorEmail = 'Enter a valid email address up to 254 characters.';
  }
  if (visitorPhone && !VISITOR_PHONE.test(visitorPhone)) {
    errors.visitorPhone = 'Use 10 to 15 digits, with an optional leading +.';
  }
  if (Object.keys(errors).length) return { errors };

  return {
    errors,
    value: {
      visitorName,
      ...(visitorEmail ? { visitorEmail } : {}),
      ...(visitorPhone ? { visitorPhone } : {}),
    },
  };
}

export function validateVisitorMessage(content: string): MessageValidationResult {
  const value = content.trim();
  if (!value) return { error: 'Write a message before sending.' };
  if (value.length > 2000) return { error: 'Messages can contain up to 2,000 characters.' };
  return { value };
}

function messageTime(value: string): number {
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

export function mergeVisitorMessages(
  current: readonly VisitorMessage[],
  incoming: readonly VisitorMessage[],
): VisitorMessage[] {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((left, right) => (
    messageTime(left.createdAt) - messageTime(right.createdAt) || left.id.localeCompare(right.id)
  ));
}

export class ConversationPollGate {
  private inFlight = false;

  async run(task: () => Promise<void>): Promise<boolean> {
    if (this.inFlight) return false;
    this.inFlight = true;
    try {
      await task();
      return true;
    } finally {
      this.inFlight = false;
    }
  }
}

export function shouldPollVisitorConversation(input: {
  open: boolean;
  foregrounded: boolean;
  hasConversation: boolean;
  hasCredentials: boolean;
}): boolean {
  return input.open && input.foregrounded && input.hasConversation && input.hasCredentials;
}
