/**
 * Design tokens copied verbatim from the website (frontend/src/app/globals.css).
 * Keep these in sync with the web theme; do not introduce new brand colours.
 */
export const colors = {
  brand50: '#f3fbf8',
  brand100: '#eaf7f2',
  brand200: '#c6ecdd',
  brand500: '#00b889',
  brand600: '#008f68',
  brand700: '#007657',

  ink950: '#071b2b',
  ink900: '#0b2538',
  ink800: '#13324a',
  ink700: '#101d32',

  gold100: '#f8f0dc',
  gold500: '#c8a24a',
  gold600: '#8c6b1f',

  canvas: '#f7f8fa',

  care50: '#f5f9ff',
  care100: '#eaf2fe',
  care200: '#cfe0fb',
  care300: '#9fc3f5',
  care400: '#5b9bef',
  care500: '#2f7de9',
  care600: '#1660d0',
  care700: '#114fb0',
  care800: '#0e3f8c',
  care900: '#0b2c5f',
  care950: '#081d40',
  careInk: '#0f2747',

  // Semantic tokens (globals.css :root)
  background: '#f7f8fa',
  foreground: '#101d32',
  primary: '#008f68',
  primaryForeground: '#ffffff',
  card: '#ffffff',
  cardForeground: '#101d32',
  muted: '#f1f5f9',
  mutedForeground: '#64748b',
  accent: '#00b889',
  accentForeground: '#ffffff',
  border: '#e5e9ee',
} as const;

/** Tailwind default palette values used directly by website components (slate-*, emerald-*, rose-*, amber-*). */
export const tw = {
  slate50: '#f8fafc',
  slate100: '#f1f5f9',
  slate200: '#e2e8f0',
  slate300: '#cbd5e1',
  slate400: '#94a3b8',
  slate500: '#64748b',
  slate600: '#475569',
  slate700: '#334155',
  slate800: '#1e293b',
  slate900: '#0f172a',
  emerald50: '#ecfdf5',
  emerald100: '#d1fae5',
  emerald200: '#a7f3d0',
  emerald500: '#10b981',
  emerald600: '#059669',
  emerald700: '#047857',
  emerald800: '#065f46',
  teal800: '#115e59',
  red600: '#dc2626',
  red700: '#b91c1c',
  rose50: '#fff1f2',
  rose200: '#fecdd3',
  rose400: '#fb7185',
  rose600: '#e11d48',
  rose700: '#be123c',
  amber50: '#fffbeb',
  amber200: '#fde68a',
  amber900: '#78350f',
  whatsapp: '#25D366',
} as const;

/** --radius: 0.75rem (12px at the web's 16px root). */
export const radius = { base: 12, sm: 8, lg: 16, full: 9999 } as const;

/** Mobile spacing scale used by native screens. */
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, section: 28 } as const;

/** Native surface radii extend the website's 12px base radius without changing it. */
export const surfaceRadius = { input: 14, card: 18, feature: 24, sheet: 28 } as const;

/** Cross-platform elevation presets for restrained, consistent surfaces. */
export const elevation = {
  soft: {
    shadowColor: colors.ink950,
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  raised: {
    shadowColor: colors.ink950,
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 5,
  },
} as const;

/** The website uses Plus Jakarta Sans (next/font) for all text. */
export const fonts = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
} as const;
