import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';
import { applyDebtNotes, debtKey, debtReminders, setDebtNote } from '@/application/debt-notes';
import { summarizeDebts } from '@/application/debts';
import { setCalendar } from '@/application/dates';
import { Equb, equbReminders, equbStatus } from '@/application/equb';
import { describeCustom } from '@/application/date-ranges';
import { formatEtb } from '@/domain/money';
import { Transaction } from '@/domain/transaction';

const SRC = join(__dirname, '..', 'src');
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
});

describe('every date follows the chosen calendar', () => {
  afterEach(() => setCalendar('GREGORIAN'));

  it('is never written around fmtDate, so no date can quietly stay Gregorian', () => {
    // Month names for a Gregorian month's range ("October 2026") use an explicit locale and are left alone on purpose.
    const around = /toLocaleDateString\(\s*\[\s*\]|toLocaleString\(\s*\[\s*\]\s*,\s*\{\s*dateStyle/;
    const offenders = files(SRC)
      .filter((f) => !/application[\\/](dates|ethiopian-calendar|calendar-sample)\.ts$/.test(f))
      .filter((f) => around.test(readFileSync(f, 'utf8')))
      .map((f) => relative(SRC, f));
    expect(offenders).toEqual([]);
  });

  it('shows the due day of a debt reminder in Ethiopian months once chosen', () => {
    const borrowed: Transaction = { id: 'b', provider: 'CBE', direction: 'CREDIT', kind: 'TRANSFER', amount: 1_000_000, occurredAt: new Date(2026, 8, 1), sourceSmsId: 'b', isInternal: true, transferKind: 'LOAN', counterparty: 'Kebede' };
    const notes = setDebtNote({}, debtKey('OWE', 'Kebede'), { due: new Date(2026, 9, 10) }); // 30 Meskerem 2019
    const views = applyDebtNotes(summarizeDebts([borrowed]), 'OWE', notes, new Date(2026, 9, 17));
    expect(debtReminders(views, formatEtb)[0]!.body).toMatch(/Oct/);
    setCalendar('ETHIOPIAN');
    const body = debtReminders(views, formatEtb)[0]!.body;
    expect(body).toContain('30 Mes');
    expect(body).not.toMatch(/Oct/);
  });

  it('shows an equb reminder\'s due day in Ethiopian months, and a custom range', () => {
    const equb: Equb = { id: 'e', name: 'Office equb', amount: 500_000, frequency: 'MONTHLY', members: 12, start: '2026-10-01', payee: 'Selam Equb' };
    const now = new Date(2026, 9, 17);
    setCalendar('ETHIOPIAN_AM');
    const late = equbReminders([equbStatus(equb, [], now)], now, formatEtb).find((r) => r.id.endsWith(':late'))!;
    expect(late.body).toContain('21 መስከረም'); // 1 Oct 2026 is the 21st of Meskerem, which began on 11 Sep
    expect(describeCustom({ from: new Date(2026, 9, 11), to: new Date(2026, 9, 17) })).toContain('ጥቅምት'); // 11 to 17 Oct: Tikimt 1 to 7
  });
});
