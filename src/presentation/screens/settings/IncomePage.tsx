import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { incomeByCategory } from '@/application/income';
import { cloneDefaults } from '@/application/settings';
import { parseKeywords } from '@/domain/budget';
import { INCOME_PALETTE, incomeColor, IncomeCategoryConfig, newIncomeCategoryId, nextIncomeColor, SALARY_INCOME_ID, validateIncomeCategories } from '@/domain/income';
import { formatEtb } from '@/domain/money';
import { Palette, radius, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import { TextField } from '../../ui/TextField';
import { ROW_GAP, SWATCH } from './bucket-row-layout';
import { Page } from './parts';
import { PageProps, SettingsData } from './types';

type Props = PageProps & Pick<SettingsData, 'transactions'>;

/** Editing copy of a type: keywords stay a comma-separated string until saved. */
interface Draft {
  id: string;
  label: string;
  color: string;
  keywords: string;
}

const toDraft = (c: IncomeCategoryConfig): Draft => ({ id: c.id, label: c.label, color: c.color, keywords: c.keywords.join(', ') });
const toConfig = (d: Draft): IncomeCategoryConfig => ({ id: d.id, label: d.label.trim(), color: d.color, keywords: parseKeywords(d.keywords) });

/** The kinds of money coming in: rename, recolour, add or remove them, and set the words that suggest each one. */
export function IncomePage({ settings, onChange, onBack, transactions }: Props) {
  const { styles, colors, scheme } = useThemedStyles(makeStyles);
  const tint = (c: string) => incomeColor(c, scheme === 'dark');
  const [drafts, setDrafts] = useState<Draft[]>(() => settings.incomeCategories.map(toDraft));
  const [openId, setOpenId] = useState<string | null>(null);
  const configs = useMemo(() => drafts.map(toConfig), [drafts]);
  const error = useMemo(() => {
    try {
      validateIncomeCategories(configs);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : 'Invalid income types';
    }
  }, [configs]);
  const dirty = JSON.stringify(configs) !== JSON.stringify(settings.incomeCategories);

  // This month's money per type, so each row shows what it holds.
  const thisMonth = useMemo(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return new Map(incomeByCategory(transactions.filter((t) => t.occurredAt >= start)).map((e) => [e.category, e]));
  }, [transactions]);

  const patch = (id: string, change: Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.id === id ? { ...d, ...change } : d)));
  const cycleColor = (d: Draft) => patch(d.id, { color: nextIncomeColor(d.color) });
  const add = () => {
    const id = newIncomeCategoryId(configs);
    setDrafts((ds) => [...ds, { id, label: 'New type', color: INCOME_PALETTE[ds.length % INCOME_PALETTE.length]!.light, keywords: '' }]);
    setOpenId(id);
  };
  const remove = (d: Draft) =>
    Alert.alert(`Delete ${d.label.trim() || 'this type'}?`, 'Money already marked with it goes back to being sorted automatically.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { setDrafts((ds) => ds.filter((x) => x.id !== d.id)); setOpenId(null); } },
    ]);
  const reset = () =>
    Alert.alert('Reset income types?', 'Names, colours and keywords go back to the defaults: Salary, Gift, Side income, Family support, Refund and Other.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: () => { const d = cloneDefaults().incomeCategories; setDrafts(d.map(toDraft)); onChange({ ...settings, incomeCategories: d }); } },
    ]);
  const unsorted = thisMonth.get(undefined);

  return (
    <Page
      title="Income types"
      subtitle="Salary, gifts, side income and more"
      onBack={onBack}
      info={{
        title: 'Income types',
        text: [
          'Sort the money you receive by where it comes from. Open any money received and pick its type; with "Apply to all" on, everything from that payer follows.',
          'Salary is special: money typed Salary is your salary, so pay cycles and a salary-based budget use it. It can be renamed but not removed.',
          'Keywords suggest a type automatically when the payer\'s name contains one, like "Western Union" for Family support. Your own choice always wins.',
        ],
      }}
    >
      {unsorted && (
        <Card tone="inset" padding="md">
          <AppText variant="caption" color="muted">{formatEtb(unsorted.total)} received this month has no type yet ({unsorted.count} payment{unsorted.count === 1 ? '' : 's'}). Open one in Activity to sort it.</AppText>
        </Card>
      )}

      {drafts.map((d) => {
        const month = thisMonth.get(d.id);
        const summary = month ? `${formatEtb(month.total)} this month · ${month.count} payment${month.count === 1 ? '' : 's'}` : 'Nothing this month';
        const salary = d.id === SALARY_INCOME_ID;
        if (openId !== d.id) {
          return (
            <Card key={d.id} padding="md" onPress={() => setOpenId(d.id)} accessibilityLabel={`${d.label.trim() || 'Unnamed type'}, ${summary}`} accessibilityHint="Opens this income type to edit">
              <View style={styles.summary}>
                <View style={[styles.dot, { backgroundColor: tint(d.color) }]} />
                <View style={styles.text}>
                  <AppText variant="subtitle" numberOfLines={1}>{d.label.trim() || 'Unnamed type'}</AppText>
                  <AppText variant="caption" color={d.label.trim() ? 'muted' : 'warning'} numberOfLines={1}>{d.label.trim() ? summary : 'Needs a name'}</AppText>
                </View>
                {salary && <Icon name="briefcase" size={18} color={colors.muted} />}
                <Icon name="chevronDown" size={18} color={colors.muted} />
              </View>
            </Card>
          );
        }
        return (
          <Card key={d.id} padding="md">
            <View style={styles.edit}>
              <View style={styles.top}>
                <Pressable onPress={() => cycleColor(d)} accessibilityRole="button" accessibilityLabel={`Change colour of ${d.label || 'income type'}`} hitSlop={6} style={styles.swatchHit}>
                  <View style={[styles.swatch, { backgroundColor: tint(d.color) }]} />
                </Pressable>
                <View style={styles.name}>
                  <TextField label="Type name" hideLabel value={d.label} onChangeText={(label) => patch(d.id, { label: label.slice(0, 40) })} placeholder="Type name" autoCapitalize="words" />
                </View>
                {!salary && <IconButton icon="trash" label={`Delete ${d.label || 'income type'}`} size={20} onPress={() => remove(d)} />}
              </View>
              {salary ? (
                <AppText variant="caption" color="muted">Found from your salary payers and salary account, so it needs no keywords.</AppText>
              ) : (
                <TextField
                  label="Keywords"
                  value={d.keywords}
                  onChangeText={(keywords) => patch(d.id, { keywords })}
                  placeholder="gift, birthday, …"
                  autoCapitalize="none"
                  info={{ title: 'Keywords', text: 'When a payer\'s name contains one of these words, their money is suggested as this type. Separate several with commas. A choice you make by hand always wins.' }}
                />
              )}
              <Button title="Done" icon="check" variant="ghost" onPress={() => setOpenId(null)} disabled={!d.label.trim()} />
            </View>
          </Card>
        );
      })}

      {error && <AppText variant="caption" color="warning">{error}</AppText>}
      <Button title="Add income type" icon="plus" variant="ghost" onPress={add} />
      <Button title={dirty ? 'Save changes' : 'All changes saved'} icon={dirty ? undefined : 'check'} onPress={() => { onChange({ ...settings, incomeCategories: configs }); setOpenId(null); }} disabled={!!error || !dirty} />
      <Button title="Reset to defaults" variant="secondary" onPress={reset} />
    </Page>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 36 },
    dot: { width: 14, height: 14, borderRadius: 7, flexShrink: 0 },
    text: { flex: 1, minWidth: 0, gap: 1 },
    edit: { gap: spacing.md },
    top: { flexDirection: 'row', alignItems: 'center', gap: ROW_GAP },
    swatchHit: { width: SWATCH, height: SWATCH, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    swatch: { width: 28, height: 28, borderRadius: radius.pill },
    name: { flex: 1, minWidth: 0 },
  });
