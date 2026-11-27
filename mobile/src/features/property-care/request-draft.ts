import type { CreateRequest } from './types';
import { categories, validateRequest } from './validation';
import type { CareSession } from './session';

export type RequestDraftOutcome = 'ready' | 'submitting' | 'uncertain' | 'confirmed';

export interface RequestDraftSnapshot {
  form: CreateRequest;
  instructions: string;
  outcome: RequestDraftOutcome;
  createdId?: string;
}

type Listener = () => void;
type FormUpdate = CreateRequest | ((current: CreateRequest) => CreateRequest);

export interface RequestDraftStore {
  getSnapshot: () => RequestDraftSnapshot;
  subscribe: (listener: Listener) => () => void;
  updateForm: (update: FormUpdate) => void;
  setInstructions: (instructions: string) => void;
  setCategory: (category: string) => void;
  setOutcome: (outcome: RequestDraftOutcome, createdId?: string) => void;
  reset: (category?: string) => void;
}

export function isCareCategory(value: unknown): value is string {
  return typeof value === 'string' && categories.includes(value);
}

export function careCategoryFromRoute(value: unknown, routeSession: unknown, session: CareSession): string | undefined {
  return routeSession === String(session.version) && isCareCategory(value) ? value : undefined;
}

function emptyForm(category?: string): CreateRequest {
  return {
    title: '',
    description: '',
    category: isCareCategory(category) ? category : categories[0],
    propertyType: 'house',
    address: { line: '', area: '', city: '' },
    preferredTimeSlot: 'anytime',
  };
}

function initialSnapshot(category?: string): RequestDraftSnapshot {
  return { form: emptyForm(category), instructions: '', outcome: 'ready' };
}

export function createRequestDraftStore(initialCategory?: string): RequestDraftStore {
  let snapshot = initialSnapshot(initialCategory);
  const listeners = new Set<Listener>();
  const publish = (next: RequestDraftSnapshot) => { snapshot = next; listeners.forEach(listener => listener()); };
  return {
    getSnapshot: () => snapshot,
    subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener); },
    updateForm: update => { if (snapshot.outcome === 'ready') publish({ ...snapshot, form: typeof update === 'function' ? update(snapshot.form) : update }); },
    setInstructions: instructions => { if (snapshot.outcome === 'ready') publish({ ...snapshot, instructions }); },
    setCategory: category => { if (snapshot.outcome === 'ready' && isCareCategory(category)) publish({ ...snapshot, form: { ...snapshot.form, category } }); },
    setOutcome: (outcome, createdId) => publish(outcome === 'confirmed'
      ? { ...initialSnapshot(), outcome, createdId }
      : { ...snapshot, outcome, createdId }),
    reset: category => publish(initialSnapshot(category)),
  };
}

const drafts = new WeakMap<CareSession, RequestDraftStore>();

export function getCareRequestDraft(session: CareSession, initialCategory?: string): RequestDraftStore {
  const existing = drafts.get(session);
  if (existing) return existing;
  const store = createRequestDraftStore(initialCategory);
  drafts.set(session, store);
  return store;
}

export function selectCareRequestCategory(session: CareSession, category: string) {
  getCareRequestDraft(session).setCategory(category);
}

export function clearCareRequestDraft(session: CareSession) {
  const store = drafts.get(session);
  store?.reset();
  drafts.delete(session);
}

function isDefiniteRejection(error: unknown) {
  const status = (error as { response?: { status?: number } }).response?.status;
  return status === 400 || status === 422;
}

export async function submitRequestDraft(
  store: RequestDraftStore,
  create: (body: CreateRequest) => Promise<{ id: string }>,
): Promise<string> {
  const draft = store.getSnapshot();
  if (draft.outcome === 'submitting') throw new Error('This request is already being submitted.');
  if (draft.outcome === 'uncertain') throw new Error('Creation was not confirmed. Check your request list before starting over.');
  if (draft.outcome === 'confirmed' && draft.createdId) return draft.createdId;
  const body = {
    ...draft.form,
    description: draft.form.description.trim() + (draft.instructions.trim() ? `\n\nAdditional instructions: ${draft.instructions.trim()}` : ''),
  };
  validateRequest(body);
  store.setOutcome('submitting');
  try {
    const result = await create(body);
    store.setOutcome('confirmed', result.id);
    return result.id;
  } catch (error) {
    store.setOutcome(isDefiniteRejection(error) ? 'ready' : 'uncertain');
    throw error;
  }
}
