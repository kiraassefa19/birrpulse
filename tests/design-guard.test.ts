import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

const ROOT = join(__dirname, '..', 'src', 'presentation');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

const sources = files(ROOT).map((path) => ({ path, name: relative(ROOT, path).replace(/\\/g, '/'), text: readFileSync(path, 'utf8') }));
const tsx = sources.filter((s) => s.name.endsWith('.tsx'));

/** Files allowed to break a rule, with the reason. Anything else that trips a rule is a design regression. */
const only = (allowed: string[]) => (s: { name: string }) => !allowed.includes(s.name);

describe('design guard', () => {
  it('draws icons with the shared Icon set, not text symbols or emoji', () => {
    const symbols = /[✓✕✗✦⇄▾▸›‹☰◉▤⚙👁🙈📅🏦🔒⚡]/;
    const offenders = tsx.filter((s) => symbols.test(s.text)).map((s) => s.name);
    expect(offenders).toEqual([]);
  });

  it('takes every colour from the theme, never a raw hex value', () => {
    // Shadows are the one place a fixed colour is right: they are neutral in both themes.
    // ErrorBoundary: the screen shown when drawing failed, which must work even if the theme is what broke.
    const allowed = ['theme-tokens.ts', 'ui/Card.tsx', 'components/TabBar.tsx', 'ui/icons.ts', 'ErrorBoundary.tsx'];
    const hex = /['"`]#[0-9A-Fa-f]{3,8}['"`]/;
    const offenders = sources.filter(only(allowed)).filter((s) => hex.test(s.text)).map((s) => s.name);
    expect(offenders).toEqual([]);
  });

  it('uses AppText instead of the raw Text component, so type scale and font scaling stay consistent', () => {
    // ErrorBoundary: uses plain parts for the same reason as above.
    const allowed = ['ui/AppText.tsx', 'components/Amount.tsx', 'ErrorBoundary.tsx'];
    const raw = /<Text[\s>]/;
    const offenders = tsx.filter(only(allowed)).filter((s) => raw.test(s.text)).map((s) => s.name);
    expect(offenders).toEqual([]);
  });

  it('keeps absolute positioning to decoration, so content can never overlap', () => {
    // Sheet: the dimmed scrim behind the sheet. Dashboard: a decorative glow. PlanCard: the "even pace" marker on a bar. BucketCard: the 80% notch on a bar. Toast: the floating "Saved" note. charts: guide lines drawn behind the bars. IconButton: the count badge in the corner.
    const allowed = ['ui/IconButton.tsx', 'ui/Sheet.tsx', 'screens/DashboardScreen.tsx', 'components/PlanCard.tsx', 'components/BucketCard.tsx', 'ui/Toast.tsx', 'components/charts.tsx'];
    const offenders = tsx.filter(only(allowed)).filter((s) => /position:\s*'absolute'|absoluteFill/.test(s.text)).map((s) => s.name);
    expect(offenders).toEqual([]);
  });

  it('never gives a text container a fixed pixel width that could clip long names', () => {
    // Fixed widths are fine for icons, avatars, swatches and inputs sized by design; list them here when added.
    const allowed = ['ui/Avatar.tsx', 'ui/IconButton.tsx', 'ui/ListRow.tsx', 'ui/Chip.tsx', 'ui/Segmented.tsx', 'ui/SearchField.tsx', 'ui/Sheet.tsx', 'components/TransactionRow.tsx', 'components/BucketCard.tsx', 'components/AccountsStrip.tsx', 'components/DateRangePicker.tsx', 'components/SetupCard.tsx', 'components/Skeleton.tsx', 'components/PlanCard.tsx', 'components/charts.tsx', 'components/TabBar.tsx', 'ui/OptionRow.tsx', 'screens/DashboardScreen.tsx', 'screens/InsightsScreen.tsx', 'screens/TransactionsScreen.tsx', 'screens/OnboardingScreen.tsx', 'screens/settings/BucketsPage.tsx', 'screens/settings/AccountsPage.tsx', 'screens/settings/BanksPage.tsx'];
    const fixed = /\bwidth:\s*\d{3,}/; // 100dp or wider
    const offenders = tsx.filter(only(allowed)).filter((s) => fixed.test(s.text)).map((s) => s.name);
    expect(offenders).toEqual([]);
  });

  it('gives every wide card width a way to shrink on a narrow phone', () => {
    // Anything 160dp or wider that is allowed must also be capped, or it overflows a 320dp screen.
    const wide = /\bwidth:\s*(\d{3,})/g;
    for (const s of tsx) {
      for (const m of s.text.matchAll(wide)) {
        const width = Number(m[1]);
        const context = s.text.slice(Math.max(0, (m.index ?? 0) - 40), (m.index ?? 0) + 160);
        // Cards in a horizontal scroller (AccountsStrip 172dp) scroll sideways instead of shrinking.
        const scrolls = s.name === 'components/AccountsStrip.tsx';
        const decorative = /borderRadius:\s*\d+/.test(context) && /position|backgroundColor/.test(context) && width >= 180 && s.name === 'screens/DashboardScreen.tsx';
        expect(scrolls || decorative || width <= 160 || s.name === 'components/Skeleton.tsx').toBe(true);
      }
    }
  });

  it('puts an accessibility label on every icon-only control', () => {
    // IconButton requires `label` in its type, so a missing label is a compile error; this guards the raw Pressable case.
    const bad = tsx.filter((s) => /<Pressable[^>]*>\s*<Icon\b/.test(s.text) && !/accessibilityLabel/.test(s.text)).map((s) => s.name);
    expect(bad).toEqual([]);
  });

  it('keeps settings pages free of explanation paragraphs: long text lives behind the info button', () => {
    const pages = tsx.filter((s) => s.name.startsWith('screens/settings/') && !s.name.endsWith('parts.tsx'));
    for (const page of pages) {
      // Visible body text must be short. Anything over ~110 characters belongs in an InfoButton (title/text props).
      const visible = [...page.text.matchAll(/<AppText[^>]*>([^<{]+)</g)].map((m) => m[1]!.trim()).filter((t) => t.length > 110);
      expect({ page: page.name, visible }).toEqual({ page: page.name, visible: [] });
    }
  });
});
