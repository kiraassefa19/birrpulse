/**
 * Responsive rules as plain numbers, so they can be tested without a screen.
 * Widths are in dp (density-independent pixels), as Android reports them.
 */
export const BREAKPOINTS = { compact: 360, wide: 600, extraWide: 900 } as const;

export interface LayoutRules {
  /** Small phone: tighter gutters and smaller headline numbers. */
  compact: boolean;
  /** Large phone in landscape, tablet or foldable: centre content and use two columns. */
  isWide: boolean;
  columns: 1 | 2;
  /** Space around the screen content and between cards. */
  gutter: number;
  /** Content never stretches wider than this, so lines stay readable on big screens. */
  maxContent: number;
}

export function layoutRules(width: number): LayoutRules {
  const compact = width < BREAKPOINTS.compact;
  const isWide = width >= BREAKPOINTS.wide;
  return {
    compact,
    isWide,
    columns: isWide ? 2 : 1,
    gutter: compact ? 12 : isWide ? 24 : 16,
    maxContent: width >= BREAKPOINTS.extraWide ? 880 : 720,
  };
}

/** Width available to one column of content, after the outer gutters and the gap between columns. */
export function columnWidth(width: number, rules: LayoutRules = layoutRules(width)): number {
  const usable = Math.min(width, rules.maxContent) - rules.gutter * 2;
  return rules.columns === 2 ? Math.floor((usable - rules.gutter) / 2) : usable;
}

/** The smallest a tappable control may be (Android and WCAG both ask for about 44-48dp). */
export const MIN_TOUCH = 44;
