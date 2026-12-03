import { StyleSheet, View } from 'react-native';
import { Suggestion } from '@/application/suggestions';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { Sheet } from '../ui/Sheet';
import { SuggestionCard } from './SuggestionCard';

interface Props {
  visible: boolean;
  onClose: () => void;
  suggestions: readonly Suggestion[];
  onAccept: (s: Suggestion) => void;
  onDismiss: (s: Suggestion) => void;
}

/**
 * Everything BirrPulse noticed and wants a yes or no on, opened from the bell on Home so the cards never crowd the
 * screen. Answering a notice removes it from the list; the sheet stays open for the rest.
 */
export function NoticesSheet({ visible, onClose, suggestions, onAccept, onDismiss }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  return (
    <Sheet visible={visible} onClose={onClose} title="Notices">
      {suggestions.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}><Icon name="bell" size={26} color={colors.accent} /></View>
          <AppText variant="subtitle" align="center" accessibilityRole="header">You're all caught up</AppText>
          <AppText variant="caption" color="muted" align="center">When BirrPulse spots a new bank, a salary, a payback or a bucket rule it can help with, it shows up here.</AppText>
        </View>
      ) : (
        <>
          <View style={styles.intro}>
            <Icon name="sparkle" size={16} color={colors.accent} />
            <AppText variant="caption" color="muted" style={styles.introText}>
              {suggestions.length === 1 ? 'One thing' : `${suggestions.length} things`} BirrPulse worked out from your messages. Nothing changes until you answer, and a No is remembered.
            </AppText>
          </View>
          <SuggestionCard suggestions={suggestions} onAccept={onAccept} onDismiss={onDismiss} showHeader={false} />
        </>
      )}
    </Sheet>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    intro: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingHorizontal: spacing.xs },
    introText: { flex: 1, minWidth: 0 },
    empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
    emptyIcon: { width: 56, height: 56, borderRadius: radius.pill, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  });
