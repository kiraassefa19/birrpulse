import { useState } from 'react';
import { Linking } from 'react-native';
import { DEFAULT_LARGE_PAYMENT, DEFAULT_QUIET, DIGEST_CHOICES, digestHint, largePaymentText, parseLargePayment, withQuietHour } from '@/application/alerts-form';
import { describeQuiet } from '@/application/quiet-hours';
import { formatEtb } from '@/domain/money';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Group } from '../../ui/ListRow';
import { Segmented } from '../../ui/Segmented';
import { TextField } from '../../ui/TextField';
import { HourStepper } from './HourStepper';
import { Block, Page, SwitchRow } from './parts';
import { PageProps, SettingsData } from './types';

type Props = PageProps & Pick<SettingsData, 'onTestAlert'>;

export function AlertsPage({ settings, onChange, onBack, onTestAlert }: Props) {
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<'sent' | 'failed' | null>(null);
  const on = settings.notificationsEnabled;
  const [large, setLarge] = useState(() => largePaymentText(settings.largePayment));
  const largeOn = settings.largePayment > 0;
  const largeParsed = parseLargePayment(large);
  const quiet = settings.quietHours;

  const toggleLarge = (next: boolean) => {
    setLarge(next ? largePaymentText(DEFAULT_LARGE_PAYMENT) : '');
    onChange({ ...settings, largePayment: next ? DEFAULT_LARGE_PAYMENT : 0 });
  };
  // Saved as you type, but only while the amount is valid; a half-typed or empty amount never switches the alert off.
  const typeLarge = (text: string) => {
    const t = text.replace(/[^0-9.,]/g, '').slice(0, 12);
    setLarge(t);
    const parsed = parseLargePayment(t);
    if (parsed.ok) onChange({ ...settings, largePayment: parsed.value });
  };

  const test = async () => {
    setTesting(true);
    setResult((await onTestAlert()) ? 'sent' : 'failed');
    setTesting(false);
  };

  return (
    <Page title="Alerts" subtitle={on ? 'Choose what BirrPulse tells you about' : 'Alerts are off'} onBack={onBack}>
      <Group>
        <SwitchRow
          icon="bell"
          title="Alerts"
          subtitle={on ? 'On' : 'Off'}
          value={on}
          onValueChange={(notificationsEnabled) => onChange({ ...settings, notificationsEnabled })}
          info={{
            title: 'Alerts',
            text: [
              'New messages are noticed straight away while the app is open, and in the background about every 15 minutes or more. Android decides the exact timing, and battery saver can delay it.',
              'Tap a transaction alert to choose its bucket.',
            ],
          }}
        />
      </Group>

      <Group>
        <SwitchRow icon="arrowDown" title="New payments" subtitle="Each payment or deposit as it arrives" value={settings.notifyPayments} disabled={!on} onValueChange={(notifyPayments) => onChange({ ...settings, notifyPayments })} info={{ title: 'New payments', text: 'A notification for each new payment or deposit. If several arrive at once they are combined into one. Moves between your own accounts are never announced.' }} />
        <SwitchRow icon="target" title="Bucket limits" subtitle="At 80% and again at 100% of a limit" value={settings.notifyLimits} disabled={!on} onValueChange={(notifyLimits) => onChange({ ...settings, notifyLimits })} info={{ title: 'Bucket limits', text: 'A warning when a bucket has used 80% of its limit for the period, and another if it goes over. Each is sent once per period.' }} />
        <SwitchRow icon="calendar" title="Bill reminders" subtitle="Before a bill is due, and when it looks unpaid" value={settings.billReminders} disabled={!on} onValueChange={(billReminders) => onChange({ ...settings, billReminders })} info={{ title: 'Bill reminders', text: 'A reminder two days before a bill\'s first due day, and one if its last due day passes with no matching payment. Each is sent once per month.' }} />
      </Group>

      <Group>
        <SwitchRow
          icon="alert"
          title="Large payments"
          subtitle={largeOn ? `${formatEtb(settings.largePayment)} or more` : 'Off'}
          value={largeOn}
          disabled={!on}
          onValueChange={toggleLarge}
          info={{ title: 'Large payments', text: ['A payment of at least this amount always gets its own alert, even when New payments is off or it arrived with others.', 'Quiet hours still apply: it is held and shown when they end.'] }}
        />
      </Group>
      {largeOn && on && (
        <Block title="Alert me from">
          <TextField label="Amount" value={large} onChangeText={typeLarge} keyboardType="decimal-pad" inputMode="decimal" placeholder="5000" suffix="ETB" error={largeParsed.ok ? undefined : largeParsed.error} />
        </Block>
      )}

      <Group>
        <SwitchRow
          icon="moon"
          title="Quiet hours"
          subtitle={quiet ? describeQuiet(quiet) : 'Off'}
          value={!!quiet}
          disabled={!on}
          onValueChange={(v) => onChange({ ...settings, quietHours: v ? DEFAULT_QUIET : null })}
          info={{ title: 'Quiet hours', text: 'Alerts that arrive during these hours are held, not lost, and shown when quiet hours end. Pick a start later than the end for a night, like 10 pm to 7 am.' }}
        />
      </Group>
      {quiet && on && (
        <Block title="Stay quiet">
          <HourStepper label="From" hour={quiet.from} onChange={(h) => onChange({ ...settings, quietHours: withQuietHour(quiet, 'from', h) })} />
          <HourStepper label="To" hour={quiet.to} onChange={(h) => onChange({ ...settings, quietHours: withQuietHour(quiet, 'to', h) })} />
          <AppText variant="caption" color="muted">Quiet from {describeQuiet(quiet)}</AppText>
        </Block>
      )}

      <Block title="Summary" info={{ title: 'Summary', text: ['A short note on how much you spent and what is safe to spend next. Daily comes every evening; Weekly comes on Sunday evening.', 'It is sent from the first check after the hour you choose, so Android timing and battery saver can make it a little later.'] }}>
        <Segmented label="Summary" value={settings.digest} onChange={(digest) => onChange({ ...settings, digest })} options={DIGEST_CHOICES.map((c) => ({ ...c, disabled: !on }))} />
        {settings.digest !== 'OFF' && (
          <>
            <HourStepper label="Send after" hour={settings.digestHour} onChange={(digestHour) => onChange({ ...settings, digestHour })} disabled={!on} />
            <AppText variant="caption" color="muted">{digestHint(settings.digest, settings.digestHour)}</AppText>
          </>
        )}
      </Block>

      <Block title="Check it works" info={{ title: 'Test alert', text: 'Sends a notification right now. If you do not see it, allow notifications for BirrPulse in Android settings, and turn off battery saver for the app so background checks are not delayed.' }}>
        <Button title={testing ? 'Sending…' : 'Send a test alert'} icon="bell" variant="secondary" onPress={test} loading={testing} disabled={!on} />
        {result === 'sent' && <AppText variant="caption" color="muted">Sent. If nothing appeared, check that notifications are allowed for BirrPulse.</AppText>}
        {result === 'failed' && (
          <>
            <AppText variant="caption" color="expense">The alert could not be sent. Notifications may be blocked for BirrPulse.</AppText>
            <Button title="Open app settings" icon="settings" variant="ghost" onPress={() => Linking.openSettings()} />
          </>
        )}
      </Block>
    </Page>
  );
}
