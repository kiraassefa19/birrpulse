import Svg, { Circle, Polyline } from 'react-native-svg';
import { useTheme } from '../theme';

/** The BirrPulse mark: a coin ring with a pulse line through it, drawn in the theme's colours (the same shape as the app icon). */
export function BrandMark({ size = 64 }: { size?: number }) {
  const { colors } = useTheme();
  // The pulse spans the middle 60% of the ring; the points match the icon artwork (scripts/make-icons.py).
  const points = [[0, 0], [0.26, 0], [0.38, -0.2], [0.5, 0.2], [0.62, -0.34], [0.74, 0.12], [0.82, 0], [1, 0]]
    .map(([px, py]) => `${20 + px! * 60},${50 + py! * 50}`)
    .join(' ');
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Circle cx={50} cy={50} r={44} fill="none" stroke={colors.accent} strokeWidth={8.5} />
      <Polyline points={points} fill="none" stroke={colors.text} strokeWidth={6.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
