const agencyNames = new Set([
  'Canal & Courtyard Realty (Demo)', 'Old Garden Property Desk (Demo)', 'Avenue Keys Advisory (Demo)',
]);

const copy: Record<string, string> = {
  'Ghar Safar Demo Administrator': 'Ghar Safar Administrator',
  'This demo listing reached its 14-day expiry.': 'This listing reached its 14-day expiry.',
  'Your demo listing was renewed for 14 days.': 'Your listing was renewed for 14 days.',
  'New demo property in Lahore': 'New property in Lahore',
  'Open Promotion Credits to view the training ledger.': 'Open Promotion Credits to view your transactions.',
  'Synthetic training attachment for a Lahore brokerage.': 'Supporting attachment for a Lahore brokerage.',
  'Updated synthetic letter with the demo office contact.': 'Updated letter with the office contact.',
  'The synthetic affiliation letter omitted the office contact. Submit a complete version.': 'The affiliation letter omitted the office contact. Submit a complete version.',
  'Synthetic moderation scenario': 'Listing under moderation review',
  'Roadside site with room for a small corner development. The advertised offering has been removed from Marketplace in this demo.': 'Roadside site with room for a small corner development. The offering has been withdrawn.',
};

export function marketplaceLabel<T extends string | null | undefined>(value: T): T {
  if (typeof value !== 'string') return value;
  return (Object.hasOwn(copy, value) ? copy[value] : value
    .replace(/^\[Demo\] /, '')
    .replace(/^(Demo office|Synthetic viewing point|Synthetic service address)(?=[, ])/,
      label => label === 'Demo office' ? 'Office' : label === 'Synthetic viewing point' ? 'Viewing point' : 'Service address')
    .replace(/^Demo credits (assignment|adjustment|revocation)$/, 'Credits $1')
    .replace(/^Local demo (assignment|adjustment|revocation) for training credits$/, 'Credit $1')
    .replace(/^(Canal & Courtyard Realty|Old Garden Property Desk|Avenue Keys Advisory|Canal Terraces|Canal Studio|Avenue Arcade|Avenue Workshop) \(Demo\)$/, '$1')
    .replace(/^A synthetic (development preview|high-street project) /, 'A $1 ')
    .replace(/the sample site plan\.$/, 'the site plan.')
    .replace(/^Synthetic Property Care job completed$/, 'Property Care job completed')
    .replace(/^Open Verification to review your synthetic (agency|agent) submission\.$/, 'Open Verification to review your $1 submission.')) as T;
}

// Routes and managed agency forms use the original name as an identifier.
const displayFields = new Set(['title', 'propertyTitle', 'listingTitle', 'name', 'developer', 'description', 'address', 'officeAddress', 'agencyAddress', 'line', 'message', 'reason', 'information', 'adminModerationReason']);
export function marketplaceDisplayData<T>(payload: T): T {
  function walk(value: unknown, key?: string): unknown {
    if (typeof value === 'string') {
      return key && displayFields.has(key) && !agencyNames.has(value) ? marketplaceLabel(value) : value;
    }
    if (Array.isArray(value)) return value.map(item => walk(item));
    if (value && Object.getPrototypeOf(value) === Object.prototype) {
      return Object.fromEntries(Object.entries(value).map(([field, item]) => [field, walk(item, field)]));
    }
    return value;
  }
  return walk(payload) as T;
}
