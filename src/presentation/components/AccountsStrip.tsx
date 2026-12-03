import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AccountSummary, accountTitle, savingsBalance, spendingBalance } from '@/application/accounts';
import { isStale, spokenAmount, timeAgo } from '@/application/format';
import { useLookups } from '../config-context';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { Amount } from './Amount';
import { BankTile } from './BankTile';

const CARD = 172;

/**
 * Latest known balance for each account, side by side, in cards that scroll sideways and snap into place. A balance
 * whose last message is more than a few days old says so, since it may have changed since. Tapping opens My accounts.
 */
export function AccountsStrip({ accounts, onOpen }: { accounts: AccountSummary[]; onOpen?: () => void }) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { providerLabel } = useLookups();
  const shown = accounts.filter((a) => a.balance !== undefined);
  if (shown.length === 0) return null;
  const savings = savingsBalance(shown);

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={CARD + spacing.md} snapToAlignment="start" style={styles.scroll} contentContainerStyle={styles.row}>
      {shown.length > 1 && (
        <View style={[styles.card, styles.total]} accessible accessibilityLabel={`All accounts, ${shown.length} accounts, spending ${spokenAmount(spendingBalance(shown) ?? 0)}${savings !== undefined ? `, savings ${spokenAmount(savings)}` : ''}`}>
          <View style={[styles.tile, { backgroundColor: colors.accentSoft }]}>
            <Icon name="wallet" size={18} color={colors.accent} />
          </View>
          <AppText variant="label" color="muted" numberOfLines={1}>All accounts</AppText>
          <Amount value={shown.reduce((s, a) => s + a.balance!, 0)} size={18} fit />
          <AppText variant="caption" color="muted" numberOfLines={1}>{shown.length} accounts{savings !== undefined ? ' · incl. savings' : ''}</AppText>
        </View>
      )}
      {shown.map((a) => {
        const name = accountTitle(a, providerLabel);
        const savingsAccount = a.account?.type === 'SAVINGS';
        const stale = isStale(a.asOf);
        const body = (
          <>
            <View style={styles.cardHead}>
              {savingsAccount ? (
                <View style={[styles.tile, { backgroundColor: colors.accentSoft }]}>
                  <Icon name="piggy" size={18} color={colors.accent} />
                </View>
              ) : (
                <View style={styles.tileGap}><BankTile providerId={a.provider} kind={a.kind} accountName={a.account?.name} size={34} radius={radius.sm} /></View>
              )}
              {stale && <Icon name="clock" size={14} color={colors.warning} />}
            </View>
            <AppText variant="label" color="muted" numberOfLines={1}>{name}</AppText>
            <Amount value={a.balance!} size={18} fit />
            <AppText variant="caption" color={stale ? 'warning' : 'muted'} numberOfLines={1}>{stale && a.asOf ? `Updated ${timeAgo(a.asOf)}` : providerLabel(a.provider)}</AppText>
          </>
        );
        const label = `${name}, ${providerLabel(a.provider)}, balance ${spokenAmount(a.balance!)}${stale && a.asOf ? `, last updated ${timeAgo(a.asOf)}` : ''}`;
        return onOpen ? (
          <Pressable key={a.key} onPress={onOpen} accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Opens My accounts" android_ripple={{ color: `${colors.text}14` }} style={({ pressed }) => [styles.card, savingsAccount && styles.savings, pressed && styles.pressed]}>
            {body}
          </Pressable>
        ) : (
          <View key={a.key} style={[styles.card, savingsAccount && styles.savings]} accessible accessibilityLabel={label}>
            {body}
          </View>
        );
      })}
    </ScrollView>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    scroll: { flexGrow: 0, flexShrink: 0, marginHorizontal: -spacing.xs },
    row: { gap: spacing.md, paddingHorizontal: spacing.xs, paddingVertical: spacing.xs },
    card: { width: CARD, gap: spacing.xs + 2, backgroundColor: colors.surface, borderRadius: radius.xl - 6, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.border, padding: spacing.lg },
    total: { backgroundColor: colors.accentSoft, borderColor: `${colors.accent}55` },
    savings: { borderColor: `${colors.accent}66` },
    pressed: { opacity: 0.92, transform: [{ scale: 0.99 }] },
    cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.xs },
    tileGap: { marginBottom: spacing.xs },
    tile: { width: 34, height: 34, borderRadius: radius.sm - 2, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
  });
