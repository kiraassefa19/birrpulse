import { StyleSheet, View } from 'react-native';
import { MoneyText } from '@/application/longer-view';
import { useConfig } from '../config-context';
import { Palette, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { IconName } from '../ui/icons';

/** Whole-birr text for sentences and spoken labels, masked like the Amount component when the user hides amounts. */
export function useBirr(): MoneyText {
  const { hideAmounts } = useConfig();
  return (v) => (hideAmounts ? '•••• ETB' : `${Math.round(v / 100).toLocaleString('en-US')} ETB`);
}

/** What is missing, in a sentence, for views that need more history than the person has. */
export function NeedsMore({ icon = 'insights', title, text }: { icon?: IconName; title: string; text: string }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  return (
    <View style={styles.empty}>
      <Icon name={icon} size={28} color={colors.muted} />
      <AppText variant="subtitle" align="center">{title}</AppText>
      <AppText variant="caption" color="muted" align="center">{text}</AppText>
    </View>
  );
}

const makeStyles = (_colors: Palette) => StyleSheet.create({ empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg } });
