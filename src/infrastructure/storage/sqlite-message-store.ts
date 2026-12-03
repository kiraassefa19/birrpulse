import { MessageStore, MessageStoreStats } from '@/application/ports';
import { RawSms } from '@/domain/transaction';
import { SqlDatabase } from './sql';

/**
 * Schema versions, applied in order and tracked with PRAGMA user_version. Never edit an existing entry:
 * add a new one, so phones that already have the earlier schema upgrade cleanly.
 */
const MIGRATIONS: readonly string[] = [
  `CREATE TABLE messages (
     id TEXT PRIMARY KEY NOT NULL,
     sender TEXT NOT NULL,
     body TEXT NOT NULL,
     received_at INTEGER NOT NULL
   );
   CREATE UNIQUE INDEX ux_messages_content ON messages (sender, received_at, body);
   CREATE INDEX ix_messages_received ON messages (received_at);`,
];

interface Row {
  id: string;
  sender: string;
  body: string;
  received_at: number;
}

/**
 * Keeps every bank SMS the app has seen, so history survives the inbox being cleared and every later change
 * (parser fixes, new banks, account names, rules) applies to old messages too. Transactions are not stored:
 * they are always rebuilt from these messages.
 */
export class SqliteMessageStore implements MessageStore {
  private ready?: Promise<void>;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly db: SqlDatabase) {}

  /** A failed first setup (e.g. the file still busy on a fresh install) is not remembered, so the next call tries again. */
  init(): Promise<void> {
    return (this.ready ??= this.migrate().catch((error) => {
      this.ready = undefined;
      throw error;
    }));
  }

  private async migrate(): Promise<void> {
    const [row] = await this.db.all<{ user_version: number }>('PRAGMA user_version');
    for (let version = row?.user_version ?? 0; version < MIGRATIONS.length; version++) {
      await this.db.transaction(async () => {
        await this.db.exec(MIGRATIONS[version]!);
        await this.db.exec(`PRAGMA user_version = ${version + 1}`);
      });
    }
  }

  /** Writes run one at a time: two overlapping syncs must not start nested transactions. */
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /**
   * Adds messages not stored yet and returns how many were new. A message already stored (same sender, time
   * and text) is skipped. If the phone reuses a message id for different text, the new one is kept under a
   * distinct id so nothing is lost.
   */
  upsertMany(messages: readonly RawSms[]): Promise<number> {
    return this.serial(async () => {
      await this.init();
      return this.db.transaction(async () => {
        let added = 0;
        for (const m of messages) {
          const at = m.receivedAt.getTime();
          const same = await this.db.all('SELECT 1 AS x FROM messages WHERE sender = ? AND received_at = ? AND body = ? LIMIT 1', [m.sender, at, m.body]);
          if (same.length > 0) continue;
          const idTaken = await this.db.all('SELECT 1 AS x FROM messages WHERE id = ? LIMIT 1', [m.id]);
          const id = idTaken.length > 0 ? `${m.id}~${at}` : m.id;
          await this.db.run('INSERT INTO messages (id, sender, body, received_at) VALUES (?, ?, ?, ?)', [id, m.sender, m.body, at]);
          added++;
        }
        return added;
      });
    });
  }

  async loadAll(): Promise<RawSms[]> {
    await this.init();
    const rows = await this.db.all<Row>('SELECT id, sender, body, received_at FROM messages ORDER BY received_at ASC, id ASC');
    return rows.map((r) => ({ id: r.id, sender: r.sender, body: r.body, receivedAt: new Date(r.received_at) }));
  }

  async stats(): Promise<MessageStoreStats> {
    await this.init();
    const [row] = await this.db.all<{ n: number; oldest: number | null; newest: number | null }>(
      'SELECT COUNT(*) AS n, MIN(received_at) AS oldest, MAX(received_at) AS newest FROM messages',
    );
    return {
      count: row?.n ?? 0,
      oldest: row?.oldest != null ? new Date(row.oldest) : undefined,
      newest: row?.newest != null ? new Date(row.newest) : undefined,
    };
  }

  clear(): Promise<void> {
    return this.serial(async () => {
      await this.init();
      await this.db.run('DELETE FROM messages');
    });
  }
}
