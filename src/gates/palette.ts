// src/gates/palette.ts
// Spectral Lab palette and WCAG contrast helpers (pure).

export const PALETTE = {
  page: '#090D1A',
  panel: '#151B30',
  raised: '#202942',
  text: '#F4F7FF',
  textSecondary: '#B8C2DC',
  violet: '#A78BFA',
  mint: '#5EEAD4',
  orange: '#FF9B54',
  error: '#FDA4AF',
  border: '#8A94B8',
} as const;

export type PaletteKey = keyof typeof PALETTE;

export interface TextPair {
  name: string;
  fg: PaletteKey;
  bg: PaletteKey;
  /** Minimum WCAG contrast ratio: 4.5 for text, 3 for component boundaries. */
  min: number;
}

/** Pairs actually used by the theme. No light text on mint, violet or orange fills. */
export const TEXT_PAIRS: readonly TextPair[] = [
  { name: 'body text on page', fg: 'text', bg: 'page', min: 4.5 },
  { name: 'text on panel', fg: 'text', bg: 'panel', min: 4.5 },
  { name: 'text on raised', fg: 'text', bg: 'raised', min: 4.5 },
  { name: 'secondary text on page', fg: 'textSecondary', bg: 'page', min: 4.5 },
  { name: 'secondary text on panel', fg: 'textSecondary', bg: 'panel', min: 4.5 },
  { name: 'secondary text on raised', fg: 'textSecondary', bg: 'raised', min: 4.5 },
  { name: 'dark text on mint button', fg: 'page', bg: 'mint', min: 4.5 },
  { name: 'dark text on violet button', fg: 'page', bg: 'violet', min: 4.5 },
  { name: 'dark text on orange badge', fg: 'page', bg: 'orange', min: 4.5 },
  { name: 'error text on panel', fg: 'error', bg: 'panel', min: 4.5 },
  { name: 'error text on raised', fg: 'error', bg: 'raised', min: 4.5 },
  { name: 'mint focus ring on panel', fg: 'mint', bg: 'panel', min: 3 },
  { name: 'border on panel', fg: 'border', bg: 'panel', min: 3 },
  { name: 'border on raised', fg: 'border', bg: 'raised', min: 3 },
  { name: 'violet selected border on panel', fg: 'violet', bg: 'panel', min: 3 },
];

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** WCAG 2.x relative luminance of a #RRGGBB color. */
export function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio, always >= 1 regardless of argument order. */
export function contrastRatio(fg: string, bg: string): number {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}
