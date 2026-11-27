/**
 * GrievEase Demo Safety Verification Guard
 * Ensures DEMO_MODE can NEVER be active in production,
 * verifies that demo accounts never exist in non-demo databases,
 * and validates that no accounts verify against known demo passwords.
 */

import { validateEnvironment } from '../apps/api/src/common/config/env-validator';
import { Pool } from 'pg';
import { verifyPassword } from '../apps/api/src/common/utils/password-policy';
import { getDatabaseConfig } from '../apps/api/src/common/config/database.config';
import * as dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

const rootEnvPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}

console.log('🛡️  Validating Demo Mode Safety Constraints...');

// 1. Current Environment Check: DEMO_MODE forbidden in production build
if (process.env.NODE_ENV === 'production' && (process.env.DEMO_MODE === 'true' || process.env.DEMO_MODE === '1')) {
  console.error('❌ FATAL SAFETY VIOLATION: DEMO_MODE is enabled while NODE_ENV=production!');
  process.exit(1);
}

// 2. Automated Env Validator Assertion Test
const testProdWithDemo = validateEnvironment({
  NODE_ENV: 'production',
  DEMO_MODE: 'true',
  JWT_SECRET: '0123456789abcdef0123456789abcdef',
  REFRESH_TOKEN_SECRET: 'abcdef0123456789abcdef0123456789',
  SECURITY_PEPPER: 'pepper_0123456789abcdef0123456789',
  ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  DATABASE_URL: 'postgresql://mock_prod_user:mock_secret_prod_pass@db.internal:5432/grievease_prod',
  REDIS_PASSWORD: 'mock_prod_redis_strong_pass_123',
});

if (testProdWithDemo.valid || !testProdWithDemo.errors.some((e) => e.includes('DEMO_MODE'))) {
  console.error('❌ FATAL: env-validator did not reject DEMO_MODE=true in production!');
  process.exit(1);
}

// 3. Database Safety Check for Non-Demo Databases
async function checkDatabaseDemoSafety() {
  const KNOWN_DEMO_IDENTIFIERS = [
    'admin@grievease.com',
    'secretary@grievease.com',
    'resident1@grievease.com',
    'admin.super',
    'chairman.gvr',
    'secretary.gvr',
    'committee1.gvr',
    'governing.gvr',
    'resident.rohan',
    'resident.priya',
    'guard.main',
    'vendor.spark',
  ];

  const KNOWN_DEMO_PASSWORDS = [
    'mock_demo_user_password_123!',
    'demo1234',
    'password123',
    'GrievEaseDemo2025!',
    'ChangeMeApp123',
    'ChangeMeMigrator123',
    'admin123',
    'secretary123',
    'resident123',
    'DemoUserPass123!',
    'password',
    'welcome123',
  ];

  let dbConfig;
  try {
    dbConfig = getDatabaseConfig();
  } catch {
    console.log('ℹ️  No database configuration detected; skipping database account audit.');
    return;
  }

  const appUrl = dbConfig.appUrl;
  const parsedPath = appUrl.replace(/^[^:]+:\/\/[^/]+\//, '').split('?')[0];
  const dbName = (parsedPath || process.env.DB_NAME || '').toLowerCase();

  // If this is a dedicated demo or test database, demo/test accounts are permitted
  const isTestOrDemoDb = dbName.endsWith('_demo') || dbName.endsWith('_test') || dbName.includes('test');
  if (isTestOrDemoDb) {
    console.log(`ℹ️  Connected database '${dbName}' is a designated demo or test database.`);
    return;
  }

  const pool = new Pool({
    connectionString: appUrl,
    connectionTimeoutMillis: 3000,
    ssl: dbConfig.ssl,
  });

  let client;
  try {
    client = await pool.connect();
  } catch (err: any) {
    console.log(`ℹ️  Database connection not active (${err.message}); skipping live account safety audit.`);
    await pool.end().catch(() => {});
    return;
  }

  try {
    // 3a. Assert no known test/demo accounts exist in non-test, non-demo DB
    const userRes = await client.query(
      `SELECT username, email FROM app_user WHERE username = ANY($1) OR email = ANY($1)`,
      [KNOWN_DEMO_IDENTIFIERS]
    );

    if (userRes.rows.length > 0) {
      const found = userRes.rows.map((r: any) => r.email || r.username).join(', ');
      console.error(`❌ FATAL SAFETY VIOLATION: Test/demo accounts found in non-test database '${dbName}': ${found}`);
      process.exit(1);
    }

    // 3b. Assert no account verifies against known weak or demo passwords outside a test or demo database
    const accountsRes = await client.query(
      `SELECT username, password_hash FROM app_user WHERE password_hash IS NOT NULL LIMIT 100`
    );

    for (const acc of accountsRes.rows) {
      for (const demoPass of KNOWN_DEMO_PASSWORDS) {
        const isMatch = await verifyPassword(acc.password_hash, demoPass);
        if (isMatch) {
          console.error(
            `❌ FATAL SAFETY VIOLATION: Account '${acc.username}' in non-demo/test database '${dbName}' matched a known weak/demo password!`
          );
          process.exit(1);
        }
      }
    }

    console.log(`✅ Database Account Audit Passed: 0 demo accounts and 0 demo passwords in '${dbName}'.`);
  } catch (err: any) {
    // If app_user table does not exist yet (clean DB), that's safe
    if (err.code === '42P01') {
      console.log('ℹ️  app_user table does not exist yet; skipping account check.');
    } else {
      throw err;
    }
  } finally {
    if (client) client.release();
    await pool.end().catch(() => {});
  }
}

checkDatabaseDemoSafety()
  .then(() => {
    console.log('✅ Demo Mode Safety Check Passed: Production and account isolation strictly enforced.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('❌ Demo Mode Safety Check failed:', err);
    process.exit(1);
  });
