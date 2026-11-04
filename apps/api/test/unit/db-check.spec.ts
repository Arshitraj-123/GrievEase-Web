import { describe, it, expect } from 'vitest';
import path from 'path';

const { maskUrl } = require(path.resolve(__dirname, '../../../../scripts/db-check.js'));

describe('Database Diagnostic Tool (db-check)', () => {
  describe('maskUrl', () => {
    it('should mask plaintext passwords in connection URLs', () => {
      const url = 'postgresql://gw_app:superSecretPassword123@localhost:5432/grievease_web';
      const masked = maskUrl(url);
      expect(masked).toBe('postgresql://gw_app:****@localhost:5432/grievease_web');
      expect(masked).not.toContain('superSecretPassword123');
    });

    it('should handle undefined or null URL gracefully', () => {
      expect(maskUrl(undefined)).toBe('(undefined)');
      expect(maskUrl(null as any)).toBe('(undefined)');
    });

    it('should mask passwords with percent-encoded characters', () => {
      const url = 'postgresql://gw_migrator:p%40ssword%21@127.0.0.1:5432/grievease_web';
      const masked = maskUrl(url);
      expect(masked).toBe('postgresql://gw_migrator:****@127.0.0.1:5432/grievease_web');
      expect(masked).not.toContain('p%40ssword');
    });
  });
});

