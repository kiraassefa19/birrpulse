import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { summarizeHealth } from '@/application/bank-health';
import { EXPORT_RANGES, ExportRange } from '@/application/csv-export';
import { timeAgo } from '@/application/format';
import { SCAN_DAY_OPTIONS } from '@/application/settings';
import { Palette, radius, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { Group, ListRow } from '../../ui/ListRow';
import { BackupSection } from './BackupSection';
import { Block, Page, Wrap } from './parts';
import { RangeSyncSheet } from './RangeSyncSheet';
import { PageProps, SettingsData } from './types';

import { fmtDate } from '@/application/dates';
type Props = PageProps & Pick<SettingsData, 'onSync' | 'onSyncRange' | 'syncing' | 'lastSynced' | 'onExport' | 'history' | 'onClearHistory' | 'diagnostics' | 'lastAdded' | 'onBackup' | 'onRestore'>;

const day = (d: Date) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' });

export function DataPage({ settings, onChange, onBack, isDemo, onSync, onSyncRange, syncing, lastSynced, onExport, history, onClearHistory, diagnostics, lastAdded, onBackup, onRestore }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const [range, setRange] = useState<ExportRange>('ALL');
  const [rangeSync, setRangeSync] = useState(false);
  const { balance, learnedSenders, inferredOwn, duplicatesMerged } = diagnostics;
  const health = summarizeHealth(diagnostics.banks);
  const saved = history.count === 0 ? 'Nothing saved yet' : `${history.count.toLocaleString()} message${history.count === 1 ? '' : 's'} saved`;
  const span = history.oldest && history.newest ? `${day(history.oldest)} to ${day(history.newest)}` : undefined;
  const reach = Math.max(1, Math.round((Date.now() - (history.oldest?.getTime() ?? Date.now())) / 86_400_000));
  const tooShort = history.oldest !== undefined && settings.scanDays < 365 && reach >= settings.scanDays - 1;

  const status = isDemo ? 'Showing sample data' : syncing ? 'Syncing…' : lastSynced ? `Synced ${timeAgo(lastSynced)}` : 'Not synced yet';
  const found = lastAdded === undefined ? undefined : lastAdded === 0 ? 'Nothing new found' : `${lastAdded.toLocaleString()} new message${lastAdded === 1 ? '' : 's'} found`;

  return (
    <Page
      title="Data & sync"
      subtitle={status}
      onBack={onBack}
      info={{ title: 'Your data', text: 'BirrPulse reads your bank messages on this phone only. Nothing is uploaded. Everything it keeps stays in the app\'s private storage on this phone.' }}
    >
      <Card>
        <View style={styles.stack}>
          <View style={styles.statusRow}>
            <View style={[styles.tile, { backgroundColor: colors.accentSoft }]}><Icon name="sync" size={22} color={colors.accent} /></View>
            <View style={styles.grow}>
              <AppText variant="subtitle" numberOfLines={1}>{status}</AppText>
              <AppText variant="caption" color="muted" numberOfLines={2}>{[found, saved].filter(Boolean).join(' · ')}</AppText>
              {span && <AppText variant="caption" color="muted" numberOfLines={1}>{span}</AppText>}
            </View>
          </View>
          <Button title={syncing ? 'Syncing…' : 'Sync now'} icon="sync" onPress={onSync} loading={syncing} disabled={isDemo} />
          <Button title="Sync a bank for a period" icon="calendar" variant="secondary" onPress={() => setRangeSync(true)} disabled={isDemo || syncing} />
          {isDemo && <AppText variant="caption" color="muted">Sample data is showing. Sync and export work once SMS access is on.</AppText>}
        </View>
      </Card>
      <RangeSyncSheet visible={rangeSync} onClose={() => setRangeSync(false)} providers={settings.providers} onSyncRange={onSyncRange} syncing={syncing} />

      <Block title="How far back to read" info={{ title: 'Sync period', text: 'How far back to read your messages. New messages are picked up automatically while the app is open. A longer period reads older history once and keeps it.' }}>
        <Wrap>
          {SCAN_DAY_OPTIONS.map((d) => (
            <Chip key={d} label={d === 365 ? '1 year' : `${d} days`} selected={settings.scanDays === d} onPress={() => onChange({ ...settings, scanDays: d })} />
          ))}
        </Wrap>
        {tooShort && <AppText variant="caption" color="muted">Your oldest saved message is about {settings.scanDays} days old, so older ones may not be read yet. Choose a longer period and sync to bring them in.</AppText>}
      </Block>

      <Group>
        <ListRow
          icon="check"
          tone={health.moneyMessages > 0 && health.rate < 0.9 ? 'warning' : 'accent'}
          title={health.moneyMessages === 0 ? 'Reading accuracy' : `${Math.floor(health.rate * 100)}% of payment messages read`}
          subtitle={health.moneyMessages === 0 ? 'Shows once payment messages are read' : `${health.understood.toLocaleString()} of ${health.moneyMessages.toLocaleString()}${health.attention.length ? ` · ${health.attention.map((b) => b.label).join(', ')} need a look` : ''}`}
          info={{ title: 'Reading accuracy', text: 'Of the messages that look like payments, how many became transactions. Codes, warnings and promotions are skipped on purpose and do not count. Open Banks & wallets for each bank.' }}
        />
        <ListRow
          icon="shield"
          tone={balance.checked > 0 && balance.matched / balance.checked < 0.9 ? 'warning' : 'accent'}
          title={balance.checked === 0 ? 'Balance check' : `${balance.matched} of ${balance.checked} balances add up`}
          subtitle={balance.checked === 0 ? 'Needs a few messages with balances' : [balance.corrected && `${balance.corrected} direction${balance.corrected === 1 ? '' : 's'} fixed`, balance.feesInferred && `${balance.feesInferred} charge${balance.feesInferred === 1 ? '' : 's'} worked out`, balance.amountsFixed && `${balance.amountsFixed} amount${balance.amountsFixed === 1 ? '' : 's'} corrected`].filter(Boolean).join(' · ') || 'Every balance moved by the amount'}
          info={{ title: 'Balance check', text: ['Every bank message states your balance afterwards, so each transaction can be checked against the one before it: the balance should move by exactly the amount.', 'BirrPulse uses this to fix a payment it read as money in when your balance shows it was money out (and the other way round), and to work out a charge a message did not print. A balance that does not add up usually means a message is missing.'] }}
        />
        <ListRow
          icon="sparkle"
          title={learnedSenders.length === 0 ? 'Taught itself no formats' : `Taught itself ${learnedSenders.length} bank format${learnedSenders.length === 1 ? '' : 's'}`}
          subtitle={learnedSenders.length ? learnedSenders.join(', ') : 'Built-in readers understood everything'}
          info={{ title: 'Self-taught formats', text: 'When a bank uses wording the built-in readers do not know, BirrPulse studies that bank\'s messages and works out which number is the amount, which is the balance and whether money came in or went out, in any language, from the balances alone.' }}
        />
        <ListRow
          icon="sparkle"
          tone="accent"
          title={settings.taught.length === 0 ? 'You have not taught it any messages' : `You taught it ${settings.taught.length} message layout${settings.taught.length === 1 ? '' : 's'}`}
          subtitle={settings.taught.length === 0 ? 'Open a bank in Banks & wallets to teach one' : `${diagnostics.taughtRead.toLocaleString()} message${diagnostics.taughtRead === 1 ? '' : 's'} read that way`}
          info={{ title: 'Teaching', text: 'When a bank uses wording BirrPulse does not know, you can show it one message and say what the numbers mean. It then reads every message with that layout. Find it under Banks & wallets, in the bank.' }}
        />
        <ListRow
          icon="swap"
          title={inferredOwn === 0 ? 'No own-account moves found yet' : `${inferredOwn} move${inferredOwn === 1 ? '' : 's'} between your own accounts recognised`}
          subtitle={duplicatesMerged > 0 ? `${duplicatesMerged} duplicate message${duplicatesMerged === 1 ? '' : 's'} merged` : 'Found without being told'}
          info={{ title: 'Your own accounts', text: 'Every message shows the account it is about, so a transfer to an account number BirrPulse has already seen on your own messages is a move between your own accounts. The name printed on both sides of such a move is learned as yours. Messages that report the same payment twice are merged into one.' }}
        />
      </Group>

      <Block title="Export" info={{ title: 'Export', text: 'Shares transactions as a CSV file you can save, or open in Excel or Google Sheets. It stays a copy for you: nothing is sent anywhere unless you choose where to share it.' }}>
        <Wrap>
          {EXPORT_RANGES.map((r) => <Chip key={r.key} label={r.label} selected={range === r.key} accessibilityPrefix="Export" onPress={() => setRange(r.key)} />)}
        </Wrap>
        <Button title="Export as CSV" icon="download" variant="secondary" onPress={() => onExport(range)} disabled={isDemo} />
      </Block>

      <BackupSection isDemo={isDemo} onBackup={onBackup} onRestore={onRestore} />

      <Group>
        <ListRow
          icon="shield"
          title={saved}
          subtitle={span}
          info={{ title: 'Saved history', text: 'BirrPulse keeps its own copy of your bank messages on this phone, so your history and trends stay even after messages are cleared from your inbox or you change the sync period.' }}
        />
        <ListRow icon="trash" tone="danger" title="Delete saved history" subtitle={isDemo ? 'Not available with sample data' : history.count === 0 ? 'Nothing saved to delete' : 'You will be asked to confirm'} onPress={isDemo || history.count === 0 ? undefined : onClearHistory} chevron={false} />
      </Group>
    </Page>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    tile: { width: 44, height: 44, borderRadius: radius.md - 2, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    grow: { flex: 1, minWidth: 0, gap: 1 },
  });
