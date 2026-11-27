import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, PoolClient } from 'pg';
import * as schema from './schema';
import * as dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { getDatabaseConfig } from '../common/config/database.config';

dotenv.config();
const rootEnvPath = path.resolve(__dirname, '../../../../.env');
if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}

const dbConfig = getDatabaseConfig();

export const pool = new Pool({
  connectionString: dbConfig.appUrl,
  max: dbConfig.pool.max,
  idleTimeoutMillis: dbConfig.pool.idleTimeoutMillis,
  connectionTimeoutMillis: dbConfig.pool.connectionTimeoutMillis,
  ssl: dbConfig.ssl,
});

pool.on('error', (err) => {
  console.error('❌ Unexpected error on idle PostgreSQL client:', err.message);
});

export const db = drizzle(pool, { schema });

/**
 * Execute a unit of work within a PostgreSQL transaction scoped with tenant RLS session variables.
 * Enforces least-privilege tenant isolation for gw_app.
 */
export async function withTenantContext<T>(
  societyId: string | null,
  userId: string | null,
  isSuperAdmin: boolean,
  fn: (txDb: ReturnType<typeof drizzle>, client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (isSuperAdmin) {
      await client.query("SELECT set_config('app.is_super_admin', 'true', true)");
    } else {
      await client.query("SELECT set_config('app.is_super_admin', 'false', true)");
    }

    if (societyId) {
      await client.query("SELECT set_config('app.current_society', $1, true)", [societyId]);
      await client.query("SELECT set_config('app.current_society_id', $1, true)", [societyId]);
    }

    if (userId) {
      await client.query("SELECT set_config('app.current_user', $1, true)", [userId]);
      await client.query("SELECT set_config('app.current_user_id', $1, true)", [userId]);
    }

    const txDb = drizzle(client, { schema });
    const result = await fn(txDb, client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
