import { applyIncome, EMPTY_INCOME_RULES } from './income';
import { detectBorrowing } from './debts';
import { applyBills, manualBucketChoice } from '@/application/bills';
import { applyAnnotations } from '@/application/annotations';
import { applySplits } from '@/application/splits';
import { applyEqubs } from '@/application/equb';
import { SAVINGS_BUCKET_ID } from '@/domain/budget';
import { applyAccounts, assignAutoAccounts, upgradePairsToSavings } from '@/application/accounts';
import { BucketRules, EMPTY_RULES, isNoBucket, resolveBucket } from '@/application/categorization';
import { BankHealth, bankHealth } from '@/application/bank-health';
import { readWithLearning } from '@/application/learning/self-taught';
import { readWithTaught } from '@/application/learning/taught';
import { looksLikeTransaction } from '@/application/discover-senders';
import { mergeDuplicates } from '@/application/merge-duplicates';
import { inferOwnTransfers } from '@/application/own-inference';
import { applyPaybacks, EMPTY_PAYBACK_RULES, PaybackRules } from '@/application/paybacks';
import { BalanceCheck, reconcileBalances } from '@/application/reconcile-balances';
import { applySalary } from '@/application/salary';
import { AppSettings, cloneDefaults } from '@/application/settings';
import { applyTransferRules, EMPTY_TRANSFER_RULES, TransferRules } from '@/application/transfer-rules';
import { detectInternalTransfers } from '@/application/transfers/internal-transfer-detector';
import { senderMatches } from '@/domain/providers';
import { ParsedTransaction, RawSms, Transaction } from '@/domain/transaction';
import { buildRegistry } from '@/infrastructure/parsers/registry-factory';

/** What the pipeline learned about itself while reading, for showing how well each bank is understood. */
export interface Diagnostics {
  balance: BalanceCheck;
  banks: BankHealth[];
  /** Senders whose wording the app taught itself. */
  learnedSenders: string[];
  /** Transactions recognised as the user's own money moving between their accounts without being told. */
  inferredOwn: number;
  /** Messages read with what the person taught, and the banks they were for. */
  taughtRead: number;
  /** Ids of messages that look like payments but could not be read, newest first (at most 100), so they can be taught. */
  unreadPayments: string[];
  /** Messages folded into another because they reported the same payment. */
  duplicatesMerged: number;
}

/**
 * The full pipeline from raw SMS to display-ready transactions:
 * read each message (built-in parsers first, then what the app has taught itself about that sender), check the balance
 * chain, apply the user's transfer decisions, tag their accounts, detect and infer moves between their own accounts,
 * apply paybacks, mark salary, then resolve buckets.
 * Shared by the UI and the background task so both always agree.
 */
export function buildWithDiagnostics(
  messages: readonly RawSms[],
  bucketRules: BucketRules = EMPTY_RULES,
  transferRules: TransferRules = EMPTY_TRANSFER_RULES,
  settings: AppSettings = cloneDefaults(),
  paybackRules: PaybackRules = EMPTY_PAYBACK_RULES,
): { transactions: Transaction[]; diagnostics: Diagnostics } {
  const registry = buildRegistry(settings.providers);

  const parsed = new Map<string, ParsedTransaction>();
  const unread: RawSms[] = [];
  for (const sms of messages) {
    const tx = registry.parse(sms);
    if (tx) parsed.set(sms.id, tx);
    else unread.push(sms);
  }

  const providerFor = (sender: string) => settings.providers.find((p) => p.enabled && senderMatches(sender, p.senders))?.id;
  // What the person explained comes first: they know their bank's wording better than any guess.
  const taught = readWithTaught(unread, settings.taught, providerFor);
  for (const [id, tx] of taught.parsed) parsed.set(id, tx);
  // Then what the built-in parsers could not read, the app tries to teach itself from the sender's own messages.
  const learned = readWithLearning(messages, unread.filter((m) => !parsed.has(m.id)), providerFor);
  for (const [id, tx] of learned.parsed) parsed.set(id, tx);

  const read: Transaction[] = messages.filter((m) => parsed.has(m.id)).map((m) => ({ ...parsed.get(m.id)!, via: m.sender, id: `sms-${m.id}`, isInternal: !!parsed.get(m.id)!.loanRepayment, transferKind: parsed.get(m.id)!.loanRepayment ? ('LOAN' as const) : undefined }));
  // The same payment reported twice (a message and its receipt, or a repeat) is one transaction.
  const { txs: deduped, merged } = mergeDuplicates(read);
  const { txs: base, check } = reconcileBalances(deduped);

  const own = { providers: settings.providers, accounts: settings.accounts, fullName: settings.fullName };
  const named = upgradePairsToSavings(detectInternalTransfers(assignAutoAccounts(applyAccounts(detectBorrowing(applyTransferRules(base, transferRules)), settings.accounts, settings.fullName))), settings.accounts);
  // With the first pairs found, the user's own accounts and name become known; use them to catch the legs left unpaired.
  const inferred = inferOwnTransfers(named, own);
  const transfers = upgradePairsToSavings(detectInternalTransfers(inferred), settings.accounts);

  const salaried = applySalary(applyPaybacks(transfers, paybackRules), { salarySenders: settings.salarySenders, accounts: settings.accounts });
  const resolved = applyIncome(salaried, bucketRules.income ?? EMPTY_INCOME_RULES, settings.incomeCategories)
    .map((t) => ({ ...t, bucket: resolveBucket(t, bucketRules, settings.buckets, settings.amountRules), ...(t.direction === 'DEBIT' && !t.isInternal && isNoBucket(t, bucketRules) ? { noBucket: true } : {}) }));
  // A payment that follows one of the user's bills goes in that bill's bucket, unless they chose a bucket by hand.
  const billed = applyBills(resolved, settings.bills.filter((b) => settings.buckets.some((x) => x.id === b.bucket)), manualBucketChoice(bucketRules));
  // Equb contributions are savings, and a payout is the member's own pot coming back, not income to budget from.
  const savingsBucket = settings.buckets.find((b) => b.id === SAVINGS_BUCKET_ID)?.id;
  const transactions = applySplits(applyAnnotations(applyEqubs(billed, settings.equbs, savingsBucket, manualBucketChoice(bucketRules)), bucketRules), bucketRules)
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());

  return {
    transactions,
    diagnostics: {
      balance: check,
      banks: bankHealth(messages, new Set(parsed.keys()), transactions, settings.providers),
      learnedSenders: learned.learnedSenders,
      inferredOwn: transactions.filter((t) => t.inferredOwn).length,
      duplicatesMerged: merged,
      taughtRead: taught.parsed.size,
      unreadPayments: unreadPayments(messages, parsed),
    },
  };
}

/** Messages that look like payments and were not read, newest first: the ones worth teaching the app about. */
function unreadPayments(messages: readonly RawSms[], parsed: ReadonlyMap<string, ParsedTransaction>): string[] {
  return messages
    .filter((m) => !parsed.has(m.id) && looksLikeTransaction(m.body))
    .sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime())
    .slice(0, 100)
    .map((m) => m.id);
}

export function buildTransactions(
  messages: readonly RawSms[],
  bucketRules: BucketRules = EMPTY_RULES,
  transferRules: TransferRules = EMPTY_TRANSFER_RULES,
  settings: AppSettings = cloneDefaults(),
  paybackRules: PaybackRules = EMPTY_PAYBACK_RULES,
): Transaction[] {
  return buildWithDiagnostics(messages, bucketRules, transferRules, settings, paybackRules).transactions;
}
