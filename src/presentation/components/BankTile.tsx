import { Image, StyleSheet, View } from 'react-native';
import { BUNDLED_LOGO_IDS } from '@/application/bank-logo-ids.generated';
import { initialsOf, shippedLogoKey, TILE_TEXT, tileColor } from '@/application/widget-data';
import { bankImageUri } from '@/infrastructure/widget/bank-images';
import { BANK_LOGOS } from '../bank-logos.generated';
import { useConfig } from '../config-context';
import { AppText } from '../ui/AppText';

/**
 * A bank's mark: the user's own picture when they chose one, otherwise its initials on a coloured tile (the same tile
 * the home-screen widget draws). It deliberately never uses a bank's real logo.
 */
export function BankTile({ providerId, kind, accountName, size = 36, radius }: { providerId: string; /** A wallet account uses its own logo when the app has one (Coop's EBirr). */ kind?: 'wallet' | 'bank'; /** The name the user gave the account; "Apollo virtual card" gets the Apollo logo. */ accountName?: string; size?: number; radius?: number }) {
  const { providers } = useConfig();
  const provider = providers.find((p) => p.id === providerId);
  const round = radius ?? size / 2;
  if (provider?.image) {
    return <Image source={{ uri: bankImageUri(provider.image) }} style={{ width: size, height: size, borderRadius: round }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />;
  }
  // The picture the user chose wins; otherwise the logo that ships with the app, unless they asked for initials.
  const logoKey = shippedLogoKey(provider, BUNDLED_LOGO_IDS, kind, accountName);
  if (logoKey && BANK_LOGOS[logoKey] !== undefined) {
    return <Image source={BANK_LOGOS[logoKey]} style={{ width: size, height: size, borderRadius: round }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />;
  }
  return (
    <View style={[styles.tile, { width: size, height: size, borderRadius: round, backgroundColor: tileColor(providerId) }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <AppText variant="caption" tight color={TILE_TEXT} style={{ fontSize: Math.max(10, size * 0.34), fontWeight: '800' }}>{initialsOf(provider?.label ?? providerId)}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({ tile: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 } });
