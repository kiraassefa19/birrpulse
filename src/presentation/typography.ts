import { TextStyle } from 'react-native';

/**
 * One type scale for the whole app, so screens read as a single design. Numbers use tabular figures so amounts
 * line up in columns and never shift while values change.
 */
export type TypeVariant = 'display' | 'headline' | 'title' | 'subtitle' | 'body' | 'label' | 'caption' | 'overline';

export const type: Record<TypeVariant, TextStyle> = {
  display: { fontSize: 40, lineHeight: 46, fontWeight: '800', letterSpacing: -0.8 },
  headline: { fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.4 },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.2 },
  subtitle: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
  overline: { fontSize: 11, lineHeight: 14, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
};

export const tabularNums: TextStyle = { fontVariant: ['tabular-nums'] };

/**
 * System font scaling is respected, but capped so a very large setting makes text bigger without breaking layouts.
 * Controls that must stay on one line use the tighter cap.
 */
export const FONT_SCALE_CAP = 1.35;
export const FONT_SCALE_CAP_TIGHT = 1.15;
