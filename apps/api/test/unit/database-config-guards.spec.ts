import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  validateDatabaseUrl,
  getDatabaseConfig,
} from '../../src/common/config/database.config';

describe('Database Configuration Guards (database.config)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('validateDatabaseUrl', () => {
    it('should accept valid grievease_web connection URL for gw_app', () => {
      const url = 'postgresql://gw_app:SafePass123!@localhost:5432/grievease_web';
      const parsed = validateDatabaseUrl(url, { expectedRole: 'gw_app' });

      expect(parsed.username).toBe('gw_app');
      expect(parsed.database).toBe('grievease_web');
      expect(parsed.host).toBe('localhost');
      expect(parsed.port).toBe(5432);
    });

    it('should accept valid grievease_web connection URL for gw_migrator', () => {
      const url = 'postgresql://gw_migrator:SafeMigratorPass123!@localhost:5432/grievease_web';
      const parsed = validateDatabaseUrl(url, { expectedRole: 'gw_migrator' });

      expect(parsed.username).toBe('gw_migrator');
      expect(parsed.database).toBe('grievease_web');
    });

    it('should CRITICALLY REFUSE connection to mobile database "grievease"', () => {
      const mobileDbUrl = 'postgresql://gw_app:SafePass123!@localhost:5432/grievease';
      expect(() => validateDatabaseUrl(mobileDbUrl)).toThrow(
        /CRITICAL ISOLATION REFUSAL: Attempted to connect to database "grievease"/
      );
    });

    it('should CRITICALLY REFUSE connection to system databases ("postgres", "template1")', () => {
      const postgresDbUrl = 'postgresql://gw_app:SafePass123!@localhost:5432/postgres';
      expect(() => validateDatabaseUrl(postgresDbUrl)).toThrow(
        /CRITICAL ISOLATION REFUSAL: Connecting to system or prohibited database/
      );

      const templateDbUrl = 'postgresql://gw_app:SafePass123!@localhost:5432/template1';
      expect(() => validateDatabaseUrl(templateDbUrl)).toThrow(
        /CRITICAL ISOLATION REFUSAL: Connecting to system or prohibited database/
      );
    });

    it('should REFUSE any connection using superuser "postgres"', () => {
      const superuserUrl = 'postgresql://postgres:some_pass@localhost:5432/grievease_web';
      expect(() => validateDatabaseUrl(superuserUrl)).toThrow(
        /LEAST-PRIVILEGE VIOLATION: Using the "postgres" superuser is strictly forbidden/
      );
    });

    it('should REFUSE runtime app connecting as gw_migrator', () => {
      const migratorUrl = 'postgresql://gw_migrator:some_pass@localhost:5432/grievease_web';
      expect(() => validateDatabaseUrl(migratorUrl, { expectedRole: 'gw_app' })).toThrow(
        /LEAST-PRIVILEGE VIOLATION: Runtime application pool must connect as "gw_app", NOT as "gw_migrator"/
      );
    });

    it('should REFUSE migrations running as gw_app', () => {
      const appUrl = 'postgresql://gw_app:some_pass@localhost:5432/grievease_web';
      expect(() => validateDatabaseUrl(appUrl, { expectedRole: 'gw_migrator' })).toThrow(
        /SCHEMA MIGRATION VIOLATION: Database migrations must connect as "gw_migrator", NOT as runtime "gw_app"/
      );
    });

    it('should accept demo database name only when isDemo is true', () => {
      const demoUrl = 'postgresql://gw_app:SafePass123!@localhost:5432/grievease_web_demo';
      expect(() => validateDatabaseUrl(demoUrl, { isDemo: false })).toThrow(/Invalid database name/);
      expect(() => validateDatabaseUrl(demoUrl, { isDemo: true })).not.toThrow();
    });

    it('should accept test database name when isTest is true', () => {
      const testUrl = 'postgresql://gw_app:SafePass123!@localhost:5432/grievease_web_test';
      expect(() => validateDatabaseUrl(testUrl, { isTest: true })).not.toThrow();
    });

    it('should refuse default development placeholders in production mode', () => {
      const placeholderUrl =
        'postgresql://grievease_user:local_dev_secret_replace_in_prod@localhost:5432/grievease_web';
      expect(() =>
        validateDatabaseUrl(placeholderUrl, { isProduction: true })
      ).toThrow(/PRODUCTION SECURITY REFUSAL: DATABASE_URL contains insecure placeholder/);
    });
  });

  describe('getDatabaseConfig', () => {
    it('should throw helpful error when DATABASE_URL is missing', () => {
      delete process.env.DATABASE_URL;
      delete process.env.TEST_DATABASE_URL;
      const prevEnv = process.env.NODE_ENV;
      (process.env as any).NODE_ENV = 'development';
      try {
        expect(() => getDatabaseConfig()).toThrow(
          /Missing DATABASE_URL. Run `pnpm db:env`/
        );
      } finally {
        (process.env as any).NODE_ENV = prevEnv;
      }
    });

    it('should construct valid pool and connection configuration when valid env is set', () => {
      process.env.DATABASE_URL =
        'postgresql://gw_app:SafePass123%21@localhost:5432/grievease_web';
      process.env.MIGRATION_DATABASE_URL =
        'postgresql://gw_migrator:SafeMigrator123%21@localhost:5432/grievease_web';
      (process.env as any).NODE_ENV = 'development';

      const config = getDatabaseConfig();
      expect(config.database).toBe('grievease_web');
      expect(config.appUser).toBe('gw_app');
      expect(config.migrationUser).toBe('gw_migrator');
      expect(config.pool.max).toBe(10);
      expect(config.pool.idleTimeoutMillis).toBe(30000);
      expect(config.pool.connectionTimeoutMillis).toBe(5000);
      expect(config.ssl).toBe(false);
    });
  });
});

