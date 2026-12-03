import { ReactNode, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AccountSummary } from '@/application/accounts';
import { MessageStoreStats } from '@/application/ports';
import { AppSettings } from '@/application/settings';
import { searchSettings } from '@/application/settings-search';
import { spacing } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Avatar } from '../../ui/Avatar';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { IconName } from '../../ui/icons';
import { Group, ListRow, RowTone } from '../../ui/ListRow';
import { Screen } from '../../ui/Screen';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { SearchField } from '../../ui/SearchField';
import { SettingsPageKey } from './types';

interface Props {
  settings: AppSettings;
  accountSummaries: AccountSummary[];
  history: MessageStoreStats;
  onOpen: (page: SettingsPageKey) => void;
}

const THEME_LABEL = { system: 'Match phone', light: 'Light', dark: 'Dark' } as const;

interface Row {
  icon: IconName;
  title: string;
  subtitle: string;
  value?: string;
  tone?: RowTone;
}

/** The top level of Settings: a profile card, a search box, then every category with a one-line summary of its state. */
export function SettingsHome({ settings, accountSummaries, history, onOpen }: Props) {
  const [query, setQuery] = useState('');
  const activeBanks = settings.providers.filter((p) => p.enabled).length;
  const named = accountSummaries.filter((a) => a.account).length;
  const firstName = settings.fullName.split(' ')[0];
  const hasSalary = settings.salarySenders.length > 0 || settings.accounts.some((a) => a.isSalary);

  const rows: Record<SettingsPageKey, Row> = {
    profile: { icon: 'user', tone: firstName ? 'default' : 'warning', title: 'Profile', subtitle: 'Your name, as banks print it', value: firstName || 'Add name' },
    accounts: { icon: 'wallet', title: 'My accounts', subtitle: 'Name them and add numbers', value: named ? `${named} named` : 'None yet' },
    banks: { icon: 'bank', title: 'Banks & wallets', subtitle: 'Choose which bank messages to read', value: `${activeBanks} active` },
    salary: { icon: 'briefcase', tone: hasSalary ? 'default' : 'warning', title: 'Salary & budget', subtitle: 'Who pays you, and when', value: hasSalary ? (settings.payday ? `Around ${settings.payday.from}${settings.payday.to > settings.payday.from ? `–${settings.payday.to}` : ''}` : settings.budgetPeriod === 'PAYDAY' ? 'From payday' : 'Set') : 'Not set' },
    income: { icon: 'arrowDown', title: 'Income types', subtitle: 'Salary, gifts, side income and more', value: `${settings.incomeCategories.length}` },
    bills: { icon: 'calendar', title: 'Bills & rent', subtitle: 'Payments due on set days', value: settings.bills.length ? `${settings.bills.length}` : 'None yet' },
    equb: { icon: 'piggy', title: 'Equb', subtitle: 'Saving with a group, not spending', value: settings.equbs.length ? `${settings.equbs.length}` : 'None yet' },
    commitments: { icon: 'repeat', title: 'Monthly commitments', subtitle: 'Everything set aside as a fixed cost', value: undefined },
    debts: { icon: 'undo', title: 'Debts & loans', subtitle: 'What you owe and what you are owed', value: Object.keys(settings.debtNotes).length ? 'Notes added' : undefined },
    goals: { icon: 'flag', title: 'Goals & yearly costs', subtitle: 'Saving for something, not spending', value: settings.goals.filter((g) => !g.doneAt).length ? `${settings.goals.filter((g) => !g.doneAt).length}` : 'None yet' },
    buckets: { icon: 'tag', title: 'Budget buckets', subtitle: 'Percentages or fixed amounts', value: settings.buckets.map((b) => ((b.mode ?? 'PERCENT') === 'AMOUNT' ? 'ETB' : `${Math.round(b.share * 100)}`)).join(' / ') },
    alerts: { icon: 'bell', title: 'Alerts', subtitle: 'New payments, limits and bills', value: settings.notificationsEnabled ? 'On' : 'Off' },
    appearance: { icon: 'moon', title: 'Appearance & privacy', subtitle: 'Theme, colour and density', value: THEME_LABEL[settings.themeMode] },
    home: { icon: 'home', title: 'Home layout', subtitle: 'Choose and reorder sections', value: settings.home.hidden.length ? `${settings.home.hidden.length} hidden` : undefined },
    widgets: { icon: 'sparkle', title: 'Widgets', subtitle: 'Balances, today, buckets and bills', value: settings.widgetHiddenAccounts.length + settings.widgetHiddenTypes.length + settings.providers.filter((p) => p.onWidget === false).length > 0 ? 'Customised' : undefined },
    data: { icon: 'sync', title: 'Data & sync', subtitle: 'Sync, export and history', value: history.count ? `${history.count.toLocaleString()} saved` : undefined },
    about: { icon: 'shield', title: 'About & privacy', subtitle: 'Version, data and disclaimers' },
  };
  const row = (key: SettingsPageKey) => <ListRow key={key} {...rows[key]} onPress={() => onOpen(key)} />;

  const found = useMemo((): SettingsPageKey[] => searchSettings(query), [query]);
  const searching = query.trim() !== '';

  // Things still to set up, so the card can say what is missing instead of looking finished.
  const todo = [!firstName && 'your name', !hasSalary && 'salary', activeBanks === 0 && 'a bank'].filter((x): x is string => !!x);

  const quick = ([
    !hasSalary && { key: 'salary' as const, icon: 'briefcase' as const, label: 'Add salary' },
    activeBanks === 0 && { key: 'banks' as const, icon: 'bank' as const, label: 'Pick banks' },
    !firstName && { key: 'profile' as const, icon: 'user' as const, label: 'Add name' },
    named === 0 && { key: 'accounts' as const, icon: 'wallet' as const, label: 'Name accounts' },
  ] as Array<false | { key: SettingsPageKey; icon: IconName; label: string }>).filter((x): x is { key: SettingsPageKey; icon: IconName; label: string } => !!x);

  return (
    <Screen>
      <ScreenHeader title="Settings" subtitle="Make BirrPulse yours" />

      <Card onPress={() => onOpen('profile')} accessibilityLabel={`Profile. ${settings.fullName || 'No name yet'}. ${activeBanks} banks active.`} accessibilityHint="Opens your profile">
        <View style={styles.profile}>
          <Avatar name={settings.fullName} size={52} />
          <View style={styles.profileText}>
            <AppText variant="title" numberOfLines={1}>{settings.fullName || 'Add your name'}</AppText>
            <AppText variant="caption" color="muted" numberOfLines={2}>
              {todo.length > 0 ? `Still to set up: ${todo.join(', ')}` : `${activeBanks} bank${activeBanks === 1 ? '' : 's'} · ${named} named account${named === 1 ? '' : 's'}${history.count ? ` · ${history.count.toLocaleString()} messages` : ''}`}
            </AppText>
          </View>
        </View>
      </Card>

      <SearchField value={query} onChangeText={setQuery} placeholder="Search settings" />

      {searching ? (
        found.length > 0 ? (
          <Group>{found.map(row)}</Group>
        ) : (
          <View style={styles.none}>
            <AppText variant="subtitle" align="center">No settings match</AppText>
            <AppText variant="caption" color="muted" align="center">Try a word like bank, salary, bill, equb or theme.</AppText>
          </View>
        )
      ) : (
        <>
          {quick.length > 0 && (
            <View style={styles.section}>
              <AppText variant="overline" color="muted">Set up next</AppText>
              <View style={styles.chips}>
                {quick.map((q) => <Chip key={q.key} icon={q.icon} label={q.label} onPress={() => onOpen(q.key)} />)}
              </View>
            </View>
          )}

          <Section title="You" text="Who you are and where your money sits">
            {(['profile', 'accounts', 'banks'] as const).map(row)}
          </Section>
          <Section title="Money in and out" text="Pay, bills and how you plan to spend">
            {(['salary', 'income', 'bills', 'commitments', 'debts', 'buckets'] as const).map(row)}
          </Section>
          <Section title="Saving" text="Money you put aside. It counts as saving, not spending">
            {(['equb', 'goals'] as const).map(row)}
          </Section>
          <Section title="App" text="How BirrPulse looks, tells you things and keeps data">
            {(['alerts', 'appearance', 'home', 'widgets', 'data', 'about'] as const).map(row)}
          </Section>
        </>
      )}
    </Screen>
  );
}

/** A titled group of rows with one plain line saying what the section is for. */
function Section({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <AppText variant="overline" color="muted" accessibilityRole="header">{title}</AppText>
        <AppText variant="caption" color="muted">{text}</AppText>
      </View>
      <Group>{children}</Group>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  sectionHead: { gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  profile: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  profileText: { flex: 1, minWidth: 0, gap: 2 },
  none: { gap: spacing.xs, paddingVertical: spacing.xl },
});
