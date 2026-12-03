import { createContext, ReactNode, Ref, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Keyboard, LayoutChangeEvent, ScrollView, ScrollViewProps, View } from 'react-native';

/** The height of the on-screen keyboard, 0 while it is hidden. */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

/** Scrolls a field into view; provided by KeyboardAwareScroll to the text fields inside it. */
const RevealContext = createContext<((field: View | null) => void) | null>(null);
export const useReveal = () => useContext(RevealContext);

interface Props extends ScrollViewProps {
  children: ReactNode;
  /** Add space at the end equal to the keyboard, so the last field can scroll clear of it. Not needed when the container itself shrinks for the keyboard (a sheet). */
  padForKeyboard?: boolean;
  scrollRef?: Ref<ScrollView>;
}

/**
 * A ScrollView that keeps the field being typed in visible: it scrolls the focused field into the upper part of the
 * visible area once the keyboard is up, so it is never hidden behind the keyboard or a pinned button.
 */
export function KeyboardAwareScroll({ children, padForKeyboard, scrollRef, contentContainerStyle, onLayout, ...rest }: Props) {
  const ref = useRef<ScrollView | null>(null);
  const viewport = useRef(0);
  const focused = useRef<View | null>(null);
  const keyboard = useKeyboardHeight();

  const reveal = useCallback((field: View | null) => {
    focused.current = field;
    const scroll = ref.current;
    const inner = (scroll as unknown as { getInnerViewRef?: () => unknown } | null)?.getInnerViewRef?.();
    if (!field || !scroll || !inner) return;
    field.measureLayout(
      inner as never,
      (_x, y) => scroll.scrollTo({ y: Math.max(0, y - Math.max(viewport.current * 0.25, 72)), animated: true }),
      () => {},
    );
  }, []);

  // The keyboard takes a moment to open and resize things; reveal again once it has.
  useEffect(() => {
    if (keyboard === 0) return;
    const t = setTimeout(() => reveal(focused.current), 80);
    return () => clearTimeout(t);
  }, [keyboard, reveal]);

  const setRef = (node: ScrollView | null) => {
    ref.current = node;
    if (typeof scrollRef === 'function') scrollRef(node);
    else if (scrollRef) (scrollRef as { current: ScrollView | null }).current = node;
  };

  return (
    <RevealContext.Provider value={reveal}>
      <ScrollView
        {...rest}
        ref={setRef}
        keyboardShouldPersistTaps="handled"
        onLayout={(e: LayoutChangeEvent) => {
          viewport.current = e.nativeEvent.layout.height;
          onLayout?.(e);
        }}
        contentContainerStyle={[contentContainerStyle, padForKeyboard && keyboard > 0 ? { paddingBottom: keyboard + 24 } : null]}
      >
        {children}
      </ScrollView>
    </RevealContext.Provider>
  );
}
