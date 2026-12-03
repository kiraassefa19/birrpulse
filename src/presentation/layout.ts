import { useWindowDimensions, ViewStyle } from 'react-native';
import { layoutRules, LayoutRules } from './layout-rules';

export interface Layout extends LayoutRules {
  width: number;
  /** Spread over a scroll view's contentContainerStyle so content never stretches edge to edge on big screens. */
  contentStyle: ViewStyle;
}

export function useLayout(): Layout {
  const { width } = useWindowDimensions();
  const rules = layoutRules(width);
  return {
    ...rules,
    width,
    contentStyle: { width: '100%', maxWidth: rules.maxContent, alignSelf: 'center' },
  };
}
