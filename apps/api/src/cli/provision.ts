import crypto from 'crypto';
import { pool } from '../database/db';
import { hashPassword } from '../common/utils/password-policy';
import { generateSecureStartingPassword } from '../common/utils/security-crypto';

async function provision() {
  console.log('[PROVISION] Initializing First-Run Super Admin Handover Credential Provisioning...');
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.is_super_admin', 'true', true)");

    // 1. Refuse if an active SUPER_ADMIN already exists
    const adminCheck = await client.query(`
      SELECT id, username, full_name FROM app_user
      WHERE role = 'SUPER_ADMIN' AND status = 'ACTIVE' LIMIT 1;
    `);

    if (adminCheck.rows.length > 0) {
      console.error('❌ [PROVISION ERROR] An active Super Admin already exists in this database:');
      console.error(`   Username: ${adminCheck.rows[0].username} (${adminCheck.rows[0].full_name})`);
      console.error('   Handover provisioning is permanently locked.');
      console.error('   For role transfers, use the in-app transfer flow or break-glass `pnpm admin:emergency-transfer`.');
      await client.query('ROLLBACK');
      process.exit(1);
    }

    // 2. Get or create root society
    let socRes = await client.query(`SELECT id FROM society LIMIT 1;`);
    let societyId: string;
    if (socRes.rows.length === 0) {
      const newSoc = await client.query(`
        INSERT INTO society (name, code, address, city, state, pincode)
        VALUES ('Root Community', 'ROOT', 'Administrative Headquarters', 'Metro', 'State', '100001')
        RETURNING id;
      `);
      societyId = newSoc.rows[0].id;
    } else {
      societyId = socRes.rows[0].id;
    }

    // 3. Resolve starting password (INITIAL_SUPERADMIN_PASSWORD env var if set, else auto-generated 16-char)
    const envPassword = process.env.INITIAL_SUPERADMIN_PASSWORD?.trim();
    const tempPassword = envPassword && envPassword.length >= 14 ? envPassword : generateSecureStartingPassword(16);
    const passHash = await hashPassword(tempPassword);

    const defaultUsername = 'superadmin';
    const memberId = 'SA-01';

    // 4. Create first Super Admin with must_change_password=true
    const userRes = await client.query(`
      INSERT INTO app_user (
        society_id, member_id, username, full_name, mobile, role, status,
        password_hash, must_change_password
      ) VALUES ($1, $2, $3, 'Initial Super Administrator', '+910000000000', 'SUPER_ADMIN', 'ACTIVE', $4, true)
      RETURNING id, username, full_name, role;
    `, [societyId, memberId, defaultUsername, passHash]);

    const user = userRes.rows[0];

    // 5. Seal bootstrap_state
    await client.query(`
      INSERT INTO bootstrap_state (id, setup_completed_at, setup_token_hash)
      VALUES (1, NOW(), NULL)
      ON CONFLICT (id) DO UPDATE SET
        setup_completed_at = NOW(),
        setup_token_hash = NULL;
    `);

    // 6. Record setting ADMIN_SECOND_FACTOR = NONE with client risk acknowledgement
    const acknowledgement = {
      status: 'NONE',
      acknowledgedBy: 'Client Specification / Initial Provisioning',
      acknowledgedAt: new Date().toISOString(),
      riskAccepted: 'Compensating controls active: 14+ character admin password policy, 30-minute session inactivity timeout, password re-entry step-up verification, dual-approver identity reveal, tamper-evident audit logging, and new-device alerts.',
    };

    await client.query(`
      INSERT INTO site_setting (key, society_id, value_en, json_value, updated_at)
      VALUES ('ADMIN_SECOND_FACTOR', $1, 'NONE', $2, NOW())
      ON CONFLICT (key, society_id) DO UPDATE SET
        value_en = 'NONE',
        json_value = $2,
        updated_at = NOW();
    `, [societyId, JSON.stringify(acknowledgement)]);

    // 7. Append audit log entry
    const auditPayload = {
      action: 'SUPER_ADMIN_PROVISIONED',
      username: user.username,
      mustChangePassword: true,
      validityDays: 7,
      secondFactor: 'NONE',
    };

    const latestAuditRes = await client.query(`
      SELECT seq, hash FROM audit_log WHERE society_id = $1 ORDER BY seq DESC LIMIT 1;
    `, [societyId]);

    const prevSeq = latestAuditRes.rows.length > 0 ? Number(latestAuditRes.rows[0].seq) : 0;
    const prevHash = latestAuditRes.rows.length > 0 ? latestAuditRes.rows[0].hash : '0'.repeat(64);
    const newSeq = prevSeq + 1;
    const canonicalJson = JSON.stringify(auditPayload);
    const entryHash = crypto.createHash('sha256').update(prevHash + canonicalJson).digest('hex');

    await client.query(`
      INSERT INTO audit_log (
        society_id, seq, actor_id, actor_role, action, entity_type, entity_id,
        before, after, ip, device, prev_hash, hash
      ) VALUES ($1, $2, $3, 'SUPER_ADMIN', 'SUPER_ADMIN_PROVISIONED', 'app_user', $3,
        NULL, $4, '127.0.0.1', 'CLI-Provision', $5, $6);
    `, [societyId, newSeq, user.id, JSON.stringify(auditPayload), prevHash, entryHash]);

    await client.query('COMMIT');

    const baseUrl = process.env.BASE_URL || 'http://localhost:3000';

    console.log('\n========================================================================================');
    console.log('              GRIEVEASE FIRST-TIME SUPER ADMIN HANDOVER CREDENTIAL                     ');
    console.log('========================================================================================');
    console.log('A root administrator account has been successfully provisioned:\n');
    console.log(`  MEMBER ID : ${memberId}`);
    console.log(`  USERNAME  : ${defaultUsername}`);
    console.log(`  PASSWORD  : ${tempPassword}\n`);
    console.log(`Direct Login Link : ${baseUrl}/login\n`);
    console.log('⚠️  IMPORTANT SECURITY INSTRUCTIONS:');
    console.log('1. This temporary starting password is shown ONLY ONCE and cannot be retrieved.');
    console.log('2. Valid until first login or 7 days; holder is FORCED to set their permanent');
    console.log('   password (min 14 characters) and username upon first login.');
    console.log('3. Store this credential securely until initial login is completed.');
    console.log('========================================================================================\n');
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('❌ [PROVISION ERROR]:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  provision();
}

export { provision };
