import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import * as dotenv from 'dotenv';
import { validateDatabaseUrl } from '../common/config/database.config';

dotenv.config();

// Also try loading root .env if running from apps/api
const rootEnvPath = path.resolve(__dirname, '../../../../.env');
if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}

const migrationUrl = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;

if (!migrationUrl) {
  console.error('❌ MIGRATION_DATABASE_URL must be defined. Run `pnpm db:env` to configure credentials.');
  process.exit(1);
}

// Validate migration URL: ensures target is grievease_web and role is gw_migrator
validateDatabaseUrl(migrationUrl, {
  expectedRole: process.env.NODE_ENV === 'test' ? undefined : 'gw_migrator',
  isDemo: process.env.DEMO_MODE === 'true' || process.env.DEMO_MODE === '1',
  isTest: process.env.NODE_ENV === 'test',
  isProduction: process.env.NODE_ENV === 'production',
});

const pool = new Pool({
  connectionString: migrationUrl,
  connectionTimeoutMillis: 5000,
});

/**
 * Filter out CREATE EXTENSION statements if the extension is already installed,
 * allowing non-superuser gw_migrator to safely execute migrations.
 */
function sanitizeMigrationSql(sql: string, installedExtensions: Set<string>): string {
  const lines = sql.split(/\r?\n/);
  const resultLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    const extMatch = trimmed.match(/^CREATE\s+EXTENSION\s+(?:IF\s+NOT\s+EXISTS\s+)?["']?([a-zA-Z0-9_\-]+)["']?/i);
    if (extMatch && extMatch[1]) {
      const extName = extMatch[1].toLowerCase();
      if (installedExtensions.has(extName)) {
        console.log(`[MIGRATE] Skipping "${trimmed}" — extension "${extName}" is already installed.`);
        continue;
      }
    }
    resultLines.push(line);
  }

  return resultLines.join('\n');
}

async function runMigrations() {
  console.log('[MIGRATE] Running GrievEase database migrations as gw_migrator...');
  const migrationsDir = path.join(__dirname, 'migrations');
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();

  const client = await pool.connect();
  try {
    // 1. Check existing extensions
    const extRes = await client.query('SELECT extname FROM pg_extension');
    const installedExtensions = new Set(extRes.rows.map((r: any) => r.extname.toLowerCase()));

    // 2. Ensure migration log table exists
    await client.query(`
      CREATE TABLE IF NOT EXISTS _migrations (
        name VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const appliedRes = await client.query('SELECT name FROM _migrations');
    const appliedSet = new Set(appliedRes.rows.map((r: any) => r.name));

    // 3. Apply each pending migration file
    for (const file of files) {
      if (appliedSet.has(file)) {
        console.log(`[MIGRATE] Migration already applied: ${file} (skipping)`);
        continue;
      }

      console.log(`[MIGRATE] Applying migration: ${file}...`);
      const rawSql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
      const sanitizedSql = sanitizeMigrationSql(rawSql, installedExtensions);

      await client.query('BEGIN');
      try {
        await client.query("SELECT set_config('app.is_super_admin', 'true', true)");
        await client.query(sanitizedSql);
        await client.query('INSERT INTO _migrations (name) VALUES ($1) ON CONFLICT DO NOTHING', [file]);
        await client.query('COMMIT');
        console.log(`[MIGRATE] Applied: ${file}`);
      } catch (migrationErr: any) {
        await client.query('ROLLBACK');
        console.error('Migration error detail:', migrationErr.detail, migrationErr);
        throw new Error(`Migration ${file} failed: ${migrationErr.message} (${migrationErr.detail || ''})`);
      }
    }

    console.log('✅ [MIGRATE] All migrations applied successfully!');

    // 4. Automatically run db:grants to apply least-privilege permissions for gw_app
    console.log('[MIGRATE] Applying least-privilege grants to gw_app...');
    const { applyGrants } = require(path.resolve(__dirname, '../../../../scripts/db-grants.js'));
    await applyGrants();
  } catch (err: any) {
    console.error('❌ [MIGRATE] Migration process failed:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  runMigrations();
}

export { runMigrations };
