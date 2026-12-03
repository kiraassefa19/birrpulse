import { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLayout } from '../layout';

/**
 * Two columns on wide screens, one stacked column on phones. Each side takes an equal share and can shrink
 * (minWidth 0), so tall content in one column can never push the other out of place or overlap it.
 */
export function Columns({ left, right }: { left: ReactNode; right: ReactNode }) {
  const { isWide, gutter } = useLayout();
  if (!isWide) {
    return (
      <>
        {left}
        {right}
      </>
    );
  }
  return (
    <View style={[styles.row, { gap: gutter }]}>
      <View style={[styles.col, { gap: gutter }]}>{left}</View>
      <View style={[styles.col, { gap: gutter }]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  col: { flex: 1, minWidth: 0 },
});
