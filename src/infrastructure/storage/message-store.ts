import { ExpoSqliteDatabase } from './expo-sqlite-database';
import { SqliteMessageStore } from './sqlite-message-store';

/** The app-wide message history. The app and the background check share this one database file. */
export const messageStore = new SqliteMessageStore(new ExpoSqliteDatabase('birrpulse.db'));
