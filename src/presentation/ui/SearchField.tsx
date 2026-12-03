import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { MIN_TOUCH } from '../layout-rules';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { Icon } from './Icon';

interface Props {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
}

/** A search box with a leading icon and a clear button that appears once there is text. */
export function SearchField({ value, onChangeText, placeholder }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  return (
    <View style={styles.box}>
      <Icon name="search" size={20} color={colors.muted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={styles.input}
        returnKeyType="search"
        autoCorrect={false}
        accessibilityLabel={placeholder}
        maxFontSizeMultiplier={1.3}
      />
      {value !== '' && (
        <Pressable onPress={() => onChangeText('')} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} style={styles.clear}>
          <Icon name="close" size={18} color={colors.muted} />
        </Pressable>
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    box: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingLeft: spacing.lg, paddingRight: spacing.xs, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.border },
    input: { flex: 1, minWidth: 0, color: colors.text, fontSize: 15, paddingVertical: spacing.md },
    clear: { width: MIN_TOUCH - 6, height: MIN_TOUCH - 6, alignItems: 'center', justifyContent: 'center' },
  });
