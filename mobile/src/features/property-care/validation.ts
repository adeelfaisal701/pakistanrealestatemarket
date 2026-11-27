import type { CreateRequest, CustomerMaintenanceRequest } from './types';
export const categories = ['plumbing','electrical','ac_repair','general_handyman','painting','carpentry','water_tank_cleaning'];
export const propertyTypes = ['house','apartment','portion','office','shop','plot','other'];
export function validateRequest(body: CreateRequest) {
  if (body.title.trim().length < 5 || body.title.length > 120 || body.description.trim().length < 15 || body.description.length > 3000) throw new Error('Title must be 5–120 characters; description 15–3000.');
  if (!categories.includes(body.category) || !propertyTypes.includes(body.propertyType)) throw new Error('Select a supported service and property type.');
  for (const [key, max] of [['line',300],['area',100],['city',100]] as const) if (!body.address[key].trim() || body.address[key].length > max) throw new Error(`Enter a valid ${key}.`);
  if (body.contactPhone && !/^\+?\d{10,15}$/.test(body.contactPhone)) throw new Error('Contact phone must contain 10–15 digits.');
  if (body.contactName && body.contactName.length > 100) throw new Error('Contact name is too long.');
  if (body.preferredTimeSlot && !['morning','afternoon','evening','anytime'].includes(body.preferredTimeSlot)) throw new Error('Select a supported visit time.');
  if (body.preferredVisitDate) { const value = Date.parse(body.preferredVisitDate), now = Date.now(); if (!Number.isFinite(value) || value < now - 86400000 || value > now + 90 * 86400000) throw new Error('Preferred visit date must be within the next 90 days.'); }
}
export function paymentBalance(request: CustomerMaintenanceRequest) {
  if (!request.quotation || request.quotation.status !== 'approved') return undefined;
  const paid = request.payments.reduce((sum, p) => sum + p.amount, 0);
  return { total: request.quotation.total, paid, balance: Math.round((request.quotation.total - paid) * 100) / 100 };
}
export function notificationRequest(link: string | null, role: 'buyer' | 'technician') {
  const match = (link ?? '').match(role === 'buyer' ? /^\/(?:buyer\/maintenance|care\/requests)\/([a-f\d]{24})$/i : /^\/technician\/jobs\/([a-f\d]{24})$/i);
  return match?.[1];
}
