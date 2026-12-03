import { View } from 'react-native';
import { describeCustom, PRESET_LABELS, RangePreset } from '@/application/date-ranges';
import { haptic } from '../haptics';
import { Icon } from '../ui/Icon';
import { OptionRow } from '../ui/OptionRow';
import { Sheet } from '../ui/Sheet';

interface Props {
  visible: boolean;
  preset: RangePreset;
  custom: { from?: Date; to?: Date };
  onSelect: (preset: Exclude<RangePreset, 'CUSTOM'>) => void;
  onCustom: () => void;
  onClose: () => void;
}

const PRESETS: ReadonlyArray<Exclude<RangePreset, 'CUSTOM'>> = ['ALL', 'TODAY', '7D', '30D', 'THIS_MONTH', 'LAST_MONTH'];

/** One tidy list instead of a row of chips: pick a quick range or open the calendar for any dates. */
export function RangeSheet({ visible, preset, custom, onSelect, onCustom, onClose }: Props) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Time period">
      <View style={{ gap: 8 }}>
        {PRESETS.map((p) => (
          <OptionRow key={p} title={PRESET_LABELS[p]} selected={p === preset} onPress={() => { haptic.select(); onSelect(p); onClose(); }} />
        ))}
        <OptionRow
          title="Custom range…"
          subtitle={preset === 'CUSTOM' ? describeCustom(custom) : 'Any start date to any end date'}
          selected={preset === 'CUSTOM'}
          leading={<Icon name="calendar" size={20} color="muted" />}
          onPress={() => { haptic.select(); onClose(); onCustom(); }}
        />
      </View>
    </Sheet>
  );
}
