export const creditAccountKinds = ['agent', 'agency'] as const;
export type CreditAccountKind = typeof creditAccountKinds[number];

export const listingPackages = {
  featured: { name: 'Featured', durationDays: 3, description: 'Featured promotion for an eligible property advertisement.' },
  prime: { name: 'Prime', durationDays: 7, description: 'Prime promotion for an eligible property advertisement.' },
  elite: { name: 'Elite', durationDays: 15, description: 'Elite promotion for an eligible property advertisement.' },
};
export type ListingPackage = keyof typeof listingPackages;
export const listingPackageKeys = Object.keys(listingPackages) as ListingPackage[];

export const creditOperations = ['assignment', 'adjustment', 'revocation', 'activation', 'promotion_revoked'] as const;
export type CreditOperation = typeof creditOperations[number];
export const MAX_CREDIT_BALANCE = Number.MAX_SAFE_INTEGER;
