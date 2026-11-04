import { describe, it, expect } from 'vitest';
import path from 'path';

// Import functions from scripts/db-env.js
const { encodeDatabasePassword, maskDatabaseUrl, parseEnv } = require(
  path.resolve(__dirname, '../../../../scripts/db-env.js')
);

describe('Database Environment Configuration (db-env)', () => {
  describe('encodeDatabasePassword', () => {
    it('should correctly encode simple alphanumeric passwords without alteration', () => {
      expect(encodeDatabasePassword('SimplePassword123')).toBe('SimplePassword123');
    });

    it('should encode reserved URL characters: @, :, /, #, ?, %', () => {
      const complexPass = 'p@ss:w/o#r?d%100!';
      const encoded = encodeDatabasePassword(complexPass);

      expect(encoded).not.toContain('@');
      expect(encoded).not.toContain(':');
      expect(encoded).not.toContain('/');
      expect(encoded).not.toContain('#');
      expect(encoded).not.toContain('?');

      expect(encoded).toContain('%40'); // @
      expect(encoded).toContain('%3A'); // :
      expect(encoded).toContain('%2F'); // /
      expect(encoded).toContain('%23'); // #
      expect(encoded).toContain('%3F'); // ?
      expect(encoded).toContain('%25'); // %
      expect(encoded).toContain('%21'); // !
    });

    it('should encode whitespace and spaces to %20', () => {
      const spacePass = 'pass with spaces ';
      const encoded = encodeDatabasePassword(spacePass);
      expect(encoded).toBe('pass%20with%20spaces%20');
      expect(encoded).not.toContain(' ');
    });

    it('should safely encode unicode and emojis', () => {
      const unicodePass = 'सुरक्षित_key_🔑';
      const encoded = encodeDatabasePassword(unicodePass);
      // Decoded should match original
      expect(decodeURIComponent(encoded)).toBe(unicodePass);
    });

    it('should throw TypeError when input is not a string', () => {
      expect(() => encodeDatabasePassword(null as any)).toThrow(TypeError);
      expect(() => encodeDatabasePassword(undefined as any)).toThrow(TypeError);
      expect(() => encodeDatabasePassword(12345 as any)).toThrow(TypeError);
    });
  });

  describe('maskDatabaseUrl', () => {
    it('should mask the password segment in standard postgresql URLs', () => {
      const url = 'postgresql://gw_app:SuperSecret123%21@localhost:5432/grievease_web';
      const masked = maskDatabaseUrl(url);
      expect(masked).toBe('postgresql://gw_app:****@localhost:5432/grievease_web');
      expect(masked).not.toContain('SuperSecret123');
    });

    it('should mask passwords with special encoded characters', () => {
      const url = 'postgresql://gw_migrator:p%40ss%3Aw%2Ford@db.internal:5432/grievease_web';
      const masked = maskDatabaseUrl(url);
      expect(masked).toBe('postgresql://gw_migrator:****@db.internal:5432/grievease_web');
      expect(masked).not.toContain('p%40ss');
    });
  });

  describe('parseEnv', () => {
    it('should parse key-value lines and ignore comments and empty lines', () => {
      const sample = `
# Comment line
PORT=4000
DATABASE_URL=postgresql://gw_app:pass@localhost:5432/grievease_web

# Another comment
NODE_ENV=development
      `;
      const map = parseEnv(sample);
      expect(map.get('PORT')).toBe('4000');
      expect(map.get('DATABASE_URL')).toBe('postgresql://gw_app:pass@localhost:5432/grievease_web');
      expect(map.get('NODE_ENV')).toBe('development');
      expect(map.has('# Comment line')).toBe(false);
    });
  });
});

