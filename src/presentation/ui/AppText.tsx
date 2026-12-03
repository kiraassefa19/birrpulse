import { Text, TextProps, TextStyle } from 'react-native';
import { FONT_SCALE_CAP, FONT_SCALE_CAP_TIGHT, tabularNums, type, TypeVariant } from '../typography';
import { Palette, useTheme } from '../theme';

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  /** A palette role ("muted", "expense") or a raw colour. */
  color?: keyof Palette | (string & {});
  align?: TextStyle['textAlign'];
  /** Digits keep a fixed width, so amounts line up and don't jiggle. */
  tabular?: boolean;
  /** For text that must stay on one line (buttons, chips, tabs): scales less with large system fonts. */
  tight?: boolean;
}

/** The app's one text component: a type scale, theme-aware colours, and a cap on system font scaling. */
export function AppText({ variant = 'body', color = 'text', align, tabular, tight, style, ...rest }: AppTextProps) {
  const { colors } = useTheme();
  const resolved = color in colors ? colors[color as keyof Palette] : color;
  return (
    <Text
      maxFontSizeMultiplier={tight ? FONT_SCALE_CAP_TIGHT : FONT_SCALE_CAP}
      {...rest}
      style={[type[variant], tabular && tabularNums, { color: resolved }, align && { textAlign: align }, style]}
    />
  );
}
