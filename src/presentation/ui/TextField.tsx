import { useRef, useState } from 'react';
import { StyleSheet, TextInput, TextInputProps, View } from 'react-native';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from './AppText';
import { InfoButton, InfoContent } from './InfoButton';
import { useReveal } from './keyboard';

interface Props extends Omit<TextInputProps, 'style'> {
  label: string;
  /** Explanation behind an ⓘ next to the label, instead of a paragraph under the field. */
  info?: InfoContent;
  /** A short validation message, shown in red under the field. */
  error?: string;
  /** Keep the label for screen readers but don't draw it, for compact rows where the layout makes the meaning clear. */
  hideLabel?: boolean;
  /** A unit drawn inside the box after the text, such as "%". */
  suffix?: string;
}

/**
 * A labelled text box: the label sits above the field (so it stays visible once you type), 52dp tall, a clear focus
 * ring, an optional unit inside the box, and an optional ⓘ. Errors are announced to screen readers.
 */
export function TextField({ label, info, error, hideLabel, suffix, onFocus, onBlur, ...input }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const [focused, setFocused] = useState(false);
  const wrap = useRef<View>(null);
  const reveal = useReveal();
  return (
    <View ref={wrap} style={styles.wrap}>
      {(!hideLabel || info) && (
        <View style={styles.labelRow}>
          {!hideLabel && <AppText variant="label" color="muted" numberOfLines={1} style={styles.label}>{label}</AppText>}
          {info && <InfoButton {...info} />}
        </View>
      )}
      <View style={[styles.box, focused && styles.focused, !!error && styles.invalid, input.multiline && styles.multiline]}>
        <TextInput
          placeholderTextColor={colors.muted}
          accessibilityLabel={label}
          maxFontSizeMultiplier={1.3}
          {...input}
          onFocus={(e) => {
            setFocused(true);
            reveal?.(wrap.current);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, input.multiline && styles.inputMultiline]}
        />
        {suffix ? <AppText variant="subtitle" color="muted" style={styles.suffix}>{suffix}</AppText> : null}
      </View>
      {error ? <AppText variant="caption" color="expense" accessibilityLiveRegion="polite">{error}</AppText> : null}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    wrap: { gap: spacing.xs + 2 },
    labelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 24 },
    label: { flexShrink: 1 },
    box: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surfaceAlt, paddingHorizontal: spacing.lg },
    input: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16, paddingVertical: spacing.md },
    suffix: { marginLeft: spacing.sm, flexShrink: 0 },
    focused: { borderColor: colors.accent, backgroundColor: colors.surface },
    invalid: { borderColor: colors.expense },
    multiline: { minHeight: 96, alignItems: 'flex-start' },
    inputMultiline: { textAlignVertical: 'top' },
  });
