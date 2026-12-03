export type SqlValue = string | number | null;

/**
 * The few database operations the app needs, so storage logic can be tested against an in-memory SQL engine
 * and run on the phone through expo-sqlite without changes.
 */
export interface SqlDatabase {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: readonly SqlValue[]): Promise<void>;
  all<T>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
  /** Runs `work` atomically: everything commits, or nothing does if it throws. */
  transaction<T>(work: () => Promise<T>): Promise<T>;
}
