import type { Listing, Message } from './types';
export function listingCounts(items: Listing[]) {
  return { total: items.length, inventory: items.filter(p => !p.agentArchived).length,
    live: items.filter(p => !p.agentArchived && !p.adminHidden && !p.adminRemoved && p.status === 'published' && p.inventoryStatus === 'available' && p.advertisementStatus === 'published').length,
    pending: items.filter(p => !p.agentArchived && p.advertisementStatus === 'pending_review').length,
    archived: items.filter(p => p.agentArchived).length };
}
export function orderedAgentMessages(pages: { messages: Message[] }[]) {
  const unique = new Map<string, Message>();
  // The newest fetched page wins when overlapping pages contain an updated receipt.
  [...pages].reverse().forEach(page => page.messages.forEach(message => unique.set(message.id, message)));
  return [...unique.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}
export function inventoryMatches(locality: string | undefined, propertyType: string | undefined, listings: Listing[]) {
  const normalize = (s: string) => s.trim().toLowerCase();
  const societies = (locality ?? '').split(',').map(normalize).filter(Boolean);
  return listings.map(property => {
    const area = normalize(property.location.area);
    let score = 50;
    if (societies.some(society => area && (area.includes(society) || society.includes(area)))) score += 35;
    if (propertyType && property.propertyType) { if (normalize(propertyType) === normalize(property.propertyType)) score += 15; } else score += 10;
    return { property, score: Math.min(score, 99) };
  }).sort((a, b) => b.score - a.score);
}
