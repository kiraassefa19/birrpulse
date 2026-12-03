import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { describeWindow, paydayOutlook, sanitizeWindow } from '@/application/pay-cycle';
import { Transaction } from '@/domain/transaction';
import { Amount } from '../../components/Amount';
import { Card } from '../../ui/Card';
import { Icon } from '../../ui/Icon';
import { spacing, useTheme } from '../../theme';
import { toggleSalarySender } from '@/application/salary';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Segmented } from '../../ui/Segmented';
import { TextField } from '../../ui/TextField';
import { Columns } from '../../ui/Columns';
import { Group } from '../../ui/ListRow';
import { Block, Page, SwitchRow, Wrap } from './parts';
import { PageProps } from './types';

import { fmtDate } from '@/application/dates';
export function SalaryPage({ settings, onChange, onBack, transactions }: PageProps & { transactions: Transaction[] }) {
  const { colors } = useTheme();
  const outlook = useMemo(() => paydayOutlook(transactions, settings.payday), [transactions, settings.payday]);
  const day = (d: Date) => fmtDate(d, { day: 'numeric', month: 'short' });
  const [payer, setPayer] = useState('');
  const [from, setFrom] = useState(settings.payday ? String(settings.payday.from) : '');
  const [to, setTo] = useState(settings.payday ? String(settings.payday.to) : '');
  const days = (t: string) => t.replace(/[^0-9]/g, '').slice(0, 2);
  // One day is enough ("the 28th"); a second day makes it a range.
  const typed = from ? sanitizeWindow({ from: Number(from), to: to ? Number(to) : Number(from) }) : null;
  const windowError = from !== '' && !typed ? 'Use days 1 to 31, with the first day before the last' : undefined;
  const changed = (typed?.from ?? 0) !== (settings.payday?.from ?? 0) || (typed?.to ?? 0) !== (settings.payday?.to ?? 0);
  const hasSalary = settings.salarySenders.length > 0 || settings.accounts.some((a) => a.isSalary);

  return (
    <Page
      title="Salary & budget"
      subtitle={settings.salarySenders.length ? `${settings.salarySenders.length} payer${settings.salarySenders.length === 1 ? '' : 's'}` : 'Not set up yet'}
      onBack={onBack}
      info={{
        title: 'Salary & budget',
        text: [
          'Single out your salary by naming who pays it, or by marking an account as your salary account. Salary is then shown on its own, and your budget can be based on it instead of every deposit.',
          'You can also open any deposit in Activity and tap "This is my salary".',
        ],
      }}
    >
      {outlook && (
        <Card tone="accent">
          <View style={styles.outlook}>
            <View style={styles.outlookRow}>
              <Icon name="briefcase" size={18} color={colors.accent} />
              <AppText variant="label" color="muted" style={styles.grow}>Last salary · {day(outlook.last.at)}</AppText>
              <Amount value={outlook.last.amount} size={16} color={colors.accent} fit />
            </View>
            <View style={styles.outlookRow}>
              <Icon name="calendar" size={18} color={colors.accent} />
              <AppText variant="label" color="muted" style={styles.grow}>Next expected</AppText>
              <AppText variant="subtitle" numberOfLines={1}>{outlook.from.getTime() === outlook.to.getTime() ? day(outlook.from) : `${day(outlook.from)} – ${day(outlook.to)}`}</AppText>
            </View>
          </View>
        </Card>
      )}

      <Block title="Salary payers" info={{ title: 'Salary payers', text: 'Payments from these names count as salary. Use the name exactly as your bank message shows it, for example the employer or payroll account name.' }}>
        {settings.salarySenders.length === 0 ? (
          <AppText variant="caption" color="muted">No salary payers yet.</AppText>
        ) : (
          <Wrap>
            {settings.salarySenders.map((n) => (
              <Chip key={n} icon="close" label={n.toUpperCase()} selected accessibilityPrefix="Remove salary payer" onPress={() => onChange({ ...settings, salarySenders: toggleSalarySender(settings.salarySenders, n) })} />
            ))}
          </Wrap>
        )}
        {settings.salarySenders.length > 0 && <AppText variant="caption" color="muted">Tap a name to remove it.</AppText>}
        <TextField label="Payer name" value={payer} onChangeText={setPayer} placeholder="As shown in the message" autoCapitalize="characters" />
        <Button
          title="Add salary payer"
          icon="plus"
          variant="secondary"
          disabled={!payer.trim()}
          onPress={() => {
            if (!settings.salarySenders.includes(payer.trim().toLowerCase())) onChange({ ...settings, salarySenders: toggleSalarySender(settings.salarySenders, payer) });
            setPayer('');
          }}
        />
      </Block>

      <Block title="Base the budget on" info={{ title: 'Budget base', text: ['All income: every deposit that is not a transfer or payback raises your bucket limits.', 'Salary only: gifts, paybacks and other deposits do not raise your limits.'] }}>
        <Segmented
          label="Budget base"
          value={settings.budgetBase}
          onChange={(budgetBase) => onChange({ ...settings, budgetBase })}
          options={[{ key: 'ALL', label: 'All income' }, { key: 'SALARY', label: 'Salary only', disabled: !hasSalary }]}
        />
        {!hasSalary && <AppText variant="caption" color="muted">Add a salary payer or salary account to turn on salary-only.</AppText>}
      </Block>

      <Group>
        <SwitchRow
          icon="piggy"
          title="Savings from salary only"
          subtitle="Gifts and other deposits don't raise it"
          value={settings.savingsFromSalaryOnly}
          onValueChange={(savingsFromSalaryOnly) => onChange({ ...settings, savingsFromSalaryOnly })}
          info={{ title: 'Savings from salary only', text: ['Your Savings limit is a share of your salary, not of every deposit. Money that arrives from someone else, such as a gift, a payback or a transfer from a friend, does not automatically grow it.', 'Turn this off to work out Savings from all income, like the other buckets. If no salary has been recognised yet, all income is used.'] }}
        />
      </Group>

      <Block title="Budget period" info={{ title: 'Budget period', text: '"From payday" begins a new plan on the day your salary arrives and runs until the next one, so your daily spending allowance matches the money you actually have. "Calendar month" starts each plan on the 1st.' }}>
        <Segmented
          label="Budget period"
          value={settings.budgetPeriod}
          onChange={(budgetPeriod) => onChange({ ...settings, budgetPeriod })}
          options={[{ key: 'MONTH', label: 'Calendar month' }, { key: 'PAYDAY', label: 'From payday', disabled: !hasSalary }]}
        />
        {!hasSalary && <AppText variant="caption" color="muted">Add a salary payer or salary account to turn on payday budgeting.</AppText>}
      </Block>

      <Block title="Usual payday" info={{ title: 'Usual payday', text: ['Enter the day your salary usually arrives, or a range of days such as 25 to 28 if it moves around.', 'If salary comes before or after, the plan simply starts on the day it really arrives. "Overdue" only shows once the last day of your range has passed.'] }}>
        <Columns
          left={<TextField label="From day" value={from} onChangeText={(t) => setFrom(days(t))} keyboardType="number-pad" placeholder="e.g. 25" />}
          right={<TextField label="To day (optional)" value={to} onChangeText={(t) => setTo(days(t))} keyboardType="number-pad" placeholder="e.g. 28" error={windowError} />}
        />
        {settings.payday && <AppText variant="caption" color="muted">Salary is expected {describeWindow(settings.payday)} of each month.</AppText>}
        <Button title="Save payday" icon="check" variant="secondary" disabled={!typed || !changed} onPress={() => typed && onChange({ ...settings, payday: typed })} />
        {settings.payday && (
          <Button title="Clear payday" variant="ghost" onPress={() => { setFrom(''); setTo(''); onChange({ ...settings, payday: null }); }} />
        )}
      </Block>
    </Page>
  );
}

const styles = StyleSheet.create({
  outlook: { gap: spacing.md },
  outlookRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1, minWidth: 0 },
});
