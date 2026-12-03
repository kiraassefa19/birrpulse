import { StyleSheet, View } from 'react-native';
import { BRAND } from '../../app-info';
import { BankTile } from '../components/BankTile';
import { BrandMark } from '../components/BrandMark';
import { useConfig } from '../config-context';
import { Palette, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { FadeIn } from '../ui/FadeIn';

/**
 * What shows while the saved history loads, right after the system's own launch screen: the mark, the name, and the
 * banks being read, each with its logo or initials tile. It follows the light or dark theme.
 */
export function LaunchScreen() {
  const { styles } = useThemedStyles(makeStyles);
  const { providers } = useConfig();
  const banks = providers.filter((p) => p.enabled).slice(0, 6);
  return (
    <View style={styles.root} accessible accessibilityLabel={`${BRAND.name}. Loading your transactions.`}>
      <FadeIn>
        <View style={styles.brand}>
          <BrandMark size={104} />
          <AppText variant="display" align="center" accessibilityRole="header">{BRAND.name}</AppText>
          <AppText variant="subtitle" color="muted" align="center">{BRAND.tagline}</AppText>
        </View>
      </FadeIn>
      {banks.length > 0 && (
        <FadeIn index={2}>
          <View style={styles.banks}>
            <AppText variant="caption" color="muted" align="center">Reading messages from</AppText>
            <View style={styles.tiles}>
              {banks.map((b) => <BankTile key={b.id} providerId={b.id} size={44} radius={14} />)}
            </View>
          </View>
        </FadeIn>
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: spacing.xxl * 1.5, padding: spacing.xl },
    brand: { alignItems: 'center', gap: spacing.sm },
    banks: { alignItems: 'center', gap: spacing.md },
    tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.md },
  });
