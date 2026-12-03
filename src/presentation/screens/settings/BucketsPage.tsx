import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { balanceTo100, BUCKET_PRESETS, planSegments, shrinkToFit } from '@/application/bucket-plan';
import { cloneDefaults } from '@/application/settings';
import { allocatedFor, BUCKET_ICONS, BUCKET_PALETTE, BUCKET_TEMPLATES, BucketConfig, bucketIcon, BucketIcon, bucketMode, BucketMode, BucketTemplate, cloneBuckets, fixedTotal, isFixedBucket, newBucketId, parseKeywords, SAVINGS_BUCKET_ID, templateOf, totalPercent, validateBuckets } from '@/domain/budget';
import { formatEtb, parseBirrInput as parseBirr } from '@/domain/money';
import { StackedBar } from '../../components/charts';
import { Palette, radius, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import { Segmented } from '../../ui/Segmented';
import { TextField } from '../../ui/TextField';
import { DELETE, ROW_GAP, SWATCH } from './bucket-row-layout';
import { Page, SwitchRow, Wrap } from './parts';
import { RulesByAmount } from './RulesByAmount';
import { PageProps, SettingsData } from './types';

type Props = PageProps & Pick<SettingsData, 'monthBudgetBase'>;

/** Text-friendly editing copy of a bucket: numbers and keywords are strings until saved. */
interface Draft {
  id: string;
  label: string;
  mode: BucketMode;
  pct: string;
  /** Birr, as typed ("9000" or "9,000.50"). */
  amount: string;
  color: string;
  keywords: string;
  icon: BucketIcon;
  rollover: boolean;
  /** Paid once a month, so its limit is kept out of the daily allowance. */
  fixed: boolean;
}

const toDraft = (b: BucketConfig): Draft => ({
  id: b.id,
  label: b.label,
  mode: bucketMode(b),
  pct: String(Math.round(b.share * 100)),
  amount: b.amount ? String(b.amount / 100) : '',
  color: b.color,
  keywords: b.keywords.join(', '),
  icon: bucketIcon(b),
  rollover: !!b.rollover && b.id !== SAVINGS_BUCKET_ID,
  fixed: isFixedBucket(b),
});

const toConfig = (d: Draft): BucketConfig => {
  const base = { id: d.id, label: d.label.trim(), color: d.color, keywords: parseKeywords(d.keywords), icon: d.icon, ...(d.rollover ? { rollover: true } : {}), ...(d.id !== SAVINGS_BUCKET_ID ? { fixed: d.fixed } : {}) };
  return d.mode === 'AMOUNT'
    ? { ...base, share: 0, mode: 'AMOUNT', amount: parseBirr(d.amount) ?? 0 }
    : { ...base, share: (parseInt(d.pct, 10) || 0) / 100 };
};

/** Everything a user can change about a bucket, in a fixed order, so unchanged buckets always compare equal. */
const fingerprint = (bs: readonly BucketConfig[]) =>
  JSON.stringify(bs.map((b) => [b.id, b.label.trim(), bucketMode(b), bucketMode(b) === 'AMOUNT' ? b.amount ?? 0 : Math.round(b.share * 100), b.color, b.keywords, bucketIcon(b), !!b.rollover, isFixedBucket(b)]));

export function BucketsPage({ settings, onChange, onBack, monthBudgetBase }: Props) {
  const { styles, colors, legible } = useThemedStyles(makeStyles);
  const [drafts, setDrafts] = useState<Draft[]>(() => settings.buckets.map(toDraft));
  // Only one bucket is open for editing at a time; the rest show a one-line summary.
  const [openId, setOpenId] = useState<string | null>(null);
  const configs = useMemo(() => drafts.map(toConfig), [drafts]);
  const badAmount = drafts.some((d) => d.mode === 'AMOUNT' && parseBirr(d.amount) === null);
  const error = useMemo(() => {
    if (badAmount) return 'Enter a valid amount, like 9000 or 9000.50.';
    try {
      validateBuckets(configs);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : 'Invalid buckets';
    }
  }, [configs, badAmount]);
  const dirty = fingerprint(configs) !== fingerprint(settings.buckets);
  const base = settings.budgetBase === 'SALARY' ? 'salary' : 'income';

  const percent = totalPercent(configs);
  const fixed = fixedTotal(configs);
  const allPercent = configs.every((c) => bucketMode(c) === 'PERCENT');
  const allocatedTotal = configs.reduce((sum, c) => sum + allocatedFor(c, monthBudgetBase), 0);
  const overBase = monthBudgetBase > 0 && allocatedTotal > monthBudgetBase;

  const patch = (id: string, change: Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.id === id ? { ...d, ...change } : d)));
  const cycleColor = (d: Draft) => patch(d.id, { color: BUCKET_PALETTE[(BUCKET_PALETTE.indexOf(d.color as never) + 1) % BUCKET_PALETTE.length]! });
  const add = () => {
    const id = newBucketId('New bucket', configs);
    setDrafts((ds) => [...ds, { id, label: 'New bucket', mode: 'PERCENT', pct: '0', amount: '', color: BUCKET_PALETTE[ds.length % BUCKET_PALETTE.length]!, keywords: '', icon: 'tag', rollover: false, fixed: false }]);
    setOpenId(id);
  };
  const remove = (d: Draft) =>
    Alert.alert(`Delete ${d.label.trim() || 'this bucket'}?`, 'Payments already in it become unsorted so you can put them in another bucket.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { setDrafts((ds) => ds.filter((x) => x.id !== d.id)); setOpenId(null); } },
    ]);
  const apply = (fix: Record<string, string>) => setDrafts((ds) => ds.map((d) => (fix[d.id] !== undefined ? { ...d, pct: fix[d.id]! } : d)));
  // Over 100%: take the extra from the other buckets in proportion, never from Savings or the bucket being edited.
  const takeFromOthers = () => setDrafts((ds) => { const fix = shrinkToFit(ds, new Set([SAVINGS_BUCKET_ID, ...(openId ? [openId] : [])])); return ds.map((d) => (fix[d.id] !== undefined ? { ...d, pct: fix[d.id]! } : d)); });
  const restTo = drafts.filter((d) => d.mode === 'PERCENT').slice(-1)[0];
  const applyPreset = (shares: readonly number[]) => setDrafts((ds) => ds.map((d, i) => ({ ...d, mode: 'PERCENT' as const, pct: String(shares[i]) })));
  const canPreset = drafts.length === 3 && allPercent;
  const plan = useMemo(() => planSegments(configs, monthBudgetBase), [configs, monthBudgetBase]);
  const reset = () =>
    Alert.alert('Reset buckets?', 'Names, limits and keywords go back to the everyday categories (Housing, Groceries, Eating out, Transport, …).', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: () => { const d = cloneDefaults().buckets; setDrafts(d.map(toDraft)); onChange({ ...settings, buckets: d }); } },
    ]);
  const isTemplate = (t: BucketTemplate) => templateOf(drafts)?.id === t.id;
  const pickTemplate = (t: BucketTemplate) =>
    Alert.alert(`Use ${t.label}?`, `${t.hint}. Your current buckets are replaced once you save; payments you sorted into a bucket that no longer exists become unsorted.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Use it', onPress: () => { setDrafts(cloneBuckets(t.buckets).map(toDraft)); setOpenId(null); } },
    ]);

  const ok = !error && !overBase;
  const diff = Math.abs(100 - percent);
  const headline = allPercent ? `Total ${percent}%` : `${percent}% + ${formatEtb(fixed)}`;
  const detail = error
    ? error
    : allPercent
      ? percent === 100 ? 'Ready to save' : percent > 100 ? `${diff}% too much. Lower a bucket to save` : `${diff}% is left unplanned, which is fine`
      : overBase
        ? `Limits add up to ${formatEtb(allocatedTotal)}, more than this month's ${base} of ${formatEtb(monthBudgetBase)}`
        : monthBudgetBase > 0 ? `${formatEtb(allocatedTotal)} of ${formatEtb(monthBudgetBase)} planned` : 'Percentages and fixed amounts';

  return (
    <Page
      title="Budget buckets"
      subtitle={monthBudgetBase > 0 ? `This month's base: ${formatEtb(monthBudgetBase)}` : `Limits appear once ${base} arrives`}
      onBack={onBack}
      info={{
        title: 'Percentage or money?',
        text: [
          `Set each bucket's monthly limit either as a percentage of your ${base}, or as a fixed amount of money. With 30,000 ETB and Groceries at 15%, you can spend up to 4,500 ETB on Groceries before its bar turns red. A fixed 9,000 ETB for Rent stays 9,000 whatever you earn.`,
          'Percentages can add up to less than 100%: whatever is left is simply unplanned, so you can change one bucket without touching the others. They cannot add up to more than 100%. Savings works the other way: it fills as you move money into savings.',
          'Your analytics always show percentages, so a fixed amount is also shown as its share of your income.',
        ],
      }}
    >
      <Card tone={ok ? 'accent' : 'warning'} padding="md">
        <View style={styles.plan}>
          <View style={styles.total}>
            <Icon name={ok ? 'check' : 'alert'} size={22} color={ok ? colors.accent : colors.warning} strokeWidth={2.4} />
            <View style={styles.totalText}>
              <AppText variant="subtitle" numberOfLines={2}>{headline}</AppText>
              <AppText variant="caption" color="muted">{detail}</AppText>
            </View>
          </View>
          {plan.segments.length > 0 && (
            <>
              <StackedBar segments={[...plan.segments.map((s) => ({ color: s.color, value: s.value })), { color: colors.border, value: plan.unplanned }]} />
              <View style={styles.legend}>
                {plan.segments.map((s) => (
                  <View key={s.id} style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: s.color }]} />
                    <AppText variant="caption" color="muted" numberOfLines={1} style={styles.legendText}>{s.label || 'Unnamed'} {s.percent}%</AppText>
                  </View>
                ))}
                {plan.unplanned > 0 && (
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: colors.border }]} />
                    <AppText variant="caption" color="muted" numberOfLines={1} style={styles.legendText}>Unplanned</AppText>
                  </View>
                )}
              </View>
            </>
          )}
          {percent > 100 && <Button title={`Take ${diff}% from the other buckets`} icon="check" variant="secondary" onPress={takeFromOthers} />}
          {allPercent && percent < 100 && restTo && <Button title={`Give the ${diff}% to ${restTo.label.trim() || 'the last bucket'}`} icon="check" variant="ghost" onPress={() => apply(balanceTo100(drafts))} />}
        </View>
      </Card>

      <View style={styles.presets}>
        <AppText variant="label" color="muted">Start from a template</AppText>
        <Wrap>
          {BUCKET_TEMPLATES.map((t) => (
            <Chip key={t.id} label={t.label} selected={isTemplate(t)} accessibilityPrefix="Template" onPress={() => !isTemplate(t) && pickTemplate(t)} />
          ))}
        </Wrap>
      </View>

      {canPreset && (
        <View style={styles.presets}>
          <AppText variant="label" color="muted">Quick split</AppText>
          <Wrap>
            {BUCKET_PRESETS.map((p) => (
              <Chip key={p.label} label={p.label} selected={drafts.every((d, i) => d.pct === String(p.shares[i]))} accessibilityPrefix="Split" onPress={() => applyPreset(p.shares)} />
            ))}
          </Wrap>
        </View>
      )}

      {drafts.map((d) => {
        const share = parseInt(d.pct, 10) || 0;
        const money = parseBirr(d.amount);
        const asPct = monthBudgetBase > 0 && money !== null ? ((money / monthBudgetBase) * 100).toFixed(money / monthBudgetBase >= 0.1 ? 0 : 1) : null;
        const invalid = !d.label.trim() || (d.mode === 'AMOUNT' && money === null);
        if (openId !== d.id) {
          const limit = d.mode === 'AMOUNT' ? (money === null ? 'Check the amount' : `${formatEtb(money)} a month`) : `${share}%${monthBudgetBase > 0 ? ` · ${formatEtb(Math.round((monthBudgetBase * share) / 100))}` : ''}`;
          const summary = [limit, d.fixed && d.id !== SAVINGS_BUCKET_ID ? 'monthly' : '', d.rollover ? 'carries over' : ''].filter(Boolean).join(' · ');
          return (
            <Card key={d.id} padding="md" onPress={() => setOpenId(d.id)} accessibilityLabel={`${d.label.trim() || 'Unnamed bucket'}, ${summary}`} accessibilityHint="Opens this bucket to edit">
              <View style={styles.summary}>
                <View style={[styles.dot, { backgroundColor: `${d.color}26` }]}>
                  <Icon name={d.icon} size={16} color={legible(d.color)} strokeWidth={2.2} />
                </View>
                <View style={styles.totalText}>
                  <AppText variant="subtitle" numberOfLines={1}>{d.label.trim() || 'Unnamed bucket'}</AppText>
                  <AppText variant="caption" color={invalid ? 'warning' : 'muted'} numberOfLines={1}>{invalid && !d.label.trim() ? 'Needs a name' : summary}</AppText>
                </View>
                {invalid && <Icon name="alert" size={18} color={colors.warning} />}
                <Icon name="chevronDown" size={18} color={colors.muted} />
              </View>
            </Card>
          );
        }
        return (
          <Card key={d.id} padding="md">
            <View style={styles.bucket}>
              {/* Row 1: colour, the full-width name, delete. The name gets every spare pixel so it is always readable. */}
              <View style={styles.top}>
                <Pressable onPress={() => cycleColor(d)} accessibilityRole="button" accessibilityLabel={`Change colour of ${d.label || 'bucket'}`} hitSlop={6} style={styles.swatchHit}>
                  <View style={[styles.swatch, { backgroundColor: d.color }]} />
                </Pressable>
                <View style={styles.name}>
                  <TextField label="Bucket name" hideLabel value={d.label} onChangeText={(label) => patch(d.id, { label })} placeholder="Bucket name" autoCapitalize="words" />
                </View>
                {drafts.length > 1 && <IconButton icon="trash" label={`Delete ${d.label || 'bucket'}`} size={20} onPress={() => remove(d)} />}
              </View>

              {/* Row 2: how the limit is set. */}
              <Segmented label={`${d.label || 'Bucket'} limit type`} value={d.mode} onChange={(mode) => patch(d.id, { mode })} options={[{ key: 'PERCENT', label: 'Percentage' }, { key: 'AMOUNT', label: 'Money' }]} />

              {/* Row 3: the limit, and what it works out to. */}
              {d.mode === 'PERCENT' ? (
                <View style={styles.shareRow}>
                  <View style={styles.share}>
                    <TextField label="Share" value={d.pct} onChangeText={(t) => patch(d.id, { pct: t.replace(/[^0-9]/g, '').slice(0, 3) })} keyboardType="number-pad" placeholder="0" suffix="%" />
                  </View>
                  <AppText variant="caption" color="muted" numberOfLines={3} style={styles.worth}>
                    {monthBudgetBase > 0 ? `${share}% = ${formatEtb(Math.round((monthBudgetBase * share) / 100))} this month` : 'Limit shows once income arrives'}
                  </AppText>
                </View>
              ) : (
                <View style={styles.shareRow}>
                  <View style={styles.money}>
                    <TextField label="Monthly limit" value={d.amount} onChangeText={(t) => patch(d.id, { amount: t.replace(/[^0-9.,]/g, '').slice(0, 12) })} keyboardType="decimal-pad" placeholder="0.00" suffix="ETB" error={money === null ? 'Enter an amount like 9000 or 9000.50' : undefined} />
                  </View>
                  <AppText variant="caption" color="muted" numberOfLines={3} style={styles.worth}>
                    {asPct !== null ? `≈ ${asPct}% of this month's ${base}` : 'Fixed every month'}
                  </AppText>
                </View>
              )}

              <TextField
                label="Keywords"
                value={d.keywords}
                onChangeText={(keywords) => patch(d.id, { keywords })}
                placeholder="supermarket, shemachoch, …"
                autoCapitalize="none"
                info={{ title: 'Keywords', text: 'When a word in a payee\'s name starts with one of these, its payments are suggested into this bucket ("shoe" also finds "Shoes"). If two buckets match, the longer keyword wins. Separate several with commas. A choice you make by hand always wins.' }}
              />

              <View style={styles.icons} accessibilityRole="radiogroup" accessibilityLabel={`${d.label || 'Bucket'} icon`}>
                {BUCKET_ICONS.map((name) => {
                  const on = d.icon === name;
                  return (
                    <Pressable key={name} onPress={() => patch(d.id, { icon: name })} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`Icon ${name}`} hitSlop={4} style={[styles.iconChoice, on && { backgroundColor: `${d.color}26`, borderColor: d.color }]}>
                      <Icon name={name} size={18} color={on ? legible(d.color) : colors.muted} />
                    </Pressable>
                  );
                })}
              </View>

              {d.id !== SAVINGS_BUCKET_ID && (
                <SwitchRow
                  title="Monthly fixed cost"
                  subtitle="Kept out of your daily allowance"
                  icon="calendar"
                  value={d.fixed}
                  onValueChange={(fixed) => patch(d.id, { fixed })}
                  info={{ title: 'Monthly fixed cost', text: 'For things paid once a month, like rent, utilities or school fees. The whole limit is set aside from the first day, so it is never shown as money you can spend each day, and paying it does not change what is safe to spend today. Turn it off for buckets you spend from bit by bit, like groceries.' }}
                />
              )}

              {d.id !== SAVINGS_BUCKET_ID && (
                <SwitchRow
                  title="Carry over what's left"
                  subtitle="Unspent money adds to next period's limit"
                  icon="repeat"
                  value={d.rollover}
                  onValueChange={(rollover) => patch(d.id, { rollover })}
                  info={{ title: 'Carry over', text: 'Good for costs that come now and then, like Health or Education: money you did not spend last period is added to this period\'s limit, so it is there when the bill comes. Only last period is carried, and overspending is never carried.' }}
                />
              )}

              <Button title="Done" icon="check" variant="ghost" onPress={() => setOpenId(null)} disabled={invalid} />
            </View>
          </Card>
        );
      })}

      <Button title="Add bucket" icon="plus" variant="ghost" onPress={add} />
      {error && <AppText variant="caption" color="expense" accessibilityLiveRegion="polite">{error}. Fix it to save.</AppText>}
      <Button title={dirty ? 'Save changes' : 'All changes saved'} icon={dirty ? undefined : 'check'} onPress={() => { onChange({ ...settings, buckets: configs }); setOpenId(null); }} disabled={!!error || !dirty} />
      <Button title="Reset to defaults" variant="secondary" onPress={reset} />

      {/* Saved straight to the settings, not through the draft above, so it never makes the buckets look unsaved. */}
      <RulesByAmount rules={settings.amountRules} buckets={settings.buckets} onChange={(amountRules) => onChange({ ...settings, amountRules })} />
    </Page>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    plan: { gap: spacing.md },
    legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
    legendDot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
    legendText: { flexShrink: 1 },
    presets: { gap: spacing.sm },
    summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 36 },
    dot: { width: 28, height: 28, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    icons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    iconChoice: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'transparent' },
    total: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    totalText: { flex: 1, minWidth: 0, gap: 1 },
    bucket: { gap: spacing.md },
    top: { flexDirection: 'row', alignItems: 'center', gap: ROW_GAP },
    swatchHit: { width: SWATCH, height: SWATCH, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    swatch: { width: 28, height: 28, borderRadius: radius.pill },
    name: { flex: 1, minWidth: 0 },
    shareRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md },
    share: { width: 128, flexShrink: 0 },
    money: { width: 160, flexShrink: 1 },
    worth: { flex: 1, minWidth: 0, paddingBottom: spacing.md + 2 },
  });
