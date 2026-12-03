import { ReactNode, Ref } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { KeyboardAwareScroll } from './keyboard';
import { useLayout } from '../layout';
import { useTheme } from '../theme';

interface Props {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  scrollRef?: Ref<ScrollView>;
}

/**
 * The scrolling page every tab uses: consistent gutters, content centred and capped on wide screens, extra space at
 * the bottom so the last card is never tight against the navigation bar, and optional pull to refresh.
 */
export function Screen({ children, refreshing = false, onRefresh, scrollRef }: Props) {
  const { gutter, contentStyle } = useLayout();
  const { colors, density } = useTheme();
  return (
    <KeyboardAwareScroll
      padForKeyboard
      scrollRef={scrollRef}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[styles.content, { padding: Math.round(gutter * density), gap: Math.round(gutter * density) }, contentStyle]}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.surface} /> : undefined}
    >
      {children}
    </KeyboardAwareScroll>
  );
}

const styles = StyleSheet.create({ content: { paddingTop: 20, paddingBottom: 32 } });
