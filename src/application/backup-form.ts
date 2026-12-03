import { BackupSummary } from './backup';

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** What a backup holds, one short line per kind, leaving out what it has none of. */
export function summaryLines(s: BackupSummary): string[] {
  return [
    count(s.buckets, 'bucket'),
    s.bills > 0 && count(s.bills, 'bill'),
    s.equbs > 0 && count(s.equbs, 'equb'),
    s.goals > 0 && count(s.goals, 'goal'),
    s.banks > 0 && count(s.banks, 'bank'),
    s.choices > 0 && `${count(s.choices, 'choice')} you made by hand`,
    s.messages > 0 ? count(s.messages, 'saved message') : 'No saved messages (they are read again from your inbox)',
  ].filter((x): x is string => typeof x === 'string');
}

/** "Made on 2 Oct 2026", in whatever way the caller writes dates; empty when the backup has no date. */
export const madeOn = (s: BackupSummary, write: (d: Date) => string): string => (s.createdAt ? `Made on ${write(s.createdAt)}` : '');
