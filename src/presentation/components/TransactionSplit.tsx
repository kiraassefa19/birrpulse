import { useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { bucketIcon } from '@/domain/budget';
import { addPart, canAddPart, draftRemaining, draftResult, DraftPart, giveRest, splitText, startDraft } from '@/application/split-editor';
import { bucketParts, MAX_PARTS, SplitPart } from '@/application/splits';
import { formatEtb } from '@/domain/money';
import { netAmount, Transaction } from '@/domain/transaction';
import { useConfig } from '../config-context';
import { haptic } from '../haptics';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { OptionRow } from '../ui/OptionRow';
import { TextField } from '../ui/TextField';
import { Amount } from './Amount';

interface Props {
  tx: Transaction;
  /** Saves the parts (adding up to the payment's net cost) or null to put it back in one bucket. Closes nothing itself. */
  onSave: (parts: SplitPart[] | null) => void;
}

/**
 * "Split between buckets" for one spending payment: a row that opens an editor with two parts to start. Each part has
 * a bucket and a birr amount; "Left to give" updates as you type and Save waits until the parts add up exactly.
 * A split payment shows its parts with Edit and "Put back in one bucket".
 */
export function TransactionSplit({ tx, onSave }: Props) {
  const { styles, colors, legible } = useThemedStyles(makeStyles);
  const { buckets, hideAmounts } = useConfig();
  const net = netAmount(tx);
  const ids = buckets.map((b) => b.id);
  const label = (id?: string) => buckets.find((b) => b.id === id)?.label ?? 'Other';
  const parts = bucketParts(tx).flatMap((p) => (p.bucket ? [{ bucket: p.bucket, amount: p.amount }] : []));
  const isSplit = !!tx.splits && tx.splits.length >= 2 && parts.length >= 2;
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<DraftPart[]>([]);
  useEffect(() => setEditing(false), [tx.id]);

  if (net <= 0 || buckets.length < 2) return null;

  const open = () => {
    haptic.select();
    const start = startDraft(net, ids, tx.bucket, isSplit ? parts : undefined);
    // With amounts hidden, the app does not fill them in for you; give the rest to a part to finish.
    setDrafts(hideAmounts && !isSplit ? start.map((d) => ({ ...d, text: '' })) : start);
    setEditing(true);
  };
  const change = (key: number, patch: Partial<DraftPart>) => setDrafts((all) => all.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const result = draftResult(drafts, net);
  const left = draftRemaining(drafts, net);
  const confirmPutBack = () => Alert.alert('Put back in one bucket?', 'The payment goes in its biggest part\'s bucket.', [
    { text: 'Keep split', style: 'cancel' },
    { text: 'Put back', onPress: () => { setEditing(false); onSave(null); } },
  ]);

  if (!editing) {
    if (!isSplit) {
      return (
        <OptionRow
          title="Split between buckets"
          subtitle="Groceries and clothes in one trip? Share it"
          selected={false}
          mark="none"
          leading={<Icon name="swap" size={20} color="muted" />}
          trailing={<Icon name="chevronRight" size={18} color="muted" />}
          onPress={open}
        />
      );
    }
    return (
      <Card tone="inset" padding="md">
        <View style={styles.stack}>
          <AppText variant="subtitle">Split between {parts.length} buckets</AppText>
          {parts.map((p) => {
            const b = buckets.find((x) => x.id === p.bucket);
            return (
              <View key={p.bucket} style={styles.partRow} accessible accessibilityLabel={`${label(p.bucket)}, ${hideAmounts ? 'amount hidden' : formatEtb(p.amount)}`}>
                <View style={[styles.dot, { backgroundColor: b?.color ?? colors.muted }]} />
                <AppText variant="label" numberOfLines={1} style={styles.grow} color={b ? legible(b.color) : 'muted'}>{label(p.bucket)}</AppText>
                <Amount value={p.amount} size={14} fit />
              </View>
            );
          })}
          <Button title="Edit split" icon="swap" variant="secondary" onPress={open} />
          <Button title="Put back in one bucket" icon="undo" variant="ghost" onPress={confirmPutBack} />
        </View>
      </Card>
    );
  }

  return (
    <Card tone="accent" padding="md">
      <View style={styles.stack}>
        <AppText variant="subtitle">Split between buckets</AppText>
        {drafts.map((d, i) => (
          <View key={d.key} style={styles.part}>
            <View style={styles.partHead}>
              <AppText variant="label" color="muted" style={styles.grow} numberOfLines={1}>Part {i + 1}</AppText>
              {drafts.length > 2 && <IconButton icon="trash" label={`Remove part ${i + 1}`} onPress={() => { haptic.tap(); setDrafts((all) => all.filter((x) => x.key !== d.key)); }} size={18} />}
            </View>
            <View style={styles.chips}>
              {buckets.map((b) => <Chip key={b.id} label={b.label} icon={bucketIcon(b)} selected={d.bucket === b.id} accessibilityPrefix={`Part ${i + 1} bucket`} onPress={() => change(d.key, { bucket: b.id })} />)}
            </View>
            <TextField label={`Part ${i + 1} amount`} value={d.text} onChangeText={(t) => change(d.key, { text: t.replace(/[^0-9.,]/g, '').slice(0, 12) })} keyboardType="decimal-pad" inputMode="decimal" placeholder="0.00" suffix="ETB" />
            {left !== 0 && <Chip label="Give the rest to this part" icon="check" accessibilityPrefix={`Part ${i + 1}`} onPress={() => { haptic.select(); setDrafts((all) => giveRest(all, d.key, net)); }} />}
          </View>
        ))}
        <View style={[styles.left, { backgroundColor: left === 0 ? colors.accentSoft : colors.warningSoft }]} accessibilityLiveRegion="polite" accessible accessibilityLabel={splitText(left, hideAmounts)}>
          <Icon name={left === 0 ? 'check' : 'alert'} size={16} color={left === 0 ? colors.accent : colors.warning} strokeWidth={2.4} />
          <AppText variant="label" numberOfLines={3} style={styles.grow} color={left === 0 ? 'accent' : 'warning'}>
            {hideAmounts ? `Left to give: ••••. ${left === 0 ? 'All given' : 'Not all given yet'}` : left < 0 ? `Over by ${formatEtb(-left)}` : `Left to give: ${formatEtb(left)}`}
          </AppText>
        </View>
        {canAddPart(drafts) ? <Chip label="Add a part" icon="plus" onPress={() => setDrafts((all) => addPart(all, ids, net))} /> : <AppText variant="caption" color="muted">Up to {MAX_PARTS} parts.</AppText>}
        <Button title="Save split" icon="check" disabled={!result} onPress={() => result && onSave(result)} />
        <Button title="Cancel" variant="ghost" onPress={() => setEditing(false)} />
      </View>
    </Card>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    part: { gap: spacing.sm },
    partHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    partRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    grow: { flex: 1, minWidth: 0 },
    dot: { width: 12, height: 12, borderRadius: 6, flexShrink: 0 },
    left: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radius.md, padding: spacing.md },
  });
