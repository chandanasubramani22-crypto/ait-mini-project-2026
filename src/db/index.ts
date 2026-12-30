import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { createInMemoryDb } from './inMemoryDb.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const isDatabaseConfigured = Boolean(
  process.env['SQL_HOST'] && process.env['SQL_DB_NAME'],
);

export const createPool = () => {
  if (!isDatabaseConfigured) {
    return undefined;
  }
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db: NodePgDatabase<typeof schema> = pool
  ? drizzle(pool, { schema })
  : (console.warn('[AI Studio] PostgreSQL env vars not configured — using in-memory database fallback'),
    createInMemoryDb() as unknown as NodePgDatabase<typeof schema>);
