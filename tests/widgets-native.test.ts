import * as fs from 'fs';
import * as path from 'path';
import { AccountSummary } from '@/application/accounts';
import { buildWidgetData } from '@/application/widget-data';
import { planCycle } from '@/application/pay-cycle';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const widgets = require('../plugins/widgets');
const root = path.join(__dirname, '..');
const PKG = 'com.birrpulse.app';
const kotlin: Record<string, string> = widgets.KOTLIN(PKG);
const allKotlin = Object.values(kotlin).join('\n');
const allLayouts = Object.values(widgets.LAYOUTS as Record<string, string>).join('\n');

describe('the home-screen widgets fit together', () => {
  it('has five widgets, each with a layout, an info file, a Kotlin class and a manifest receiver', () => {
    expect(widgets.WIDGETS.map((w: { cls: string }) => w.cls)).toEqual(['BalanceWidgetProvider', 'TotalWidgetProvider', 'TodayWidgetProvider', 'BucketsWidgetProvider', 'BillsWidgetProvider']);
    const manifest = widgets.applyManifest({ manifest: { application: [{ $: {} }] } }, PKG);
    const receivers = manifest.manifest.application[0].receiver;
    for (const w of widgets.WIDGETS) {
      expect(widgets.LAYOUTS[w.layout]).toBeTruthy();
      expect(widgets.infoXml(w)).toContain(`@layout/${w.layout}`);
      expect(kotlin[w.cls]).toContain(`class ${w.cls} : BaseWidgetProvider()`);
      expect(allKotlin).toContain(`${w.cls}()`);
      const r = receivers.find((x: { $: Record<string, string> }) => x.$['android:name'] === `.${w.cls}`);
      expect(r['meta-data'][0].$['android:resource']).toBe(`@xml/${w.info}`);
    }
  });

  it('adds the receivers once, and only the first listens for unlock and the app\'s refresh message', () => {
    const fresh = () => ({ manifest: { application: [{ $: {} }] } });
    const once = widgets.applyManifest(fresh(), PKG);
    expect(widgets.applyManifest(JSON.parse(JSON.stringify(once)), PKG)).toEqual(once);
    const actions = (cls: string) =>
      once.manifest.application[0].receiver.find((x: { $: Record<string, string> }) => x.$['android:name'] === `.${cls}`)['intent-filter'].map((f: { action: { $: Record<string, string> }[] }) => f.action[0]!.$["android:name"]);
    expect(actions('BalanceWidgetProvider')).toEqual(['android.appwidget.action.APPWIDGET_UPDATE', 'android.intent.action.USER_PRESENT', `${PKG}.WIDGET_REFRESH`]);
    expect(actions('TodayWidgetProvider')).toEqual(['android.appwidget.action.APPWIDGET_UPDATE']);
  });

  it('uses only view ids that a layout defines', () => {
    const used = [...allKotlin.matchAll(/R\.id\.(\w+)/g)].map((m) => m[1]!);
    const defined = new Set([...allLayouts.matchAll(/@\+id\/(\w+)/g)].map((m) => m[1]!));
    expect(used.length).toBeGreaterThan(40);
    expect(used.filter((id) => !defined.has(id))).toEqual([]);
  });

  it('has a row for every item the data can carry', () => {
    expect(widgets.ROWS).toBe(4);
    for (let n = 1; n <= widgets.ROWS; n++) for (const p of ['row', 'tile', 'init', 'name', 'bal']) expect(allLayouts).toContain(`@+id/${p}${n}`);
    for (let n = 1; n <= widgets.BUCKET_ROWS; n++) for (const p of ['brow', 'bname', 'bval', 'bok', 'bover']) expect(allLayouts).toContain(`@+id/${p}${n}`);
    for (let n = 1; n <= widgets.BILL_ROWS; n++) for (const p of ['lrow', 'lname', 'ldue', 'lamt']) expect(allLayouts).toContain(`@+id/${p}${n}`);
  });

  it('reads exactly the fields the app writes', () => {
    const account = (provider: string, balance: number): AccountSummary => ({ key: provider, hints: [], kind: 'bank', provider, digits: '1', count: 1, balance, asOf: new Date(2026, 9, 1) });
    const salary = { id: 's', provider: 'CBE', direction: 'CREDIT' as const, kind: 'TRANSFER' as const, amount: 3_000_000, occurredAt: new Date(2026, 8, 26), sourceSmsId: 's', isInternal: false, isSalary: true };
    const plan = planCycle([salary], { period: 'PAYDAY', now: new Date(2026, 9, 10, 12), bills: [{ id: 'r', name: 'Rent', amount: 100_000, dayFrom: 8, dayTo: 8 }] });
    const data = buildWidgetData([account('CBE', 100_000)], { hidden: true, now: new Date(2026, 9, 10), providerLabel: (id) => id, title: (a) => a.provider, imageFor: () => 'bank-CBE-1.jpg', logoKeyFor: () => 'CBE', plan });
    const keys = new Set<string>();
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) (keys.add(k), walk(x));
    };
    walk(JSON.parse(JSON.stringify(data)));
    const read = [...allKotlin.matchAll(/opt(?:String|Boolean|Int|Long|JSONArray|JSONObject)\("(\w+)"/g)].map((m) => m[1]!);
    expect(read.length).toBeGreaterThan(20);
    expect(read.filter((k) => !keys.has(k))).toEqual([]);
  });

  it('masks amounts while "Hide amounts" is on, in every widget that shows them', () => {
    expect(kotlin.WidgetStore).toContain('data.optBoolean("hidden", false)');
    for (const cls of ['BalanceWidgetProvider', 'TotalWidgetProvider', 'TodayWidgetProvider', 'BucketsWidgetProvider', 'BillsWidgetProvider']) expect(kotlin[cls]).toContain('WidgetStore.masked(context, data)');
  });

  it('refreshes all of them on unlock, a refresh message, a toggle, and when a bank message arrives', () => {
    expect(kotlin.BaseWidgetProvider).toContain('Intent.ACTION_USER_PRESENT');
    expect(kotlin.BaseWidgetProvider).toContain('"WIDGET_TOGGLE"');
    expect(kotlin.WidgetStore).toContain('fun refreshAll');
    expect(fs.readFileSync(path.join(root, 'plugins/sms-receiver.js'), 'utf8')).toContain('WidgetStore.refreshAll');
  });
});

describe('the native module that refreshes the widgets at once', () => {
  const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');

  it('is declared, named and called consistently', () => {
    expect(JSON.parse(read('modules/birr-widget/expo-module.config.json')).android.modules).toEqual(['expo.modules.birrwidget.BirrWidgetModule']);
    const module = read('modules/birr-widget/android/src/main/java/expo/modules/birrwidget/BirrWidgetModule.kt');
    expect(module).toContain('Name("BirrWidget")');
    expect(module).toContain('AsyncFunction("update")');
    expect(read('modules/birr-widget/index.ts')).toContain("requireOptionalNativeModule<BirrWidgetNative>('BirrWidget')");
    expect(read('modules/birr-widget/android/build.gradle')).toContain('namespace "expo.modules.birrwidget"');
  });

  it('writes the file the widgets read and sends the message the first widget listens for', () => {
    const module = read('modules/birr-widget/android/src/main/java/expo/modules/birrwidget/BirrWidgetModule.kt');
    expect(module).toContain('File(context.filesDir, "widget.json")');
    expect(module).toContain('context.packageName + ".WIDGET_REFRESH"');
    expect(module).toContain('.setPackage(context.packageName)');
    expect(kotlin.WidgetStore).toContain('"widget.json"');
    expect(widgets.applyManifest({ manifest: { application: [{ $: {} }] } }, PKG).manifest.application[0].receiver[0]['intent-filter'].some((f: { action: { $: Record<string, string> }[] }) => f.action[0]!.$['android:name'] === `${PKG}.WIDGET_REFRESH`)).toBe(true);
  });

  it('falls back to writing the file itself in a build without the module', () => {
    const writer = read('src/infrastructure/widget/widget-writer.ts');
    expect(writer).toContain('updateWidgets(json)');
    expect(writer).toContain('writeAsStringAsync');
  });

  it('is part of the app\'s plugins', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const plugins: unknown[] = require('../app.config.js').expo.plugins;
    expect(plugins).toContain('./plugins/widgets');
  });
});
