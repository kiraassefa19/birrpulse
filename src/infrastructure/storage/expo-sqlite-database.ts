import * as SQLite from 'expo-sqlite';
import { SqlDatabase, SqlValue } from './sql';

/** expo-sqlite behind the app's small database interface. The file lives in the app's private storage. */
export class ExpoSqliteDatabase implements SqlDatabase {
  private opening?: Promise<SQLite.SQLiteDatabase>;

  constructor(private readonly name: string) {}

  private open(): Promise<SQLite.SQLiteDatabase> {
    // WAL and a busy timeout let the background check and the open app share the file safely.
    return (this.opening ??= SQLite.openDatabaseAsync(this.name).then(async (db) => {
      await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 4000;');
      return db;
    }));
  }

  async exec(sql: string): Promise<void> {
    await (await this.open()).execAsync(sql);
  }

  async run(sql: string, params: readonly SqlValue[] = []): Promise<void> {
    await (await this.open()).runAsync(sql, [...params]);
  }

  async all<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
    return (await this.open()).getAllAsync<T>(sql, [...params]);
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    await this.exec('BEGIN IMMEDIATE');
    try {
      const result = await work();
      await this.exec('COMMIT');
      return result;
    } catch (error) {
      await this.exec('ROLLBACK').catch(() => {});
      throw error;
    }
  }
}
