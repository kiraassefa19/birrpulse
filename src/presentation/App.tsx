import { manualBucketChoice } from '@/application/bills';
import { planFromSettings } from '@/application/plan-from-settings';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, BackHandler, Share, StyleSheet, View } from 'react-native';
import { accountTitle, mergeAccounts, spendingBalance, suggestAccountMerges, summarizeAccounts } from '@/application/accounts';
import { ExportRange, exportSince, toCsv } from '@/application/csv-export';
import { accountLabel } from '@/application/format';
import { summarizePeriod } from '@/application/analytics/analytics-service';
import { toggleSalarySender } from '@/application/salary';
import { BUCKET_PALETTE, cloneBuckets, newBucketId, templateOf } from '@/domain/budget';
import { DiscoveredSender, discoverSenders } from '@/application/discover-senders';
import { messagesInRange, sendersFor, SyncRange } from '@/application/range-sync';
import { suggestPaybacks } from '@/application/payback-suggestions';
import { addKeyword, suggestKeywords, suggestPayeeRules } from '@/application/learn-buckets';
import { counterpartyKey } from '@/application/categorization';
import { BackupContents, createBackup } from '@/application/backup';
import { setCalendar } from '@/application/dates';
import { addMove, removeMove } from '@/application/bucket-moves';
import { raiseLimit, setFixedAmount, suggestFixedAmounts, suggestLimitRaises, suggestPaydayPeriod } from '@/application/bucket-suggestions';
import { bucketHistory } from '@/application/analytics/history';
import { suggestBillAmounts, updateBillAmount } from '@/application/bill-insight';
import { setMonthly, suggestMonthlyPayments } from '@/application/monthly-payments';
import { mergeSuggestionCards, paybackSuggestionCards, suggestBanks, suggestSalary, Suggestion, allSuggestions } from '@/application/suggestions';
import { buildSampleReport } from '@/application/sample-report';
import { MessageStoreStats } from '@/application/ports';
import { SetupTarget, setupSteps } from '@/application/setup-steps';
import { AppSettings } from '@/application/settings';
import { coveredBy, newProviderId, presetFor, ProviderConfig, senderMatches } from '@/domain/providers';
import { widgetDataFor } from '@/application/widget-data';
import { writeWidgetData } from '@/infrastructure/widget/widget-writer';
import { runNotifications } from '@/application/run-notifications';
import { isUnsorted, Transaction } from '@/domain/transaction';
import { registerSmsWatch, unregisterSmsWatch } from '@/infrastructure/background/sms-watch-task';
import { onSmsArrived } from '@/infrastructure/background/sms-arrivals';
import { ensureNotificationSetup, ExpoNotifier } from '@/infrastructure/notifications/expo-notifier';
import { messageStore } from '@/infrastructure/storage/message-store';
import { AsyncStorageNotificationLedger } from '@/infrastructure/storage/async-storage-notification-ledger';
import { haptic } from './haptics';
import { TabBar, TabKey } from './components/TabBar';
import { TransactionSheet } from './components/TransactionSheet';
import { ConfigProvider } from './config-context';
import { demoSms } from './demo-data';
import { useSettings } from './hooks/use-settings';
import { useSmsPermission } from './hooks/use-sms-permission';
import { useTransactions } from './hooks/use-transactions';
import { DashboardScreen } from './screens/DashboardScreen';
import { InsightsScreen } from './screens/InsightsScreen';
import { LaunchScreen } from './screens/LaunchScreen';
import { LockScreen } from './screens/LockScreen';
import { shouldLock } from '@/application/privacy';
import { setScreenshotsBlocked } from '@/infrastructure/security/device-lock';
import { ErrorBoundary } from './ErrorBoundary';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { bucketFilter } from '@/application/activity-filter';
import { Filter, TransactionsScreen } from './screens/TransactionsScreen';
import { Palette, ThemeProvider, useThemedStyles } from './theme';

const POLL_MS = 20_000;
/** Waits between reads after a message arrives while the app is open; stops at the first read that finds it. */
const ARRIVAL_RETRY_MS = [600, 1500, 3000, 6000, 12000];
const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_SCAN_RETRIES = 2;
const ledger = new AsyncStorageNotificationLedger();
const notifier = new ExpoNotifier();

export default function App() {
  const { settings, update, ready } = useSettings();
  return (
    <SafeAreaProvider>
      <ThemeProvider mode={settings.themeMode} accent={settings.accent} density={settings.density}>
        <ErrorBoundary>
          <LockGate settings={settings} ready={ready}>
            <AppContent settings={settings} update={update} ready={ready} />
          </LockGate>
        </ErrorBoundary>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

/**
 * Asks for the phone's unlock before showing the app, when the person turned the lock on: on a fresh start, and after
 * they have been away for the time they chose. The app stays mounted underneath (hidden), so nothing reloads or resets.
 * Also applies the "block screenshots" choice.
 */
function LockGate({ settings, ready, children }: { settings: AppSettings; ready: boolean; children: ReactNode }) {
  const lock = settings.appLock;
  const [unlocked, setUnlocked] = useState(false);
  const leftAt = useRef<number | null>(null);
  const seen = useRef<AppSettings['appLock'] | null>(null);

  // Turning the lock on while using the app must not lock the person out of what they are looking at.
  useEffect(() => {
    if (!ready) return;
    if (seen.current === null) {
      seen.current = lock;
      return;
    }
    if (seen.current !== lock) {
      seen.current = lock;
      setUnlocked(true);
    }
  }, [lock, ready]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        if (leftAt.current !== null && shouldLock(lock, leftAt.current, Date.now())) setUnlocked(false);
        leftAt.current = null;
      } else if (leftAt.current === null) {
        leftAt.current = Date.now();
      }
    });
    return () => sub.remove();
  }, [lock]);

  useEffect(() => {
    setScreenshotsBlocked(settings.blockScreenshots).catch(() => {});
  }, [settings.blockScreenshots]);

  // Until the saved settings are read it is not known whether a lock is needed, so nothing of the app shows yet.
  if (!ready) return <LaunchScreen />;
  const locked = lock !== 'OFF' && !unlocked;
  return (
    <>
      <View style={[gateStyles.gate, locked && gateStyles.hidden]}>{children}</View>
      {locked && <LockScreen onUnlocked={() => setUnlocked(true)} />}
    </>
  );
}

const gateStyles = StyleSheet.create({ gate: { flex: 1 }, hidden: { display: 'none' } });

function AppContent({ settings, update, ready }: { settings: AppSettings; update: (next: AppSettings) => void; ready: boolean }) {
  // Every date the app writes follows the calendar chosen in Settings; set before anything draws.
  setCalendar(settings.calendar);
  const { styles, colors, scheme } = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { state, request, reader } = useSmsPermission();
  const { transactions, diagnostics, source, load, edit, assignBucketToMany, linkPaybacks, messages, bucketRules, transferRules, paybackRules, replaceRules } = useTransactions(settings);
  const [foundBanks, setFoundBanks] = useState<DiscoveredSender[]>([]);
  const accountSummaries = useMemo(() => summarizeAccounts(transactions, settings.accounts), [transactions, settings.accounts]);

  const [tab, setTab] = useState<TabKey>('home');
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSynced, setLastSynced] = useState<Date | undefined>();
  /** How many messages the latest sync found that were not saved before. */
  const [lastAdded, setLastAdded] = useState<number | undefined>();
  const [picking, setPicking] = useState<string | null>(null);
  const [activityFilter, setActivityFilter] = useState<Filter>('ALL');
  const [activityRange, setActivityRange] = useState<{ from?: Date; to?: Date }>();
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [history, setHistory] = useState<MessageStoreStats>({ count: 0 });

  // Resolve by id so the sheet reflects the latest state after an edit.
  const pickedTx: Transaction | null = transactions.find((t) => t.id === picking) ?? null;
  const openActivity = (f: Filter, range?: { from?: Date; to?: Date }) => {
    setActivityFilter(f);
    setActivityRange(range);
    setTab('activity');
  };

  // How each bucket did over the last months, for "raise this limit?" notices.
  const bucketTrend = useMemo(() => bucketHistory(transactions, settings.buckets, new Date(), 6, { base: settings.budgetBase, savingsFromSalaryOnly: settings.savingsFromSalaryOnly, moves: settings.bucketMoves }), [transactions, settings.buckets, settings.budgetBase, settings.savingsFromSalaryOnly, settings.bucketMoves]);
  const suggestions = useMemo(
    () =>
      allSuggestions([
        ...mergeSuggestionCards(suggestAccountMerges(accountSummaries, settings.dismissed), (id) => settings.providers.find((p) => p.id === id)?.label ?? id),
        suggestSalary(transactions, settings),
        ...paybackSuggestionCards(suggestPaybacks(transactions, { dismissed: settings.dismissed, salarySenders: settings.salarySenders })),
        ...suggestBanks(foundBanks, settings, (sender) => presetFor(sender)?.label ?? sender),
        ...suggestPayeeRules(transactions, bucketRules, settings.buckets, settings.dismissed),
        ...suggestKeywords(transactions, bucketRules, settings.buckets, settings.dismissed, settings.fullName),
        suggestPaydayPeriod(transactions, settings),
        ...suggestMonthlyPayments(transactions, settings.monthlyPayees, settings.buckets, settings.dismissed),
        ...suggestFixedAmounts(transactions, settings.buckets, settings.dismissed),
        ...suggestLimitRaises(bucketTrend, settings.buckets, settings.dismissed),
        ...suggestBillAmounts(settings.bills, transactions, settings.dismissed),
      ]),
    [transactions, settings, foundBanks, accountSummaries, bucketRules, bucketTrend],
  );
  const acceptSuggestion = (sg: Suggestion) => {
    if (sg.kind === 'merge') {
      const numberless = accountSummaries.find((a) => a.key === sg.numberlessKey);
      const target = accountSummaries.find((a) => a.key === sg.targetKey);
      if (numberless && target) {
        const label = (id: string) => settings.providers.find((p) => p.id === id)?.label ?? id;
        update({ ...settings, accounts: mergeAccounts(settings.accounts, [numberless, target], target.account?.name ?? accountTitle(target, label)) });
      }
    } else if (sg.kind === 'payback') linkPaybacks(Object.fromEntries(sg.creditIds.map((id) => [id, sg.expenseId])));
    else if (sg.kind === 'learnPayee') {
      const tx = transactions.find((t) => counterpartyKey(t.counterparty) === sg.payeeKey);
      if (tx) edit(tx, { bucket: sg.bucketId, applyToCounterparty: true });
    } else if (sg.kind === 'learnKeyword') update({ ...settings, buckets: addKeyword(settings.buckets, sg.bucketId, sg.keyword) });
    else if (sg.kind === 'paydayPeriod') update({ ...settings, budgetPeriod: 'PAYDAY' });
    else if (sg.kind === 'raiseLimit') update({ ...settings, buckets: raiseLimit(settings.buckets, sg) });
    else if (sg.kind === 'billAmount') update({ ...settings, bills: updateBillAmount(settings.bills, sg.billId, sg.to) });
    else if (sg.kind === 'monthlyPayment') update({ ...settings, monthlyPayees: [...settings.monthlyPayees.filter((m) => m !== `payee:${sg.payeeKey}`), `payee:${sg.payeeKey}`] });
    else if (sg.kind === 'fixedAmount') update({ ...settings, buckets: setFixedAmount(settings.buckets, sg.bucketId, sg.amount) });
    else if (sg.kind === 'salary') update({ ...settings, salarySenders: toggleSalarySender(settings.salarySenders, sg.name) });
    else if (coveredBy([sg.sender], settings.providers)) {
      // Already covered by a bank in the list: just make sure it is switched on.
      update({ ...settings, providers: settings.providers.map((p) => (senderMatches(sg.sender, p.senders) ? { ...p, enabled: true } : p)) });
      setFoundBanks((cur) => cur.filter((f) => f.sender !== sg.sender));
    } else {
      update({ ...settings, providers: [...settings.providers, { id: newProviderId(sg.label, settings.providers), label: sg.label, senders: [sg.sender], enabled: true, builtin: false }] });
      setFoundBanks((cur) => cur.filter((f) => f.sender !== sg.sender));
    }
  };
  const dismissSuggestion = (sg: Suggestion) => update({ ...settings, dismissed: [...settings.dismissed, sg.id] });

  const onPick = useCallback((t: Transaction) => setPicking(t.id), []);

  const testAlert = async () => {
    try {
      await notifier.notify({ title: 'Alerts are working', body: 'BirrPulse can reach you. This is only a test.' });
      return true;
    } catch {
      return false;
    }
  };

  const unsortedCount = useMemo(() => transactions.filter(isUnsorted).length, [transactions]);
  const setup = useMemo(
    () => (settings.setupDismissed ? [] : setupSteps({ messageCount: messages.length, settings, accounts: summarizeAccounts(transactions, settings.accounts), unsortedCount })),
    [settings, messages.length, transactions, unsortedCount],
  );
  // Bumped when the Settings tab is tapped while already open, which starts Settings again from its list.
  const [settingsReset, setSettingsReset] = useState(0);
  const [settingsFocus, setSettingsFocus] = useState<{ section: 'banks' | 'profile' | 'accounts' | 'salary' | 'bills' | 'equb' | 'goals' | 'commitments' | 'debts'; nonce: number }>();
  const openSetup = (target: SetupTarget) => {
    if (target === 'unsorted') return openActivity('UNSORTED');
    setSettingsFocus({ section: target, nonce: Date.now() });
    setTab('settings');
  };

  // The Android back button returns to Home before leaving the app.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (tab === 'home') return false;
      setTab('home');
      return true;
    });
    return () => sub.remove();
  }, [tab]);


  const balance = useMemo(() => spendingBalance(accountSummaries), [accountSummaries]);
  // The plan the helper on Insights answers from; the same one Home shows.
  const assistantPlan = useMemo(() => planFromSettings(transactions, settings, { balance }), [transactions, settings, balance]);
  const isManualBucket = useMemo(() => manualBucketChoice(bucketRules), [bucketRules]);

  const exportCsv = useCallback(async (range: ExportRange = 'ALL') => {
    const since = exportSince(range);
    const csv = toCsv(since ? transactions.filter((t) => t.occurredAt >= since) : transactions, {
      account: (t) => accountLabel(t, settings.accounts, settings.providers),
      bucket: (id) => settings.buckets.find((b) => b.id === id)?.label,
      equb: (id) => settings.equbs.find((e) => e.id === id)?.name,
    });
    await Share.share({ title: 'BirrPulse transactions', message: csv });
  }, [transactions, settings]);

  const monthBudgetBase = useMemo(() => {
    const now = new Date();
    return summarizePeriod(transactions, new Date(now.getFullYear(), now.getMonth(), 1), new Date(now.getFullYear(), now.getMonth() + 1, 1), settings.buckets, settings.budgetBase, settings.savingsFromSalaryOnly, new Date(now.getFullYear(), now.getMonth() - 1, 1)).budgetBase;
  }, [transactions, settings.buckets, settings.budgetBase]);

  const createBucket = (name: string): string => {
    const id = newBucketId(name, settings.buckets);
    update({ ...settings, buckets: [...settings.buckets, { id, label: name, share: 0, color: BUCKET_PALETTE[settings.buckets.length % BUCKET_PALETTE.length]!, keywords: [] }] });
    return id;
  };

  const senders = useMemo(() => settings.providers.filter((p) => p.enabled).flatMap((p) => p.senders), [settings.providers]);
  const senderKey = senders.join('|');
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const sourceRef = useRef(source);
  sourceRef.current = source;

  const refreshHistory = useCallback(() => messageStore.stats().then(setHistory).catch(() => {}), []);

  /** Shows the saved history right away, before (or without) reading the inbox. */
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      try {
        await messageStore.init();
        const mine = (await messageStore.loadAll()).filter((m) => senderMatches(m.sender, senders));
        if (!cancelled && mine.length > 0 && sourceRef.current === 'none') load(mine, 'sms');
        await refreshHistory();
      } catch {
        /* a broken database must not stop the app; syncing from the inbox still works */
      } finally {
        if (!cancelled) setHistoryLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  /**
   * Reads new messages from the inbox into the saved history, then shows the whole history.
   * 'full' re-reads the whole sync window (first run, manual sync, changed banks); 'recent' only the days since
   * the newest saved message, which keeps the periodic check cheap. Resolves to how many messages were new.
   */
  const scan = useCallback(async (mode: 'full' | 'recent' = 'full'): Promise<number> => {
    let since = new Date(Date.now() - settings.scanDays * DAY_MS);
    if (mode === 'recent') {
      const newest = (await messageStore.stats().catch(() => undefined))?.newest;
      if (newest) since = new Date(Math.max(since.getTime(), newest.getTime() - DAY_MS));
    }
    const inbox = await reader.readSince(since, senders);
    let added: number;
    try {
      added = await messageStore.upsertMany(inbox);
    } catch {
      // Saved history can't be written right now: still show the inbox, so a first run is never left empty.
      if (mode === 'full' || messagesRef.current.length === 0) load(inbox, 'sms');
      setLastSynced(new Date());
      return 0;
    }
    if (mode === 'full' || added > 0) setLastAdded(added);
    const prev = messagesRef.current;
    if (mode === 'recent' && added === 0 && prev.length > 0) {
      setLastSynced(new Date());
      return 0;
    }
    // On a full scan, also look at the rest of the inbox for banks that are not set up yet, so they can be offered.
    if (mode === 'full') {
      reader.readAll(since).then((all) => setFoundBanks(discoverSenders(all, settings.providers))).catch(() => {});
    }
    const mine = (await messageStore.loadAll()).filter((m) => senderMatches(m.sender, senders));
    // Skip the update when nothing changed, so checking never re-renders needlessly.
    if (mine.length !== prev.length || mine.some((m, i) => m.id !== prev[i]?.id) || prev.length === 0) load(mine, 'sms');
    setLastSynced(new Date());
    refreshHistory();
    return added;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reader, load, senderKey, settings.scanDays]);

  const makeBackup = useCallback((includeMessages: boolean) => createBackup({ settings, bucketRules, transferRules, paybackRules, messages: includeMessages ? messages : [] }), [settings, bucketRules, transferRules, paybackRules, messages]);
  const restoreBackup = useCallback(async (c: BackupContents) => {
    await replaceRules(c.bucketRules, c.transferRules, c.paybackRules);
    if (c.messages.length > 0) await messageStore.upsertMany(c.messages).catch(() => 0);
    update(c.settings);
    const wanted = c.settings.providers.filter((p) => p.enabled).flatMap((p) => p.senders);
    const saved = (await messageStore.loadAll()).filter((m) => senderMatches(m.sender, wanted));
    // Only show the restored history when there is some, so restoring settings alone never skips the first-run steps.
    if (saved.length > 0) load(saved, 'sms');
    refreshHistory();
  }, [replaceRules, update, load, refreshHistory]);

  const clearHistory = useCallback(() => {
    Alert.alert(
      'Delete saved history?',
      'BirrPulse keeps its own copy of your bank messages so history survives clearing your inbox. Deleting it removes that copy. Messages still in your inbox within the sync period will be read again, but older ones will be gone from BirrPulse.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await messageStore.clear();
            load([], sourceRef.current === 'demo' ? 'demo' : 'none');
            await refreshHistory();
            if (state === 'granted') await scan('full').catch(() => {});
          },
        },
      ],
    );
  }, [load, refreshHistory, scan, state]);

  const discover = useCallback(async () => {
    if (source !== 'sms') return [];
    const since = new Date(Date.now() - settings.scanDays * 24 * 60 * 60 * 1000);
    return discoverSenders(await reader.readAll(since), settings.providers);
  }, [source, reader, settings.scanDays, settings.providers]);

  const collectSamples = useCallback(
    async (provider: ProviderConfig) => {
      if (source !== 'sms') return null;
      const since = new Date(Date.now() - settings.scanDays * 24 * 60 * 60 * 1000);
      return buildSampleReport(provider, await reader.readAll(since));
    },
    [source, reader, settings.scanDays],
  );

  /**
   * Reads one bank (or every bank) for a chosen period, even older than the sync period, and adds what is new to the
   * saved history. Resolves to how many messages were found in the period and how many of them were new.
   */
  const syncRange = useCallback(
    async (range: SyncRange, providerId?: string): Promise<{ found: number; added: number }> => {
      if (source !== 'sms') return { found: 0, added: 0 };
      if (state !== 'granted' && !(await request())) throw new Error('SMS access is off');
      setSyncing(true);
      try {
        const wanted = sendersFor(settings.providers, providerId);
        const inbox = messagesInRange(await reader.readSince(range.from, wanted, range.to), wanted, range);
        const added = await messageStore.upsertMany(inbox);
        setLastAdded(added);
        const mine = (await messageStore.loadAll()).filter((m) => senderMatches(m.sender, senders));
        if (added > 0) load(mine, 'sms');
        setLastSynced(new Date());
        refreshHistory();
        haptic.success();
        return { found: inbox.length, added };
      } finally {
        setSyncing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [source, state, request, reader, settings.providers, senderKey, load, refreshHistory],
  );

  /** Manual sync from pull-to-refresh or the Settings button. */
  const sync = useCallback(async () => {
    if (source !== 'sms' || syncing) return;
    setSyncing(true);
    try {
      // Saved history is still shown without SMS access; pulling to refresh asks for it again.
      if (state !== 'granted') await request();
      await scan('full');
      haptic.success();
    } catch {
      /* keep showing what we have; the "synced" time simply doesn't advance */
    } finally {
      setSyncing(false);
    }
  }, [source, syncing, scan, state, request]);

  /** A full scan that tries a few times: right after access is granted the inbox or database can briefly fail. */
  const scanWithRetry = useCallback(async () => {
    setBusy(true);
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          return await scan('full');
        } catch (error) {
          if (attempt >= FIRST_SCAN_RETRIES) throw error;
          await new Promise((r) => setTimeout(r, 1_000 * (attempt + 1)));
        }
      }
    } finally {
      setBusy(false);
    }
  }, [scan]);

  // Returning users who already granted access skip onboarding; changing banks re-reads the inbox.
  useEffect(() => {
    if (!ready || !historyLoaded || state !== 'granted') return;
    if (source === 'none' || source === 'sms') scanWithRetry().catch(() => {});
  }, [ready, historyLoaded, state, source === 'demo', scanWithRetry]);

  /** Onboarding's button. Granting starts the scan through the effect above; if access was already given, scan again. */
  const allow = useCallback(async () => {
    if (state === 'granted') await scanWithRetry().catch(() => {});
    else await request();
  }, [state, request, scanWithRetry]);

  // A message just arrived while the app is open: read it now. The inbox is written a moment after the broadcast, so
  // try again a few times until it shows up. New transactions then trigger the alert effect below at once.
  useEffect(() => {
    if (source !== 'sms' || state !== 'granted') return;
    let cancelled = false;
    let running = false;
    const stop = onSmsArrived(async () => {
      if (running) return;
      running = true;
      try {
        for (const delay of ARRIVAL_RETRY_MS) {
          await new Promise((r) => setTimeout(r, delay));
          if (cancelled || (await scan('recent').catch(() => 0)) > 0) break;
        }
      } finally {
        running = false;
      }
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [source, state, scan]);

  // While the app is open, also look for new messages regularly, in case a message slipped past the receiver.
  useEffect(() => {
    if (source !== 'sms' || state !== 'granted') return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') scan('recent').catch(() => {});
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [source, state, scan]);

  // Notification permission and the periodic background check follow the user's setting.
  useEffect(() => {
    if (!ready || source !== 'sms') return;
    if (settings.notificationsEnabled) {
      ensureNotificationSetup().then((ok) => (ok ? registerSmsWatch() : undefined)).catch(() => {});
      if (state === 'granted') reader.ensureReceivePermission().catch(() => {});
    } else {
      unregisterSmsWatch().catch(() => {});
    }
  }, [ready, source, settings.notificationsEnabled, state]);

  // Announce transactions seen for the first time (the very first run only records history).
  useEffect(() => {
    if (source !== 'sms' || !settings.notificationsEnabled) return;
    runNotifications({ txs: transactions, settings, ledger, notifier }).catch(() => {});
  }, [transactions, source, settings]);

  // Keep the home-screen widgets in step with what the app shows, and let the Widgets page redraw them on request.
  const refreshWidgets = useCallback(async (): Promise<boolean> => {
    try {
      await writeWidgetData(widgetDataFor(accountSummaries, transactions, settings));
      return true;
    } catch {
      return false;
    }
  }, [accountSummaries, transactions, settings]);
  useEffect(() => {
    if (source === 'sms') refreshWidgets();
  }, [refreshWidgets, source]);

  // Tapping a notification opens that transaction's sheet, even from a cold start.
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | undefined>(undefined);
  const [pending, setPending] = useState<string>();
  useEffect(() => {
    const id = response?.notification.request.identifier;
    const txId = response?.notification.request.content.data?.txId;
    if (!id || handled.current === id) return;
    handled.current = id;
    setPending(typeof txId === 'string' ? txId : undefined);
    setTab('home');
  }, [response]);
  useEffect(() => {
    if (pending && transactions.some((t) => t.id === pending)) {
      setPicking(pending);
      setPending(undefined);
    }
  }, [pending, transactions]);

  const showOnboarding = historyLoaded && source === 'none';

  return (
    <ConfigProvider settings={settings}>
      <View style={[styles.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        {!historyLoaded && source === 'none' ? <LaunchScreen /> : showOnboarding ? (
          <OnboardingScreen
            onAllow={allow}
            onDemo={() => load(demoSms(), 'demo')}
            denied={state === 'denied'}
            busy={busy || state === 'checking' || !ready}
            template={templateOf(settings.buckets)?.id}
            onPickTemplate={(t) => update({ ...settings, buckets: cloneBuckets(t.buckets) })}
          />
        ) : (
          <>
            <View style={styles.body}>
              {tab === 'home' && (
                <DashboardScreen
                  transactions={transactions}
                  isDemo={source === 'demo'}
                  onSeeAll={() => openActivity('ALL')}
                  onPick={onPick}
                  onReviewUnsorted={() => openActivity('UNSORTED')}
                  onOpenBucket={(id, since) => openActivity(bucketFilter(id), since ? { from: since } : undefined)}
                  onExploreDemo={source === 'demo' ? undefined : () => load(demoSms(), 'demo')}
                  onAttention={(t) => (t.kind === 'unsorted' ? openActivity('UNSORTED') : t.kind === 'bucket' ? openActivity(bucketFilter(t.id)) : (setSettingsFocus({ section: 'bills', nonce: Date.now() }), setTab('settings')))}
                  refreshing={syncing}
                  onRefresh={sync}
                  lastSynced={lastSynced}
                  onToggleHide={() => update({ ...settings, hideAmounts: !settings.hideAmounts })}
                  accounts={accountSummaries}
                  balance={balance}
                  setup={setup}
                  onOpenSetup={openSetup}
                  onDismissSetup={() => update({ ...settings, setupDismissed: true })}
                  onSaveName={(name) => update({ ...settings, fullName: name })}
                  suggestions={suggestions}
                  onAcceptSuggestion={acceptSuggestion}
                  onDismissSuggestion={dismissSuggestion}
                  onOpenEqub={() => { setSettingsFocus({ section: 'equb', nonce: Date.now() }); setTab('settings'); }}
                  onOpenGoals={() => { setSettingsFocus({ section: 'goals', nonce: Date.now() }); setTab('settings'); }}
                  onOpenCommitments={() => { setSettingsFocus({ section: 'commitments', nonce: Date.now() }); setTab('settings'); }}
                  onMoveMoney={(periodStart, from, to, amount) => update({ ...settings, bucketMoves: addMove(settings.bucketMoves, periodStart, from, to, amount) })}
                  onUndoMove={(id) => update({ ...settings, bucketMoves: removeMove(settings.bucketMoves, id) })}
                />
              )}
              {tab === 'activity' && (
                <TransactionsScreen key={`${activityFilter}:${activityRange?.from?.getTime() ?? ''}`} transactions={transactions} initialFilter={activityFilter} initialRange={activityRange} onPick={onPick} refreshing={syncing} onRefresh={sync} accounts={accountSummaries} onOpenSettings={(section) => { setSettingsFocus({ section, nonce: Date.now() }); setTab('settings'); }} onAssignMany={assignBucketToMany} onChangeSavedViews={(views) => update({ ...settings, savedViews: views })} />
              )}
              {tab === 'insights' && <InsightsScreen transactions={transactions} plan={assistantPlan} balance={balance} onOpenBucket={(id) => openActivity(bucketFilter(id))} onToggleMonthly={(key, on) => update({ ...settings, monthlyPayees: on ? [...settings.monthlyPayees.filter((m) => m !== `payee:${key}`), `payee:${key}`] : settings.monthlyPayees.filter((m) => m !== `payee:${key}`) })} />}
              {tab === 'settings' && <SettingsScreen key={settingsReset} transactions={transactions} settings={settings} onChange={update} onSync={sync} onSyncRange={syncRange} syncing={syncing} lastSynced={lastSynced} isDemo={source === 'demo'} onDiscover={discover} onCollectSamples={collectSamples} accountSummaries={accountSummaries} monthBudgetBase={monthBudgetBase} onExport={exportCsv} history={history} onClearHistory={clearHistory} lastAdded={lastAdded} diagnostics={diagnostics} onTestAlert={testAlert} onRefreshWidgets={refreshWidgets} onBackup={makeBackup} onRestore={restoreBackup} balance={balance} messages={messages} focus={settingsFocus} onFocusHandled={() => setSettingsFocus(undefined)} />}
            </View>
            <TabBar active={tab} onChange={(t) => {
                if (t === 'activity') return openActivity('ALL');
                if (t === 'settings' && tab === 'settings') setSettingsReset((n) => n + 1);
                setTab(t);
              }} />
            <TransactionSheet tx={pickedTx} isManualBucket={isManualBucket} onClose={() => setPicking(null)} onEdit={edit} transactions={transactions} messages={messages} onLinkPaybacks={linkPaybacks} onCreateBucket={createBucket} onToggleSalarySender={(name) => update({ ...settings, salarySenders: toggleSalarySender(settings.salarySenders, name) })} onToggleMonthly={(t, on) => update({ ...settings, monthlyPayees: setMonthly(settings.monthlyPayees, t, on) })} />
          </>
        )}
      </View>
    </ConfigProvider>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1 },
});
