/** Semantic colours. Components ask for roles ("muted", "expense"), never for raw hex values. */
export interface Palette {
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  /** Text drawn on top of an accent-coloured surface. */
  accentText: string;
  income: string;
  expense: string;
  internal: string;
  /** Warnings that are not errors. */
  warning: string;
  /** A level above `surfaceAlt`: pressed states, selected rows, the active tab. */
  surfaceHigh: string;
  /** Tinted backgrounds for chips and banners, already blended so text on them keeps its contrast. */
  accentSoft: string;
  incomeSoft: string;
  expenseSoft: string;
  warningSoft: string;
  internalSoft: string;
  /** Dimmed backdrop behind bottom sheets. */
  scrim: string;
}

export type ThemeMode = 'system' | 'light' | 'dark';
export type { AccentKey, Density } from '@/application/personalization';
import type { AccentKey, Density } from '@/application/personalization';
export type Scheme = 'light' | 'dark';

type BasePalette = Omit<Palette, 'accentSoft' | 'incomeSoft' | 'expenseSoft' | 'warningSoft' | 'internalSoft'>;

const darkBase: BasePalette = {
  bg: '#0B1020',
  surface: '#141B2F',
  surfaceAlt: '#1C2540',
  border: '#2A3558',
  text: '#F2F5FF',
  muted: '#9AA4C2',
  accent: '#4ADE80',
  accentText: '#06210F',
  income: '#34D399',
  expense: '#F87171',
  internal: '#818CF8',
  warning: '#FBBF24',
  surfaceHigh: '#243050',
  scrim: '#000000AA',
};

// Every text colour here keeps at least 4.5:1 contrast on its usual background (WCAG AA).
const lightBase: BasePalette = {
  bg: '#F4F6FB',
  surface: '#FFFFFF',
  surfaceAlt: '#EBEFF8',
  border: '#D5DCEA',
  text: '#0F172A',
  muted: '#566074',
  accent: '#136F35',
  accentText: '#FFFFFF',
  income: '#047857',
  expense: '#B91C1C',
  internal: '#4F46E5',
  warning: '#A24A07',
  surfaceHigh: '#E1E7F4',
  scrim: '#0F172A80',
};

/** A solid colour `amount` of the way from `base` to `tint`, for tinted surfaces that don't depend on transparency. */
export function mix(base: string, tint: string, amount: number): string {
  const parse = (hex: string) => {
    const n = parseInt(hex.slice(1, 7), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
  };
  const [br, bg, bb] = parse(base);
  const [tr, tg, tb] = parse(tint);
  const c = (a: number, b: number) => Math.round(a + (b - a) * amount).toString(16).padStart(2, '0');
  return `#${c(br, tr)}${c(bg, tg)}${c(bb, tb)}`;
}

const withSofts = (p: BasePalette, amount: number): Palette => ({
  ...p,
  accentSoft: mix(p.surface, p.accent, amount),
  incomeSoft: mix(p.surface, p.income, amount),
  expenseSoft: mix(p.surface, p.expense, amount),
  warningSoft: mix(p.surface, p.warning, amount),
  internalSoft: mix(p.surface, p.internal, amount),
});

const dark = withSofts(darkBase, 0.14);
const light = withSofts(lightBase, 0.1);

export const palettes: Record<Scheme, Palette> = { dark, light };

/** The choices for the app's main colour. Each has a bright version for dark mode and a deeper one for light mode. */
export const ACCENTS: Record<AccentKey, { label: string; dark: { accent: string; accentText: string }; light: { accent: string; accentText: string } }> = {
  green: { label: 'Green', dark: { accent: '#4ADE80', accentText: '#06210F' }, light: { accent: '#136F35', accentText: '#FFFFFF' } },
  blue: { label: 'Blue', dark: { accent: '#60A5FA', accentText: '#071A33' }, light: { accent: '#1D4ED8', accentText: '#FFFFFF' } },
  violet: { label: 'Violet', dark: { accent: '#A78BFA', accentText: '#150B33' }, light: { accent: '#6D28D9', accentText: '#FFFFFF' } },
  amber: { label: 'Amber', dark: { accent: '#FBBF24', accentText: '#2B1D02' }, light: { accent: '#9A4A06', accentText: '#FFFFFF' } },
  rose: { label: 'Rose', dark: { accent: '#FB7185', accentText: '#2B0A10' }, light: { accent: '#BE123C', accentText: '#FFFFFF' } },
  teal: { label: 'Teal', dark: { accent: '#2DD4BF', accentText: '#042F2A' }, light: { accent: '#0D6B63', accentText: '#FFFFFF' } },
};

const BASES: Record<Scheme, BasePalette> = { dark: darkBase, light: lightBase };

/** The palette for a theme and an accent. Tinted surfaces are recomputed so they always match the chosen accent. */
export function makePalette(scheme: Scheme, accent: AccentKey = 'green'): Palette {
  const pick = ACCENTS[accent][scheme];
  return withSofts({ ...BASES[scheme], accent: pick.accent, accentText: pick.accentText }, scheme === 'dark' ? 0.14 : 0.1);
}

/** Compact mode tightens padding and row heights by this much. Touch targets never drop below 44dp. */
export const DENSITY_SCALE: Record<Density, number> = { comfortable: 1, compact: 0.84 };

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { xs: 8, sm: 12, md: 16, lg: 22, xl: 28, pill: 999 } as const;

/** Light backgrounds need darker text than the pastel bucket colours; this mixes the colour toward black. */
export function darken(hex: string, amount: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  const channel = (shift: number) => Math.round(((n >> shift) & 255) * (1 - amount));
  return `#${[16, 8, 0].map((s) => channel(s).toString(16).padStart(2, '0')).join('')}`;
}

export function resolveScheme(mode: ThemeMode, system: string | null | undefined): Scheme {
  return mode === 'system' ? (system === 'light' ? 'light' : 'dark') : mode;
}


const channel = (v: number): number => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** WCAG contrast ratio between two #RRGGBB colours (1 to 21). Body text should reach 4.5. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1, 7), 16);
    return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
