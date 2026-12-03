import { useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { AppSettings } from '@/application/settings';
import { AboutPage } from './settings/AboutPage';
import { AccountsPage } from './settings/AccountsPage';
import { AlertsPage } from './settings/AlertsPage';
import { AppearancePage } from './settings/AppearancePage';
import { BanksPage } from './settings/BanksPage';
import { BillsPage } from './settings/BillsPage';
import { CommitmentsPage } from './settings/CommitmentsPage';
import { DebtsPage } from './settings/DebtsPage';
import { EqubPage } from './settings/EqubPage';
import { GoalsPage } from './settings/GoalsPage';
import { BucketsPage } from './settings/BucketsPage';
import { DataPage } from './settings/DataPage';
import { HomeLayoutPage } from './settings/HomeLayoutPage';
import { ProfilePage } from './settings/ProfilePage';
import { SalaryPage } from './settings/SalaryPage';
import { WidgetsPage } from './settings/WidgetsPage';
import { SettingsHome } from './settings/SettingsHome';
import { SettingsData, SettingsPageKey } from './settings/types';
import { IncomePage } from './settings/IncomePage';
import { Toast } from '../ui/Toast';

interface Props extends SettingsData {
  settings: AppSettings;
  onChange: (next: AppSettings) => void;
  isDemo: boolean;
  /** Open a page directly, e.g. from the setup checklist. `nonce` lets the same page be requested again. */
  focus?: { section: 'banks' | 'profile' | 'accounts' | 'salary' | 'bills' | 'equb' | 'goals' | 'commitments' | 'debts'; nonce: number };
  /** Called once the requested page has been opened, so the request is not repeated the next time Settings appears. */
  onFocusHandled?: () => void;
}

/**
 * Settings as a short list of categories. Each opens a focused page (so no screen is a long wall of controls), and the
 * Android back button and the page's own back button return to the list.
 */
export function SettingsScreen({ settings, onChange, isDemo, focus, onFocusHandled, ...data }: Props) {
  const [page, setPage] = useState<SettingsPageKey | null>(null);

  useEffect(() => {
    if (!focus) return;
    setPage(focus.section);
    // Without this the request stays set, and every later visit to Settings would jump back to that page.
    onFocusHandled?.();
  }, [focus?.nonce]);

  useEffect(() => {
    if (!page) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setPage(null);
      return true;
    });
    return () => sub.remove();
  }, [page]);

  // Every change on a settings page saves straight away; say so, so nobody wonders whether it took.
  const [saved, setSaved] = useState(0);
  const save = (next: AppSettings) => {
    onChange(next);
    setSaved((n) => n + 1);
  };
  const common = { settings, onChange: save, isDemo, onBack: () => setPage(null) };

  const body = (() => {
    switch (page) {
      case 'profile': return <ProfilePage {...common} messages={data.messages} />;
      case 'accounts': return <AccountsPage {...common} accountSummaries={data.accountSummaries} />;
      case 'banks': return <BanksPage {...common} onDiscover={data.onDiscover} onCollectSamples={data.onCollectSamples} diagnostics={data.diagnostics} messages={data.messages} />;
      case 'salary': return <SalaryPage {...common} transactions={data.transactions} />;
      case 'bills': return <BillsPage {...common} transactions={data.transactions} onOpenEqub={() => setPage('equb')} />;
      case 'equb': return <EqubPage {...common} transactions={data.transactions} />;
      case 'debts': return <DebtsPage {...common} transactions={data.transactions} />;
      case 'goals': return <GoalsPage {...common} transactions={data.transactions} />;
      case 'commitments': return <CommitmentsPage {...common} transactions={data.transactions} balance={data.balance} onOpenPage={setPage} />;
      case 'income': return <IncomePage {...common} transactions={data.transactions} />;
      case 'buckets': return <BucketsPage {...common} monthBudgetBase={data.monthBudgetBase} />;
      case 'about': return <AboutPage {...common} />;
      case 'alerts': return <AlertsPage {...common} onTestAlert={data.onTestAlert} />;
      case 'appearance': return <AppearancePage {...common} />;
      case 'widgets': return <WidgetsPage {...common} accountSummaries={data.accountSummaries} transactions={data.transactions} onRefreshWidgets={data.onRefreshWidgets} />;
      case 'home': return <HomeLayoutPage {...common} />;
      case 'data': return <DataPage {...common} onSync={data.onSync} onSyncRange={data.onSyncRange} syncing={data.syncing} lastSynced={data.lastSynced} onExport={data.onExport} history={data.history} onClearHistory={data.onClearHistory} lastAdded={data.lastAdded} diagnostics={data.diagnostics} onBackup={data.onBackup} onRestore={data.onRestore} />;
      default: return <SettingsHome settings={settings} accountSummaries={data.accountSummaries} history={data.history} onOpen={setPage} />;
    }
  })();

  return (
    <View style={{ flex: 1 }}>
      {body}
      {page !== null && <Toast nonce={saved} />}
    </View>
  );
}
