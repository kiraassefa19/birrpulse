import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ACCENTS_KEYS } from '@/application/personalization';
import { LOCK_OPTIONS } from '@/application/privacy';
import { todayLine } from '@/application/calendar-sample';
import { CALENDAR_MODES } from '@/application/ethiopian-calendar';
import { WIDGET_AMOUNT_CHOICES } from '@/application/widget-data';
import { canUseDeviceLock } from '@/infrastructure/security/device-lock';
import { ACCENTS, makePalette } from '../../theme-tokens';
import { Palette, radius, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Chip } from '../../ui/Chip';
import { Group } from '../../ui/ListRow';
import { Icon } from '../../ui/Icon';
import { OptionRow } from '../../ui/OptionRow';
import { Segmented } from '../../ui/Segmented';
import { Block, Page, SwitchRow, Wrap } from './parts';
import { PageProps } from './types';

type Mode = 'system' | 'light' | 'dark';
const MODES: ReadonlyArray<{ key: Mode; label: string }> = [
  { key: 'system', label: 'Match phone' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
];

/** A small picture of the app in one theme: the page, a card, and a line in the accent colour. */
function MiniScreen({ scheme, accent }: { scheme: 'light' | 'dark'; accent: PageProps['settings']['accent'] }) {
  const p = makePalette(scheme, accent);
  return (
    <View style={[styles.mini, { backgroundColor: p.bg }]}>
      <View style={[styles.miniCard, { backgroundColor: p.surface, borderColor: p.border }]}>
        <View style={[styles.miniLine, { backgroundColor: p.text, width: '60%' }]} />
        <View style={[styles.miniLine, { backgroundColor: p.accent, width: '85%', height: 6 }]} />
      </View>
    </View>
  );
}

export function AppearancePage({ settings, onChange, onBack }: PageProps) {
  const { colors, scheme } = useThemedStyles(makeStyles);
  const [canLock, setCanLock] = useState<boolean | null>(null);
  useEffect(() => {
    canUseDeviceLock().then(setCanLock);
  }, []);

  const lockOn = settings.appLock !== 'OFF';

  return (
    <Page title="Appearance & privacy" subtitle="How the app looks and who can see your money" onBack={onBack}>
      <AppText variant="overline" color="muted">Look</AppText>

      <Block title="Theme" info={{ title: 'Theme', text: 'Match your phone\'s light or dark setting, or choose one yourself.' }}>
        <View style={styles.themes} accessibilityRole="radiogroup">
          {MODES.map((m) => {
            const on = settings.themeMode === m.key;
            return (
              <Pressable
                key={m.key}
                onPress={() => onChange({ ...settings, themeMode: m.key })}
                accessibilityRole="radio"
                accessibilityLabel={m.label}
                accessibilityState={{ selected: on }}
                style={[styles.theme, { borderColor: on ? colors.accent : colors.border }]}
              >
                {m.key === 'system' ? (
                  <View style={styles.split}>
                    <View style={styles.half}><MiniScreen scheme="light" accent={settings.accent} /></View>
                    <View style={styles.half}><MiniScreen scheme="dark" accent={settings.accent} /></View>
                  </View>
                ) : (
                  <MiniScreen scheme={m.key} accent={settings.accent} />
                )}
                <View style={styles.themeLabel}>
                  {on && <Icon name="check" size={14} color={colors.accent} strokeWidth={2.8} />}
                  <AppText variant="label" tight color={on ? 'accent' : 'text'}>{m.label}</AppText>
                </View>
              </Pressable>
            );
          })}
        </View>
      </Block>

      <Block title="Accent colour" info={{ title: 'Accent colour', text: 'The main colour used for buttons, highlights and progress. Every choice is tuned to stay easy to read in both light and dark themes.' }}>
        <View style={styles.swatches}>
          {ACCENTS_KEYS.map((key) => {
            const on = settings.accent === key;
            const tint = ACCENTS[key][scheme].accent;
            return (
              <Pressable
                key={key}
                onPress={() => onChange({ ...settings, accent: key })}
                accessibilityRole="radio"
                accessibilityLabel={ACCENTS[key].label}
                accessibilityState={{ selected: on }}
                style={[styles.swatchHit, on && { borderColor: tint }]}
              >
                <View style={[styles.swatch, { backgroundColor: tint }]}>{on && <Icon name="check" size={20} color={ACCENTS[key][scheme].accentText} strokeWidth={2.8} />}</View>
              </Pressable>
            );
          })}
        </View>
        <AppText variant="caption" color="muted">{ACCENTS[settings.accent].label}</AppText>
      </Block>

      <Block title="Density" info={{ title: 'Density', text: 'Compact tightens spacing so more fits on screen. Buttons and rows stay large enough to tap comfortably.' }}>
        <Segmented label="Density" value={settings.density} onChange={(density) => onChange({ ...settings, density })} options={[{ key: 'comfortable', label: 'Comfortable' }, { key: 'compact', label: 'Compact' }]} />
      </Block>

      <Block title="Calendar" info={{ title: 'Calendar', text: ['Choose how dates are written everywhere in the app: Gregorian, or the Ethiopian calendar in English or Amharic letters.', 'Only the way dates are written changes. Amounts, your bank messages and exported files stay exactly as they are.'] }}>
        <View style={styles.calendars} accessibilityRole="radiogroup" accessibilityLabel="Calendar">
          {CALENDAR_MODES.map((m) => (
            <OptionRow key={m.key} title={m.label} subtitle={m.example} selected={settings.calendar === m.key} onPress={() => onChange({ ...settings, calendar: m.key })} />
          ))}
        </View>
        <AppText variant="caption" color="muted" accessibilityLiveRegion="polite">{todayLine(new Date(), settings.calendar)}</AppText>
      </Block>

      <AppText variant="overline" color="muted">Privacy</AppText>

      <Group>
        <SwitchRow
          icon="eyeOff"
          title="Hide amounts"
          subtitle="Mask every amount on screen"
          value={settings.hideAmounts}
          onValueChange={(hideAmounts) => onChange({ ...settings, hideAmounts })}
          info={{ title: 'Hide amounts', text: 'Replaces every amount with dots, handy in public. The eye button on Home switches it too.' }}
        />
        <SwitchRow
          icon="bell"
          title="Hide amounts in notifications"
          subtitle="Nothing private on your lock screen"
          value={settings.hideInNotifications}
          onValueChange={(hideInNotifications) => onChange({ ...settings, hideInNotifications })}
          info={{ title: 'Notifications', text: 'Alerts such as "Spent 500.00 ETB" show dots instead of the amount, so someone glancing at your lock screen learns nothing. Tapping an alert still opens the transaction.' }}
        />
        <SwitchRow
          icon="eyeOff"
          title="Block screenshots"
          subtitle="Also hides the app in recent apps"
          value={settings.blockScreenshots}
          onValueChange={(blockScreenshots) => onChange({ ...settings, blockScreenshots })}
          info={{ title: 'Block screenshots', text: 'Stops screenshots and screen recording of BirrPulse, and shows a blank preview in the recent-apps view. Turn it off if you want to share screenshots.' }}
        />
      </Group>

      <Block title="Lock the app" info={{ title: 'App lock', text: ['Asks for your fingerprint, face or phone PIN before showing BirrPulse, on a fresh start and after you have been away for the time you choose.', '"Right away" still allows 5 seconds, because system screens such as the photo picker or a permission prompt take you out of the app for a moment. It uses your phone\'s own lock; BirrPulse never sees or stores it.'] }}>
        <Wrap>
          {LOCK_OPTIONS.map((o) => (
            <Chip
              key={o.key}
              label={o.label}
              selected={settings.appLock === o.key}
              accessibilityPrefix="Lock"
              onPress={() => (o.key === 'OFF' || canLock ? onChange({ ...settings, appLock: o.key }) : undefined)}
            />
          ))}
        </Wrap>
        {canLock === false && !lockOn && <AppText variant="caption" color="warning">Set a screen lock (PIN, pattern or fingerprint) in Android settings first.</AppText>}
      </Block>

      <Block title="Widgets" info={{ title: 'Amounts on widgets', text: 'Anyone who sees your home screen can see a widget. Choose whether amounts start hidden. The Show / Hide button on a widget reveals them for a moment either way.' }}>
        <Segmented label="Amounts on widgets" value={settings.widgetAmounts} onChange={(widgetAmounts) => onChange({ ...settings, widgetAmounts })} options={WIDGET_AMOUNT_CHOICES.map((c) => ({ key: c.key, label: c.label }))} />
      </Block>
    </Page>
  );
}

const makeStyles = (_colors: Palette) => StyleSheet.create({});

const styles = StyleSheet.create({
  calendars: { gap: spacing.sm },
  themes: { flexDirection: 'row', gap: spacing.md },
  theme: { flex: 1, minWidth: 0, borderWidth: 2, borderRadius: radius.lg, padding: spacing.sm, gap: spacing.sm },
  themeLabel: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 24 },
  mini: { height: 64, borderRadius: radius.md, padding: 8, justifyContent: 'center', overflow: 'hidden' },
  miniCard: { borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 8, padding: 6, gap: 5 },
  miniLine: { height: 5, borderRadius: 3 },
  split: { flexDirection: 'row', height: 64, borderRadius: radius.md, overflow: 'hidden' },
  half: { flex: 1 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  swatchHit: { width: 56, height: 56, borderRadius: radius.pill, borderWidth: 2.5, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
