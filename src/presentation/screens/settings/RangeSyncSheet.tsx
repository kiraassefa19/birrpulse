import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatDay, resolveSyncRange, SYNC_PRESETS, SyncPreset } from '@/application/range-sync';
import { ProviderConfig } from '@/domain/providers';
import { spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Sheet } from '../../ui/Sheet';
import { Wrap } from './parts';
import { SettingsData } from './types';

import { fmtDate } from '@/application/dates';
interface Props {
  visible: boolean;
  onClose: () => void;
  providers: readonly ProviderConfig[];
  onSyncRange: SettingsData['onSyncRange'];
  syncing: boolean;
}

const day = (d: Date) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' });

/** Re-reads one bank (or all) for a chosen period: a quick choice, or From and To picked on a calendar. */
export function RangeSyncSheet({ visible, onClose, providers, onSyncRange, syncing }: Props) {
  const { styles } = useThemedStyles(makeStyles);
  const banks = providers.filter((p) => p.enabled);
  const [bank, setBank] = useState<string | undefined>();
  const [preset, setPreset] = useState<SyncPreset>('LAST_MONTH');
  const [from, setFrom] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [to, setTo] = useState(() => new Date());
  const [result, setResult] = useState<string>();

  const range = resolveSyncRange(preset, new Date(), { from: formatDay(from), to: formatDay(to) });

  /** Opens Android's calendar. From can't pass To and nothing can be in the future, so most mistakes can't be made. */
  const pick = (which: 'from' | 'to') =>
    DateTimePickerAndroid.open({
      mode: 'date',
      value: which === 'from' ? from : to,
      minimumDate: which === 'to' ? from : undefined,
      maximumDate: which === 'from' ? to : new Date(),
      onChange: (event, date) => {
        if (event.type !== 'set' || !date) return;
        (which === 'from' ? setFrom : setTo)(date);
      },
    });
  const error = 'error' in range ? range.error : undefined;
  const bankLabel = bank ? banks.find((b) => b.id === bank)?.label ?? bank : 'all banks';

  const run = async () => {
    if ('error' in range) return;
    setResult(undefined);
    try {
      const { found, added } = await onSyncRange(range, bank);
      setResult(
        found === 0
          ? `No messages from ${bankLabel} in your inbox for this period.`
          : `${found.toLocaleString()} message${found === 1 ? '' : 's'} found, ${added === 0 ? 'all already saved' : `${added.toLocaleString()} new`}.`,
      );
    } catch {
      setResult('Could not read your messages. Check that SMS access is allowed and try again.');
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Sync a bank for a period"
      footer={<Button title={syncing ? 'Syncing…' : `Sync ${bankLabel}`} icon="sync" onPress={run} loading={syncing} disabled={!!error || syncing} />}
    >
      <View style={styles.stack}>
        <AppText variant="label" color="muted">Bank</AppText>
        <Wrap>
          <Chip label="All banks" selected={bank === undefined} accessibilityPrefix="Bank" onPress={() => setBank(undefined)} />
          {banks.map((b) => <Chip key={b.id} label={b.label} selected={bank === b.id} accessibilityPrefix="Bank" onPress={() => setBank(b.id)} />)}
        </Wrap>

        <AppText variant="label" color="muted">Period</AppText>
        <Wrap>
          {SYNC_PRESETS.map((p) => <Chip key={p.key} label={p.label} selected={preset === p.key} accessibilityPrefix="Period" onPress={() => setPreset(p.key)} />)}
        </Wrap>

        {preset === 'CUSTOM' && (
          <View style={styles.row}>
            <View style={styles.field}>
              <AppText variant="label" color="muted">From</AppText>
              <Button title={day(from)} icon="calendar" variant="secondary" onPress={() => pick('from')} />
            </View>
            <View style={styles.field}>
              <AppText variant="label" color="muted">To</AppText>
              <Button title={day(to)} icon="calendar" variant="secondary" onPress={() => pick('to')} />
            </View>
          </View>
        )}

        {error ? (
          <AppText variant="caption" color="expense">{error}</AppText>
        ) : (
          !('error' in range) && <AppText variant="caption" color="muted">Reads {bankLabel} from {day(range.from)} to {day(range.to)}. Messages already saved are skipped, and nothing saved is removed.</AppText>
        )}
        {result && <AppText variant="body">{result}</AppText>}
      </View>
    </Sheet>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    row: { flexDirection: 'row', gap: spacing.md },
    field: { flex: 1, minWidth: 0, gap: spacing.xs },
  });
