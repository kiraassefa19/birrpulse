import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND } from '../../app-info';
import { ONBOARDING_STEPS, SAMPLE_MESSAGE, sampleTransaction, STEP } from '@/application/onboarding';
import { BUCKET_TEMPLATES, bucketIcon, BucketTemplate } from '@/domain/budget';
import { BrandMark } from '../components/BrandMark';
import { TransactionRow } from '../components/TransactionRow';
import { useLayout } from '../layout';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { FadeIn } from '../ui/FadeIn';
import { Icon } from '../ui/Icon';
import { IconName } from '../ui/icons';
import { Group, ListRow } from '../ui/ListRow';

interface Props {
  onAllow: () => void;
  onDemo: () => void;
  denied: boolean;
  busy: boolean;
  /** The bucket plan in use, if it is still one of the templates. */
  template?: BucketTemplate['id'];
  onPickTemplate: (t: BucketTemplate) => void;
}

const POINT_ICONS: readonly IconName[] = ['sparkle', 'swap', 'target'];

const PRIVACY: ReadonlyArray<{ icon: IconName; title: string; subtitle: string }> = [
  { icon: 'message', title: 'Only bank messages', subtitle: 'Chats and other senders are ignored' },
  { icon: 'shield', title: 'Read on this phone only', subtitle: 'No account, no cloud, nothing is sent out' },
  { icon: 'trash', title: 'You stay in control', subtitle: 'Delete saved history or revoke access any time' },
];

/**
 * First run, in three short steps: what the app does, how a message becomes a transaction (shown with a real example),
 * and why it asks for SMS access. If access is declined it says exactly how to turn it on. Scrolls on short screens.
 */
export function OnboardingScreen({ onAllow, onDemo, denied, busy, template, onPickTemplate }: Props) {
  const { styles, colors, legible } = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { contentStyle, gutter } = useLayout();
  const [step, setStep] = useState(0);
  const last = step === ONBOARDING_STEPS - 1;
  const example = sampleTransaction();

  // A declined permission lands on the last step, where the explanation and the way forward are.
  const shown = denied ? ONBOARDING_STEPS - 1 : step;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.root, contentStyle, { padding: gutter + 8, paddingBottom: gutter + 8 + insets.bottom }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.top}>
        <View style={styles.dots} accessible accessibilityRole="progressbar" accessibilityLabel={`Step ${shown + 1} of ${ONBOARDING_STEPS}`} accessibilityValue={{ min: 1, max: ONBOARDING_STEPS, now: shown + 1 }}>
          {Array.from({ length: ONBOARDING_STEPS }, (_, i) => <View key={i} style={[styles.dot, i === shown && styles.dotOn, i < shown && styles.dotDone]} />)}
        </View>
        {shown < ONBOARDING_STEPS - 1 ? <Button title="Skip" variant="ghost" onPress={() => setStep(ONBOARDING_STEPS - 1)} />
          // Skipping lands here, so the earlier steps (and the budget choice) stay one tap away.
          : !denied && !busy && <Button title="Back" variant="ghost" onPress={() => setStep(ONBOARDING_STEPS - 2)} />}
      </View>

      <FadeIn key={shown}>
        {shown === STEP.WELCOME && (
          <View style={styles.stepBody}>
            <View style={styles.hero}>
              <View style={styles.logo}><BrandMark size={92} /></View>
              <AppText variant="display" align="center" accessibilityRole="header">{BRAND.name}</AppText>
              <AppText variant="subtitle" color="muted" align="center">{BRAND.tagline}.</AppText>
            </View>
            <Group>
              {BRAND.points.map((point, i) => <ListRow key={point.title} icon={POINT_ICONS[i]!} tone="accent" title={point.title} subtitle={point.text} />)}
            </Group>
          </View>
        )}

        {shown === STEP.EXAMPLE && (
          <View style={styles.stepBody}>
            <View style={styles.heading}>
              <AppText variant="headline" align="center" accessibilityRole="header">Messages in, clear transactions out</AppText>
              <AppText variant="body" color="muted" align="center">Here is a real example of what happens.</AppText>
            </View>
            <View style={styles.sms} accessible accessibilityLabel={`The bank message: ${SAMPLE_MESSAGE.body}`}>
              <View style={styles.smsHead}>
                <Icon name="message" size={16} color={colors.muted} />
                <AppText variant="caption" color="muted">Message from {SAMPLE_MESSAGE.sender}</AppText>
              </View>
              <AppText variant="caption" numberOfLines={5}>{SAMPLE_MESSAGE.body}</AppText>
            </View>
            <View style={styles.arrow}><Icon name="arrowDown" size={22} color={colors.accent} strokeWidth={2.4} /></View>
            {example && (
              <Card padding="none">
                <View style={styles.exampleRow}><TransactionRow tx={example} /></View>
              </Card>
            )}
            <AppText variant="caption" color="muted" align="center">Amount, who you paid, your balance and the time are all worked out for you. This is only an example.</AppText>
          </View>
        )}

        {shown === STEP.BUDGET && (
          <View style={styles.stepBody}>
            <View style={styles.heading}>
              <AppText variant="headline" align="center" accessibilityRole="header">How do you want to budget?</AppText>
              <AppText variant="body" color="muted" align="center">Pick a starting point. You can change it any time in Settings.</AppText>
            </View>
            <View style={styles.savingNote} accessible accessibilityLabel="Equb and savings count as saving, not spending.">
              <Icon name="piggy" size={20} color={colors.accent} />
              <AppText variant="caption" style={styles.noticeText}>Equb and Savings count as saving, not spending.</AppText>
            </View>
            <View style={styles.choices}>
              {BUCKET_TEMPLATES.map((t) => {
                const on = template === t.id;
                return (
                  <Card key={t.id} tone={on ? 'accent' : 'default'} padding="md" onPress={() => onPickTemplate(t)} accessibilityLabel={`${on ? 'Selected: ' : ''}${t.label}. ${t.hint}`}>
                    <View style={styles.choice}>
                      <View style={styles.choiceHead}>
                        <AppText variant="subtitle" style={styles.choiceTitle}>{t.label}</AppText>
                        <Icon name={on ? 'check' : 'chevronRight'} size={20} color={on ? colors.accent : colors.muted} strokeWidth={on ? 2.6 : 1.9} />
                      </View>
                      <AppText variant="caption" color="muted">{t.hint}</AppText>
                      <View style={styles.choiceIcons}>
                        {t.buckets.map((b) => (
                          <View key={b.id} style={[styles.choiceIcon, { backgroundColor: `${b.color}26` }]}>
                            <Icon name={bucketIcon(b)} size={14} color={legible(b.color)} strokeWidth={2.2} />
                          </View>
                        ))}
                      </View>
                    </View>
                  </Card>
                );
              })}
            </View>
          </View>
        )}

        {shown === STEP.ACCESS && (
          <View style={styles.stepBody}>
            <View style={styles.heading}>
              <AppText variant="headline" align="center" accessibilityRole="header">Allow reading your messages</AppText>
              <AppText variant="body" color="muted" align="center">{BRAND.name} reads your bank alerts to build your budget. You can still look around first.</AppText>
            </View>
            <Group>
              {PRIVACY.map((p) => <ListRow key={p.title} icon={p.icon} tone="accent" title={p.title} subtitle={p.subtitle} />)}
            </Group>
            {denied && (
              <Card tone="warning" padding="md">
                <View style={styles.denied}>
                  <View style={styles.notice}>
                    <Icon name="alert" size={20} color={colors.warning} />
                    <AppText variant="label" style={styles.noticeText}>SMS access was declined, so there is nothing to read yet.</AppText>
                  </View>
                  <AppText variant="caption" color="muted">Open the app's settings, choose Permissions, then SMS, and allow it. Come back and tap Allow again.</AppText>
                  <Button title="Open app settings" icon="settings" variant="secondary" onPress={() => Linking.openSettings()} />
                </View>
              </Card>
            )}
          </View>
        )}
      </FadeIn>

      <View style={styles.actions}>
        {last || denied ? (
          <>
            <Button title={busy ? 'Reading messages…' : denied ? 'Try allowing again' : 'Allow SMS access'} size="lg" icon="message" onPress={onAllow} loading={busy} />
            <Button title="Explore with sample data" variant="ghost" onPress={onDemo} />
          </>
        ) : (
          <>
            <Button title={step === 0 ? 'Get started' : 'Continue'} size="lg" onPress={() => setStep((s) => Math.min(s + 1, ONBOARDING_STEPS - 1))} />
            {step > 0 ? <Button title="Back" variant="ghost" onPress={() => setStep((s) => Math.max(s - 1, 0))} /> : <Button title="Explore with sample data" variant="ghost" onPress={onDemo} />}
          </>
        )}
      </View>
    </ScrollView>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    scroll: { backgroundColor: colors.bg },
    root: { flexGrow: 1, gap: spacing.xl, justifyContent: 'space-between' },
    top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
    dots: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    dot: { height: 8, width: 8, borderRadius: 4, backgroundColor: colors.border },
    dotOn: { width: 24, backgroundColor: colors.accent },
    dotDone: { backgroundColor: `${colors.accent}88` },
    stepBody: { gap: spacing.xl },
    hero: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg },
    logo: { alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
    heading: { gap: spacing.sm },
    sms: { backgroundColor: colors.surfaceAlt, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm },
    smsHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    arrow: { alignItems: 'center' },
    exampleRow: { paddingHorizontal: spacing.md },
    denied: { gap: spacing.md },
    savingNote: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.accentSoft, borderRadius: radius.lg, padding: spacing.md },
    actions: { gap: spacing.md },
    notice: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
    noticeText: { flex: 1, minWidth: 0, fontWeight: '500', lineHeight: 19 },
    choices: { gap: spacing.md },
    choice: { gap: spacing.sm },
    choiceHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    choiceTitle: { flex: 1, minWidth: 0 },
    choiceIcons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    choiceIcon: { width: 26, height: 26, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  });
