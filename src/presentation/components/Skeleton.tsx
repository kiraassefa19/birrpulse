import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View } from 'react-native';
import { useLayout } from '../layout';
import { Palette, radius, spacing, useThemedStyles } from '../theme';

/** A soft pulsing block that stands in for content while it loads. Holds still for people who reduce motion. */
function Block({ height, width }: { height: number; width?: number | `${number}%` }) {
  const { styles } = useThemedStyles(makeStyles);
  const opacity = useRef(new Animated.Value(0.5)).current;
  const [reduce, setReduce] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
  }, []);
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.9, duration: 900, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.45, duration: 900, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, opacity]);

  return <Animated.View style={[styles.block, { height, width: width ?? '100%', opacity: reduce ? 0.7 : opacity }]} />;
}

/** Home-shaped placeholder shown while the saved history is being read. */
export function HomeSkeleton() {
  const { styles } = useThemedStyles(makeStyles);
  const { contentStyle, gutter } = useLayout();
  return (
    <View style={[styles.wrap, contentStyle, { padding: gutter, gap: gutter }]} accessible accessibilityLabel="Loading your history" accessibilityRole="progressbar">
      <Block height={44} width="55%" />
      <Block height={190} />
      <Block height={92} />
      <Block height={150} />
      <Block height={110} />
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    wrap: { paddingTop: spacing.xl },
    block: { backgroundColor: colors.surfaceAlt, borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.border },
  });
