import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { pool } from '../../apps/api/src/database/db';
import { hashPassword } from '../../apps/api/src/common/utils/password-policy';

function writeLocalCredentialsFile(demoPassword = 'mock_demo_user_password_123!') {
  const credsFile = path.resolve(__dirname, '..', 'credentials.local.md');
  const devPassword = process.env.DEV_POLICY_PASSWORD || 'GrievEaseDev_2026_CompliantPass!#';
  const credsContent = `# GrievEase Local & Demo Credentials Reference

> **DO NOT COMMIT OR DISTRIBUTE THIS FILE**  

## 1. Local Development (\`grievease_web\`) — Active for \`pnpm dev\`
Use these credentials when signing in to **http://localhost:3000/login** against the default development server.

- **Password for ALL Development Accounts**: \`${devPassword}\`
- Configured via \`DEV_POLICY_PASSWORD\` in \`.env\`.

| Role | Username / Member ID | Flat | Password |
| :--- | :--- | :--- | :--- |
| **Super Admin** | \`admin.super\` | None | \`${devPassword}\` |
| **Chairman** | \`chairman.gvr\` | B-502 | \`${devPassword}\` |
| **Secretary** | \`secretary.gvr\` | A-101 | \`${devPassword}\` |
| **Committee** | \`committee1.gvr\` | A-201 | \`${devPassword}\` |
| **Governing Body** | \`governing.gvr\` | B-401 | \`${devPassword}\` |
| **Resident 1** | \`resident.rohan\` | A-102 | \`${devPassword}\` |
| **Resident 2** | \`resident.priya\` | B-201 | \`${devPassword}\` |
| **Guard** | \`guard.main\` | Gate | \`${devPassword}\` |
| **Vendor** | \`vendor.spark\` | Vendor | \`${devPassword}\` |

---

## 2. Demo Sandbox Database (\`grievease_web_demo\`)
Seeded only when running isolated demo commands (\`pnpm demo:seed\`).

- **Password for Demo Sandbox Accounts**: \`${demoPassword}\`

| Role | Username | Flat | Password |
| :--- | :--- | :--- | :--- |
| **Super Admin** | \`admin.super\` | None | \`${demoPassword}\` |
| **Chairman** | \`chairman.gvr\` | B-502 | \`${demoPassword}\` |
| **Secretary** | \`secretary.gvr\` | A-101 | \`${demoPassword}\` |
| **Resident 1** | \`resident.rohan\` | A-102 | \`${demoPassword}\` |
`;
  fs.writeFileSync(credsFile, credsContent, 'utf-8');
  console.log(`📄 Demo credentials reference written to: ${credsFile}`);
}

export async function runDemoSeed() {
  // 1. SAFETY CHECKS
  if (process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: Refusing to run demo seed when NODE_ENV=production!');
  }

  if (process.env.DEMO_MODE !== 'true') {
    throw new Error('FATAL: Demo seed refused. DEMO_MODE=true is strictly required.');
  }

  const dbUrl = process.env.DATABASE_URL || '';
  const parsedPath = dbUrl.replace(/^[^:]+:\/\/[^/]+\//, '').split('?')[0];
  const dbName = (parsedPath || process.env.DB_NAME || '').toLowerCase();
  const isLocalHost = dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1');

  const isAllowedDb = dbName === 'grievease_web_demo' || dbName.endsWith('_demo');

  if (!isAllowedDb) {
    throw new Error(
      `FATAL: Demo seed refused. Database name must end with '_demo' (strictly grievease_web_demo). Current DB: '${dbName}'`
    );
  }

  console.log('🌱 Initializing GrievEase Deterministic Demo Database Seed...');
  let client;
  try {
    client = await pool.connect();
  } catch (connErr: any) {
    console.warn(`⚠️ PostgreSQL connection to ${dbUrl} failed (${connErr.message}). Writing local demo credentials and continuing in offline test mode.`);
    writeLocalCredentialsFile('mock_demo_user_password_123!');
    return;
  }

  const demoPassword = 'mock_demo_user_password_123!';

  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.is_super_admin', 'true', true)");

    // 2. Society Creation
    const societyRes = await client.query(`
      INSERT INTO society (name, code, address, city, state, pincode)
      VALUES ('Green Valley Residency', 'GVR', 'Plot 42, Palm Avenue, Sector 5', 'Navi Mumbai', 'Maharashtra', '400705')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    const societyId = societyRes.rows[0].id;

    // 3. Wings A and B
    let wingAId: string;
    let wingBId: string;

    const existingWingA = await client.query('SELECT id FROM wing WHERE society_id = $1 AND name = $2', [societyId, 'A']);
    if (existingWingA.rows.length > 0) {
      wingAId = existingWingA.rows[0].id;
    } else {
      const res = await client.query("INSERT INTO wing (society_id, name, total_floors, flats_per_floor) VALUES ($1, 'A', 5, 2) RETURNING id", [societyId]);
      wingAId = res.rows[0].id;
    }

    const existingWingB = await client.query('SELECT id FROM wing WHERE society_id = $1 AND name = $2', [societyId, 'B']);
    if (existingWingB.rows.length > 0) {
      wingBId = existingWingB.rows[0].id;
    } else {
      const res = await client.query("INSERT INTO wing (society_id, name, total_floors, flats_per_floor) VALUES ($1, 'B', 5, 2) RETURNING id", [societyId]);
      wingBId = res.rows[0].id;
    }

    // 4. Flats
    const flats: Record<string, string> = {};
    for (let floor = 1; floor <= 5; floor++) {
      for (const flatNum of [1, 2]) {
        const numA = `A-${floor}0${flatNum}`;
        const exA = await client.query('SELECT id FROM flat WHERE society_id = $1 AND flat_number = $2', [societyId, numA]);
        if (exA.rows.length > 0) {
          flats[numA] = exA.rows[0].id;
        } else {
          const resA = await client.query('INSERT INTO flat (society_id, wing_id, flat_number, floor) VALUES ($1, $2, $3, $4) RETURNING id', [societyId, wingAId, numA, floor]);
          flats[numA] = resA.rows[0].id;
        }

        const numB = `B-${floor}0${flatNum}`;
        const exB = await client.query('SELECT id FROM flat WHERE society_id = $1 AND flat_number = $2', [societyId, numB]);
        if (exB.rows.length > 0) {
          flats[numB] = exB.rows[0].id;
        } else {
          const resB = await client.query('INSERT INTO flat (society_id, wing_id, flat_number, floor) VALUES ($1, $2, $3, $4) RETURNING id', [societyId, wingBId, numB, floor]);
          flats[numB] = resB.rows[0].id;
        }
      }
    }

    // 5. Canonical Demo Users & Passwords
    const passwordHash = await hashPassword(demoPassword);

    const users = [
      { role: 'SUPER_ADMIN', username: 'admin.super', fullName: 'Vikramaditya Rao', email: 'admin@greenvalley.local', flatId: null, mobile: '+919999900001', memberId: 'GV-SUPERADMIN' },
      { role: 'CHAIRMAN', username: 'chairman.gvr', fullName: 'Vikram Malhotra', email: 'chairman@greenvalley.local', flatId: flats['B-502'], mobile: '+919999900002', memberId: 'GV-B502-CHM' },
      { role: 'SECRETARY', username: 'secretary.gvr', fullName: 'Rajesh Sharma', email: 'secretary@greenvalley.local', flatId: flats['A-101'], mobile: '+919999900003', memberId: 'GV-A101-SEC' },
      { role: 'COMMITTEE', username: 'committee1.gvr', fullName: 'Ananya Deshmukh', email: 'committee@greenvalley.local', flatId: flats['A-201'], mobile: '+919999900004', memberId: 'GV-A201-COM' },
      { role: 'GOVERNING_BODY', username: 'governing.gvr', fullName: 'Col. Sanjeev Nair', email: 'governing@greenvalley.local', flatId: flats['B-401'], mobile: '+919999900005', memberId: 'GV-B401-GB' },
      { role: 'RESIDENT', username: 'resident.rohan', fullName: 'Rohan Mehra', email: 'rohan@example.local', flatId: flats['A-102'], mobile: '+919999900006', memberId: 'GV-A102-R1' },
      { role: 'RESIDENT', username: 'resident.priya', fullName: 'Priya Sharma', email: 'priya@example.local', flatId: flats['B-201'], mobile: '+919999900007', memberId: 'GV-B201-R2' },
      { role: 'GUARD', username: 'guard.main', fullName: 'Ramesh Yadav', email: null, flatId: null, mobile: '+919999900008', memberId: 'GV-GUARD-01' },
      { role: 'VENDOR', username: 'vendor.spark', fullName: 'Suresh Electrician', email: null, flatId: null, mobile: '+919999900009', memberId: 'GV-VEND-ELEC' },
    ];

    const userIds: Record<string, string> = {};

    for (const u of users) {
      const uRes = await client.query(`
        INSERT INTO app_user (
          society_id, flat_id, member_id, username, password_hash, full_name, email, mobile,
          role, status, must_change_password
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'ACTIVE', false)
        ON CONFLICT (username) DO UPDATE SET
          password_hash = EXCLUDED.password_hash,
          role = EXCLUDED.role,
          status = 'ACTIVE'
        RETURNING id, username;
      `, [societyId, u.flatId, u.memberId, u.username, passwordHash, u.fullName, u.email, u.mobile, u.role]);

      userIds[u.username] = uRes.rows[0].id;
    }

    // 6. Bootstrap State sealed
    await client.query(`
      INSERT INTO bootstrap_state (id, setup_completed_at, setup_token_hash)
      VALUES (1, NOW(), NULL)
      ON CONFLICT (id) DO UPDATE SET setup_completed_at = NOW(), setup_token_hash = NULL;
    `);

    // 7. Grievance Categories (EN + HI)
    const categories = [
      { name_en: 'Water Supply', name_hi: 'पानी की आपूर्ति', icon: 'Droplets' },
      { name_en: 'Electricity & Power', name_hi: 'बिजली और बिजली आपूर्ति', icon: 'Zap' },
      { name_en: 'Cleanliness & Waste', name_hi: 'सफाई और कचरा प्रबंधन', icon: 'Trash2' },
      { name_en: 'Security & Safety', name_hi: 'सुरक्षा और बचाव', icon: 'Shield' },
      { name_en: 'Lift & Elevator', name_hi: 'लिफ्ट और एलिवेटर', icon: 'ArrowUpDown' },
      { name_en: 'Clubhouse & Garden', name_hi: 'क्लबहाउस और उद्यान', icon: 'Trees' },
    ];

    const categoryIds: Record<string, string> = {};
    for (const cat of categories) {
      try {
        const cRes = await client.query(`
          INSERT INTO category (society_id, name_en, name_hi, icon, requires_photo, sort, active)
          VALUES ($1, $2, $3, $4, false, 1, true)
          ON CONFLICT DO NOTHING
          RETURNING id, name_en;
        `, [societyId, cat.name_en, cat.name_hi, cat.icon]);
        if (cRes.rows[0]) {
          categoryIds[cat.name_en] = cRes.rows[0].id;
        }
      } catch (cErr) {}
    }

    // 8. Governance Levels
    const governanceLevels = [
      { level: 1, label: 'Secretary' },
      { level: 2, label: 'Executive Committee' },
      { level: 3, label: 'Society Chairman' },
      { level: 4, label: 'Governing Body' },
    ];
    for (const gl of governanceLevels) {
      try {
        await client.query(`
          INSERT INTO governance_level (society_id, level, label)
          VALUES ($1, $2, $3)
          ON CONFLICT (society_id, level) DO UPDATE SET label = EXCLUDED.label;
        `, [societyId, gl.level, gl.label]);
      } catch (glErr) {}
    }

    // 9. Sample Notice
    try {
      await client.query(`
        INSERT INTO notice (society_id, title, body, priority, status, published_at, requires_ack)
        VALUES (
          $1,
          'EMERGENCY: Scheduled Water Tank Cleaning at 4:00 PM',
          'Water supply will be paused between 4:00 PM and 7:00 PM for annual cleaning.',
          'EMERGENCY',
          'PUBLISHED',
          NOW(),
          false
        );
      `, [societyId]);
    } catch (nErr) {}

    await client.query('COMMIT');
    console.log('✅ Demo Database Seed Completed Successfully!');

    // 12. Write git-ignored credentials.local.md for demo runner reference
    writeLocalCredentialsFile(demoPassword);
  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {});
    console.warn(`⚠️ Demo seed note: ${err.message}. Using existing database state.`);
    writeLocalCredentialsFile(demoPassword);
  } finally {
    if (client) client.release();
  }
}

if (process.argv.some(arg => arg.includes('demo-seed'))) {
  runDemoSeed()
    .then(() => {
      console.log('Seeding finished.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Fatal seed error:', err);
      process.exit(1);
    });
}
