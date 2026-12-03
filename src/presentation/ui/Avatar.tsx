import { StyleSheet, View } from 'react-native';
import { Palette, useThemedStyles } from '../theme';
import { AppText } from './AppText';
import { initials } from './initials';

export function Avatar({ name, size = 44 }: { name?: string; size?: number }) {
  const { styles } = useThemedStyles(makeStyles);
  const text = initials(name);
  return (
    <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <AppText variant="label" color="accent" style={{ fontSize: size * 0.34, fontWeight: '800' }}>{text || '•'}</AppText>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({ circle: { backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', flexShrink: 0 } });
