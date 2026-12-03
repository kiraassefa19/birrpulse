import { Children, Fragment, ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MIN_TOUCH } from '../layout-rules';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from './AppText';
import { Card } from './Card';
import { Icon } from './Icon';
import { IconName } from './icons';
import { InfoButton, InfoContent } from './InfoButton';

export type RowTone = 'default' | 'accent' | 'warning' | 'danger';

interface Props {
  title: string;
  /** How many lines the subtitle may take before it is cut off. Defaults to 2. */
  subtitleLines?: number;
  /** One short supporting line; longer explanations belong behind `info`. */
  subtitle?: string;
  icon?: IconName;
  /** Replaces the icon tile with your own, such as a bank's picture. */
  leading?: ReactNode;
  tone?: RowTone;
  /** Short value shown on the right, e.g. "3 accounts". */
  value?: string;
  /** Replaces the chevron, e.g. a Switch. */
  trailing?: ReactNode;
  info?: InfoContent;
  onPress?: () => void;
  /** Show a chevron when pressable. Defaults to true. */
  chevron?: boolean;
  accessibilityHint?: string;
}

/**
 * A settings-style row: icon tile, title and subtitle that wrap instead of overlapping, a value, an optional
 * ⓘ, and a chevron or control. At least 60dp tall. Text columns can shrink (minWidth 0), controls never do.
 */
export function ListRow({ title, subtitle, subtitleLines = 2, icon, leading, tone = 'default', value, trailing, info, onPress, chevron = true, accessibilityHint }: Props) {
  const { styles, colors, density } = useThemedStyles(makeStyles);
  const tint = tone === 'accent' ? colors.accent : tone === 'warning' ? colors.warning : tone === 'danger' ? colors.expense : colors.muted;
  const soft = tone === 'accent' ? colors.accentSoft : tone === 'warning' ? colors.warningSoft : tone === 'danger' ? colors.expenseSoft : colors.surfaceAlt;

  const body = (
    <View style={[styles.row, { minHeight: Math.round(60 * density), paddingVertical: Math.round(spacing.sm * density) }]}>
      {leading ? <View style={styles.leading}>{leading}</View> : icon && (
        <View style={[styles.tile, { backgroundColor: soft }]}>
          <Icon name={icon} size={20} color={tint} />
        </View>
      )}
      <View style={styles.text}>
        <AppText variant="subtitle" numberOfLines={2} color={tone === 'danger' ? 'expense' : 'text'}>{title}</AppText>
        {subtitle && <AppText variant="caption" color="muted" numberOfLines={subtitleLines}>{subtitle}</AppText>}
      </View>
      {value && <AppText variant="label" color="muted" numberOfLines={1} style={styles.value}>{value}</AppText>}
      {info && <InfoButton {...info} />}
      {trailing ? <View style={styles.trailing}>{trailing}</View> : onPress && chevron ? <Icon name="chevronRight" size={20} color={colors.muted} /> : null}
    </View>
  );

  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={[title, value, subtitle].filter(Boolean).join(', ')} accessibilityHint={accessibilityHint} android_ripple={{ color: `${colors.text}14` }} style={({ pressed }) => pressed && styles.pressed}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

/** Rows in one rounded surface, separated by hairlines that start after the icon tile. */
export function Group({ children }: { children: ReactNode }) {
  const { styles } = useThemedStyles(makeStyles);
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <Card padding="none">
      {rows.map((row, i) => (
        <Fragment key={i}>
          {i > 0 && <View style={styles.divider} />}
          {row}
        </Fragment>
      ))}
    </Card>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
    leading: { flexShrink: 0 },
    tile: { width: 40, height: 40, borderRadius: radius.md - 2, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    text: { flex: 1, minWidth: 0, gap: 2, paddingVertical: spacing.xs },
    value: { flexShrink: 1, maxWidth: '38%', textAlign: 'right' },
    trailing: { flexShrink: 0, minHeight: MIN_TOUCH, justifyContent: 'center' },
    pressed: { backgroundColor: colors.surfaceAlt, opacity: 0.92 },
    divider: { height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.border, marginLeft: spacing.lg + 40 + spacing.md },
  });
