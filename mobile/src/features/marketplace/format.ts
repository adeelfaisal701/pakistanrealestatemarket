import type { AreaUnit } from '@/types';

/** Groups digits in threes, matching Intl.NumberFormat('en-PK') output for whole numbers. */
function groupDigits(amount: number): string {
  const [whole, fraction] = String(amount).split('.');
  const sign = whole.startsWith('-') ? '-' : '';
  const digits = sign ? whole.slice(1) : whole;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}${grouped}${fraction ? `.${fraction.slice(0, 3)}` : ''}`;
}

/** frontend/src/lib/utils.ts formatPKR — identical thresholds and output. */
export function formatPKR(amount: number): string {
  if (amount >= 10000000) return `PKR ${(amount / 10000000).toFixed(2)} Crore`;
  if (amount >= 100000) return `PKR ${(amount / 100000).toFixed(2)} Lac`;
  return `PKR ${groupDigits(amount)}`;
}

/** frontend/src/lib/utils.ts formatLandArea. */
export function formatLandArea(size: number, unit: AreaUnit): string {
  return `${size} ${unit}`;
}

/** (viewsCount ?? 0).toLocaleString('en-US') */
export function formatViews(count: number | undefined): string {
  return groupDigits(count ?? 0);
}
