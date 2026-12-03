import { Children, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLayout } from '../layout';
import { FadeIn } from './FadeIn';

/**
 * Lays out a list of cards in the order given: stacked on phones, and dealt left-right-left-right into two columns on
 * wide screens so the reading order stays the same. Each column can shrink (minWidth 0), so cards never overlap.
 */
export function Distribute({ children }: { children: ReactNode }) {
  const { isWide, gutter } = useLayout();
  const items = Children.toArray(children).filter(Boolean).map((child, i) => <FadeIn key={(child as { key?: string }).key ?? i} index={i}>{child}</FadeIn>);
  if (!isWide) return <>{items}</>;
  return (
    <View style={[styles.row, { gap: gutter }]}>
      <View style={[styles.col, { gap: gutter }]}>{items.filter((_, i) => i % 2 === 0)}</View>
      <View style={[styles.col, { gap: gutter }]}>{items.filter((_, i) => i % 2 === 1)}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  col: { flex: 1, minWidth: 0 },
});
