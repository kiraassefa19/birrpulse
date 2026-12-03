import { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from './AppText';
import { IconButton } from './IconButton';
import { KeyboardAwareScroll, useKeyboardHeight } from './keyboard';

interface Props {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /** Pinned below the scrolling content, e.g. Save and Cancel. */
  footer?: ReactNode;
  /** Set false when the content manages its own scrolling (a long list). */
  scroll?: boolean;
}

/**
 * The one bottom sheet used everywhere. It stays clear of the status bar and the navigation bar, never grows taller
 * than the screen (content scrolls instead), lifts above the keyboard, and closes from the scrim, the close button
 * or the Android back button.
 */
export function Sheet({ visible, onClose, title, children, footer, scroll = true }: Props) {
  const { styles } = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const keyboard = useKeyboardHeight();

  return (
    <Modal transparent animationType="slide" visible={visible} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={styles.root}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[styles.sheet, { maxHeight: height - keyboard - insets.top - spacing.xl, paddingBottom: Math.max(insets.bottom, spacing.lg) }]} accessibilityViewIsModal>
          <View style={styles.handle} />
          {title !== undefined && (
            <View style={styles.header}>
              <AppText variant="title" numberOfLines={2} accessibilityRole="header" style={styles.title}>{title}</AppText>
              <IconButton icon="close" label="Close" onPress={onClose} tone="filled" size={20} />
            </View>
          )}
          {scroll ? (
            <KeyboardAwareScroll bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.body} style={styles.scroll}>
              {children}
            </KeyboardAwareScroll>
          ) : (
            <View style={[styles.body, styles.scroll]}>{children}</View>
          )}
          {footer && <View style={styles.footer}>{footer}</View>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    root: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
    sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth * 2, borderBottomWidth: 0, borderColor: colors.border, paddingHorizontal: spacing.xl - 4, paddingTop: spacing.sm, width: '100%', maxWidth: 720, alignSelf: 'center' },
    handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.muted + '66', marginBottom: spacing.md },
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
    title: { flex: 1, minWidth: 0 },
    scroll: { flexGrow: 0, flexShrink: 1 },
    body: { gap: spacing.md, paddingBottom: spacing.md },
    footer: { paddingTop: spacing.md, gap: spacing.sm },
  });
