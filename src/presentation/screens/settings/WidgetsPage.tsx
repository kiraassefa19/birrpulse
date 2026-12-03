import { useMemo, useState } from 'react';
import { Switch } from 'react-native';
import { accountTitle } from '@/application/accounts';
import { formatEtb } from '@/domain/money';
import { Transaction } from '@/domain/transaction';
import { accountCategory, WIDGET_AMOUNT_CHOICES, WIDGET_CATEGORIES, widgetDataFor, widgetShows } from '@/application/widget-data';
import { AccountSummary } from '@/application/accounts';
import { BankTile } from '../../components/BankTile';
import { WIDGET_KINDS, WidgetKind, WidgetPreview } from '../../components/WidgetPreview';
import { useTheme } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Group, ListRow } from '../../ui/ListRow';
import { Segmented } from '../../ui/Segmented';
import { Block, Page, SwitchRow, Wrap } from './parts';
import { PageProps, SettingsData } from './types';

type Props = PageProps & Pick<SettingsData, 'accountSummaries' | 'onRefreshWidgets'> & { transactions: Transaction[] };

/** Everything about the home-screen widgets in one place: a live preview, how amounts are shown, and which banks, kinds and accounts appear. */
export function WidgetsPage({ settings, onChange, onBack, accountSummaries, transactions, onRefreshWidgets, isDemo }: Props) {
  const { colors } = useTheme();
  const [kind, setKind] = useState<WidgetKind>('BALANCES');
  const [note, setNote] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);

  const provider = (id: string) => settings.providers.find((p) => p.id === id);
  const label = (id: string) => provider(id)?.label ?? id;
  const data = useMemo(() => widgetDataFor(accountSummaries, transactions, settings), [accountSummaries, transactions, settings]);
  const withBalance = accountSummaries.filter((a) => a.balance !== undefined);
  const banksWithAccounts = settings.providers.filter((p) => withBalance.some((a) => a.provider === p.id));
  const shownCount = withBalance.filter((a) => widgetShows(a, settings)).length;

  const refresh = async () => {
    setRefreshing(true);
    setNote((await onRefreshWidgets()) ? 'Widgets updated.' : 'Could not update the widgets. Rebuild the app if you installed it before widgets were added.');
    setRefreshing(false);
  };

  const rowReason = (a: AccountSummary): string => {
    if (provider(a.provider)?.onWidget === false) return `Hidden: ${label(a.provider)} is off`;
    const cat = accountCategory(a);
    if (settings.widgetHiddenTypes.includes(cat)) return `Hidden: ${WIDGET_CATEGORIES.find((c) => c.key === cat)!.label.toLowerCase()} are off`;
    return formatEtb(a.balance!);
  };

  return (
    <Page
      title="Widgets"
      subtitle={`${shownCount} of ${withBalance.length} accounts shown`}
      onBack={onBack}
      info={{
        title: 'Home-screen widgets',
        text: ['Long-press an empty spot on your home screen, choose Widgets, and look for BirrPulse. There are five: Balances, Total, Today, Buckets and Bills.', 'What you choose here applies to all of them. Widgets are always dark, and they refresh when you unlock your phone, when a bank message arrives, and about every 30 minutes.'],
      }}
    >
      <Block title="Preview" info={{ title: 'Preview', text: 'How each widget looks right now, drawn from the same data the real one reads.' }}>
        <Segmented label="Widget" value={kind} onChange={setKind} options={WIDGET_KINDS.map((k) => ({ key: k.key, label: k.label }))} />
        <WidgetPreview kind={kind} data={data} />
        <AppText variant="caption" color="muted">{WIDGET_KINDS.find((k) => k.key === kind)!.about}</AppText>
        <Button title={refreshing ? 'Updating…' : 'Update widgets now'} icon="sync" variant="secondary" onPress={refresh} loading={refreshing} disabled={isDemo} />
        {note && <AppText variant="caption" color="muted" accessibilityLiveRegion="polite">{note}</AppText>}
      </Block>

      <Block title="Amounts" info={{ title: 'Amounts on widgets', text: 'Anyone who sees your home screen can see a widget. Choose whether amounts start hidden. The Show / Hide button on a widget reveals them for a moment either way.' }}>
        <Segmented label="Amounts on widgets" value={settings.widgetAmounts} onChange={(widgetAmounts) => onChange({ ...settings, widgetAmounts })} options={WIDGET_AMOUNT_CHOICES.map((c) => ({ key: c.key, label: c.label }))} />
        <AppText variant="caption" color="muted">{settings.widgetAmounts === 'FOLLOW' ? `Follows the app: amounts are ${settings.hideAmounts ? 'hidden' : 'shown'} right now.` : settings.widgetAmounts === 'HIDE' ? 'Amounts start hidden on every widget.' : 'Amounts are always shown on widgets.'}</AppText>
      </Block>

      {withBalance.length > 0 && (
        <>
          <AppText variant="overline" color="muted">Banks</AppText>
          <Group>
            {banksWithAccounts.map((p) => (
              <ListRow
                key={p.id}
                leading={<BankTile providerId={p.id} size={40} radius={12} />}
                title={p.label}
                subtitle={`${withBalance.filter((a) => a.provider === p.id).length} account${withBalance.filter((a) => a.provider === p.id).length === 1 ? '' : 's'}`}
                trailing={<Switch value={p.onWidget !== false} onValueChange={(on) => onChange({ ...settings, providers: settings.providers.map((x) => (x.id === p.id ? { ...x, onWidget: on ? undefined : false } : x)) })} trackColor={{ true: colors.accent, false: colors.surfaceHigh }} thumbColor={colors.surface} accessibilityLabel={`Show ${p.label} on widgets`} />}
              />
            ))}
          </Group>

          <AppText variant="overline" color="muted">Kinds of account</AppText>
          <Wrap>
            {WIDGET_CATEGORIES.filter((c) => withBalance.some((a) => accountCategory(a) === c.key)).map((c) => {
              const on = !settings.widgetHiddenTypes.includes(c.key);
              return <Chip key={c.key} label={c.label} selected={on} accessibilityPrefix="Widgets show" onPress={() => onChange({ ...settings, widgetHiddenTypes: on ? [...settings.widgetHiddenTypes, c.key] : settings.widgetHiddenTypes.filter((t) => t !== c.key) })} />;
            })}
          </Wrap>

          {withBalance.length > 1 && (
            <>
              <AppText variant="overline" color="muted">Accounts</AppText>
              <Group>
                {withBalance.map((a) => {
                  const locked = provider(a.provider)?.onWidget === false || settings.widgetHiddenTypes.includes(accountCategory(a));
                  return (
                    <SwitchRow
                      key={a.key}
                      icon={a.account?.type === 'SAVINGS' ? 'piggy' : a.kind === 'wallet' ? 'wallet' : 'bank'}
                      title={a.account?.name ?? accountTitle(a, label)}
                      subtitle={rowReason(a)}
                      value={widgetShows(a, settings)}
                      disabled={locked}
                      onValueChange={(on) => onChange({ ...settings, widgetHiddenAccounts: on ? settings.widgetHiddenAccounts.filter((k) => k !== a.key) : [...settings.widgetHiddenAccounts, a.key] })}
                    />
                  );
                })}
              </Group>
            </>
          )}
        </>
      )}

      {withBalance.length === 0 && (
        <Group>
          <ListRow icon="wallet" title="No balances yet" subtitle="Accounts appear here once your bank messages show a balance" />
        </Group>
      )}
    </Page>
  );
}

