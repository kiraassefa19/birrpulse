import { DEFAULT_PROVIDERS } from '@/domain/providers';
import { buildRegistry } from '@/infrastructure/parsers/registry-factory';

// A real Dashen Bank debit; the pasted copy also carried a survey link preview, which must not matter.
const body = `Dear Customer, your account '5123**456' is debited with ETB 1,300.00 on 21/11/2026 at 03:17:21 PM. Your current balance is ETB 240.13.\nDashen Bank - Always one step ahead!.\n Feedback: https://forms.gle/VUEBDtQu2WFg8VBJ9`;

describe('Dashen Bank debit message', () => {
  const registry = buildRegistry(DEFAULT_PROVIDERS);
  it.each(['Dashen Bank', 'DashenBank', 'DASHEN'])('is read in full from sender %s', (sender) => {
    const p = registry.parse({ id: '1', sender, body, receivedAt: new Date(2026, 10, 21, 15, 17) });
    expect(p).toMatchObject({ provider: 'DASHEN', direction: 'DEBIT', amount: 130_000, balanceAfter: 24_013, accountHint: '5123**456' });
    expect(p!.occurredAt.getDate()).toBe(21);
    expect(p!.occurredAt.getMonth()).toBe(10);
  });
});

describe('the same Dashen debit arriving from two senders', () => {
  const text = `Dear Customer, your account '5123**456' is debited with ETB 1,300.00 on 21/11/2026 at 03:17:21 PM. Your current balance is ETB 240.13.\nDashen Bank - Always one step ahead!.`;
  const sms = (id: string, sender: string, sec: number) => ({ id, sender, body: text, receivedAt: new Date(2026, 10, 21, 15, 17, sec) });

  it('is one payment of 1,300, not two', async () => {
    const { buildTransactions } = await import('@/application/build-transactions');
    // Building already merges the two messages.
    const txs = buildTransactions([sms('a', 'Dashen Bank', 22), sms('b', 'DBSuperApp', 24)]);
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({ amount: 130_000, balanceAfter: 24_013, duplicateCount: 2 });
  });

  it('keeps two real 1,300 payments apart when each has its own balance', async () => {
    const { buildTransactions } = await import('@/application/build-transactions');
    const second = { ...sms('c', 'Dashen Bank', 50), body: text.replace('240.13', '1.00') };
    const txs = buildTransactions([sms('a', 'Dashen Bank', 22), second]);
    expect(txs).toHaveLength(2);
  });
});

describe('whatever the Super App calls itself', () => {
  const text = `Dear Customer, your account '5123**456' is debited with ETB 1,300.00 on 21/11/2026 at 03:17:21 PM. Your current balance is ETB 240.13.\nDashen Bank - Always one step ahead!.`;
  it.each(['Dashen Super App', 'DashenSuperApp', 'Dashen SuperApp', 'DB SuperApp', 'DBSuperApp', 'Dashen'])('merges Dashen Bank with %s', async (app) => {
    const { buildTransactions } = await import('@/application/build-transactions');
    const mk = (id: string, sender: string, sec: number) => ({ id, sender, body: text, receivedAt: new Date(2026, 10, 21, 15, 17, sec) });
    expect(buildTransactions([mk('a', 'Dashen Bank', 22), mk('b', app, 30)])).toHaveLength(1);
    expect(buildTransactions([mk('b', app, 22), mk('a', 'Dashen Bank', 30)])).toHaveLength(1);
  });
});
