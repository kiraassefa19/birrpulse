import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { canAddRule, EMPTY_RULE_FIELDS, fieldsOf, newRuleId, parseRuleFields, RuleFields, ruleMoney, saveRule, sortRules } from '@/application/amount-rule-form';
import { AmountRule, describeRule, MAX_AMOUNT_RULES } from '@/application/amount-rules';
import { BucketConfig, bucketIcon } from '@/domain/budget';
import { Palette, radius, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { InfoButton } from '../../ui/InfoButton';
import { Sheet } from '../../ui/Sheet';
import { TextField } from '../../ui/TextField';
import { Wrap } from './parts';

interface Props {
  rules: readonly AmountRule[];
  /** The saved buckets (not the page's unsaved edits), since a rule points at a bucket that really exists. */
  buckets: readonly BucketConfig[];
  /** Saves the rules straight away. */
  onChange: (rules: AmountRule[]) => void;
}

/** "Rules by amount": file a payment nothing else could place by how big it is. Saved at once, apart from the bucket edits. */
export function RulesByAmount({ rules, buckets, onChange }: Props) {
  const { styles, colors, legible } = useThemedStyles(makeStyles);
  // null: closed. A rule id: editing it. '': adding a new one.
  const [editing, setEditing] = useState<string | null>(null);
  const [fields, setFields] = useState<RuleFields>(EMPTY_RULE_FIELDS);
  const [tried, setTried] = useState(false);

  const open = (rule?: AmountRule) => {
    setFields(rule ? fieldsOf(rule) : EMPTY_RULE_FIELDS);
    setTried(false);
    setEditing(rule?.id ?? '');
  };
  const close = () => setEditing(null);
  const parsed = parseRuleFields(fields, editing || newRuleId(rules));
  const submit = () => {
    setTried(true);
    if (!parsed.ok) return;
    onChange(saveRule(rules, parsed.rule));
    close();
  };
  const remove = (rule: AmountRule) =>
    Alert.alert('Delete this rule?', 'Payments it would have sorted go back to unsorted unless something else places them.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { onChange(rules.filter((r) => r.id !== rule.id)); close(); } },
    ]);
  const money = (t: string) => t.replace(/[^0-9.,]/g, '').slice(0, 12);

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <AppText variant="subtitle" accessibilityRole="header" style={styles.headText}>Rules by amount</AppText>
        <InfoButton title="Rules by amount" text={['A rule files a payment by its size, like "5,000 ETB or more goes to Family & giving". It helps with transfers to people, where no keyword can tell what the money was for.', 'A rule only decides when nothing else does. A bucket you chose by hand, your keywords and known shops all come first. If two rules fit, the one with the bigger minimum wins.']} />
      </View>

      {sortRules(rules).map((rule) => {
        const bucket = buckets.find((b) => b.id === rule.bucket);
        const summary = `${describeRule(rule, ruleMoney)} → ${bucket?.label ?? 'a bucket that was removed'}`;
        return (
          <Card key={rule.id} padding="md" onPress={() => open(rule)} accessibilityLabel={summary} accessibilityHint="Opens this rule to edit">
            <View style={styles.row}>
              <View style={[styles.dot, { backgroundColor: bucket ? `${bucket.color}26` : colors.surfaceAlt }]}>
                <Icon name={bucket ? bucketIcon(bucket) : 'alert'} size={16} color={bucket ? legible(bucket.color) : colors.warning} strokeWidth={2.2} />
              </View>
              <View style={styles.text}>
                <AppText variant="subtitle" numberOfLines={2}>{describeRule(rule, ruleMoney)}</AppText>
                <AppText variant="caption" color={bucket ? 'muted' : 'warning'} numberOfLines={2}>{bucket ? `→ ${bucket.label}` : 'Bucket removed. Edit to choose another'}</AppText>
              </View>
              <Icon name="chevronRight" size={18} color={colors.muted} />
            </View>
          </Card>
        );
      })}

      {rules.length === 0 && <AppText variant="caption" color="muted">No rules yet.</AppText>}
      <Button title="Add rule" icon="plus" variant="ghost" onPress={() => open()} disabled={!canAddRule(rules)} />
      {!canAddRule(rules) && <AppText variant="caption" color="muted">You can have up to {MAX_AMOUNT_RULES} rules.</AppText>}

      <Sheet
        visible={editing !== null}
        onClose={close}
        title={editing ? 'Edit rule' : 'New rule'}
        footer={
          <>
            <Button title="Save rule" icon="check" onPress={submit} />
            {!!editing && <Button title="Delete rule" icon="trash" variant="ghost" onPress={() => remove(rules.find((r) => r.id === editing)!)} />}
          </>
        }
      >
        <TextField label="From" value={fields.from} onChangeText={(t) => setFields({ ...fields, from: money(t) })} keyboardType="decimal-pad" inputMode="decimal" placeholder="5000" suffix="ETB" error={tried && !parsed.ok && /smallest amount like/.test(parsed.error) ? parsed.error : undefined} />
        <TextField label="To (optional)" value={fields.to} onChangeText={(t) => setFields({ ...fields, to: money(t) })} keyboardType="decimal-pad" inputMode="decimal" placeholder="No limit" suffix="ETB" error={tried && !parsed.ok && /largest amount/.test(parsed.error) ? parsed.error : undefined} />
        <View style={styles.pick}>
          <AppText variant="label" color="muted">Goes to</AppText>
          <Wrap>
            {buckets.map((b) => (
              <Chip key={b.id} label={b.label} icon={bucketIcon(b)} selected={fields.bucket === b.id} accessibilityPrefix="Bucket" onPress={() => setFields({ ...fields, bucket: b.id })} />
            ))}
          </Wrap>
        </View>
        {tried && !parsed.ok && !/smallest amount like|largest amount like/.test(parsed.error) && <AppText variant="caption" color="expense" accessibilityLiveRegion="polite">{parsed.error}</AppText>}
      </Sheet>
    </View>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    wrap: { gap: spacing.md },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    headText: { flex: 1, minWidth: 0 },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 36 },
    dot: { width: 28, height: 28, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    text: { flex: 1, minWidth: 0, gap: 1 },
    pick: { gap: spacing.sm },
  });
