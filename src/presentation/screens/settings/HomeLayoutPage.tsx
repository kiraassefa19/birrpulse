import { StyleSheet, Switch, View } from 'react-native';
import { HOME_SECTIONS, moveSection, toggleSection } from '@/application/home-layout';
import { Palette, spacing, useThemedStyles } from '../../theme';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import { Group, ListRow } from '../../ui/ListRow';
import { Page } from './parts';
import { PageProps } from './types';

export function HomeLayoutPage({ settings, onChange, onBack }: PageProps) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { order, hidden } = settings.home;
  const set = (home: typeof settings.home) => onChange({ ...settings, home });

  return (
    <Page
      title="Home layout"
      subtitle="Choose what Home shows, and in what order"
      onBack={onBack}
      info={{ title: 'Home layout', text: 'Hide the sections you do not use and put the ones you check most at the top. Setup help and suggestions appear above these whenever BirrPulse has something to ask.' }}
    >
      <Group>
        {order.map((id, i) => {
          const section = HOME_SECTIONS.find((s) => s.id === id)!;
          const shown = !hidden.includes(id);
          return (
            <ListRow
              key={id}
              icon={section.icon}
              tone={shown ? 'accent' : 'default'}
              title={section.label}
              subtitle={shown ? `Position ${i + 1} of ${order.length}` : 'Hidden'}
              trailing={
                <View style={styles.controls}>
                  <IconButton icon="arrowUp" label={`Move ${section.label} up`} size={20} disabled={i === 0} onPress={() => set({ order: moveSection(order, id, -1), hidden })} />
                  <IconButton icon="arrowDown" label={`Move ${section.label} down`} size={20} disabled={i === order.length - 1} onPress={() => set({ order: moveSection(order, id, 1), hidden })} />
                  <Switch value={shown} onValueChange={() => set({ order, hidden: toggleSection(hidden, id) })} trackColor={{ true: colors.accent, false: colors.surfaceHigh }} thumbColor={colors.surface} accessibilityLabel={`Show ${section.label}`} />
                </View>
              }
            />
          );
        })}
      </Group>
      <Button title="Reset to default" variant="secondary" onPress={() => set({ order: HOME_SECTIONS.map((s) => s.id), hidden: [] })} />
    </Page>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  });
