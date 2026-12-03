import { ReactNode } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { Palette, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Card } from '../../ui/Card';
import { IconName } from '../../ui/icons';
import { InfoButton, InfoContent } from '../../ui/InfoButton';
import { ListRow } from '../../ui/ListRow';
import { Screen } from '../../ui/Screen';
import { ScreenHeader } from '../../ui/ScreenHeader';

/** A settings page: back button, title, an ⓘ for the page-level explanation, then its content. */
export function Page({ title, subtitle, info, onBack, children }: { title: string; subtitle?: string; info?: InfoContent; onBack: () => void; children: ReactNode }) {
  return (
    <Screen>
      <ScreenHeader title={title} subtitle={subtitle} onBack={onBack} right={info ? <InfoButton {...info} /> : undefined} />
      {children}
    </Screen>
  );
}

/** A row with an on/off switch. */
export function SwitchRow({ title, subtitle, icon, value, onValueChange, info, disabled }: { title: string; subtitle?: string; icon?: IconName; value: boolean; onValueChange: (v: boolean) => void; info?: InfoContent; disabled?: boolean }) {
  const { colors } = useThemedStyles(makeStyles);
  return (
    <ListRow
      title={title}
      subtitle={subtitle}
      icon={icon}
      info={info}
      trailing={<Switch value={value} disabled={disabled} onValueChange={onValueChange} trackColor={{ true: colors.accent, false: colors.surfaceHigh }} thumbColor={colors.surface} accessibilityLabel={title} />}
    />
  );
}

/** A titled block inside a card: a heading with an optional ⓘ, then its content. */
export function Block({ title, info, children }: { title: string; info?: InfoContent; children: ReactNode }) {
  const { styles } = useThemedStyles(makeStyles);
  return (
    <Card>
      <View style={styles.stack}>
        <View style={styles.head}>
          <AppText variant="subtitle" numberOfLines={2} accessibilityRole="header" style={styles.headText}>{title}</AppText>
          {info && <InfoButton {...info} />}
        </View>
        {children}
      </View>
    </Card>
  );
}

/** A wrapping row of chips or buttons. */
export function Wrap({ children }: { children: ReactNode }) {
  const { styles } = useThemedStyles(makeStyles);
  return <View style={styles.wrap}>{children}</View>;
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    headText: { flex: 1, minWidth: 0 },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  });
