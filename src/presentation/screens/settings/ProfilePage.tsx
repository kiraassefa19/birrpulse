import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { nameExamples, suggestFullName } from '@/application/name-suggestion';
import { cleanFullName, isOwnName } from '@/application/own-name';
import { RawSms } from '@/domain/transaction';
import { spacing, useTheme } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { Group, ListRow } from '../../ui/ListRow';
import { TextField } from '../../ui/TextField';
import { Block, Page, Wrap } from './parts';
import { PageProps } from './types';

export function ProfilePage({ settings, onChange, onBack, messages }: PageProps & { messages: RawSms[] }) {
  const { colors } = useTheme();
  const [name, setName] = useState(settings.fullName);
  const [probe, setProbe] = useState('');
  useEffect(() => setName(settings.fullName), [settings.fullName]);
  const clean = cleanFullName(name);
  const unchanged = clean === settings.fullName;
  const tooShort = name.trim() !== '' && name.trim().split(/\s+/).length < 2;

  // The name banks print on the user's own messages, offered once so nobody has to type it.
  const suggestion = useMemo(() => suggestFullName(messages), [messages]);
  const dismissKey = suggestion ? `name:${suggestion.toLowerCase()}` : '';
  const showSuggestion = !!suggestion && !settings.fullName && !settings.dismissed.includes(dismissKey);

  const examples = useMemo(() => nameExamples(settings.fullName), [settings.fullName]);
  const probeResult = probe.trim() === '' ? null : isOwnName(probe, settings.fullName);

  return (
    <Page
      title="Profile"
      subtitle="Your name, as banks print it"
      onBack={onBack}
      info={{
        title: 'Why your name?',
        text: [
          'Banks print your name on transfers. With your full name, BirrPulse can tell when you move money between your own accounts, even at another bank, so it is not counted as spending or income.',
          'Write it as your bank does, usually your given name, father\'s name and grandfather\'s name.',
        ],
      }}
    >
      <Card>
        <View style={styles.hero}>
          <Avatar name={settings.fullName} size={64} />
          <View style={styles.heroText}>
            <AppText variant="title" numberOfLines={2}>{settings.fullName || 'Add your name'}</AppText>
            <AppText variant="caption" color="muted" numberOfLines={2}>{settings.fullName ? 'Moves to and from this name are treated as your own' : 'So your own transfers are not counted as spending'}</AppText>
          </View>
        </View>
      </Card>

      {showSuggestion && (
        <Card tone="accent">
          <View style={styles.stack}>
            <View style={styles.row}>
              <Icon name="sparkle" size={18} color={colors.accent} />
              <AppText variant="subtitle" numberOfLines={3} style={styles.grow}>Is your name {suggestion}?</AppText>
            </View>
            <AppText variant="caption" color="muted">Your bank messages print it on your own accounts.</AppText>
            <View style={styles.row}>
              <View style={styles.primary}><Button title="Yes, use it" icon="check" onPress={() => onChange({ ...settings, fullName: suggestion! })} /></View>
              <View style={styles.secondary}><Button title="No" variant="ghost" onPress={() => onChange({ ...settings, dismissed: [...settings.dismissed, dismissKey] })} /></View>
            </View>
          </View>
        </Card>
      )}

      <Block title="Full name">
        <TextField
          label="Full name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Selam Tesfaye Kebede"
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          returnKeyType="done"
          error={tooShort ? 'Enter at least two names so it can be matched safely.' : undefined}
          info={{ title: 'How names are matched', text: ['Order and capital letters do not matter. A shorter or longer form that starts with your given name also matches.', 'A relative who shares only your father\'s and grandfather\'s names is never mistaken for you.'] }}
        />
        <Button title={unchanged ? 'Saved' : 'Save name'} variant={unchanged ? 'secondary' : 'primary'} onPress={() => onChange({ ...settings, fullName: clean })} disabled={unchanged || tooShort} />
      </Block>

      {examples.length > 0 && (
        <Block title="These count as you" info={{ title: 'Name forms', text: 'Messages that print your name in any of these ways are recognised as you. Capital letters do not matter.' }}>
          <Wrap>{examples.map((e) => <Chip key={e} label={e} selected onPress={() => setProbe(e)} accessibilityPrefix="Try" />)}</Wrap>
          <TextField label="Check a name from a message" value={probe} onChangeText={setProbe} placeholder="e.g. KEBEDE SELAM" autoCapitalize="characters" />
          {probeResult !== null && (
            <View style={styles.row} accessibilityLiveRegion="polite">
              <Icon name={probeResult ? 'check' : 'close'} size={18} color={probeResult ? colors.income : colors.expense} strokeWidth={2.4} />
              <AppText variant="label" color={probeResult ? 'income' : 'expense'} style={styles.grow}>{probeResult ? 'Counts as you' : 'Not recognised as you'}</AppText>
            </View>
          )}
        </Block>
      )}

      <Group>
        <ListRow icon="shield" tone="accent" title="Stays on this phone" subtitle="Only used to recognise your own name" />
      </Group>
    </Page>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  heroText: { flex: 1, minWidth: 0, gap: 2 },
  stack: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1, minWidth: 0 },
  primary: { flex: 3 },
  secondary: { flex: 2 },
});
