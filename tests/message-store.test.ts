import { buildTransactions } from '@/application/build-transactions';
import { SqliteMessageStore } from '@/infrastructure/storage/sqlite-message-store';
import { RawSms } from '@/domain/transaction';
import { createTestDatabase } from './helpers/sqljs-database';
import { CBE_REAL_CREDIT, CBE_REAL_DEBIT, sms } from './fixtures';

const make = async () => {
  const db = await createTestDatabase();
  return { db, store: new SqliteMessageStore(db) };
};
const msg = (id: string, body: string, at: Date, sender = 'CBE'): RawSms => ({ id, sender, body, receivedAt: at });

describe('message history in SQLite', () => {
  it('creates the schema once and records its version', async () => {
    const { db, store } = await make();
    await store.init();
    await store.init();
    const [v] = await db.all<{ user_version: number }>('PRAGMA user_version');
    expect(v!.user_version).toBe(1);
    const tables = await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'");
    expect(tables.map((t) => t.name)).toContain('messages');
  });

  it('tries the setup again after a failed first attempt instead of failing forever', async () => {
    const { db } = await make();
    const realAll = db.all.bind(db);
    let fail = true;
    db.all = (async (sql: string, params?: never) => {
      if (fail) {
        fail = false;
        throw new Error('database is locked');
      }
      return realAll(sql, params);
    }) as typeof db.all;
    const store = new SqliteMessageStore(db);
    await expect(store.init()).rejects.toThrow('database is locked');
    expect(await store.upsertMany([msg('1', 'a', new Date(2026, 9, 1))])).toBe(1);
  });

  it('stores messages and returns them oldest first with real dates', async () => {
    const { store } = await make();
    const later = msg('2', 'later', new Date(2026, 9, 2, 9));
    const earlier = msg('1', 'earlier', new Date(2026, 8, 1, 9));
    expect(await store.upsertMany([later, earlier])).toBe(2);
    const all = await store.loadAll();
    expect(all.map((m) => m.id)).toEqual(['1', '2']);
    expect(all[0]!.receivedAt).toEqual(new Date(2026, 8, 1, 9));
    expect(all[0]).toEqual(earlier);
  });

  it('never stores the same message twice, however often the inbox is re-read', async () => {
    const { store } = await make();
    const batch = [msg('1', 'a', new Date(2026, 9, 1)), msg('2', 'b', new Date(2026, 9, 2))];
    expect(await store.upsertMany(batch)).toBe(2);
    expect(await store.upsertMany(batch)).toBe(0);
    expect(await store.upsertMany([...batch, msg('3', 'c', new Date(2026, 9, 3))])).toBe(1);
    expect((await store.stats()).count).toBe(3);
  });

  it('keeps a message when the phone reuses an id for different text', async () => {
    const { store } = await make();
    await store.upsertMany([msg('7', 'first text', new Date(2026, 9, 1))]);
    expect(await store.upsertMany([msg('7', 'different text', new Date(2026, 9, 5))])).toBe(1);
    const all = await store.loadAll();
    expect(all.map((m) => m.body)).toEqual(['first text', 'different text']);
    expect(new Set(all.map((m) => m.id)).size).toBe(2);
    expect(all[0]!.id).toBe('7'); // the original keeps its id, so rules attached to it still apply
  });

  it('reports counts and the date range, and is empty-safe', async () => {
    const { store } = await make();
    expect(await store.stats()).toEqual({ count: 0, oldest: undefined, newest: undefined });
    await store.upsertMany([msg('1', 'a', new Date(2026, 0, 5)), msg('2', 'b', new Date(2026, 9, 2))]);
    expect(await store.stats()).toEqual({ count: 2, oldest: new Date(2026, 0, 5), newest: new Date(2026, 9, 2) });
  });

  it('can delete everything, then start again', async () => {
    const { store } = await make();
    await store.upsertMany([msg('1', 'a', new Date(2026, 9, 1))]);
    await store.clear();
    expect(await store.loadAll()).toEqual([]);
    expect(await store.upsertMany([msg('1', 'a', new Date(2026, 9, 1))])).toBe(1);
  });

  it('rolls a whole batch back if any part fails', async () => {
    const { db, store } = await make();
    await store.init();
    const poisoned = [msg('1', 'ok', new Date(2026, 9, 1)), { ...msg('2', 'bad', new Date(2026, 9, 2)), body: undefined as unknown as string }];
    await expect(store.upsertMany(poisoned)).rejects.toBeDefined();
    expect(await db.all('SELECT * FROM messages')).toEqual([]);
  });

  it('copes with overlapping syncs without nesting transactions', async () => {
    const { store } = await make();
    const runs = await Promise.all([1, 2, 3, 4].map((n) => store.upsertMany([msg(String(n), `m${n}`, new Date(2026, 9, n)), msg('9', 'shared', new Date(2026, 9, 9))])));
    expect(runs.reduce((a, b) => a + b, 0)).toBe(5);
    expect((await store.stats()).count).toBe(5);
  });

  it('survives messages with quotes, emoji, newlines and Amharic text', async () => {
    const { store } = await make();
    const odd = msg('1', "O'Brien said \"hi\"\nብር 500 💸; DROP TABLE messages;--", new Date(2026, 9, 1));
    await store.upsertMany([odd]);
    expect((await store.loadAll())[0]!.body).toBe(odd.body);
    expect((await store.stats()).count).toBe(1);
  });
});

describe('history feeds the same pipeline, so old messages keep working', () => {
  it('rebuilds transactions from stored messages exactly as from the inbox', async () => {
    const { store } = await make();
    const inbox = [CBE_REAL_CREDIT, CBE_REAL_DEBIT, sms('99', '127', 'Dear K, You have paid ETB 250.00 to Sheger Cafe (2519****5678) on 01/10/2026 13:00:00. Your transaction number is CJ99XYZ111. Your current balance is ETB 1,000.00.')];
    await store.upsertMany(inbox);
    const fromStore = buildTransactions(await store.loadAll());
    const fromInbox = buildTransactions(inbox);
    expect(fromStore).toEqual(fromInbox);
    expect(fromStore).toHaveLength(3);
  });

  it('keeps history after the phone drops the originals', async () => {
    const { store } = await make();
    await store.upsertMany([CBE_REAL_CREDIT]);
    // later sync: the inbox only holds a newer message, the old one is gone from the phone
    await store.upsertMany([CBE_REAL_DEBIT]);
    expect(buildTransactions(await store.loadAll())).toHaveLength(2);
  });
});
