import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler, RefreshControl, ScrollView, SectionList, StyleSheet, View } from 'react-native';
import { AccountSummary, accountTitle } from '@/application/accounts';
import { amountLabel, limitText, parseAmountLimits } from '@/application/activity-amount';
import { emptyState } from '@/application/activity-empty';
import { captureView, cleanViewName, isNarrowed, isViewActive, MAX_VIEW_NAME, newViewId, viewToState } from '@/application/activity-saved-view';
import { EQUB_FILTER, Filter, filterBucketId, FILTERS, filterTag, tagFilter } from '@/application/activity-filter';
import { assignedMessage, paymentCount, selectedOf, splitForBucket, toggleId } from '@/application/activity-selection';
import { recentTags } from '@/application/annotations';
import { spokenAmount } from '@/application/format';
import { buildActivityView, SORTS, SortKey } from '@/application/activity-view';
import { describeCustom, PRESET_LABELS, RangePreset, resolveRange } from '@/application/date-ranges';
import { bucketIcon } from '@/domain/budget';
import { NO_BUCKET } from '@/application/categorization';
import { Transaction } from '@/domain/transaction';
import { savingOf } from '@/application/splits';
import { Amount } from '../components/Amount';
import { DateRangePicker } from '../components/DateRangePicker';
import { OptionSheet } from '../components/OptionSheet';
import { RangeSheet } from '../components/RangeSheet';
import { TransactionRow } from '../components/TransactionRow';
import { useConfig, useLookups } from '../config-context';
import { haptic } from '../haptics';
import { useLayout } from '../layout';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Sheet } from '../ui/Sheet';
import { Toast } from '../ui/Toast';
import { Icon } from '../ui/Icon';
import { ScreenHeader } from '../ui/ScreenHeader';
import { addSavedView, MAX_SAVED_VIEWS, removeSavedView, SavedView } from '@/application/saved-views';
import { Santim } from '@/domain/money';
import { SearchField } from '../ui/SearchField';
import { TextField } from '../ui/TextField';

export type { Filter } from '@/application/activity-filter';

interface Props {
  transactions: Transaction[];
  initialFilter: Filter;
  /** Start on this time range instead of the default, e.g. the pay cycle a bucket was opened from. */
  initialRange?: { from?: Date; to?: Date };
  onPick: (tx: Transaction) => void;
  refreshing: boolean;
  onRefresh: () => void;
  accounts: AccountSummary[];
  /** Opens a Settings page, from the empty state's help buttons. */
  onOpenSettings?: (section: 'banks' | 'salary') => void;
  /** Puts several payments in one bucket in a single step (null puts them back to automatic). */
  onAssignMany?: (txs: Transaction[], bucket: string | null) => void;
  /** Saves the user's saved views of this screen (settings.savedViews holds them). */
  onChangeSavedViews?: (views: SavedView[]) => void;
}

export function TransactionsScreen({ transactions, initialFilter, initialRange, onPick, refreshing, onRefresh, accounts, onOpenSettings, onAssignMany, onChangeSavedViews }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { providerLabel, bucket: bucketOf } = useLookups();
  const bucketLabel = (id?: string) => bucketOf(id)?.label;
  const { equbs, hideAmounts, buckets, savedViews } = useConfig();
  const equbName = (id: string) => equbs.find((e) => e.id === id)?.name;
  const said = (amount: number) => (hideAmounts ? 'amount hidden' : spokenAmount(amount));
  const { contentStyle, gutter } = useLayout();
  const [accountKey, setAccountKey] = useState('ALL');
  const [accountSheet, setAccountSheet] = useState(false);
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [query, setQuery] = useState('');
  const [preset, setPreset] = useState<RangePreset>(initialRange ? 'CUSTOM' : filterBucketId(initialFilter) ? 'THIS_MONTH' : 'ALL');
  const [custom, setCustom] = useState<{ from?: Date; to?: Date }>(initialRange ?? {});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sort, setSort] = useState<SortKey>('NEWEST');
  const [sortSheet, setSortSheet] = useState(false);
  // Picking several payments: a long-press starts it. `selected` is replaced (never edited) so rows can compare it cheaply.
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [bucketSheet, setBucketSheet] = useState(false);
  // Amount limits (santim, on a payment's net amount), and the sheets and edit mode for amounts and saved views.
  const [min, setMin] = useState<Santim>();
  const [max, setMax] = useState<Santim>();
  const [amountSheet, setAmountSheet] = useState(false);
  const [fromText, setFromText] = useState('');
  const [toText, setToText] = useState('');
  const [saveSheet, setSaveSheet] = useState(false);
  const [viewName, setViewName] = useState('');
  const [editViews, setEditViews] = useState(false);
  const [toast, setToast] = useState({ nonce: 0, message: '' });
  const selectingRef = useRef(false);
  const canSelect = !!onAssignMany;
  const startSelecting = (ids: string[]) => {
    selectingRef.current = true;
    setSelecting(true);
    setSelected(new Set(ids));
  };
  const stopSelecting = useCallback(() => {
    selectingRef.current = false;
    setSelecting(false);
    setSelected(new Set());
    setBucketSheet(false);
  }, []);
  // Stable, so rows that did not change are not drawn again when something else is ticked.
  const onRowPress = useCallback((tx: Transaction) => (selectingRef.current ? setSelected((prev) => toggleId(prev, tx.id)) : onPick(tx)), [onPick]);
  const onRowLongPress = useCallback((tx: Transaction) => {
    haptic.select();
    selectingRef.current = true;
    setSelecting(true);
    setSelected(new Set([tx.id]));
  }, []);
  useEffect(() => {
    if (!selecting) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      stopSelecting();
      return true;
    });
    return () => sub.remove();
  }, [selecting, stopSelecting]);

  const accountName = (a: AccountSummary) => accountTitle(a, providerLabel);
  const accountOptions = [{ key: 'ALL', label: 'All accounts' }, ...accounts.map((a) => ({ key: a.key, label: accountName(a), sub: `${providerLabel(a.provider)} · ${a.count} transaction${a.count === 1 ? '' : 's'}` }))];
  const accountLabel = accountOptions.find((o) => o.key === accountKey)?.label ?? 'All accounts';
  const range = useMemo(() => resolveRange(preset, new Date(), custom), [preset, custom]);
  const rangeLabel = preset === 'CUSTOM' ? describeCustom(custom) : PRESET_LABELS[preset];

  const { sections, income, spent, count, counts } = useMemo(
    () => buildActivityView(transactions, { filter, range, accountKey, query, min, max, sort, bucketLabel, providerLabel, equbName }),
    // The label functions only read settings, which rebuild the transactions when they change (equb names aside).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, filter, query, range, accountKey, min, max, sort, equbs],
  );
  const shown = useMemo(() => sections.flatMap((x) => x.data), [sections]);
  const saved = useMemo(() => shown.reduce((sum, t) => sum + (t.isInternal ? 0 : savingOf(t)), 0), [shown]);
  const picked = useMemo(() => selectedOf(transactions, selected), [transactions, selected]);
  const { eligible, skipped } = useMemo(() => splitForBucket(picked), [picked]);
  const topTags = useMemo(() => {
    const top = recentTags(transactions, 8);
    const current = filterTag(filter);
    return current && !top.includes(current) ? [...top, current] : top;
  }, [transactions, filter]);
  const done = (message: string) => {
    haptic.success();
    stopSelecting();
    setToast((t) => ({ nonce: t.nonce + 1, message }));
  };
  const amountSet = min !== undefined || max !== undefined;
  const narrowed = preset !== 'ALL' || accountKey !== 'ALL' || query.trim() !== '' || amountSet;
  // The equb chip appears only for people who have equb payments (or are already looking at them).
  const filters = counts.EQUB! > 0 || filter === 'EQUB' ? [...FILTERS, EQUB_FILTER] : FILTERS;
  const filterLabel = filterTag(filter) ? `#${filterTag(filter)}` : filterBucketId(filter) ? bucketOf(filterBucketId(filter))?.label ?? 'Bucket' : [...FILTERS, EQUB_FILTER].find((f) => f.key === filter)?.label ?? 'All';
  const empty = emptyState({ totalCount: transactions.length, filter, narrowed, query, amount: amountSet, bucketLabel: bucketOf(filterBucketId(filter))?.label });
  const filtering = filter !== 'ALL' || narrowed;
  const reset = () => {
    haptic.select();
    setFilter('ALL');
    setPreset('ALL');
    setCustom({});
    setAccountKey('ALL');
    setQuery('');
    setMin(undefined);
    setMax(undefined);
  };

  // Saved views: one tap puts the whole view back (the account is not part of a view, so it is cleared too).
  const viewState = { filter, preset, custom, query, min, max };
  const canSave = !!onChangeSavedViews && isNarrowed(viewState) && !savedViews.some((v) => isViewActive(v, viewState));
  const apply = (v: SavedView) => {
    haptic.select();
    const st = viewToState(v);
    setFilter(st.filter as Filter);
    setPreset(st.preset);
    setCustom(st.custom);
    setQuery(st.query);
    setMin(st.min);
    setMax(st.max);
    setAccountKey('ALL');
  };
  const openAmount = () => {
    haptic.select();
    setFromText(limitText(min));
    setToText(limitText(max));
    setAmountSheet(true);
  };
  const limits = parseAmountLimits(fromText, toText);
  const saveView = () => {
    const name = cleanViewName(viewName);
    if (!name || !onChangeSavedViews) return;
    haptic.success();
    onChangeSavedViews(addSavedView(savedViews, captureView(newViewId(), name, viewState)));
    setSaveSheet(false);
    setViewName('');
    setToast((t) => ({ nonce: t.nonce + 1, message: `Saved view ${name}` }));
  };
  const deleteView = (v: SavedView) => Alert.alert(`Delete "${v.name}"?`, 'Only the saved view goes. Your payments stay.', [
    { text: 'Keep', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => { onChangeSavedViews?.(removeSavedView(savedViews, v.id)); if (savedViews.length <= 1) setEditViews(false); } },
  ]);

  return (
    <View style={[styles.root, contentStyle, { paddingHorizontal: gutter }]}>
      {selecting && (
        <View style={styles.selectBar}>
          <AppText variant="title" numberOfLines={1} style={styles.selectTitle} accessibilityLiveRegion="polite">{picked.length} selected</AppText>
          <Chip label={picked.length === shown.length && shown.length > 0 ? 'Select none' : `Select all ${shown.length}`} icon="check" onPress={() => { haptic.select(); setSelected(picked.length === shown.length ? new Set() : new Set(shown.map((t) => t.id))); }} />
          <Chip label="Cancel" icon="close" onPress={stopSelecting} />
        </View>
      )}
      <SectionList
        sections={sections}
        keyExtractor={(t) => t.id}
        extraData={selected}
        ListHeaderComponent={
          <View style={styles.header}>
            <ScreenHeader title="Activity" subtitle={filtering ? `${count} of ${transactions.length} transactions` : `${count} transaction${count === 1 ? '' : 's'}`} />
            <SearchField value={query} onChangeText={setQuery} placeholder="Search name, note, tag or amount" />

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chips}>
              <Chip icon="calendar" label={rangeLabel} selected={preset !== 'ALL'} accessibilityPrefix="Time period" onPress={() => { haptic.select(); setSheetOpen(true); }} />
              {accounts.length > 1 && <Chip icon="bank" label={accountLabel} selected={accountKey !== 'ALL'} accessibilityPrefix="Account" onPress={() => { haptic.select(); setAccountSheet(true); }} />}
              <Chip icon="filter" label={SORTS.find((x) => x.key === sort)!.label} selected={sort !== 'NEWEST'} accessibilityPrefix="Sort" onPress={() => { haptic.select(); setSortSheet(true); }} />
              <Chip icon="wallet" label={amountSet ? amountLabel(min, max) : 'Amount'} selected={amountSet} accessibilityPrefix="Amount" onPress={openAmount} />
              {filtering && <Chip icon="close" label="Reset" accessibilityPrefix="Clear all filters" onPress={reset} />}
            </ScrollView>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chips}>
              {filterBucketId(filter) && <Chip icon="close" label={bucketOf(filterBucketId(filter))?.label ?? 'Bucket'} selected accessibilityPrefix="Clear bucket filter" onPress={() => { haptic.select(); setFilter('ALL'); }} />}
              {filters.map((f) => <Chip key={f.key} icon={f.key === 'EQUB' || f.key === 'SAVED' ? 'piggy' : undefined} label={(f.key === 'UNSORTED' || f.key === 'EQUB') && counts[f.key]! > 0 ? `${f.label} · ${counts[f.key]}` : f.label} selected={f.key === filter} accessibilityPrefix="Show" onPress={() => { haptic.select(); setFilter(f.key); }} />)}
            </ScrollView>

            {(savedViews.length > 0 || canSave) && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chips}>
                {savedViews.map((v) => <Chip key={v.id} icon={editViews ? 'close' : 'flag'} label={v.name} selected={!editViews && isViewActive(v, viewState)} accessibilityPrefix={editViews ? 'Delete saved view' : 'Saved view'} onPress={() => (editViews ? deleteView(v) : apply(v))} />)}
                {canSave && !editViews && (savedViews.length < MAX_SAVED_VIEWS ? <Chip icon="plus" label="Save this view" onPress={() => { haptic.select(); setViewName(''); setSaveSheet(true); }} /> : <AppText variant="caption" color="muted">Delete a saved view to save another.</AppText>)}
                {savedViews.length > 0 && !!onChangeSavedViews && <Chip icon={editViews ? 'check' : 'settings'} label={editViews ? 'Done' : 'Edit views'} onPress={() => { haptic.select(); setEditViews((e) => !e); }} />}
              </ScrollView>
            )}

            {topTags.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chips}>
                {topTags.map((g) => <Chip key={g} icon="tag" label={`#${g}`} selected={filterTag(filter) === g} accessibilityPrefix="Tag" onPress={() => { haptic.select(); setFilter(filterTag(filter) === g ? 'ALL' : tagFilter(g)); }} />)}
              </ScrollView>
            )}

            {canSelect && !selecting && filter === 'UNSORTED' && count > 0 && (
              <Button title={`Select all ${count} unsorted`} icon="check" variant="secondary" onPress={() => { haptic.select(); startSelecting(shown.map((t) => t.id)); }} />
            )}

            <View style={styles.totals} accessible accessibilityLabel={`Money in ${said(income)}, spent ${said(spent)}, ${saved > 0 ? `saved ${said(saved)} (kept apart from spending), ` : ''}net ${said(income - spent)}. Transfers between your accounts are left out.`}>
              <View style={[styles.total, { backgroundColor: colors.incomeSoft }]}>
                <Icon name="arrowDown" size={16} color={colors.income} strokeWidth={2.4} />
                <Amount value={income} size={14} color={colors.income} unit={false} cents={false} fit />
              </View>
              <View style={[styles.total, { backgroundColor: colors.expenseSoft }]}>
                <Icon name="arrowUp" size={16} color={colors.expense} strokeWidth={2.4} />
                <Amount value={spent} size={14} color={colors.expense} unit={false} cents={false} fit />
              </View>
              {saved > 0 && (
                <View style={[styles.total, { backgroundColor: colors.incomeSoft }]}>
                  <Icon name="piggy" size={16} color={colors.income} strokeWidth={2.4} />
                  <Amount value={saved} size={14} color={colors.income} unit={false} cents={false} fit />
                </View>
              )}
              <View style={[styles.total, { backgroundColor: colors.surfaceAlt }]}>
                <AppText variant="caption" color="muted" tight>Net</AppText>
                <Amount value={income - spent} size={14} color={income - spent < 0 ? colors.expense : colors.text} sign unit={false} cents={false} fit />
              </View>
            </View>
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader} accessible accessibilityRole="header" accessibilityLabel={[section.title, section.spent > 0 ? `spent ${said(section.spent)}` : undefined, section.saved > 0 ? `saved ${said(section.saved)}, kept apart from spending` : undefined, section.income > 0 ? `received ${said(section.income)}` : undefined].filter(Boolean).join(', ')}>
            <AppText variant="overline" color="muted" numberOfLines={1} style={styles.sectionTitle}>{section.title}</AppText>
            {sort !== 'LARGEST' && (section.spent > 0 || section.income > 0 || section.saved > 0) && (
              <View style={styles.dayTotals}>
                {section.income > 0 && <Amount value={section.income} size={12} color={colors.income} sign fit />}
                {section.spent > 0 && <Amount value={-section.spent} size={12} color={colors.muted} fit />}
                {section.saved > 0 && (
                  <View style={styles.daySaved}>
                    <Icon name="piggy" size={13} color={colors.income} strokeWidth={2.4} />
                    <Amount value={section.saved} size={12} color={colors.income} unit={false} fit />
                  </View>
                )}
              </View>
            )}
          </View>
        )}
        renderItem={({ item, index, section }) => {
          const first = index === 0;
          const last = index === section.data.length - 1;
          return (
            <View style={[styles.item, first && styles.itemFirst, last && styles.itemLast, !first && styles.itemSep]}>
              <TransactionRow tx={item} onPress={onRowPress} onLongPress={canSelect ? onRowLongPress : undefined} selecting={selecting} selected={selected.has(item.id)} />
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <View style={[styles.emptyTile, { backgroundColor: empty.positive ? colors.incomeSoft : colors.surfaceAlt }]}>
              <Icon name={empty.icon} size={28} color={empty.positive ? colors.income : colors.muted} strokeWidth={2.2} />
            </View>
            <AppText variant="title" align="center" accessibilityRole="header">{empty.title}</AppText>
            <AppText variant="body" color="muted" align="center">{empty.text}</AppText>
            {narrowed && (
              <View style={styles.emptyChips}>
                {filter !== 'ALL' && narrowed && <Chip icon="close" label={filterLabel} accessibilityPrefix="Clear filter" onPress={() => { haptic.select(); setFilter('ALL'); }} />}
                {preset !== 'ALL' && <Chip icon="close" label={rangeLabel} accessibilityPrefix="Clear" onPress={() => { haptic.select(); setPreset('ALL'); setCustom({}); }} />}
                {accountKey !== 'ALL' && <Chip icon="close" label={accountLabel} accessibilityPrefix="Clear" onPress={() => { haptic.select(); setAccountKey('ALL'); }} />}
                {amountSet && <Chip icon="close" label={amountLabel(min, max)} accessibilityPrefix="Clear amount" onPress={() => { haptic.select(); setMin(undefined); setMax(undefined); }} />}
                {query.trim() !== '' && <Chip icon="close" label={`“${query.trim()}”`} accessibilityPrefix="Clear search" onPress={() => { haptic.select(); setQuery(''); }} />}
              </View>
            )}
            <View style={styles.emptyActions}>
              {empty.actions.map((a, i) => {
                const variant = i === 0 ? 'primary' : 'secondary';
                if (a === 'sync') return <Button key={a} title={refreshing ? 'Syncing…' : 'Sync now'} icon="sync" variant={variant} loading={refreshing} onPress={onRefresh} />;
                if (a === 'banks') return onOpenSettings ? <Button key={a} title="Check my banks" icon="bank" variant={variant} onPress={() => onOpenSettings('banks')} /> : null;
                if (a === 'salary') return onOpenSettings ? <Button key={a} title="Set up salary" icon="briefcase" variant={variant} onPress={() => onOpenSettings('salary')} /> : null;
                return filtering ? <Button key={a} title="Show everything" icon="close" variant={i === 0 ? 'secondary' : 'ghost'} onPress={reset} /> : null;
              })}
            </View>
          </View>
        }
        style={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.surface} />}
        initialNumToRender={16}
        maxToRenderPerBatch={16}
        windowSize={9}
        removeClippedSubviews
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
      />

      {selecting && (
        <View style={styles.actionBar}>
          {picked.length > 0 && eligible.length === 0 && <AppText variant="caption" color="muted" align="center">Only spending can go in a bucket.</AppText>}
          <View style={styles.actions}>
            <View style={styles.action}><Button title="Put in bucket…" icon="tag" disabled={eligible.length === 0} onPress={() => setBucketSheet(true)} /></View>
            <View style={styles.action}><Button title="Back to automatic" icon="undo" variant="secondary" disabled={picked.length === 0} onPress={() => { onAssignMany?.(picked, null); done(assignedMessage(picked.length, 0, null)); }} /></View>
          </View>
        </View>
      )}

      <Sheet visible={bucketSheet} onClose={() => setBucketSheet(false)} title={`Put ${paymentCount(eligible.length)} in a bucket`}>
        {skipped > 0 && <AppText variant="caption" color="muted">{skipped} selected {skipped === 1 ? 'is' : 'are'} money in or a move between your accounts, so {skipped === 1 ? 'it is' : 'they are'} left out.</AppText>}
        <View style={styles.bucketChips}>
          {buckets.map((b) => (
            <Chip key={b.id} label={b.label} icon={bucketIcon(b)} accessibilityPrefix="Bucket" onPress={() => { onAssignMany?.(eligible, b.id); done(assignedMessage(eligible.length, skipped, b.label)); }} />
          ))}
          <Chip label="No bucket" icon="close" accessibilityPrefix="Bucket" onPress={() => { onAssignMany?.(eligible, NO_BUCKET); done(assignedMessage(eligible.length, skipped, 'No bucket')); }} />
        </View>
      </Sheet>
      <Toast nonce={toast.nonce} message={toast.message} />

      <Sheet visible={amountSheet} onClose={() => setAmountSheet(false)} title="Amount">
        <AppText variant="caption" color="muted">Shows payments by what they really cost you, after fees and paybacks. Leave a box empty for no limit.</AppText>
        <TextField label="From" value={fromText} onChangeText={(t) => setFromText(t.replace(/[^0-9.,]/g, '').slice(0, 12))} keyboardType="decimal-pad" inputMode="decimal" placeholder="0" suffix="ETB" />
        <TextField label="To" value={toText} onChangeText={(t) => setToText(t.replace(/[^0-9.,]/g, '').slice(0, 12))} keyboardType="decimal-pad" inputMode="decimal" placeholder="No limit" suffix="ETB" error={limits.error} />
        <Button title="Show these payments" icon="check" disabled={!!limits.error} onPress={() => { haptic.tap(); setMin(limits.min); setMax(limits.max); setAmountSheet(false); }} />
        {amountSet && <Button title="Clear amount" icon="close" variant="ghost" onPress={() => { haptic.select(); setMin(undefined); setMax(undefined); setAmountSheet(false); }} />}
      </Sheet>

      <Sheet visible={saveSheet} onClose={() => setSaveSheet(false)} title="Save this view">
        <AppText variant="caption" color="muted">Keeps your search, filter, time period and amount so one tap brings them back.</AppText>
        <TextField label="Name" value={viewName} onChangeText={(t) => setViewName(t.slice(0, MAX_VIEW_NAME))} placeholder="e.g. Eating out, last month" maxLength={MAX_VIEW_NAME} autoFocus returnKeyType="done" onSubmitEditing={saveView} />
        <AppText variant="caption" color="muted" align="right">{viewName.length}/{MAX_VIEW_NAME}</AppText>
        <Button title="Save view" icon="check" disabled={!cleanViewName(viewName)} onPress={saveView} />
      </Sheet>

      <RangeSheet visible={sheetOpen} preset={preset} custom={custom} onSelect={setPreset} onCustom={() => setPickerOpen(true)} onClose={() => setSheetOpen(false)} />
      <OptionSheet visible={sortSheet} title="Sort by" options={SORTS.map((x) => ({ key: x.key, label: x.label, sub: x.hint }))} selected={sort} onSelect={(k) => setSort(k as SortKey)} onClose={() => setSortSheet(false)} />
      <OptionSheet visible={accountSheet} title="Account" options={accountOptions} selected={accountKey} onSelect={setAccountKey} onClose={() => setAccountSheet(false)} />
      <DateRangePicker visible={pickerOpen} initial={custom} onClose={() => setPickerOpen(false)} onApply={(r) => { setCustom(r); setPreset('CUSTOM'); }} />
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    root: { flex: 1 },
    list: { flex: 1 },
    selectBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, paddingTop: spacing.md },
    selectTitle: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
    actionBar: { gap: spacing.sm, paddingTop: spacing.md, paddingBottom: spacing.md, borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: colors.border },
    actions: { flexDirection: 'row', gap: spacing.sm },
    action: { flex: 1, minWidth: 0 },
    bucketChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    listContent: { paddingBottom: spacing.xxl, paddingTop: 20 },
    header: { gap: spacing.md, paddingBottom: spacing.sm },
    chipScroll: { flexGrow: 0, flexShrink: 0 },
    chips: { gap: spacing.sm, paddingRight: spacing.lg },
    totals: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    total: { flexGrow: 1, flexBasis: 90, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, minHeight: 44, borderRadius: radius.pill },
    sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.lg, marginBottom: spacing.sm, marginHorizontal: spacing.xs },
    daySaved: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    sectionTitle: { flex: 1, minWidth: 0 },
    dayTotals: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexShrink: 0, maxWidth: '60%' },
    item: { backgroundColor: colors.surface, paddingHorizontal: spacing.md, borderLeftWidth: StyleSheet.hairlineWidth * 2, borderRightWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.border },
    itemFirst: { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopLeftRadius: radius.xl - 6, borderTopRightRadius: radius.xl - 6 },
    itemLast: { borderBottomWidth: StyleSheet.hairlineWidth * 2, borderBottomLeftRadius: radius.xl - 6, borderBottomRightRadius: radius.xl - 6 },
    itemSep: { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: colors.border },
    empty: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg },
    emptyTile: { width: 64, height: 64, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
    emptyChips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm },
    emptyActions: { alignSelf: 'stretch', gap: spacing.sm, marginTop: spacing.sm },
  });
