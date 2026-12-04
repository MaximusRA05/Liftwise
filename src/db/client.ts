import { openDatabaseSync } from "expo-sqlite";
import { drizzle, type ExpoSQLiteDatabase } from "drizzle-orm/expo-sqlite";
import { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import * as schema from "./schema";

export type Db = BaseSQLiteDatabase<"sync", any, typeof schema>;

export function openDb(): Db {
   const sqlite = openDatabaseSync("liftwise.db");
   sqlite.execSync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
   return drizzle(sqlite, { schema }) as ExpoSQLiteDatabase<typeof schema>;
}
