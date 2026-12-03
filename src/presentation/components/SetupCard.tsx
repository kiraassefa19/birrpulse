import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { cleanFullName } from '@/application/own-name';
import { nextStep, progress, SetupStep, SetupTarget } from '@/application/setup-steps';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { InfoButton } from '../ui/InfoButton';

interface Props {
  steps: readonly SetupStep[];
  onOpen: (target: SetupTarget) => void;
  onDismiss: () => void;
  /** Saves the user's full name straight from the card. */
  onSaveName: (name: string) => void;
}

/** A short guided checklist on Home. Shows only the next thing to do, and goes away when finished or dismissed. */
export function SetupCard({ steps, onOpen, onDismiss, onSaveName }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const [name, setName] = useState('');
  const next = nextStep(steps);
  const { done, total } = progress(steps);
  if (!next) return null;
  const nameOk = cleanFullName(name).split(' ').filter(Boolean).length >= 2;

  return (
    <Card tone="accent">
      <View style={styles.stack}>
        <View style={styles.head}>
          <AppText variant="overline" color="accent" numberOfLines={1} style={styles.headText}>Finish setting up</AppText>
          <AppText variant="caption" color="muted" accessibilityLabel={`${done} of ${total} steps done`}>{done} of {total}</AppText>
        </View>

        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {steps.map((s) => <View key={s.id} style={[styles.dot, s.done && { backgroundColor: colors.accent }]} />)}
        </View>

        <View style={styles.titleRow}>
          <AppText variant="title" numberOfLines={2} style={styles.title}>{next.title}</AppText>
          <InfoButton title={next.title} text={next.hint} />
        </View>

        {next.id === 'profile' && (
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Your full name, as your bank writes it"
            placeholderTextColor={colors.muted}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            returnKeyType="done"
            onSubmitEditing={() => nameOk && onSaveName(cleanFullName(name))}
            style={styles.input}
            accessibilityLabel="Your full name"
          />
        )}

        <View style={styles.actions}>
          <View style={styles.primary}>
            {next.id === 'profile' ? <Button title="Save name" onPress={() => onSaveName(cleanFullName(name))} disabled={!nameOk} /> : <Button title="Do this now" onPress={() => onOpen(next.id)} />}
          </View>
          <View style={styles.secondary}><Button title="Not now" variant="ghost" onPress={onDismiss} /></View>
        </View>
      </View>
    </Card>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
    headText: { flex: 1, minWidth: 0 },
    dots: { flexDirection: 'row', gap: spacing.xs + 2 },
    dot: { flex: 1, height: 6, borderRadius: radius.pill, backgroundColor: colors.surfaceHigh },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    title: { flex: 1, minWidth: 0 },
    input: { backgroundColor: colors.surface, color: colors.text, borderRadius: radius.md, paddingHorizontal: spacing.lg, minHeight: 52, fontSize: 16, borderWidth: 1, borderColor: colors.border },
    actions: { flexDirection: 'row', gap: spacing.md },
    primary: { flex: 3 },
    secondary: { flex: 2 },
  });
