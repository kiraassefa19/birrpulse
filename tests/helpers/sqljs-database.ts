import initSqlJs, { Database } from 'sql.js';
import { SqlDatabase, SqlValue } from '@/infrastructure/storage/sql';

/** A real SQLite engine (compiled to WebAssembly) behind the app's database interface, for tests. */
export async function createTestDatabase(): Promise<SqlDatabase & { raw: Database }> {
  const SQL = await initSqlJs();
  const raw = new SQL.Database();
  return {
    raw,
    async exec(sql) {
      raw.exec(sql);
    },
    async run(sql, params: readonly SqlValue[] = []) {
      raw.run(sql, [...params]);
    },
    async all<T>(sql: string, params: readonly SqlValue[] = []) {
      const stmt = raw.prepare(sql);
      try {
        stmt.bind([...params]);
        const rows: T[] = [];
        while (stmt.step()) rows.push(stmt.getAsObject() as T);
        return rows;
      } finally {
        stmt.free();
      }
    },
    async transaction<T>(work: () => Promise<T>) {
      raw.exec('BEGIN');
      try {
        const result = await work();
        raw.exec('COMMIT');
        return result;
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
