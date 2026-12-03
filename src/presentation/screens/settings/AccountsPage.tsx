import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { nameDetectedAccounts } from '@/application/account-naming';
import { AccountSummary, accountTitle, mergeAccounts, savingsBalance, spendingBalance, suggestAccountMerges } from '@/application/accounts';
import { timeAgo } from '@/application/format';
import { mergeSuggestionCards, Suggestion } from '@/application/suggestions';
import { SuggestionCard } from '../../components/SuggestionCard';
import { AccountType, lastDigits, newAccountId } from '@/domain/accounts';
import { formatEtb } from '@/domain/money';
import { Amount } from '../../components/Amount';
import { Palette, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { InfoButton } from '../../ui/InfoButton';
import { Group, ListRow } from '../../ui/ListRow';
import { OptionRow } from '../../ui/OptionRow';
import { Segmented } from '../../ui/Segmented';
import { Sheet } from '../../ui/Sheet';
import { TextField } from '../../ui/TextField';
import { Page, SwitchRow, Wrap } from './parts';
import { PageProps, SettingsData } from './types';

type Props = PageProps & Pick<SettingsData, 'accountSummaries'>;

/** Text-friendly copy of an account while it is being edited. */
interface Draft {
  id?: string;
  name: string;
  provider: string;
  digits: string;
  /** Full account number, digits only; empty when not entered. */
  number: string;
  type: AccountType;
  aliases: string;
  isSalary: boolean;
  /** Other printed forms of this account's number (from merging). */
  hints: string[];
}

export function AccountsPage({ settings, onChange, onBack, accountSummaries }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [merging, setMerging] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [mergeName, setMergeName] = useState('');
  // Rarely needed fields (other names, merged forms) stay folded away until asked for.
  const [more, setMore] = useState(false);

  const providerName = (id: string) => settings.providers.find((p) => p.id === id)?.label ?? id;
  const describe = (a: AccountSummary) => accountTitle(a, providerName);
  const named = accountSummaries.filter((a) => a.account);
  const suggested = accountSummaries.filter((a) => !a.account && settings.providers.some((p) => p.id === a.provider));
  const spending = spendingBalance(accountSummaries);
  const savings = savingsBalance(accountSummaries);
  const nameAll = () => onChange({ ...settings, accounts: [...settings.accounts, ...nameDetectedAccounts(suggested, settings.accounts, describe)] });
  const merges = mergeSuggestionCards(suggestAccountMerges(accountSummaries, settings.dismissed), providerName);
  const acceptMerge = (sg: Suggestion) => {
    if (sg.kind !== 'merge') return;
    const numberless = accountSummaries.find((a) => a.key === sg.numberlessKey);
    const target = accountSummaries.find((a) => a.key === sg.targetKey);
    if (!numberless || !target) return;
    onChange({ ...settings, accounts: mergeAccounts(settings.accounts, [numberless, target], target.account?.name ?? describe(target)) });
  };
  const dismissMerge = (sg: Suggestion) => onChange({ ...settings, dismissed: [...settings.dismissed, sg.id] });

  const startNew = (from?: AccountSummary) => {
    const bank = from?.provider ?? settings.providers[0]?.id ?? 'CBE';
    const digits = from?.digits ?? '';
    // The Coop wallet (EBirr) is a separate account from the Coop bank account; other banks send money into it as "COOPay Deposit".
    const coopWallet = bank === 'CBO' && digits === '' && from?.kind === 'wallet';
    // Detected accounts come with a ready name, so one tap on Save is enough.
    const name = coopWallet ? 'Coop EBirr wallet' : from ? describe(from) : '';
    setMore(coopWallet);
    setEditing({ name, provider: bank, digits, number: '', type: 'SPENDING', aliases: coopWallet ? 'COOPay Deposit, COOPay' : '', isSalary: false, hints: [] });
  };
  const startEdit = (a: AccountSummary) =>
    a.account && (setMore((a.account.aliases?.length ?? 0) > 0 || (a.account.hints?.length ?? 0) > 0), setEditing({ id: a.account.id, name: a.account.name, provider: a.account.provider, digits: a.account.digits, number: a.account.number ?? '', type: a.account.type, aliases: a.account.aliases.join(', '), isSalary: !!a.account.isSalary, hints: a.account.hints ?? [] }));

  const numberOk = !editing || editing.number === '' || /^\d{6,24}$/.test(editing.number);
  const digitsOk = !editing || editing.number !== '' || editing.digits === '' || /^\d{3,4}$/.test(editing.digits);
  const canSave = !!editing && editing.name.trim().length > 0 && numberOk && digitsOk;

  const chosenFirst = accountSummaries.find((a) => picked.includes(a.key));
  const mergeOptions = chosenFirst ? accountSummaries.filter((a) => a.provider === chosenFirst.provider) : accountSummaries;
  const canMerge = picked.length >= 2;
  const canOfferMerge = accountSummaries.some((a) => accountSummaries.some((b) => a !== b && a.provider === b.provider));
  const openMerge = () => {
    setPicked([]);
    setMergeName('');
    setMerging(true);
  };
  const togglePick = (key: string) => setPicked((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));
  const doMerge = () => {
    const chosen = accountSummaries.filter((a) => picked.includes(a.key));
    if (chosen.length < 2) return;
    onChange({ ...settings, accounts: mergeAccounts(settings.accounts, chosen, mergeName) });
    setMerging(false);
  };

  const save = () => {
    if (!editing || !canSave) return;
    const aliases = editing.aliases.split(',').map((x) => x.trim()).filter(Boolean);
    // With a full number, the last digits are worked out from it so the two can never disagree.
    const number = editing.number || undefined;
    const base = { name: editing.name.trim(), provider: editing.provider, digits: number ? lastDigits(number) : editing.digits, number, type: editing.type, aliases, isSalary: editing.isSalary, hints: editing.hints.length ? editing.hints : undefined };
    const accounts = editing.id ? settings.accounts.map((a) => (a.id === editing.id ? { ...a, ...base } : a)) : [...settings.accounts, { id: newAccountId(base.name, settings.accounts), ...base }];
    onChange({ ...settings, accounts });
    setEditing(null);
  };

  return (
    <Page
      title="My accounts"
      subtitle={named.length ? `${named.length} account${named.length === 1 ? '' : 's'}` : 'None named yet'}
      onBack={onBack}
      info={{
        title: 'My accounts',
        text: [
          'Name your accounts, like "Salary account" or "Savings". Moving money between them is then recognised as a transfer, money into a savings account counts as saved, and each account shows its own balance.',
          'Adding the full account number lets BirrPulse match the partly hidden forms your bank shows, such as ****2266 or 5387********011, using the first and last digits.',
        ],
      }}
    >
      {(spending !== undefined || savings !== undefined) && (
        <Card>
          <View style={styles.balances}>
            <View style={styles.balance}>
              <AppText variant="caption" color="muted">Spending accounts</AppText>
              <Amount value={spending ?? 0} size={22} fit />
            </View>
            {savings !== undefined && (
              <View style={styles.balance}>
                <View style={styles.balanceHead}>
                  <Icon name="piggy" size={14} color={colors.accent} />
                  <AppText variant="caption" color="muted">Savings</AppText>
                </View>
                <Amount value={savings} size={22} color={colors.accent} fit />
              </View>
            )}
          </View>
        </Card>
      )}

      {named.length === 0 && suggested.length === 0 && (
        <Card tone="inset">
          <View style={styles.empty}>
            <Icon name="wallet" size={26} color={colors.muted} />
            <AppText variant="subtitle" align="center">No accounts yet</AppText>
            <AppText variant="caption" color="muted" align="center">They appear here as your bank messages are read, or add one yourself.</AppText>
          </View>
        </Card>
      )}

      {merges.length > 0 && <SuggestionCard suggestions={merges} onAccept={acceptMerge} onDismiss={dismissMerge} />}

      {named.length > 0 && (
        <Group>
          {named.map((a) => (
            <ListRow
              key={a.key}
              icon={a.account!.type === 'SAVINGS' ? 'piggy' : a.digits ? 'bank' : 'wallet'}
              tone={a.account!.type === 'SAVINGS' || a.account!.isSalary ? 'accent' : 'default'}
              title={a.account!.name}
              subtitle={`${accountTitle({ ...a, account: undefined }, providerName)}${a.account!.isSalary ? ' · Salary' : a.account!.type === 'SAVINGS' ? ' · Savings' : ''}${a.asOf ? ` · updated ${timeAgo(a.asOf)}` : ''}`}
              value={a.balance !== undefined ? formatEtb(a.balance) : undefined}
              onPress={() => startEdit(a)}
            />
          ))}
        </Group>
      )}

      {suggested.length > 0 && (
        <>
          <AppText variant="overline" color="muted">Found in your messages</AppText>
          <Group>
            {suggested.map((a) => (
              <ListRow
                key={a.key}
                icon={a.digits ? 'bank' : 'wallet'}
                title={describe(a)}
                subtitle={`${a.count} message${a.count === 1 ? '' : 's'}${a.kind === 'bank' && !a.digits ? ' · number not shown' : ''}${a.balance !== undefined ? ` · ${formatEtb(a.balance)}` : ''}`}
                trailing={<Chip label="Name it" icon="plus" onPress={() => startNew(a)} />}
              />
            ))}
          </Group>
          {suggested.length > 1 && <Button title={`Name all ${suggested.length}`} icon="check" variant="secondary" onPress={nameAll} />}
        </>
      )}

      <Button title="Add account" icon="plus" variant={named.length || suggested.length ? 'secondary' : 'primary'} onPress={() => startNew()} />
      {canOfferMerge && <Button title="Merge accounts" icon="swap" variant="ghost" onPress={openMerge} />}

      <Sheet
        visible={merging}
        onClose={() => setMerging(false)}
        title="Merge accounts"
        footer={<Button title={canMerge ? `Merge ${picked.length} accounts` : 'Pick at least two'} onPress={doMerge} disabled={!canMerge} />}
      >
        <View style={styles.note}>
          <AppText variant="body" color="muted" style={styles.noteText}>Pick the accounts that are really one.</AppText>
          <InfoButton title="Why merge?" text="Banks sometimes print the same account in different ways, for example ****7011 in one message and 5387********011 in another, so it can show up twice. Merging tells BirrPulse they are one account." />
        </View>
        <View style={styles.field}>
          {mergeOptions.map((a) => (
            <OptionRow
              key={a.key}
              mark="box"
              selected={picked.includes(a.key)}
              title={a.account?.name ?? describe(a)}
              subtitle={`${providerName(a.provider)} · ${a.hints.length ? a.hints.join(', ') : 'no number shown'} · ${a.count} message${a.count === 1 ? '' : 's'}`}
              onPress={() => togglePick(a.key)}
            />
          ))}
        </View>
        {canMerge && <TextField label="Name for the merged account" value={mergeName} onChangeText={setMergeName} placeholder={accountSummaries.find((a) => picked.includes(a.key) && a.account)?.account?.name ?? 'e.g. Salary account'} />}
      </Sheet>

      <Sheet
        visible={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit account' : 'New account'}
        footer={
          <View style={styles.footer}>
            <Button title="Save account" onPress={save} disabled={!canSave} />
            {editing?.id && (
              <Button
                title="Remove account"
                icon="trash"
                variant="danger"
                onPress={() =>
                  Alert.alert(`Remove ${editing.name.trim() || 'this account'}?`, 'Its name and number are forgotten. Transactions stay in Activity.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Remove', style: 'destructive', onPress: () => { onChange({ ...settings, accounts: settings.accounts.filter((x) => x.id !== editing.id) }); setEditing(null); } },
                  ])
                }
              />
            )}
          </View>
        }
      >
        {editing && (
          <>
            <TextField label="Name" value={editing.name} onChangeText={(name) => setEditing({ ...editing, name })} placeholder="e.g. Salary account" />
            <View style={styles.field}>
              <AppText variant="label" color="muted">Bank</AppText>
              <Wrap>
                {settings.providers.map((p) => <Chip key={p.id} label={p.label} selected={editing.provider === p.id} accessibilityPrefix="Bank" onPress={() => setEditing({ ...editing, provider: p.id })} />)}
              </Wrap>
            </View>
            <TextField
              label="Full account number"
              value={editing.number}
              onChangeText={(t) => setEditing({ ...editing, number: t.replace(/[^0-9]/g, '').slice(0, 24) })}
              keyboardType="number-pad"
              placeholder="Recommended"
              error={numberOk ? undefined : 'An account number has 6 to 24 digits.'}
              info={{ title: 'Full account number', text: 'BirrPulse matches it to the digits your bank shows, whether that is ****2266, 5387********011 or the whole number, using the first and last digits. It stays on this phone.' }}
            />
            {editing.number === '' && (
              <TextField
                label="Or just the last digits"
                value={editing.digits}
                onChangeText={(t) => setEditing({ ...editing, digits: t.replace(/[^0-9]/g, '').slice(0, 4) })}
                keyboardType="number-pad"
                placeholder="e.g. 1234, empty for a wallet"
                error={digitsOk ? undefined : 'Enter 3 or 4 digits, or leave empty for a wallet.'}
                info={{ title: 'Last digits', text: 'The last 3 or 4 digits your bank shows. Leave empty for a wallet such as telebirr, which shows no account number.' }}
              />
            )}
            <View style={styles.field}>
              <AppText variant="label" color="muted">Type</AppText>
              <Segmented label="Account type" value={editing.type} onChange={(type) => setEditing({ ...editing, type })} options={[{ key: 'SPENDING', label: 'Spending' }, { key: 'SAVINGS', label: 'Savings' }]} />
            </View>
            <SwitchRow icon="briefcase" title="Salary account" value={editing.isSalary} onValueChange={(isSalary) => setEditing({ ...editing, isSalary })} info={{ title: 'Salary account', text: ['Marks this as the account your salary lands in.', 'If you have named a salary payer, only that payer\'s deposits count as salary: transfers in from anyone else are ordinary income. Until you name a payer, any deposit from outside counts.'] }} />

            <Button title={more ? 'Fewer options' : 'More options'} icon={more ? 'chevronDown' : 'plus'} variant="ghost" onPress={() => setMore((m) => !m)} />
            {more && editing.hints.length > 0 && (
              <View style={styles.field}>
                <AppText variant="label" color="muted">Also recognised as</AppText>
                <Wrap>
                  {editing.hints.map((h) => (
                    <Chip key={h} icon="close" label={h} accessibilityPrefix="Stop recognising" onPress={() => setEditing({ ...editing, hints: editing.hints.filter((x) => x !== h) })} />
                  ))}
                </Wrap>
                <AppText variant="caption" color="muted">Tap one to split it off into its own account again.</AppText>
              </View>
            )}
            {more && <TextField
              label="Other names for it"
              value={editing.aliases}
              onChangeText={(aliases) => setEditing({ ...editing, aliases })}
              placeholder="e.g. Equb Savings, My savings"
              info={{ title: 'Other names', text: 'Payments sent to a name or account number listed here are treated as moving money to this account, not spending. Separate several with commas.' }}
            />}
          </>
        )}
      </Sheet>
    </Page>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    footer: { gap: spacing.sm },
    field: { gap: spacing.sm },
    note: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    balances: { flexDirection: 'row', gap: spacing.xl },
    balance: { flex: 1, minWidth: 0, gap: 2 },
    balanceHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
    noteText: { flex: 1, minWidth: 0 },
  });
