import { contrastRatio, darken, palettes, resolveScheme } from '@/presentation/theme-tokens';

describe.each(['dark', 'light'] as const)('%s palette is readable (WCAG AA, 4.5:1)', (scheme) => {
  const p = palettes[scheme];
  const text = ['text', 'muted', 'accent', 'income', 'expense', 'internal', 'warning'] as const;

  it.each(text)('%s text on the page and on cards', (role) => {
    expect(contrastRatio(p[role], p.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(p[role], p.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('text on a raised surface and on accent buttons', () => {
    expect(contrastRatio(p.text, p.surfaceAlt)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(p.muted, p.surfaceAlt)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(p.accentText, p.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(text)('%s text on a raised surface (status values in the daily plan\'s facts list)', (role) => {
    expect(contrastRatio(p[role], p.surfaceAlt)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('theme helpers', () => {
  it('measures contrast', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 0);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5);
  });

  it('makes pastel bucket colours readable on a light page', () => {
    for (const hex of ['#60A5FA', '#F59E0B', '#A78BFA', '#34D399', '#F472B6', '#22D3EE', '#FB923C', '#A3E635', '#FACC15', '#E879F9', '#94A3B8']) {
      expect(contrastRatio(darken(hex, 0.4), palettes.light.surface)).toBeGreaterThanOrEqual(3); // UI text >= 3:1 for bold chips
    }
    expect(darken('not-a-colour', 0.4)).toBe('not-a-colour');
  });

  it('follows the phone unless a theme is chosen', () => {
    expect(resolveScheme('system', 'light')).toBe('light');
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', null)).toBe('dark');
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
  });
});

import { mix } from '@/presentation/theme-tokens';

describe.each(['dark', 'light'] as const)('%s tonal surfaces', (scheme) => {
  const p = palettes[scheme];

  it('keep text readable on the raised surface', () => {
    expect(contrastRatio(p.text, p.surfaceHigh)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(p.muted, p.surfaceHigh)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([['accent', 'accentSoft'], ['income', 'incomeSoft'], ['expense', 'expenseSoft'], ['warning', 'warningSoft'], ['internal', 'internalSoft']] as const)(
    '%s text on its tinted background',
    (role, soft) => expect(contrastRatio(p[role], p[soft])).toBeGreaterThanOrEqual(4.5),
  );

  it('body text stays readable on every tint', () => {
    for (const soft of ['accentSoft', 'incomeSoft', 'expenseSoft', 'warningSoft', 'internalSoft'] as const) {
      expect(contrastRatio(p.text, p[soft])).toBeGreaterThanOrEqual(7);
    }
  });
});

describe('mix', () => {
  it('blends two colours', () => {
    expect(mix('#000000', '#FFFFFF', 0.5)).toBe('#808080');
    expect(mix('#102030', '#102030', 0.9)).toBe('#102030');
    expect(mix('#FFFFFF', '#000000', 0)).toBe('#ffffff');
  });
});

import { ACCENTS, AccentKey, DENSITY_SCALE, makePalette } from '@/presentation/theme-tokens';

describe.each(Object.keys(ACCENTS) as AccentKey[])('%s accent', (key) => {
  describe.each(['dark', 'light'] as const)('in %s mode', (scheme) => {
    const p = makePalette(scheme, key);

    it('is readable as text on the page, on cards and on its own tinted background', () => {
      expect(contrastRatio(p.accent, p.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(p.accent, p.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(p.accent, p.accentSoft)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(p.accent, p.surfaceHigh)).toBeGreaterThanOrEqual(4.5);
    });

    it('leaves readable text on buttons filled with it', () => {
      expect(contrastRatio(p.accentText, p.accent)).toBeGreaterThanOrEqual(4.5);
    });

    it('keeps normal text readable on the tinted background', () => {
      expect(contrastRatio(p.text, p.accentSoft)).toBeGreaterThanOrEqual(7);
    });
  });
});

describe('density', () => {
  it('only ever tightens, and never below a usable size', () => {
    expect(DENSITY_SCALE.comfortable).toBe(1);
    expect(DENSITY_SCALE.compact).toBeLessThan(1);
    expect(Math.round(52 * DENSITY_SCALE.compact)).toBeGreaterThanOrEqual(44); // a 52dp row stays a comfortable touch target
  });

  it('keeps the default accent identical to the original palettes', () => {
    expect(makePalette('dark')).toEqual(palettes.dark);
    expect(makePalette('light')).toEqual(palettes.light);
  });
});
