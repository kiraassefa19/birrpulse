import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { ICONS, IconName, Shape } from './icons';
import { useTheme } from '../theme';

interface Props {
  name: IconName;
  size?: number;
  /** A palette role ("accent", "muted") or a raw colour. Defaults to the body text colour. */
  color?: string;
  strokeWidth?: number;
}

/**
 * Decorative by default: the control or label next to an icon carries the meaning, so screen readers skip it.
 */
export function Icon({ name, size = 24, color, strokeWidth = 1.9 }: Props) {
  const { colors } = useTheme();
  const tint = color ? (color in colors ? colors[color as keyof typeof colors] : color) : colors.text;
  const shapes: readonly Shape[] = ICONS[name];

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {shapes.map((s, i) => {
        const common = { stroke: tint, strokeWidth, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
        if ('p' in s) return <Path key={i} d={s.p} {...common} fill={s.fill ? tint : 'none'} />;
        if ('c' in s) return <Circle key={i} cx={s.c[0]} cy={s.c[1]} r={s.c[2]} {...common} fill={s.fill ? tint : 'none'} />;
        return <Rect key={i} x={s.r[0]} y={s.r[1]} width={s.r[2]} height={s.r[3]} rx={s.r[4]} {...common} fill="none" />;
      })}
    </Svg>
  );
}
