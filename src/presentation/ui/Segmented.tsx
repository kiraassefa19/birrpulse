import { Pressable, StyleSheet, View } from 'react-native';
import { MIN_TOUCH } from '../layout-rules';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from './AppText';

export interface SegmentOption<T extends string> {
  key: T;
  label: string;
  disabled?: boolean;
}

interface Props<T extends string> {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (key: T) => void;
  /** Read before the options, e.g. "Appearance". */
  label: string;
}

/** Two to four mutually exclusive choices sharing one row, each taking an equal share and never wrapping. */
export function Segmented<T extends string>({ options, value, onChange, label }: Props<T>) {
  const { styles } = useThemedStyles(makeStyles);
  return (
    <View style={styles.track} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            disabled={o.disabled}
            onPress={() => onChange(o.key)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, disabled: !!o.disabled }}
            style={({ pressed }) => [styles.segment, on && styles.on, pressed && !on && styles.pressed, o.disabled && styles.off]}
          >
            <AppText variant="label" tight numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} color={on ? 'text' : 'muted'} style={on && styles.onText}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    track: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: radius.pill, padding: 4, gap: 2 },
    segment: { flex: 1, minHeight: MIN_TOUCH - 4, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm },
    pressed: { backgroundColor: colors.surfaceHigh },
    on: { backgroundColor: colors.surface, shadowColor: 'black', shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.border },
    onText: { fontWeight: '800' },
    off: { opacity: 0.4 },
  });
