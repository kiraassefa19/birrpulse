import { Linking, StyleSheet, View } from 'react-native';
import { APP_BUILD, APP_VERSION, BRAND, PRIVACY_POLICY_URL, SUPPORT_EMAIL } from '../../../app-info';
import { Palette, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { BrandMark } from '../../components/BrandMark';
import { Card } from '../../ui/Card';
import { Group, ListRow } from '../../ui/ListRow';
import { Page } from './parts';
import { PageProps } from './types';

const feedbackUrl = () => `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`BirrPulse feedback (v${APP_VERSION}, build ${APP_BUILD})`)}`;

/** Version, privacy and the plain statements a finance app owes its users. Detail sits behind the ⓘ buttons. */
export function AboutPage({ onBack }: PageProps) {
  const { styles } = useThemedStyles(makeStyles);
  return (
    <Page title="About & privacy" subtitle={`Version ${APP_VERSION}`} onBack={onBack}>
      <Card>
        <View style={styles.hero}>
          <BrandMark size={64} />
          <View style={styles.heroText}>
            <AppText variant="title" accessibilityRole="header">{BRAND.name}</AppText>
            <AppText variant="caption" color="muted">{BRAND.tagline}</AppText>
            <AppText variant="caption" color="muted">Version {APP_VERSION} · build {APP_BUILD}</AppText>
          </View>
        </View>
      </Card>

      <AppText variant="overline" color="muted">Your privacy</AppText>
      <Group>
        <ListRow
          icon="shield"
          title="Your data stays on this phone"
          subtitle="Nothing is uploaded"
          info={{ title: 'Your data stays on this phone', text: ['BirrPulse reads bank messages on your phone and keeps what it learns in a private database on the same phone. It has no account, no server and no tracking, and nothing is sent anywhere.', 'It is not copied to cloud backups either. You can delete the saved history any time in Data & sync.'] }}
        />
        <ListRow
          icon="message"
          title="Why it reads your messages"
          subtitle="Only to find your transactions"
          info={{ title: 'Why it reads your messages', text: 'SMS permission lets BirrPulse find messages from your banks and wallets and turn them into transactions, budgets and bills. Messages from other senders are ignored, and you choose which banks are read in Banks & wallets.' }}
        />
        {PRIVACY_POLICY_URL !== '' && <ListRow icon="globe" title="Privacy policy" subtitle="Read the full policy" onPress={() => Linking.openURL(PRIVACY_POLICY_URL)} />}
      </Group>

      <AppText variant="overline" color="muted">Permissions it uses</AppText>
      <Group>
        <ListRow icon="message" title="Read SMS" subtitle="Your bank and wallet alerts" />
        <ListRow icon="bell" title="Notifications" subtitle="New payments, limits and bill reminders" />
      </Group>
      <Button title="Manage permissions" icon="settings" variant="secondary" onPress={() => Linking.openSettings()} />

      <AppText variant="overline" color="muted">Good to know</AppText>
      <Group>
        <ListRow
          icon="info"
          title="Not financial advice"
          subtitle="A tool for tracking, not a bank"
          info={{ title: 'Not financial advice', text: 'BirrPulse shows what your messages say and gives estimates, such as a daily spending allowance. It cannot see money your messages do not mention, and it makes no investment or credit recommendations. Check your bank for official balances.' }}
        />
        <ListRow
          icon="bank"
          title="Not connected to any bank"
          subtitle="Independent app"
          info={{ title: 'Independent app', text: 'BirrPulse is not made by, endorsed by or affiliated with the Commercial Bank of Ethiopia, telebirr, Awash, Dashen, Coop Bank of Oromia or any other bank or wallet. Their names appear only to say whose messages it can read.' }}
        />
      </Group>

      {SUPPORT_EMAIL !== '' && <Button title="Send feedback or report a problem" icon="message" onPress={() => Linking.openURL(feedbackUrl())} />}
    </Page>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
    heroText: { flex: 1, minWidth: 0, gap: 1 },
  });
