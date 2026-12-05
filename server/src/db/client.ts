import { Pool } from '@neondatabase/serverless';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/neon-serverless';
import * as schema from './schema.js';

export type AppDb = PgDatabase<PgQueryResultHKT, typeof schema>;

/** Pool (not neon-http) because sync needs interactive transactions. */
export function createNeonDb(url: string): AppDb {
  return drizzle(new Pool({ connectionString: url }), { schema });
}
