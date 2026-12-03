import { View } from 'react-native';
import { haptic } from '../haptics';
import { OptionRow } from '../ui/OptionRow';
import { Sheet } from '../ui/Sheet';

export interface Option {
  key: string;
  label: string;
  sub?: string;
}

interface Props {
  visible: boolean;
  title: string;
  options: readonly Option[];
  selected: string;
  onSelect: (key: string) => void;
  onClose: () => void;
}

/** Choose one thing from a list in a bottom sheet, such as an account. */
export function OptionSheet({ visible, title, options, selected, onSelect, onClose }: Props) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <View style={{ gap: 8 }}>
        {options.map((o) => (
          <OptionRow key={o.key} title={o.label} subtitle={o.sub} selected={o.key === selected} onPress={() => { haptic.select(); onSelect(o.key); onClose(); }} />
        ))}
      </View>
    </Sheet>
  );
}
