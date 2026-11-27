export interface DatabasePoolConfig {
  max: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
}

export interface ValidatedDatabaseConfig {
  appUrl: string;
  migrationUrl: string;
  host: string;
  port: number;
  database: string;
  appUser: string;
  migrationUser: string;
  ssl: boolean | { rejectUnauthorized: boolean };
  pool: DatabasePoolConfig;
}

const FORBIDDEN_DATABASES = ['grievease', 'postgres', 'template0', 'template1'];

/**
 * Validates a single PostgreSQL connection URL against strict isolation and security rules.
 */
export function validateDatabaseUrl(
  urlStr: string,
  options: {
    expectedRole?: 'gw_app' | 'gw_migrator';
    isDemo?: boolean;
    isTest?: boolean;
    isProduction?: boolean;
  } = {}
): {
  protocol: string;
  username: string;
  host: string;
  port: number;
  database: string;
  ssl: boolean | { rejectUnauthorized: boolean };
} {
  if (!urlStr || typeof urlStr !== 'string') {
    throw new Error('DATABASE_URL must be a non-empty string.');
  }

  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch (err: any) {
    throw new Error(`Invalid PostgreSQL connection URL format: ${err.message}`);
  }

  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error(`Invalid database protocol "${parsed.protocol}". Expected "postgresql:".`);
  }

  const username = decodeURIComponent(parsed.username || '');
  const host = parsed.hostname || 'localhost';
  const port = parseInt(parsed.port || '5432', 10);
  const database = (parsed.pathname || '').replace(/^\//, '');

  if (!database) {
    throw new Error('Database connection URL must specify a database name.');
  }

  // 1. ISOLATION GUARD: Refuse connection to the mobile database "grievease" or system databases
  if (database.toLowerCase() === 'grievease') {
    throw new Error(
      'CRITICAL ISOLATION REFUSAL: Attempted to connect to database "grievease". ' +
        'This database belongs exclusively to the Mobile application. ' +
        'The Web app must connect ONLY to "grievease_web" (or test/demo equivalents).'
    );
  }

  if (FORBIDDEN_DATABASES.includes(database.toLowerCase())) {
    throw new Error(
      `CRITICAL ISOLATION REFUSAL: Connecting to system or prohibited database "${database}" is strictly forbidden.`
    );
  }

  // Allowed database name patterns
  const isAllowedDbName =
    database === 'grievease_web' ||
    (options.isDemo && (database === 'grievease_web_demo' || database.endsWith('_demo'))) ||
    (options.isTest && (database === 'grievease_web_test' || database.endsWith('_test')));

  if (!isAllowedDbName) {
    throw new Error(
      `Invalid database name "${database}". Expected "grievease_web"` +
        (options.isDemo ? ', "grievease_web_demo"' : '') +
        (options.isTest ? ' or a test database ending in "_test"' : '') +
        '.'
    );
  }

  // 2. SUPERUSER & ROLE GUARDS
  if (username.toLowerCase() === 'postgres') {
    throw new Error(
      'LEAST-PRIVILEGE VIOLATION: Using the "postgres" superuser is strictly forbidden in application code and migrations. ' +
        'Use "gw_app" for runtime operations or "gw_migrator" for schema migrations.'
    );
  }

  if (options.expectedRole === 'gw_app') {
    if (username.toLowerCase() === 'gw_migrator') {
      throw new Error(
        'LEAST-PRIVILEGE VIOLATION: Runtime application pool must connect as "gw_app", NOT as "gw_migrator".'
      );
    }
  }

  if (options.expectedRole === 'gw_migrator') {
    if (username.toLowerCase() === 'gw_app') {
      throw new Error(
        'SCHEMA MIGRATION VIOLATION: Database migrations must connect as "gw_migrator", NOT as runtime "gw_app".'
      );
    }
  }

  // 3. PLACEHOLDER AND WEAK CREDENTIAL GUARDS
  const isProd = options.isProduction ?? process.env.NODE_ENV === 'production';
  const urlLower = urlStr.toLowerCase();
  const placeholders = [
    'local_dev_secret_replace_in_prod',
    'change_me',
    'grievease_user',
    'grievease_db',
  ];

  if (isProd) {
    for (const ph of placeholders) {
      if (urlLower.includes(ph)) {
        throw new Error(
          `PRODUCTION SECURITY REFUSAL: DATABASE_URL contains insecure placeholder "${ph}". Rotate production credentials.`
        );
      }
    }
  }

  // 4. SSL Configuration
  const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  const sslParam = parsed.searchParams.get('sslmode');
  const envSsl = process.env.DB_SSL;

  let ssl: boolean | { rejectUnauthorized: boolean } = false;
  if (!isLocalHost) {
    if (envSsl === 'false' || sslParam === 'disable') {
      ssl = false;
    } else {
      ssl = { rejectUnauthorized: true };
    }
  } else if (envSsl === 'true' || sslParam === 'require') {
    ssl = { rejectUnauthorized: false };
  }

  return {
    protocol: parsed.protocol,
    username,
    host,
    port,
    database,
    ssl,
  };
}

/**
 * Returns fully validated database configuration for GrievEase runtime and migrations.
 */
export function getDatabaseConfig(): ValidatedDatabaseConfig {
  const isDemo = process.env.DEMO_MODE === 'true' || process.env.DEMO_MODE === '1';
  const isProduction = process.env.NODE_ENV === 'production';
  const isExplicitDev = process.env.NODE_ENV === 'development';
  const isTest = !isProduction && !isExplicitDev && (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST));

  const defaultTestAppUrl = 'postgresql://gw_app:ChangeMeApp123@127.0.0.1:5432/grievease_web_test';
  const defaultTestMigratorUrl = 'postgresql://gw_migrator:ChangeMeMigrator123@127.0.0.1:5432/grievease_web_test';

  const appUrl = isTest
    ? (process.env.TEST_DATABASE_URL || (process.env.DATABASE_URL?.includes('_test') ? process.env.DATABASE_URL : defaultTestAppUrl))
    : process.env.DATABASE_URL;

  if (!appUrl) {
    throw new Error(
      'Missing DATABASE_URL. Run `pnpm db:env` to configure your PostgreSQL credentials for grievease_web.'
    );
  }

  const migrationUrl = isTest
    ? (process.env.TEST_MIGRATION_DATABASE_URL || (process.env.MIGRATION_DATABASE_URL?.includes('_test') ? process.env.MIGRATION_DATABASE_URL : defaultTestMigratorUrl))
    : (process.env.MIGRATION_DATABASE_URL || appUrl);

  const appParsed = validateDatabaseUrl(appUrl, {
    expectedRole: 'gw_app',
    isDemo,
    isTest,
    isProduction,
  });

  const migratorParsed = validateDatabaseUrl(migrationUrl, {
    expectedRole: isTest ? undefined : 'gw_migrator',
    isDemo,
    isTest,
    isProduction,
  });

  const maxPoolSize = parseInt(process.env.DB_POOL_MAX || (isProduction ? '20' : '10'), 10);

  return {
    appUrl,
    migrationUrl,
    host: appParsed.host,
    port: appParsed.port,
    database: appParsed.database,
    appUser: appParsed.username,
    migrationUser: migratorParsed.username,
    ssl: appParsed.ssl,
    pool: {
      max: maxPoolSize,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    },
  };
}

