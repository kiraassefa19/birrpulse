import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildWithDiagnostics } from '@/application/build-transactions';
import { annotate, assignMany } from '@/application/annotations';
import { setSplit, SplitPart } from '@/application/splits';
import { assignBucket, BucketRules, EMPTY_RULES } from '@/application/categorization';
import { AppSettings } from '@/application/settings';
import { EMPTY_PAYBACK_RULES, PaybackRules, updatePaybackLinks } from '@/application/paybacks';
import { assignTransfer, EMPTY_TRANSFER_RULES, TransferChoice, TransferRules } from '@/application/transfer-rules';
import { BucketId } from '@/domain/budget';
import { IncomeCategoryId } from '@/domain/income';
import { assignIncome, EMPTY_INCOME_RULES } from '@/application/income';
import { RawSms, Transaction } from '@/domain/transaction';
import { AsyncStorageBucketRulesStore } from '@/infrastructure/storage/async-storage-bucket-rules';
import { AsyncStoragePaybackRulesStore } from '@/infrastructure/storage/async-storage-payback-rules';
import { AsyncStorageTransferRulesStore } from '@/infrastructure/storage/async-storage-transfer-rules';

const bucketStore = new AsyncStorageBucketRulesStore();
const transferStore = new AsyncStorageTransferRulesStore();
const paybackStore = new AsyncStoragePaybackRulesStore();

export type DataSource = 'none' | 'sms' | 'demo';

/** What the user decided in the sheet. Either part may be omitted. */
export interface TransactionEdit {
  bucket?: BucketId | null;
  /** Income type for money coming in; null clears the choice. */
  income?: IncomeCategoryId | null;
  transfer?: TransferChoice | null;
  /** A note on the payment; null or empty clears it. */
  note?: string | null;
  /** Tags on the payment, replacing the ones it had. */
  tags?: string[];
  /** A receipt photo, by file name; null removes it. */
  photo?: string | null;
  /** Shares the payment between buckets (parts that add up to what it cost); null puts it back in one piece. */
  splits?: SplitPart[] | null;
  applyToCounterparty: boolean;
}

export function useTransactions(settings: AppSettings) {
  const [messages, setMessages] = useState<RawSms[]>([]);
  const [source, setSource] = useState<DataSource>('none');
  const [bucketRules, setBucketRules] = useState<BucketRules>(EMPTY_RULES);
  const [transferRules, setTransferRules] = useState<TransferRules>(EMPTY_TRANSFER_RULES);
  const [paybackRules, setPaybackRules] = useState<PaybackRules>(EMPTY_PAYBACK_RULES);
  const loaded = useRef(false);
  const demo = useRef(false);
  demo.current = source === 'demo';

  useEffect(() => {
    Promise.all([bucketStore.load(), transferStore.load(), paybackStore.load()]).then(([b, t, p]) => {
      setBucketRules(b);
      setTransferRules(t);
      setPaybackRules(p);
      loaded.current = true;
    });
  }, []);

  const load = useCallback((next: RawSms[], from: DataSource) => {
    setMessages(next);
    setSource(from);
  }, []);

  // Demo choices are throwaway; never mix them into the user's saved rules.
  const persistable = () => !demo.current && loaded.current;

  const edit = useCallback((tx: Transaction, change: TransactionEdit) => {
    if (change.bucket !== undefined) {
      setBucketRules((prev) => {
        const next = assignBucket(prev, tx, change.bucket!, change.applyToCounterparty);
        if (persistable()) bucketStore.save(next).catch(() => {});
        return next;
      });
    }
    if (change.note !== undefined || change.tags !== undefined || change.photo !== undefined) {
      setBucketRules((prev) => {
        const next = annotate(prev, tx, { note: change.note, tags: change.tags, photo: change.photo });
        if (persistable()) bucketStore.save(next).catch(() => {});
        return next;
      });
    }
    if (change.splits !== undefined) {
      setBucketRules((prev) => {
        const next = setSplit(prev, tx, change.splits ?? null);
        if (persistable()) bucketStore.save(next).catch(() => {});
        return next;
      });
    }
    if (change.income !== undefined) {
      setBucketRules((prev) => {
        const next = { ...prev, income: assignIncome(prev.income ?? EMPTY_INCOME_RULES, tx, change.income!, change.applyToCounterparty) };
        if (persistable()) bucketStore.save(next).catch(() => {});
        return next;
      });
    }
    if (change.transfer !== undefined) {
      setTransferRules((prev) => {
        const next = assignTransfer(prev, tx, change.transfer!, change.applyToCounterparty);
        if (persistable()) transferStore.save(next).catch(() => {});
        return next;
      });
    }
  }, []);

  /** Puts several payments in one bucket (or back to automatic with null) in one step, one saved write. */
  const assignBucketToMany = useCallback((txs: readonly Transaction[], bucket: BucketId | null) => {
    setBucketRules((prev) => {
      const next = assignMany(prev, txs, bucket);
      if (persistable()) bucketStore.save(next).catch(() => {});
      return next;
    });
  }, []);

  /** Replaces every saved sorting choice at once, for restoring a backup. */
  const replaceRules = useCallback(async (b: BucketRules, t: TransferRules, p: PaybackRules) => {
    setBucketRules(b);
    setTransferRules(t);
    setPaybackRules(p);
    await Promise.all([bucketStore.save(b), transferStore.save(t), paybackStore.save(p)]);
  }, []);

  /** `changes[creditId] = expenseId` links a payback to an expense; `null` unlinks it. */
  const linkPaybacks = useCallback((changes: Record<string, string | null>) => {
    setPaybackRules((prev) => {
      const next = updatePaybackLinks(prev, changes);
      if (persistable()) paybackStore.save(next).catch(() => {});
      return next;
    });
  }, []);

  const built = useMemo(
    () => buildWithDiagnostics(messages, bucketRules, transferRules, settings, paybackRules),
    [messages, bucketRules, transferRules, settings, paybackRules],
  );
  return { transactions: built.transactions, diagnostics: built.diagnostics, source, load, edit, assignBucketToMany, linkPaybacks, messages, bucketRules, transferRules, paybackRules, replaceRules };
}
