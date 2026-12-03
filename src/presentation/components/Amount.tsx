import { StyleProp, StyleSheet, Text, TextStyle } from 'react-native';
import { spokenAmount } from '@/application/format';
import { Santim } from '@/domain/money';
import { useConfig } from '../config-context';
import { Palette, useThemedStyles } from '../theme';
import { FONT_SCALE_CAP, tabularNums } from '../typography';

interface Props {
  value: Santim;
  /** Font size of the main digits. Santim and the currency are drawn smaller around it. */
  size?: number;
  color?: string;
  sign?: boolean;
  /**
   * Keep the amount on one line by shrinking it a little when the space is tight. Use it on big numbers and in rows,
   * not when the amount sits inside a sentence.
   */
  fit?: boolean;
  /** Draw "ETB" after the number. Turn off where every amount is in birr and space is tight, like list rows. */
  unit?: boolean;
  /** Draw the santim. Turn off for totals where whole birr are enough. */
  cents?: boolean;
  style?: StyleProp<TextStyle>;
}

/** An amount with tabular digits, quieter santim, and "ETB" after the number. Read aloud as words. */
export function Amount({ value, size = 16, color: colorProp, sign = false, fit = false, unit = true, cents = true, style }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { hideAmounts } = useConfig();
  const color = colorProp ?? colors.text;
  const fitProps = fit ? ({ numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.6 } as const) : {};
  const base = [tabularNums, { color, fontSize: size, fontWeight: '700' as const }, style];

  if (hideAmounts) {
    return (
      <Text {...fitProps} maxFontSizeMultiplier={FONT_SCALE_CAP} style={base} accessibilityLabel="Amount hidden">
        ••••{unit && <Text style={[styles.currency, { fontSize: size * 0.6 }]}> ETB</Text>}
      </Text>
    );
  }

  const abs = Math.abs(value);
  const whole = (cents ? Math.floor(abs / 100) : Math.round(abs / 100)).toLocaleString('en-US');
  const frac = String(abs % 100).padStart(2, '0');
  const prefix = value < 0 ? '−' : sign && value > 0 ? '+' : '';

  return (
    <Text {...fitProps} maxFontSizeMultiplier={FONT_SCALE_CAP} style={base} accessibilityLabel={`${value > 0 && sign ? 'plus ' : ''}${spokenAmount(value)}`}>
      {prefix}
      {whole}
      {cents && <Text style={{ fontSize: size * 0.65, color: colors.muted, fontWeight: '600' }}>.{frac}</Text>}
      {unit && <Text style={[styles.currency, { fontSize: size * 0.6 }]}> ETB</Text>}
    </Text>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({ currency: { color: colors.muted, fontWeight: '600' } });
