import { buildTransactions } from '@/application/build-transactions';
import { findDate } from '@/infrastructure/parsers/shared';

// A real pair for one payment. The Super App writes the time as "03:17:20" with no AM or PM; the bank writes "03:17:21 PM".
const app = `Dear DAWIT ALEMU TESFAYE, you have successfully transferred ETB 1,300.00 from your account number 5123**456 to SAMSON TADESSE BEKELE's phone number  +251**789 on 2026-11-21 at 03:17:20 with transaction reference: 555XYZQ26325000A. The service
charge is ETB 0.00, VAT (15%) ETB 0.00 and DRRF (5%)
ETB 0.00. Your current balance is ETB 240.13.

Download receipt: = https://receipts.dashenbanksc.com/receipt/555XYZQ26325000A.
Share us your feedback: https://forms.gle/mbzfguGEdytV5GKj6 Contact us on: 6333.
Thank you for using Dashen Super app`;
const bank = `Dear Customer, your account '5123**456' is debited with ETB 1,300.00 on 21/11/2026 at 03:17:21 PM. Your current balance is ETB 240.13.
Dashen Bank - Always one step ahead!.
 Feedback: https://forms.gle/VUEBDtQu2WFg8VBJ9`;

const at = (s: number) => new Date(2026, 10, 21, 15, 17, s);
const msgs = (order: 'appFirst' | 'bankFirst') => {
  const a = { id: 'a', sender: 'DashenSuperApp', body: app, receivedAt: at(22) };
  const b = { id: 'b', sender: 'Dashen Bank', body: bank, receivedAt: at(24) };
  return order === 'appFirst' ? [a, b] : [b, a];
};

describe('Dashen Super App and Dashen Bank report one transfer', () => {
  it.each(['appFirst', 'bankFirst'] as const)('is one payment (%s)', (order) => {
    const txs = buildTransactions(msgs(order));
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({ amount: 130_000, balanceAfter: 24_013, counterparty: 'SAMSON TADESSE BEKELE', reference: '555XYZQ26325000A', duplicateCount: 2 });
  });

  it('reads the time from when it arrived when AM or PM is left off', () => {
    expect(findDate('on 2026-11-21 at 03:17:20 with', at(22)).getHours()).toBe(15);
    // Morning payments stay in the morning, and a 24-hour clock is untouched.
    expect(findDate('on 2026-11-21 at 03:17:20 with', new Date(2026, 10, 21, 3, 17, 25)).getHours()).toBe(3);
    expect(findDate('on 2026-11-21 at 16:17:20 with', at(22)).getHours()).toBe(16);
    expect(findDate('on 2026-11-21 at 03:17:20 PM with', new Date(2026, 10, 21, 3, 17, 25)).getHours()).toBe(15);
  });

  it('does not take the word "reference" for a reference code', () => {
    const [tx] = buildTransactions([{ id: 'x', sender: 'DashenSuperApp', body: app, receivedAt: at(22) }]);
    expect(tx!.reference).toBe('555XYZQ26325000A');
  });
});
