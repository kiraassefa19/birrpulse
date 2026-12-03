import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { checkSample, guessSample, previewSample, sameTemplate, TaughtSample } from '@/application/learning/taught';
import { moneySlots } from '@/application/learning/slots';
import { formatEtb } from '@/domain/money';
import { ProviderConfig } from '@/domain/providers';
import { RawSms } from '@/domain/transaction';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Icon } from '../ui/Icon';
import { OptionRow } from '../ui/OptionRow';
import { Segmented } from '../ui/Segmented';
import { Sheet } from '../ui/Sheet';
import { TextField } from '../ui/TextField';

import { fmtDate } from '@/application/dates';
type Role = 'AMOUNT' | 'BALANCE' | 'FEE' | 'SKIP';

interface Props {
  visible: boolean;
  provider: ProviderConfig;
  /** Payment-looking messages from this bank that the app could not read, newest first. */
  unread: readonly RawSms[];
  /** What this bank has already been taught. */
  taught: readonly TaughtSample[];
  onSave: (sample: TaughtSample) => void;
  onClose: () => void;
}

const short = (body: string) => body.replace(/\s+/g, ' ').trim().slice(0, 90);
const when = (d: Date) => fmtDate(d, { day: 'numeric', month: 'short' });

/**
 * Teach the app one message of a bank: pick one it could not read (or paste one), say what each number is, who it was
 * to or from and whether money came in or went out, check the reading shown, and save. The app then reads every message
 * with that layout, in the past and in future.
 */
export function TeachSheet({ visible, provider, unread, taught, onSave, onClose }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const [body, setBody] = useState<string | null>(null);
  const [pasted, setPasted] = useState('');
  const [roles, setRoles] = useState<Role[]>([]);
  const [direction, setDirection] = useState<'CREDIT' | 'DEBIT' | undefined>();
  const [name, setName] = useState('');

  useEffect(() => {
    if (!visible) {
      setBody(null);
      setPasted('');
    }
  }, [visible]);

  const slots = useMemo(() => (body ? moneySlots(body) : []), [body]);

  const start = (text: string) => {
    const g = guessSample(text);
    const found = moneySlots(text);
    setRoles(found.map((_, i): Role => (i === g.amountSlot ? 'AMOUNT' : i === g.balanceSlot ? 'BALANCE' : g.feeSlots.includes(i) ? 'FEE' : 'SKIP')));
    setDirection(g.direction);
    setName(g.name ?? '');
    setBody(text);
  };

  const draft = useMemo((): TaughtSample | null => {
    if (!body || !direction) return null;
    const amountSlot = roles.indexOf('AMOUNT');
    if (amountSlot < 0) return null;
    const balance = roles.indexOf('BALANCE');
    return {
      id: `taught-${Date.now().toString(36)}`,
      provider: provider.id,
      body,
      direction,
      amountSlot,
      balanceSlot: balance >= 0 ? balance : undefined,
      feeSlots: roles.flatMap((r, i) => (r === 'FEE' ? [i] : [])),
      name: name.trim() || undefined,
      taughtAt: Date.now(),
    };
  }, [body, direction, roles, name, provider.id]);

  const problem = !body ? null : !direction ? 'Say whether money came in or went out.' : roles.indexOf('AMOUNT') < 0 ? 'Mark which number is the amount.' : roles.filter((r) => r === 'BALANCE').length > 1 ? 'Only one number can be the balance.' : draft ? checkSample(draft) : null;
  const preview = draft && !problem ? previewSample(draft, taught) : null;
  const known = draft && !problem ? taught.some((t) => sameTemplate(t, draft)) : false;

  const setRole = (i: number, role: Role) =>
    setRoles((cur) => cur.map((r, k) => (k === i ? role : role === 'AMOUNT' && r === 'AMOUNT' ? 'SKIP' : role === 'BALANCE' && r === 'BALANCE' ? 'SKIP' : r)));

  const save = () => {
    if (!draft || problem || !preview) return;
    onSave(draft);
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={body ? 'What does this message say?' : `Teach ${provider.label}`}
      footer={
        body ? (
          <View style={styles.footer}>
            <Button title="Teach it this message" icon="check" onPress={save} disabled={!preview || known} />
            <Button title="Choose another message" variant="ghost" onPress={() => setBody(null)} />
          </View>
        ) : undefined
      }
    >
      {!body && (
        <View style={styles.stack}>
          <AppText variant="body" color="muted">Show BirrPulse a message from {provider.label} it could not read, and tell it what the numbers mean. It then reads every message that looks like it, old and new.</AppText>
          {unread.length > 0 ? (
            <>
              <AppText variant="overline" color="muted">Messages it could not read</AppText>
              <View style={styles.stack}>
                {unread.slice(0, 8).map((m) => (
                  <OptionRow key={m.id} title={short(m.body)} subtitle={when(m.receivedAt)} mark="none" onPress={() => start(m.body)} trailing={<Icon name="chevronRight" size={18} color={colors.muted} />} />
                ))}
              </View>
            </>
          ) : (
            <AppText variant="caption" color="muted">Every payment message from {provider.label} was read. You can still teach it a message by pasting one below.</AppText>
          )}
          <AppText variant="overline" color="muted">Or paste a message</AppText>
          <TextField label="Message" hideLabel value={pasted} onChangeText={setPasted} placeholder="Paste the whole text message here" multiline autoCapitalize="none" />
          <Button title="Use this message" variant="secondary" disabled={moneySlots(pasted).length === 0} onPress={() => start(pasted.trim())} />
          {pasted.trim() !== '' && moneySlots(pasted).length === 0 && <AppText variant="caption" color="muted">No amount of money was found in that text.</AppText>}
        </View>
      )}

      {body && (
        <View style={styles.stack}>
          <Card tone="inset" padding="md"><AppText variant="caption" selectable>{body}</AppText></Card>

          <Segmented label="Direction" value={direction ?? 'NONE'} onChange={(d) => setDirection(d === 'NONE' ? undefined : (d as 'CREDIT' | 'DEBIT'))} options={[{ key: 'DEBIT', label: 'Money out' }, { key: 'CREDIT', label: 'Money in' }]} />

          <AppText variant="overline" color="muted">What each number is</AppText>
          {slots.map((s, i) => (
            <View key={s.index} style={styles.slot}>
              <View style={styles.slotText}>
                <AppText variant="subtitle" numberOfLines={1}>{formatEtb(s.value)}</AppText>
                <AppText variant="caption" color="muted" numberOfLines={1}>…{body.slice(Math.max(0, s.start - 22), s.start).trim()}</AppText>
              </View>
              <View style={styles.slotChoice}>
                <Segmented label={`Number ${i + 1}`} value={roles[i] ?? 'SKIP'} onChange={(r) => setRole(i, r)} options={[{ key: 'AMOUNT', label: 'Amount' }, { key: 'BALANCE', label: 'Balance' }, { key: 'FEE', label: 'Charge' }, { key: 'SKIP', label: 'Skip' }]} />
              </View>
            </View>
          ))}

          <TextField label="Who it is to or from (optional)" value={name} onChangeText={setName} placeholder="Copy the name exactly as written" autoCapitalize="characters" info={{ title: 'The name', text: 'Type the person or shop as it is written in the message. Leave it empty if the message names nobody. With the name marked, the same layout is recognised for any other person or shop.' }} />

          <Card tone={problem ? 'warning' : known ? 'inset' : 'accent'} padding="md">
            <View style={styles.row}>
              <Icon name={problem ? 'alert' : known ? 'check' : 'sparkle'} size={18} color={problem ? colors.warning : colors.accent} />
              <View style={styles.rowText}>
                {problem ? (
                  <AppText variant="label">{problem}</AppText>
                ) : known ? (
                  <AppText variant="label">BirrPulse already knows this layout.</AppText>
                ) : preview ? (
                  <>
                    <AppText variant="label">It will read this as</AppText>
                    <AppText variant="subtitle">{preview.direction === 'CREDIT' ? 'Money in' : 'Money out'} · {formatEtb(preview.amount)}</AppText>
                    <AppText variant="caption" color="muted">
                      {[preview.counterparty && `${preview.direction === 'CREDIT' ? 'from' : 'to'} ${preview.counterparty}`, preview.balanceAfter !== undefined && `balance ${formatEtb(preview.balanceAfter)}`, preview.fee && `charges ${formatEtb(preview.fee)}`].filter(Boolean).join(' · ') || 'No name or balance'}
                    </AppText>
                  </>
                ) : (
                  <AppText variant="label">Fill in the details above.</AppText>
                )}
              </View>
            </View>
          </Card>
        </View>
      )}
    </Sheet>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    footer: { gap: spacing.sm },
    slot: { gap: spacing.sm, paddingVertical: spacing.xs },
    slotText: { gap: 1 },
    slotChoice: { alignSelf: 'stretch' },
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
    rowText: { flex: 1, minWidth: 0, gap: 2 },
  });
