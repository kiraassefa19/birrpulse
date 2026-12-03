import { createContext, ReactNode, useContext } from 'react';
import { AppSettings, cloneDefaults } from '@/application/settings';
import { accountLabel } from '@/application/format';
import { Transaction } from '@/domain/transaction';

const ConfigContext = createContext<AppSettings>(cloneDefaults());

export function ConfigProvider({ settings, children }: { settings: AppSettings; children: ReactNode }) {
  return <ConfigContext.Provider value={settings}>{children}</ConfigContext.Provider>;
}

export const useConfig = (): AppSettings => useContext(ConfigContext);

/** Display helpers so rows can show the user's own bank and bucket names. */
export function useLookups() {
  const { buckets, incomeCategories, providers, accounts } = useConfig();
  const providerLabel = (id: string) => providers.find((p) => p.id === id)?.label ?? id;
  return {
    bucket: (id?: string) => buckets.find((b) => b.id === id),
    incomeType: (id?: string) => incomeCategories.find((c) => c.id === id),
    providerLabel,
    /** The user's own name for the account, else the bank with its visible digits. */
    accountLabel: (tx: Pick<Transaction, 'accountId' | 'provider' | 'accountHint'>) => {
      const named = accounts.find((a) => a.id === tx.accountId);
      if (named) return named.name;
      return accountLabel(tx, [], providers);
    },
  };
}
