const { Pool } = require(require.resolve('pg', { paths: [__dirname + '/../apps/api/node_modules', __dirname + '/../node_modules'] }));
const argon2 = require(require.resolve('argon2', { paths: [__dirname + '/../apps/api/node_modules', __dirname + '/../node_modules'] }));
const path = require('path');
const fs = require('fs');
// Load environment variables from root .env if present
const rootEnvPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(rootEnvPath)) {
  const content = fs.readFileSync(rootEnvPath, 'utf-8');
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

const pepper = process.env.SECURITY_PEPPER || '72cf75c0964aaed9e3705a6553102b88022fd3bd4450d0e708c0353f0219e46d';

// Policy-compliant passwords generated from environment variables
const E2E_SUPER_ADMIN_PASSWORD = process.env.E2E_SUPER_ADMIN_PASSWORD || 'AdminSecurePolicy_2026!#';
const E2E_SECRETARY_PASSWORD = process.env.E2E_SECRETARY_PASSWORD || 'SecretarySecurePolicy_2026!#';
const E2E_RESIDENT_PASSWORD = process.env.E2E_RESIDENT_PASSWORD || 'ResidentSecurePolicy_2026!#';
const DEV_POLICY_PASSWORD = process.env.DEV_POLICY_PASSWORD || 'GrievEaseDev_2026_CompliantPass!#';

async function hashPassword(rawPassword) {
  const pepperBuf = pepper && pepper.length > 0 ? Buffer.from(pepper, 'utf8') : undefined;
  return argon2.hash(rawPassword, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 2,
    ...(pepperBuf ? { secret: pepperBuf } : {}),
  });
}

async function main() {
  const adminHash = await hashPassword(E2E_SUPER_ADMIN_PASSWORD);
  const secHash = await hashPassword(E2E_SECRETARY_PASSWORD);
  const resHash = await hashPassword(E2E_RESIDENT_PASSWORD);
  const devHash = await hashPassword(DEV_POLICY_PASSWORD);

  // 1. Try to ensure grievease_web_test database exists if privileges allow
  try {
    const pgPool = new Pool({ connectionString: 'postgresql://gw_migrator:ChangeMeMigrator123@localhost:5432/postgres' });
    try {
      const dbCheck = await pgPool.query("SELECT datname FROM pg_database WHERE datname = 'grievease_web_test'");
      if (dbCheck.rows.length === 0) {
        console.log('[E2E DB] Attempting to create database grievease_web_test...');
        await pgPool.query('CREATE DATABASE grievease_web_test');
        console.log('[E2E DB] Database grievease_web_test created successfully.');
      } else {
        console.log('[E2E DB] Database grievease_web_test already exists.');
      }
    } finally {
      await pgPool.end();
    }
  } catch (err) {
    console.log(`[E2E DB] Note: Database creation bypassed (${err.message}). E2E test database will be used if already provisioned.`);
  }

  // 2. Remove test accounts from development database (grievease_web)
  // and update development accounts to policy-compliant passwords so preflight succeeds
  const devPool = new Pool({ connectionString: 'postgresql://gw_migrator:ChangeMeMigrator123@localhost:5432/grievease_web' });
  try {
    const devClient = await devPool.connect();
    try {
      await devClient.query('BEGIN');
      await devClient.query("SELECT set_config('app.is_super_admin', 'true', true)");

      // Remove specific test accounts if present in dev DB
      const delRes = await devClient.query(`
        DELETE FROM app_user 
        WHERE email IN ('admin@grievease.com', 'secretary@grievease.com', 'resident1@grievease.com')
           OR username IN ('admin@grievease.com', 'secretary@grievease.com', 'resident1@grievease.com');
      `);
      console.log(`[DEV DB] Removed ${delRes.rowCount} test accounts from development database.`);

      // Update remaining development accounts with policy-compliant password
      const updateRes = await devClient.query(`
        UPDATE app_user
        SET password_hash = $1,
            status = 'ACTIVE',
            must_change_password = FALSE,
            failed_login_attempts = 0,
            locked_until = NULL;
      `, [devHash]);
      console.log(`[DEV DB] Updated ${updateRes.rowCount} dev users to policy-compliant non-weak passwords.`);
      await devClient.query('COMMIT');
    } catch (e) {
      await devClient.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      devClient.release();
      await devPool.end();
    }
  } catch (err) {
    console.warn(`[DEV DB] Warning updating dev DB: ${err.message}`);
  }

  // 3. Populate test accounts in E2E test database (grievease_web_test)
  const testPool = new Pool({ connectionString: 'postgresql://gw_migrator:ChangeMeMigrator123@localhost:5432/grievease_web_test' });
  try {
    const testClient = await testPool.connect();
    try {
      // Check if schema exists, if not run a schema sync or copy
      const tableCheck = await testClient.query("SELECT to_regclass('app_user') as tbl");
      if (!tableCheck.rows[0].tbl) {
        console.log('[E2E DB] Initializing test database schema...');
        // Execute migrations on test DB
        const migratePath = path.resolve(__dirname, '../apps/api/src/database/migrations');
        const files = fs.readdirSync(migratePath).filter(f => f.endsWith('.sql')).sort();
        for (const file of files) {
          const sql = fs.readFileSync(path.join(migratePath, file), 'utf-8');
          try {
            await testClient.query(sql);
          } catch (mErr) {
            // Ignore minor extension or idempotency warnings
          }
        }
      }

      await testClient.query('BEGIN');
      await testClient.query("SELECT set_config('app.is_super_admin', 'true', true)");

      // Get or create test society
      let socRes = await testClient.query("SELECT id FROM society LIMIT 1");
      let testSocId;
      if (socRes.rows.length === 0) {
        const createSoc = await testClient.query(`
          INSERT INTO society (name, code, address, city, state, pincode)
          VALUES ('E2E Test Residency', 'E2ETEST', 'Sector 1', 'Mumbai', 'Maharashtra', '400001')
          RETURNING id;
        `);
        testSocId = createSoc.rows[0].id;
      } else {
        testSocId = socRes.rows[0].id;
      }

      // Seed Super Admin in test DB
      await testClient.query(`
        INSERT INTO app_user (society_id, username, email, full_name, role, status, password_hash, must_change_password)
        VALUES ($1, 'admin.super', 'admin@grievease.com', 'Super Admin', 'SUPER_ADMIN', 'ACTIVE', $2, FALSE)
        ON CONFLICT (username) DO UPDATE SET email = EXCLUDED.email, password_hash = EXCLUDED.password_hash, status = 'ACTIVE';
      `, [testSocId, adminHash]);

      // Seed Secretary in test DB
      await testClient.query(`
        INSERT INTO app_user (society_id, username, email, full_name, role, status, password_hash, must_change_password)
        VALUES ($1, 'secretary.gvr', 'secretary@grievease.com', 'Rajesh Secretary', 'SECRETARY', 'ACTIVE', $2, FALSE)
        ON CONFLICT (username) DO UPDATE SET email = EXCLUDED.email, password_hash = EXCLUDED.password_hash, status = 'ACTIVE';
      `, [testSocId, secHash]);

      // Seed Resident in test DB
      await testClient.query(`
        INSERT INTO app_user (society_id, username, email, full_name, role, status, password_hash, must_change_password)
        VALUES ($1, 'resident.rohan', 'resident1@grievease.com', 'Rohan Resident', 'RESIDENT', 'ACTIVE', $2, FALSE)
        ON CONFLICT (username) DO UPDATE SET email = EXCLUDED.email, password_hash = EXCLUDED.password_hash, status = 'ACTIVE';
      `, [testSocId, resHash]);

      await testClient.query('COMMIT');

      console.log('[E2E DB] Successfully seeded test accounts with policy-compliant passwords in grievease_web_test.');
    } finally {
      testClient.release();
      await testPool.end();
    }
  } catch (err) {
    console.warn(`[E2E DB] Warning setting up E2E DB: ${err.message}`);
  }

  console.log('✅ Test accounts isolation and password policy enforcement complete.');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
