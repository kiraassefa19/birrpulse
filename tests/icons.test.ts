import { ICONS, ICON_NAMES, Shape } from '@/presentation/ui/icons';

describe('icon set', () => {
  it('has every icon the app needs', () => {
    for (const name of ['home', 'activity', 'insights', 'settings', 'info', 'eye', 'eyeOff', 'chevronRight', 'chevronLeft', 'close', 'check', 'plus', 'calendar', 'bank', 'user', 'bell', 'moon', 'sync', 'download', 'trash', 'shield', 'wallet', 'briefcase', 'tag', 'search']) {
      expect(ICON_NAMES).toContain(name);
    }
  });

  it('draws every icon from valid shapes inside the 24x24 grid', () => {
    for (const [name, shapes] of Object.entries(ICONS) as [string, readonly Shape[]][]) {
      expect(shapes.length).toBeGreaterThan(0);
      for (const s of shapes) {
        if ('p' in s) {
          expect(s.p).toMatch(/^[MmLlHhVvCcSsQqTtAaZz0-9\s.,-]+$/);
          expect(s.p.trim().startsWith('M')).toBe(true);
        } else if ('c' in s) {
          const [cx, cy, r] = s.c;
          expect(cx - r).toBeGreaterThanOrEqual(0);
          expect(cy - r).toBeGreaterThanOrEqual(0);
          expect(cx + r).toBeLessThanOrEqual(24);
          expect(cy + r).toBeLessThanOrEqual(24);
        } else {
          const [x, y, w, h] = s.r;
          expect(x).toBeGreaterThanOrEqual(0);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(x + w).toBeLessThanOrEqual(24);
          expect(y + h).toBeLessThanOrEqual(24);
        }
      }
      expect(name).toMatch(/^[a-z][A-Za-z]+$/);
    }
  });

  it('keeps every number in a path inside the grid', () => {
    for (const shapes of Object.values(ICONS) as (readonly Shape[])[]) {
      for (const s of shapes) {
        if (!('p' in s)) continue;
        // Absolute coordinates only appear after uppercase commands; relative ones may be small or negative.
        for (const m of s.p.matchAll(/[MLHVCSQTA]\s*(-?\d+\.?\d*)/g)) expect(Math.abs(Number(m[1]))).toBeLessThanOrEqual(24);
      }
    }
  });
});
