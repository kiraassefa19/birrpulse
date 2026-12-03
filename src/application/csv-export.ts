import { Santim } from '@/domain/money';
import { netAmount, Transaction } from '@/domain/transaction';
import { roleLabel, txRole } from './transaction-labels';

const money = (s: Santim): string => `${s < 0 ? '-' : ''}${Math.floor(Math.abs(s) / 100)}.${String(Math.abs(s) % 100).padStart(2, '0')}`;
const cell = (v: string | number | undefined): string => {
  const text = v === undefined ? '' : String(v);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const pad = (n: number) => String(n).padStart(2, '0');

const HEADER = ['Date', 'Time', 'Direction', 'Amount (ETB)', 'Fee (ETB)', 'Your cost / income (ETB)', 'Account', 'Counterparty', 'Bucket', 'Type', 'Reference', 'Balance after (ETB)', 'Note', 'Tags'];

export interface CsvLabels {
  account: (tx: Transaction) => string;
  bucket: (id?: string) => string | undefined;
  /** The user's name for an equb, so a contribution reads "Equb contribution (Office equb)". */
  equb?: (id: string) => string | undefined;
}

/** The kind of money, with the equb's name for equb payments so a spreadsheet can tell them apart. */
const typeOf = (t: Transaction, labels: CsvLabels): string => {
  const role = txRole(t);
  const equb = (role === 'EQUB_CONTRIBUTION' || role === 'EQUB_PAYOUT') && t.equb ? labels.equb?.(t.equb) : undefined;
  return equb ? `${roleLabel(t)} (${equb})` : roleLabel(t);
};

/** Spreadsheet-friendly export, oldest first, with amounts as plain decimals. */
export function toCsv(txs: readonly Transaction[], labels: CsvLabels): string {
  const rows = [...txs]
    .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())
    .map((t) => {
      const d = t.occurredAt;
      return [
        `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
        `${pad(d.getHours())}:${pad(d.getMinutes())}`,
        t.direction === 'DEBIT' ? 'Out' : 'In',
        money(t.amount),
        t.fee ? money(t.fee) : '',
        money(netAmount(t)),
        labels.account(t),
        t.counterparty,
        labels.bucket(t.bucket),
        typeOf(t, labels),
        t.reference,
        t.balanceAfter === undefined ? '' : money(t.balanceAfter),
        t.note,
        (t.tags ?? []).join('; '),
      ].map(cell).join(',');
    });
  return [HEADER.join(','), ...rows].join('\n');
}

export type ExportRange = 'ALL' | 'MONTH' | '90D';

export const EXPORT_RANGES: ReadonlyArray<{ key: ExportRange; label: string }> = [
  { key: 'ALL', label: 'Everything' },
  { key: 'MONTH', label: 'This month' },
  { key: '90D', label: 'Last 3 months' },
];

/** The first day an export should include, or undefined for everything. */
export function exportSince(range: ExportRange, now: Date = new Date()): Date | undefined {
  if (range === 'MONTH') return new Date(now.getFullYear(), now.getMonth(), 1);
  if (range === '90D') return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 90);
  return undefined;
}
