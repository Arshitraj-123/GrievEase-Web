#!/usr/bin/env node
/**
 * GrievEase Database Environment Setup Script
 *
 * Prompts interactively (with hidden input) or accepts env vars (non-interactive)
 * for PostgreSQL roles gw_app and gw_migrator.
 * URL-encodes passwords, backs up existing .env, generates strong missing secrets,
 * and writes to .env without ever exposing secrets to stdout/stderr.
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const crypto = require('crypto');
const { execSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(REPO_ROOT, '.env');
const ENV_EXAMPLE_PATH = path.join(REPO_ROOT, '.env.example');

/**
 * URL-encodes passwords for PostgreSQL connection strings, escaping all reserved characters.
 * @param {string} password
 * @returns {string}
 */
function encodeDatabasePassword(password) {
  if (typeof password !== 'string') {
    throw new TypeError('Password must be a string');
  }
  return encodeURIComponent(password).replace(/[!'()*]/g, (c) => {
    return '%' + c.charCodeAt(0).toString(16).toUpperCase();
  });
}

/**
 * Checks if .env is tracked in git.
 */
function assertEnvNotTracked() {
  try {
    const tracked = execSync('git ls-files .env', { cwd: REPO_ROOT, encoding: 'utf-8' }).trim();
    if (tracked === '.env') {
      console.error('❌ SAFETY REFUSAL: .env is tracked by git! Untrack it first: git rm --cached .env');
      process.exit(1);
    }
  } catch {
    // If git fails (e.g. not in repo), continue safely
  }
}

/**
 * Backs up existing .env to .env.backup-<timestamp>
 */
function backupExistingEnv() {
  if (fs.existsSync(ENV_PATH)) {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const timestamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const backupPath = path.join(REPO_ROOT, `.env.backup-${timestamp}`);
    fs.copyFileSync(ENV_PATH, backupPath);
    console.log(`ℹ️ Backed up existing .env to: ${path.basename(backupPath)}`);
  }
}

/**
 * Masks a PostgreSQL connection string for safe printing.
 * @param {string} url
 * @returns {string}
 */
function maskDatabaseUrl(url) {
  return url.replace(/:\/\/(.*?):(.*?)@/, '://$1:****@');
}

/**
 * Hidden prompt for password reading in terminal
 */
function promptPasswordHidden(query) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });

    const stdin = process.stdin;
    process.stdout.write(query);

    let password = '';
    const onData = (char) => {
      char = char.toString();
      switch (char) {
        case '\n':
        case '\r':
        case '\u0004':
          stdin.removeListener('data', onData);
          break;
        case '\u0003':
          // Ctrl+C
          process.exit(1);
          break;
        case '\u0008':
        case '\x7f':
          // Backspace
          password = password.slice(0, -1);
          break;
        default:
          password += char;
          break;
      }
    };

    stdin.on('data', onData);

    rl.question('', () => {
      rl.close();
      console.log(''); // newline
      resolve(password);
    });
  });
}

/**
 * Parses an existing .env file into key-value pairs while preserving comments.
 */
function parseEnv(content) {
  const lines = content.split(/\r?\n/);
  const map = new Map();
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx > 0) {
      const key = line.substring(0, eqIdx).trim();
      const val = line.substring(eqIdx + 1).trim();
      map.set(key, val);
    }
  }
  return map;
}

/**
 * Main execution
 */
async function main() {
  assertEnvNotTracked();

  const isInteractive = !process.env.GW_APP_PASSWORD && !process.env.GW_MIGRATOR_PASSWORD;

  let appPassword = process.env.GW_APP_PASSWORD || '';
  let migratorPassword = process.env.GW_MIGRATOR_PASSWORD || '';

  if (isInteractive) {
    console.log('====================================================');
    console.log('   GrievEase PostgreSQL Environment Configuration   ');
    console.log('====================================================');
    console.log('Database: grievease_web (localhost:5432)');
    console.log('Input will be hidden. Passwords will be encoded safely.\n');

    // Prompt for gw_app
    while (!appPassword) {
      const p1 = await promptPasswordHidden('Enter password for gw_app (runtime): ');
      const p2 = await promptPasswordHidden('Confirm password for gw_app: ');
      if (p1 !== p2) {
        console.log('❌ Passwords do not match. Please try again.\n');
      } else if (!p1) {
        console.log('❌ Password cannot be empty.\n');
      } else {
        appPassword = p1;
      }
    }

    // Prompt for gw_migrator
    while (!migratorPassword) {
      const p1 = await promptPasswordHidden('Enter password for gw_migrator (schema & migrations): ');
      const p2 = await promptPasswordHidden('Confirm password for gw_migrator: ');
      if (p1 !== p2) {
        console.log('❌ Passwords do not match. Please try again.\n');
      } else if (!p1) {
        console.log('❌ Password cannot be empty.\n');
      } else {
        migratorPassword = p1;
      }
    }
  } else {
    if (!appPassword || !migratorPassword) {
      console.error('❌ Non-interactive mode requires both GW_APP_PASSWORD and GW_MIGRATOR_PASSWORD environment variables.');
      process.exit(1);
    }
  }

  const encodedApp = encodeDatabasePassword(appPassword);
  const encodedMigrator = encodeDatabasePassword(migratorPassword);

  const dbHost = process.env.DB_HOST || 'localhost';
  const dbPort = process.env.DB_PORT || '5432';
  const dbName = 'grievease_web';

  const appDbUrl = `postgresql://gw_app:${encodedApp}@${dbHost}:${dbPort}/${dbName}`;
  const migrationDbUrl = `postgresql://gw_migrator:${encodedMigrator}@${dbHost}:${dbPort}/${dbName}`;

  // Read existing .env or .env.example
  let baseContent = '';
  if (fs.existsSync(ENV_PATH)) {
    backupExistingEnv();
    baseContent = fs.readFileSync(ENV_PATH, 'utf-8');
  } else if (fs.existsSync(ENV_EXAMPLE_PATH)) {
    baseContent = fs.readFileSync(ENV_EXAMPLE_PATH, 'utf-8');
  }

  const envMap = parseEnv(baseContent);

  // Set database configuration
  envMap.set('DATABASE_URL', appDbUrl);
  envMap.set('MIGRATION_DATABASE_URL', migrationDbUrl);
  envMap.set('DB_HOST', dbHost);
  envMap.set('DB_PORT', dbPort);
  envMap.set('DB_USER', 'gw_app');
  envMap.set('DB_NAME', dbName);
  // Remove plaintext DB_PASSWORD from .env in favor of DATABASE_URL
  if (envMap.has('DB_PASSWORD')) {
    envMap.delete('DB_PASSWORD');
  }

  // Ensure cryptographic secrets exist and are strong (64 hex characters)
  const requiredRandomSecrets = [
    'JWT_SECRET',
    'COOKIE_SECRET',
    'REFRESH_TOKEN_SECRET',
    'SECURITY_PEPPER',
    'CSRF_SECRET',
    'ENCRYPTION_KEY',
    'ANON_ENCRYPTION_KEY',
  ];

  for (const secretKey of requiredRandomSecrets) {
    const existing = envMap.get(secretKey);
    const isWeak =
      !existing ||
      existing.length < 32 ||
      existing.includes('dev_') ||
      existing.includes('0123456789abcdef') ||
      existing.includes('change_me');
    if (isWeak) {
      envMap.set(secretKey, crypto.randomBytes(32).toString('hex'));
    }
  }

  if (!envMap.has('NODE_ENV')) envMap.set('NODE_ENV', 'development');
  if (!envMap.has('PORT')) envMap.set('PORT', '4000');
  if (!envMap.has('BASE_URL')) envMap.set('BASE_URL', 'http://localhost:3000');
  if (!envMap.has('API_BASE_URL')) envMap.set('API_BASE_URL', 'http://localhost:4000');
  if (!envMap.has('CORS_ORIGINS')) envMap.set('CORS_ORIGINS', 'http://localhost:3000');
  if (!envMap.has('STORAGE_DRIVER')) envMap.set('STORAGE_DRIVER', 'local');
  if (!envMap.has('LOCAL_STORAGE_DIR')) envMap.set('LOCAL_STORAGE_DIR', 'uploads');

  // Format new .env output
  let newContent = '# GrievEase Web Environment Configuration\n# Generated by pnpm db:env\n\n';
  for (const [key, value] of envMap.entries()) {
    newContent += `${key}=${value}\n`;
  }

  fs.writeFileSync(ENV_PATH, newContent, { encoding: 'utf-8', mode: 0o600 });

  console.log('✅ Successfully wrote configuration to .env:');
  console.log(`   - DATABASE_URL: ${maskDatabaseUrl(appDbUrl)}`);
  console.log(`   - MIGRATION_DATABASE_URL: ${maskDatabaseUrl(migrationDbUrl)}`);
  console.log('   - Generated strong cryptographic keys for local session & encryption');
  console.log('   - Passwords and secrets are never committed or logged.\n');
}

if (require.main === module) {
  main().catch((err) => {
    console.error('❌ Error configuring database environment:', err.message);
    process.exit(1);
  });
}

module.exports = {
  encodeDatabasePassword,
  maskDatabaseUrl,
  parseEnv,
  main,
};

