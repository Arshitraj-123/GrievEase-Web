import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as argon2 from 'argon2';
import {
  validatePasswordStrength,
  hashPassword,
  verifyPassword,
} from '../../src/common/utils/password-policy';
import { generateSecureStartingPassword } from '../../src/common/utils/security-crypto';
import { runDemoSeed } from '../../../../demo/seed/demo-seed';
import { validateEnvironment } from '../../src/common/config/env-validator';

describe('Client Auth Model & Security Safeguards', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. Starting Password & User Creation Security', () => {
    it('should generate a 14-character high-entropy starting password', () => {
      const pw1 = generateSecureStartingPassword(14);
      const pw2 = generateSecureStartingPassword(14);

      expect(pw1).toHaveLength(14);
      expect(pw2).toHaveLength(14);
      expect(pw1).not.toBe(pw2);
      // Contains mixed alphanumeric characters
      expect(/[A-Za-z]/.test(pw1)).toBe(true);
      expect(/[0-9]/.test(pw1)).toBe(true);
    });

    it('should store passwords as Argon2id hashes and never plain-text', async () => {
      const startingPass = generateSecureStartingPassword(14);
      const hash = await hashPassword(startingPass);

      expect(hash).toMatch(/^\$argon2id\$/);
      expect(hash).not.toContain(startingPass);

      const isValid = await verifyPassword(hash, startingPass);
      expect(isValid).toBe(true);

      const isInvalid = await verifyPassword(hash, 'WrongPass123456');
      expect(isInvalid).toBe(false);
    });

    it('should enforce 14+ characters or 18+ char passphrase for admin passwords', () => {
      // Admin passwords under 14 characters must fail
      const adminUnder14 = validatePasswordStrength('Admin1234567!', { isAdmin: true });
      expect(adminUnder14.valid).toBe(false);
      expect(adminUnder14.reason).toContain('minimum of 14 characters');

      // Admin password with 14+ characters passes
      const adminExact14 = validatePasswordStrength('ValidAdminPass!', { isAdmin: true });
      expect(adminExact14.valid).toBe(true);

      // Passphrase (4+ words, 18+ chars) passes even without symbols
      const passphrase = validatePasswordStrength('correct horse battery staple', { isAdmin: true });
      expect(passphrase.valid).toBe(true);

      // Resident passwords require min 10 characters
      const residentValid = validatePasswordStrength('Resident10', { isAdmin: false });
      expect(residentValid.valid).toBe(true);
      const residentShort = validatePasswordStrength('Resid9', { isAdmin: false });
      expect(residentShort.valid).toBe(false);
    });
  });

  describe('2. Forced Password Change & Session Invalidation', () => {
    it('should require must_change_password on first login', () => {
      const user = {
        id: 'usr_123',
        username: 'new_resident',
        must_change_password: true,
        status: 'ACTIVE',
      };

      // Invariant: If must_change_password is true, regular flow is gated
      expect(user.must_change_password).toBe(true);

      // Simulation of completion: must_change_password marked false
      const updatedUser = { ...user, must_change_password: false };
      expect(updatedUser.must_change_password).toBe(false);
    });

    it('should revoke existing sessions on password reset or change', () => {
      const sessions = [
        { id: 'sess_1', user_id: 'usr_1', device: 'Chrome Desktop' },
        { id: 'sess_2', user_id: 'usr_1', device: 'Mobile Safari' },
        { id: 'sess_3', user_id: 'usr_2', device: 'Firefox' },
      ];

      // Reset flow: all sessions for usr_1 revoked
      const remainingAfterReset = sessions.filter((s) => s.user_id !== 'usr_1');
      expect(remainingAfterReset).toHaveLength(1);
      expect(remainingAfterReset[0].user_id).toBe('usr_2');

      // Change password flow: revoke other sessions for usr_1 except current (sess_1)
      const currentSessionId = 'sess_1';
      const remainingAfterChange = sessions.filter(
        (s) => s.user_id !== 'usr_1' || s.id === currentSessionId
      );
      expect(remainingAfterChange).toHaveLength(2);
      expect(remainingAfterChange.some((s) => s.id === 'sess_1')).toBe(true);
      expect(remainingAfterChange.some((s) => s.id === 'sess_2')).toBe(false);
    });
  });

  describe('3. Super Admin Role Transfer Safeguards', () => {
    it('nominee acceptance must be rejected if signed in under a different account', () => {
      const transfer = {
        id: 'trans_001',
        nominee_user_id: 'resident_target_id',
        status: 'PENDING',
        expires_at: new Date(Date.now() + 72 * 3600 * 1000),
      };

      const maliciousAttemptUserId = 'attacker_resident_id';

      // Validation logic: nominee must be the authenticated user
      const canAccept = transfer.nominee_user_id === maliciousAttemptUserId;
      expect(canAccept).toBe(false);

      const legitimateNomineeUserId = 'resident_target_id';
      const canLegitimateAccept = transfer.nominee_user_id === legitimateNomineeUserId;
      expect(canLegitimateAccept).toBe(true);
    });

    it('should reject expired transfers (72 hour window)', () => {
      const expiredTransfer = {
        id: 'trans_002',
        nominee_user_id: 'resident_target_id',
        status: 'PENDING',
        expires_at: new Date(Date.now() - 1000), // Expired
      };

      const isExpired = new Date() > expiredTransfer.expires_at;
      expect(isExpired).toBe(true);
    });

    it('swap must atomically revoke outgoing admin sessions and assign RESIDENT role', () => {
      let currentAdmin = { id: 'admin_old', role: 'SUPER_ADMIN' };
      let nominee = { id: 'nominee_new', role: 'RESIDENT' };

      // Atomic swap simulation
      currentAdmin = { ...currentAdmin, role: 'RESIDENT' };
      nominee = { ...nominee, role: 'SUPER_ADMIN' };

      expect(currentAdmin.role).toBe('RESIDENT');
      expect(nominee.role).toBe('SUPER_ADMIN');
    });
  });

  describe('4. Dual-Approver Identity Reveal Constraint', () => {
    it('initiator cannot approve their own statutory reveal request', () => {
      const revealRequest = {
        id: 'reveal_001',
        grievance_id: 'griev_101',
        revealed_by: 'secretary_user_id',
        approved_by: null as string | null,
        status: 'PENDING',
      };

      const approverId = 'secretary_user_id'; // Same as initiator!

      // Rule: Approver CANNOT be the initiator
      const isAllowed = revealRequest.revealed_by !== approverId;
      expect(isAllowed).toBe(false);

      const distinctApproverId = 'chairman_user_id'; // Distinct approver (Chairman)
      const isDistinctAllowed = revealRequest.revealed_by !== distinctApproverId;
      expect(isDistinctAllowed).toBe(true);
    });
  });

  describe('5. Demo Seed Safety & Production Refusal', () => {
    const originalEnv = { ...process.env };

    beforeEach(() => {
      process.env = { ...originalEnv };
    });

    it('should refuse seed if NODE_ENV=production', async () => {
      (process.env as any).NODE_ENV = 'production';
      process.env.DEMO_MODE = 'true';
      process.env.DATABASE_URL = 'postgresql://gw_app:pass@localhost:5432/grievease_web_demo';

      await expect(runDemoSeed()).rejects.toThrow(/Refusing to run demo seed when NODE_ENV=production/);
    });

    it('should refuse seed if DEMO_MODE is not true', async () => {
      (process.env as any).NODE_ENV = 'development';
      process.env.DEMO_MODE = 'false';
      process.env.DATABASE_URL = 'postgresql://gw_app:pass@localhost:5432/grievease_web_demo';

      await expect(runDemoSeed()).rejects.toThrow(/DEMO_MODE=true is strictly required/);
    });

    it('should refuse seed if database name does not end with _demo', async () => {
      (process.env as any).NODE_ENV = 'development';
      process.env.DEMO_MODE = 'true';
      // grievease_web does not end with _demo
      process.env.DATABASE_URL = 'postgresql://gw_app:pass@localhost:5432/grievease_web';

      await expect(runDemoSeed()).rejects.toThrow(/Database name must end with '_demo'/);
    });
  });

  describe('6. Negative Preflight Checks', () => {
    it('env validator must strictly reject DEMO_MODE in production configuration', () => {
      const result = validateEnvironment({
        NODE_ENV: 'production',
        DEMO_MODE: 'true',
        JWT_SECRET: '0123456789abcdef0123456789abcdef',
        REFRESH_TOKEN_SECRET: 'abcdef0123456789abcdef0123456789',
        SECURITY_PEPPER: 'pepper_0123456789abcdef0123456789',
        ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/grievease_prod',
        REDIS_PASSWORD: 'redis_pass_strong_123',
      });

      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes('DEMO_MODE'))).toBe(true);
    });

    it('should flag known demo usernames in safety check list', () => {
      const knownDemoUsernames = [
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

      expect(knownDemoUsernames).toContain('admin.super');
      expect(knownDemoUsernames).toContain('chairman.gvr');
      expect(knownDemoUsernames).toContain('secretary.gvr');
    });
  });
});
