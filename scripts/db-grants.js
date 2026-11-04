#!/usr/bin/env node
/**
 * GrievEase Database Grants & Permissions Provisioner
 *
 * Connects as `gw_migrator` (schema owner) and idempotently configures least-privilege
 * access for `gw_app` (runtime role) on `grievease_web`:
 * 1. Schema USAGE
 * 2. SELECT, INSERT, UPDATE, DELETE on standard business tables
 * 3. USAGE, SELECT on all sequences
 * 4. ALTER DEFAULT PRIVILEGES for future tables & sequences
 * 5. REVOKE UPDATE, DELETE, TRUNCATE on all append-only tables (audit logs, ledger, events)
 * 6. FORCE ROW LEVEL SECURITY on all tenant-isolated tables
 */

const path = require('path');
const fs = require('fs');

// Resolve pg from apps/api
let Pool;
try {
  ({ Pool } = require('pg'));
} catch {
  ({ Pool } = require(path.resolve(__dirname, '../apps/api/node_modules/pg')));
}

// Read .env if environment variables are not set
const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf-8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx > 0) {
      const k = line.slice(0, eqIdx).trim();
      const v = line.slice(eqIdx + 1).trim();
      if (!process.env[k]) {
        process.env[k] = v;
      }
    }
  }
}

const migrationUrl = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;

if (!migrationUrl) {
  console.error('❌ MIGRATION_DATABASE_URL or DATABASE_URL must be defined. Run `pnpm db:env` first.');
  process.exit(1);
}

// Append-only tables where UPDATE and DELETE must be strictly forbidden
const APPEND_ONLY_TABLES = [
  'audit_log',
  'grievance_event',
  'ledger_entry',
  'notice_version',
  'staff_attendance',
  'escalation_log',
  'delivery_log',
  'patrol_log',
  'incident_log',
  'booking_event',
];

async function applyGrants() {
  console.log('[DB:GRANTS] Connecting as gw_migrator to enforce least-privilege roles & permissions...');

  const pool = new Pool({
    connectionString: migrationUrl,
    connectionTimeoutMillis: 5000,
  });

  const client = await pool.connect();

  try {
    // 1. Verify current database and role
    const whoami = await client.query('SELECT current_database() as db, current_user as usr');
    const { db, usr } = whoami.rows[0];

    if (db !== 'grievease_web' && !db.endsWith('_demo') && !db.endsWith('_test')) {
      throw new Error(`SAFETY REFUSAL: Connected to unexpected database "${db}". Expected "grievease_web".`);
    }

    if (usr !== 'gw_migrator' && usr !== 'postgres') {
      console.warn(`⚠️ Warning: Running grants as user "${usr}". Ideal role is "gw_migrator".`);
    }

    console.log(`[DB:GRANTS] Target Database: ${db} | Connected Role: ${usr}`);

    await client.query('BEGIN');

    // 2. Grant schema USAGE to gw_app
    await client.query('GRANT USAGE ON SCHEMA public TO gw_app');

    // 3. Grant default DML to gw_app on current tables
    await client.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO gw_app');

    // 4. Revoke TRUNCATE on all tables from gw_app
    await client.query('REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM gw_app');

    // 5. Grant USAGE, SELECT on all sequences
    await client.query('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO gw_app');

    // 6. Set ALTER DEFAULT PRIVILEGES for future tables/sequences created by gw_migrator
    await client.query(
      'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gw_app'
    );
    await client.query(
      'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO gw_app'
    );

    // 7. Find existing tables in schema public
    const tablesRes = await client.query(
      "SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public'"
    );
    const existingTableNames = new Set(tablesRes.rows.map((r) => r.tablename));

    // 8. Enforce append-only table restrictions: REVOKE UPDATE, DELETE
    let appendOnlyCount = 0;
    for (const tbl of APPEND_ONLY_TABLES) {
      if (existingTableNames.has(tbl)) {
        await client.query(`REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "${tbl}" FROM gw_app`);
        await client.query(`GRANT SELECT, INSERT ON TABLE "${tbl}" TO gw_app`);
        appendOnlyCount++;
      }
    }
    console.log(`[DB:GRANTS] Enforced append-only restrictions (SELECT, INSERT only) on ${appendOnlyCount} tables.`);

    // 9. Force Row Level Security on all RLS-enabled tables
    let forcedRlsCount = 0;
    for (const row of tablesRes.rows) {
      if (row.rowsecurity) {
        await client.query(`ALTER TABLE "${row.tablename}" FORCE ROW LEVEL SECURITY`);
        forcedRlsCount++;
      }
    }
    console.log(`[DB:GRANTS] Enforced FORCE ROW LEVEL SECURITY on ${forcedRlsCount} tenant-isolated tables.`);

    await client.query('COMMIT');

    console.log('✅ [DB:GRANTS] All permissions, append-only invariants, and RLS policies successfully applied.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('❌ [DB:GRANTS] Failed to apply grants:', err.message);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  applyGrants()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = {
  applyGrants,
  APPEND_ONLY_TABLES,
};

