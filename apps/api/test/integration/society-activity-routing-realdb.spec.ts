import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Pool } from 'pg';
import crypto from 'crypto';
import { pool, withTenantContext } from '../../src/database/db';
import { NotificationRouter } from '../../src/modules/notifications/notification-router.service';
import { NotificationsGateway } from '../../src/modules/notifications/notifications.gateway';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { AuditService } from '../../src/modules/audit/audit.service';
import { ActivityOutboxService } from '../../src/modules/notifications/activity-outbox.service';
import { GrievancesService } from '../../src/modules/grievances/grievances.service';
import {
  DomainEvent,
  GrievanceEventTypes,
  SosEventTypes,
  VisitorEventTypes,
  DeliveryEventTypes,
  StaffEventTypes,
  AmenityEventTypes,
  BillingEventTypes,
  GuardEventTypes,
  VendorEventTypes,
  SupportEventTypes,
  SecurityEventTypes,
} from '../../src/modules/notifications/domain-events/domain-event.types';
import {
  buildGrievanceEventPayload,
  buildSosEventPayload,
} from '../../src/modules/notifications/domain-events/activity-payload.builder';
import { hashPassword } from '../../src/common/utils/password-policy';

describe('Real PostgreSQL Integration Tests: Society-Activity Routing Layer (Item 5 & RLS)', () => {
  const SOCIETY_A_ID = crypto.randomUUID();
  const SOCIETY_B_ID = crypto.randomUUID();

  // Society A leadership & resident users
  const ADMIN_USER_ID = crypto.randomUUID();
  const ADMIN_PASSWORD = process.env.DEV_POLICY_PASSWORD || 'MockPass_' + crypto.randomUUID().slice(0, 8) + '!#A';
  const SECRETARY_USER_ID = crypto.randomUUID();     // Level 1
  const COMMITTEE_USER_ID = crypto.randomUUID();     // Level 2
  const CHAIRMAN_USER_ID = crypto.randomUUID();      // Level 3
  const GOVERNING_BODY_ID = crypto.randomUUID();     // Level 4
  const RESIDENT_USER_ID = crypto.randomUUID();

  // Society B user
  const SOCIETY_B_USER_ID = crypto.randomUUID();

  let router: NotificationRouter;
  let notificationsService: NotificationsService;
  let auditService: AuditService;
  let gateway: NotificationsGateway;
  let emittedSocketEvents: Array<{ room?: string; event: string; payload: any }> = [];

  beforeAll(async () => {
    // 0. Runner role & database isolation check (Item 4)
    const checkRes = await pool.query(`
      SELECT current_user, r.rolsuper, r.rolbypassrls, current_database()
      FROM pg_roles r
      WHERE r.rolname = current_user;
    `);
    const checkRow = checkRes.rows[0];
    console.log(`[TEST DB RUNNER] current_user: ${checkRow.current_user} | rolsuper: ${checkRow.rolsuper} | rolbypassrls: ${checkRow.rolbypassrls} | database: ${checkRow.current_database}`);

    const dbName = String(checkRow.current_database).toLowerCase();
    if (dbName === 'grievease' || dbName === 'grievease_web') {
      throw new Error(`CRITICAL TEST REFUSAL: Refusing to run integration tests against '${dbName}'. Target must be a dedicated test database (e.g. grievease_web_test).`);
    }

    expect(checkRow.current_user).toBe('gw_app');
    expect(checkRow.rolsuper).toBe(false);
    expect(checkRow.rolbypassrls).toBe(false);
    expect(dbName.endsWith('_test')).toBe(true);

    // 1. Mock Gateway to capture socket pushes
    gateway = {
      server: {
        to: (room: string) => ({
          emit: (event: string, payload: any) => {
            emittedSocketEvents.push({ room, event, payload });
          },
        }),
      } as any,
      emitToUser: (userId: string, payload: any) => {
        emittedSocketEvents.push({ room: `user:${userId}`, event: 'activity.notification', payload });
      },
      emitToSociety: (societyId: string, event: string, payload: any) => {
        emittedSocketEvents.push({ room: `society:${societyId}`, event, payload });
      },
      emitToRole: (role: string, payload: any) => {
        emittedSocketEvents.push({ room: `role:${role}`, event: 'activity.notification', payload });
      },
      emitToGrievance: (grievanceId: string, event: string, payload: any) => {
        emittedSocketEvents.push({ room: `grievance:${grievanceId}`, event, payload });
      },
    } as any;

    router = new NotificationRouter(gateway);
    auditService = new AuditService();
    notificationsService = new NotificationsService(gateway, auditService, router);

    // 2. Provision test societies & users with super admin privileges
    await withTenantContext(null, null, true, async (txDb, client) => {
      const runId = crypto.randomBytes(4).toString('hex');
      const codeA = 'ALP' + runId.slice(0, 4).toUpperCase();
      const codeB = 'BET' + runId.slice(0, 4).toUpperCase();
      await client.query(`
        INSERT INTO society (id, name, code, address, city, state, pincode)
        VALUES 
          ($1, 'Alpha Heights Test', $3, 'Road 1', 'Mumbai', 'MH', '400001'),
          ($2, 'Beta Towers Test', $4, 'Road 2', 'Mumbai', 'MH', '400002')
        ON CONFLICT DO NOTHING;
      `, [SOCIETY_A_ID, SOCIETY_B_ID, codeA, codeB]);

      const adminHash = await hashPassword(ADMIN_PASSWORD);

      // Create users in Society A
      await client.query(`
        INSERT INTO app_user (id, society_id, member_id, mobile, username, email, full_name, role, status, language, password_hash)
        VALUES
          ($1, $2, 'MEM-A-ADM-' || $9, '+9198' || substring($9, 1, 8), 'admin.alpha.' || $9, 'admin.' || $9 || '@test.com', 'Admin Alpha', 'ADMIN', 'ACTIVE', 'en', $3),
          ($4, $2, 'MEM-A-SEC-' || $9, '+9197' || substring($9, 1, 8), 'sec.alpha.' || $9, 'sec.' || $9 || '@test.com', 'Secretary Alpha', 'SECRETARY', 'ACTIVE', 'en', NULL),
          ($5, $2, 'MEM-A-COM-' || $9, '+9196' || substring($9, 1, 8), 'comm.alpha.' || $9, 'comm.' || $9 || '@test.com', 'Committee Alpha', 'COMMITTEE', 'ACTIVE', 'en', NULL),
          ($6, $2, 'MEM-A-CHR-' || $9, '+9195' || substring($9, 1, 8), 'chair.alpha.' || $9, 'chair.' || $9 || '@test.com', 'Chairman Alpha', 'CHAIRMAN', 'ACTIVE', 'en', NULL),
          ($7, $2, 'MEM-A-GOV-' || $9, '+9194' || substring($9, 1, 8), 'gov.alpha.' || $9, 'gov.' || $9 || '@test.com', 'Governing Alpha', 'GOVERNING_BODY', 'ACTIVE', 'en', NULL),
          ($8, $2, 'MEM-A-RES-' || $9, '+9193' || substring($9, 1, 8), 'res.alpha.' || $9, 'res.' || $9 || '@test.com', 'Resident Alpha', 'RESIDENT', 'ACTIVE', 'hi', NULL)
        ON CONFLICT (id) DO NOTHING;
      `, [ADMIN_USER_ID, SOCIETY_A_ID, adminHash, SECRETARY_USER_ID, COMMITTEE_USER_ID, CHAIRMAN_USER_ID, GOVERNING_BODY_ID, RESIDENT_USER_ID, runId]);

      // Create user in Society B
      await client.query(`
        INSERT INTO app_user (id, society_id, member_id, mobile, username, email, full_name, role, status, language)
        VALUES
          ($1, $2, 'MEM-B-RES-' || $3, '+9192' || substring($3, 1, 8), 'user.beta.' || $3, 'user.beta.' || $3 || '@test.com', 'Beta Resident', 'RESIDENT', 'ACTIVE', 'en')
        ON CONFLICT (id) DO NOTHING;
      `, [SOCIETY_B_USER_ID, SOCIETY_B_ID, runId]);
    });

    // Seed default routing rules for Society A and B (now that societies are committed)
    await notificationsService.seedDefaultRouting(SOCIETY_A_ID);
    await notificationsService.seedDefaultRouting(SOCIETY_B_ID);
  }, 30000);

  afterAll(async () => {
    // Clean up test items (do not delete society or users, which would trigger cascade-delete on append-only audit_log)
    await withTenantContext(null, null, true, async (txDb, client) => {
      await client.query('DELETE FROM activity_notification_delivery WHERE society_id IN ($1, $2);', [SOCIETY_A_ID, SOCIETY_B_ID]);
      await client.query('DELETE FROM activity_feed_item WHERE society_id IN ($1, $2);', [SOCIETY_A_ID, SOCIETY_B_ID]);
      await client.query('DELETE FROM in_app_notification WHERE society_id IN ($1, $2);', [SOCIETY_A_ID, SOCIETY_B_ID]);
      await client.query('DELETE FROM notification_routing_rule WHERE society_id IN ($1, $2);', [SOCIETY_A_ID, SOCIETY_B_ID]);
      await client.query('UPDATE app_user SET status = \'INACTIVE\' WHERE society_id IN ($1, $2) OR role = \'SUPER_ADMIN\';', [SOCIETY_A_ID, SOCIETY_B_ID]);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 1: ESCALATION TO LEVEL 3 & LEVEL 4
  // ───────────────────────────────────────────────────────────────────────────
  it('1. Escalation to Level 3 and 4 notifies Chairman and Governing Body accurately', async () => {
    // Step A: Escalation from Level 2 to Level 3
    const escToL3Event: DomainEvent = {
      id: crypto.randomUUID(),
      society_id: SOCIETY_A_ID,
      type: GrievanceEventTypes.ESCALATED,
      module: 'GRIEVANCE',
      severity: 'CRITICAL',
      actor_user_id: null,
      actor_role: 'SYSTEM',
      entity_type: 'grievance',
      entity_id: 'grv-esc-301',
      anonymous: false,
      payload: buildGrievanceEventPayload(
        {
          id: 'grv-esc-301',
          ticket_number: 'GRV-ESC-301',
          title: 'Persistent Water Seepage In Shaft',
          category: 'PLUMBING',
          status: 'ESCALATED',
          priority: 'URGENT',
          current_level: 3,
          from_level: 2,
          to_level: 3,
        },
        false
      ),
      occurred_at: new Date(),
    };

    const resultL3 = await router.deliver(escToL3Event);
    expect(resultL3.deliveredCount).toBeGreaterThanOrEqual(3);

    // Verify in database: Level 3 (Chairman) gets ACTION, Level 2 (Committee) gets ALERT, Level 4 (Governing Body) gets FYI
    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      const feedRes = await client.query(`
        SELECT recipient_user_id, mode FROM activity_feed_item
        WHERE event_id = $1;
      `, [escToL3Event.id]);

      const chairmanItem = feedRes.rows.find((r) => r.recipient_user_id === CHAIRMAN_USER_ID);
      const committeeItem = feedRes.rows.find((r) => r.recipient_user_id === COMMITTEE_USER_ID);
      const governingItem = feedRes.rows.find((r) => r.recipient_user_id === GOVERNING_BODY_ID);

      expect(chairmanItem).toBeDefined();
      expect(chairmanItem.mode).toBe('ACTION');

      expect(committeeItem).toBeDefined();
      expect(committeeItem.mode).toBe('ALERT');

      expect(governingItem).toBeDefined();
      expect(governingItem.mode).toBe('FYI');
    });

    // Step B: Escalation from Level 3 to Level 4 (Governing Body is final)
    const escToL4Event: DomainEvent = {
      id: crypto.randomUUID(),
      society_id: SOCIETY_A_ID,
      type: GrievanceEventTypes.ESCALATED,
      module: 'GRIEVANCE',
      severity: 'CRITICAL',
      actor_user_id: null,
      actor_role: 'SYSTEM',
      entity_type: 'grievance',
      entity_id: 'grv-esc-401',
      anonymous: false,
      payload: buildGrievanceEventPayload(
        {
          id: 'grv-esc-401',
          ticket_number: 'GRV-ESC-401',
          title: 'Structural Cracks Near Pillar 4B',
          category: 'STRUCTURE',
          status: 'ESCALATED',
          priority: 'CRITICAL',
          current_level: 4,
          from_level: 3,
          to_level: 4,
        },
        false
      ),
      occurred_at: new Date(),
    };

    const resultL4 = await router.deliver(escToL4Event);
    expect(resultL4.deliveredCount).toBeGreaterThanOrEqual(2);

    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      const feedRes = await client.query(`
        SELECT recipient_user_id, mode FROM activity_feed_item
        WHERE event_id = $1;
      `, [escToL4Event.id]);

      const governingItem = feedRes.rows.find((r) => r.recipient_user_id === GOVERNING_BODY_ID);
      const chairmanItem = feedRes.rows.find((r) => r.recipient_user_id === CHAIRMAN_USER_ID);

      expect(governingItem).toBeDefined();
      expect(governingItem.mode).toBe('ACTION');

      expect(chairmanItem).toBeDefined();
      expect(chairmanItem.mode).toBe('ALERT');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 2: FEED-ONLY FYI ROWS FOR SUBMITTED, RESOLVED, STATUS_CHANGED
  // ───────────────────────────────────────────────────────────────────────────
  it("2. Chairman's and Governing Body's feeds show FYI rows without pop-up notifications", async () => {
    const subEvent: DomainEvent = {
      id: crypto.randomUUID(),
      society_id: SOCIETY_A_ID,
      type: GrievanceEventTypes.SUBMITTED,
      module: 'GRIEVANCE',
      severity: 'INFO',
      actor_user_id: RESIDENT_USER_ID,
      actor_role: 'RESIDENT',
      entity_type: 'grievance',
      entity_id: 'grv-feed-201',
      anonymous: false,
      payload: buildGrievanceEventPayload(
        {
          id: 'grv-feed-201',
          public_id: 'GRV-201',
          title: 'Corridor Light Bulb Needs Replacement',
          category: 'ELECTRICAL',
          status: 'SUBMITTED',
        },
        false
      ),
      occurred_at: new Date(),
    };

    await router.deliver(subEvent);

    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      // 1. Verify activity_feed_item HAS FYI rows for Committee, Chairman, Governing Body
      const feedRes = await client.query(`
        SELECT recipient_user_id, mode FROM activity_feed_item
        WHERE event_id = $1;
      `, [subEvent.id]);

      const chairmanFeed = feedRes.rows.find((r) => r.recipient_user_id === CHAIRMAN_USER_ID);
      const governingFeed = feedRes.rows.find((r) => r.recipient_user_id === GOVERNING_BODY_ID);
      const committeeFeed = feedRes.rows.find((r) => r.recipient_user_id === COMMITTEE_USER_ID);

      expect(chairmanFeed).toBeDefined();
      expect(chairmanFeed.mode).toBe('FYI');
      expect(governingFeed).toBeDefined();
      expect(governingFeed.mode).toBe('FYI');
      expect(committeeFeed).toBeDefined();
      expect(committeeFeed.mode).toBe('FYI');

      // 2. Verify in_app_notification DOES NOT have entries for Committee, Chairman, Governing Body
      const notifRes = await client.query(`
        SELECT user_id, title FROM in_app_notification
        WHERE society_id = $1 AND title LIKE '%GRV-201%';
      `, [SOCIETY_A_ID]);

      const leadershipNotifUserIds = notifRes.rows.map((r) => r.user_id);
      expect(leadershipNotifUserIds).not.toContain(CHAIRMAN_USER_ID);
      expect(leadershipNotifUserIds).not.toContain(GOVERNING_BODY_ID);
      expect(leadershipNotifUserIds).not.toContain(COMMITTEE_USER_ID);

      // Level 1 Secretary should have in-app notification because Secretary has ACTION
      expect(leadershipNotifUserIds).toContain(SECRETARY_USER_ID);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 3: ROUTING CHANGE AUDIT AND LEADERSHIP ANNOUNCEMENT
  // ───────────────────────────────────────────────────────────────────────────
  it('3. Routing change writes an audit row and announces to Chairman and Governing Body', async () => {
    // Find an existing rule in Society A
    const rules = await notificationsService.getRoutingRules(SOCIETY_A_ID);
    const targetRule = rules.find((r) => r.event_type === GrievanceEventTypes.OVERDUE && r.governance_level === 1);
    expect(targetRule).toBeDefined();

    // Admin updates routing rule with password re-entry
    await notificationsService.updateRoutingRule(
      targetRule!.id,
      SOCIETY_A_ID,
      {
        id: ADMIN_USER_ID,
        userId: ADMIN_USER_ID,
        role: 'ADMIN',
        societyId: SOCIETY_A_ID,
      } as any,
      'ACTION',
      true,
      ADMIN_PASSWORD
    );

    // Assert audit log row was written
    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      const auditRes = await client.query(`
        SELECT action, entity_type, before, after FROM audit_log
        WHERE society_id = $1 AND action = 'NOTIFICATION_ROUTING_RULE_UPDATED'
        ORDER BY seq DESC LIMIT 1;
      `, [SOCIETY_A_ID]);

      expect(auditRes.rows.length).toBe(1);
      const auditEntry = auditRes.rows[0];
      expect(auditEntry.action).toBe('NOTIFICATION_ROUTING_RULE_UPDATED');
      expect(auditEntry.entity_type).toBe('notification_routing_rule');
      const afterPayload = typeof auditEntry.after === 'string' ? JSON.parse(auditEntry.after) : auditEntry.after;
      expect(afterPayload.mode).toBe('ACTION');

      // Assert announcement feed items to Chairman and Governing Body
      const announcementRes = await client.query(`
        SELECT recipient_user_id, mode, payload FROM activity_feed_item
        WHERE society_id = $1 AND recipient_user_id IN ($2, $3)
        ORDER BY created_at DESC LIMIT 5;
      `, [SOCIETY_A_ID, CHAIRMAN_USER_ID, GOVERNING_BODY_ID]);

      expect(announcementRes.rows.length).toBeGreaterThanOrEqual(2);
      expect(announcementRes.rows.some((r) => r.recipient_user_id === CHAIRMAN_USER_ID)).toBe(true);
      expect(announcementRes.rows.some((r) => r.recipient_user_id === GOVERNING_BODY_ID)).toBe(true);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 4: REAL 500-RECIPIENT FAN-OUT BENCHMARK UNDER 10 SECONDS
  // ───────────────────────────────────────────────────────────────────────────
  it('4. Real 500-recipient database fan-out completes in under 10 seconds', async () => {
    const fanoutUserIds: string[] = [];
    const BATCH_SIZE = 500;

    // Fast batch insert 500 active residents into Society A
    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      const userValues: any[] = [];
      const placeholders: string[] = [];

      for (let i = 0; i < BATCH_SIZE; i++) {
        const uid = crypto.randomUUID();
        fanoutUserIds.push(uid);
        const offset = i * 7;
        placeholders.push(`($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, 'RESIDENT', 'ACTIVE')`);
        userValues.push(
          uid,
          SOCIETY_A_ID,
          `MEM-FO-${i}-${Date.now()}`,
          `fanout.res.${i}.${Date.now()}`,
          `Fanout Resident ${i}`,
          `+9197${String(i).padStart(8, '0')}`,
          `fanout.${i}.${Date.now()}@test.com`
        );
      }

      await client.query(`
        INSERT INTO app_user (id, society_id, member_id, username, full_name, mobile, email, role, status)
        VALUES ${placeholders.join(', ')}
        ON CONFLICT (id) DO NOTHING;
      `, userValues);

      // Seed broadcast routing rule for RESIDENT
      await client.query(`
        INSERT INTO notification_routing_rule (society_id, event_type, recipient_role, governance_level, mode, enabled)
        VALUES ($1, 'SOS_TIER2_FIRE', 'RESIDENT', NULL, 'ALERT', true)
        ON CONFLICT (society_id, event_type, recipient_role, governance_level) 
        DO UPDATE SET enabled = true, mode = 'ALERT';
      `, [SOCIETY_A_ID]);
    });

    const fireEvent: DomainEvent = {
      id: crypto.randomUUID(),
      society_id: SOCIETY_A_ID,
      type: SosEventTypes.TIER2_FIRE,
      module: 'SOS',
      severity: 'CRITICAL',
      actor_user_id: null,
      actor_role: 'SYSTEM',
      entity_type: 'sos_alert',
      entity_id: 'sos-fanout-500',
      anonymous: false,
      payload: buildSosEventPayload({
        id: 'sos-fanout-500',
        flat_number: 'All Wings',
        tier: 'TIER2_FIRE',
        status: 'ACTIVE',
        location: 'Wing B Basement',
      }),
      occurred_at: new Date(),
    };

    const startTime = Date.now();
    const result = await router.deliver(fireEvent);
    const durationMs = Date.now() - startTime;

    console.log(`⏱️ [BENCHMARK] 500-recipient fan-out completed in ${durationMs}ms`);

    expect(result.deliveredCount).toBeGreaterThanOrEqual(500);
    expect(durationMs).toBeLessThan(10000); // Must be strictly under 10 seconds!

    // Clean up temporary fanout users
    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      await client.query('DELETE FROM activity_notification_delivery WHERE event_id = $1;', [fireEvent.id]);
      await client.query('DELETE FROM activity_feed_item WHERE event_id = $1;', [fireEvent.id]);
      await client.query("DELETE FROM in_app_notification WHERE society_id = $1 AND title LIKE '%FIRE%';", [SOCIETY_A_ID]);
      await client.query('DELETE FROM app_user WHERE id = ANY($1::uuid[]);', [fanoutUserIds]);
    });
  }, 15000);

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 5: HINDI RENDERING OF EVERY NEW STRING
  // ───────────────────────────────────────────────────────────────────────────
  it('5. Hindi rendering validates for every event type and contains valid Devanagari script', () => {
    const devanagariRegex = /[\u0900-\u097F]/;

    const sampleEvents = [
      { type: GrievanceEventTypes.SUBMITTED, params: { ticket_number: 'GRV-HI-1', title: 'लिफ्ट समस्या' } },
      { type: GrievanceEventTypes.EMERGENCY, params: { ticket_number: 'GRV-HI-2', title: 'गैस रिसाव' } },
      { type: GrievanceEventTypes.ACKNOWLEDGED, params: { ticket_number: 'GRV-HI-3', title: 'विद्युत समस्या' } },
      { type: GrievanceEventTypes.STATUS_CHANGED, params: { ticket_number: 'GRV-HI-4', title: 'सफाई', status: 'IN_PROGRESS' } },
      { type: GrievanceEventTypes.ESCALATED, params: { ticket_number: 'GRV-HI-5', title: 'जल रिसाव', level: 3 } },
      { type: GrievanceEventTypes.OVERDUE, params: { ticket_number: 'GRV-HI-6', title: 'पाइपलाइन', hoursOverdue: 24 } },
      { type: GrievanceEventTypes.RESOLVED, params: { ticket_number: 'GRV-HI-7', title: 'सुरक्षा गेट' } },
      { type: SosEventTypes.TIER1_MEDICAL, params: { flat_number: 'A-201' } },
      { type: SosEventTypes.TIER2_FIRE, params: { location: 'विंग बी' } },
      { type: SosEventTypes.TIER3_SECURITY, params: { location: 'मुख्य द्वार' } },
      { type: GuardEventTypes.INCIDENT_LOGGED, params: { description: 'अवैध प्रवेश' } },
      { type: GuardEventTypes.SHIFT_MISSED_HANDOVER, params: {} },
      { type: VendorEventTypes.TASK_ASSIGNED, params: { title: 'नलसाजी', flat_number: 'B-302' } },
      { type: VendorEventTypes.TASK_NOT_FIXED, params: { title: 'पंप मरम्मत' } },
      { type: VendorEventTypes.TASK_OVERDUE, params: { title: 'पेंटिंग' } },
      { type: SupportEventTypes.TICKET_CREATED, params: { subject: 'मोबाइल ऐप सहायता' } },
      { type: SecurityEventTypes.SUPER_ADMIN_NEW_DEVICE, params: { summary: 'नया उपकरण' } },
      { type: SecurityEventTypes.IDENTITY_REVEAL, params: { summary: 'सत्यापित प्रकटीकरण' } },
      { type: BillingEventTypes.DAY_CLOSE_VARIANCE, params: {} },
    ];

    for (const item of sampleEvents) {
      const renderedHi = router.renderMessage(item.type, item.params, 'hi');
      expect(renderedHi.title).toBeDefined();
      expect(renderedHi.message).toBeDefined();
      expect(renderedHi.title.length).toBeGreaterThan(0);
      expect(renderedHi.message.length).toBeGreaterThan(0);
      expect(devanagariRegex.test(renderedHi.title) || devanagariRegex.test(renderedHi.message)).toBe(true);

      const renderedEn = router.renderMessage(item.type, item.params, 'en');
      expect(renderedEn.title).toBeDefined();
      expect(renderedEn.message).toBeDefined();
      expect(renderedEn.title.length).toBeGreaterThan(0);
    }
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 6: ANONYMOUS CANARY PRIVACY TEST
  // ───────────────────────────────────────────────────────────────────────────
  it('6. Canary test: anonymous grievance identity fields NEVER leak to feed, notifications, or logs', async () => {
    const CANARY_MARKER = 'CANARY_LEAK_SECRET_9876543210';

    const anonGrievance = {
      id: 'grv-canary-anon-999',
      ticket_number: 'GRV-CANARY-999',
      title: 'Confidential Noise Complaint',
      category: 'GENERAL',
      status: 'SUBMITTED',
      filer_name: CANARY_MARKER,
      flat_number: CANARY_MARKER,
      mobile: '+91' + CANARY_MARKER,
      filer_user_id: CANARY_MARKER,
    };

    // Anonymous payload builder MUST sanitize all identity fields
    const safePayload = buildGrievanceEventPayload(anonGrievance, true);

    const anonEvent: DomainEvent = {
      id: crypto.randomUUID(),
      society_id: SOCIETY_A_ID,
      type: GrievanceEventTypes.SUBMITTED,
      module: 'GRIEVANCE',
      severity: 'INFO',
      actor_user_id: null,
      actor_role: 'RESIDENT',
      entity_type: 'grievance',
      entity_id: anonGrievance.id,
      anonymous: true,
      payload: safePayload,
      occurred_at: new Date(),
    };

    await router.deliver(anonEvent);

    // Verify database rows in activity_feed_item and in_app_notification
    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      const feedRes = await client.query(`
        SELECT payload FROM activity_feed_item WHERE event_id = $1;
      `, [anonEvent.id]);

      for (const row of feedRes.rows) {
        const payloadString = JSON.stringify(row.payload);
        expect(payloadString).not.toContain(CANARY_MARKER);
        expect(payloadString).not.toContain('filer_name');
        expect(payloadString).not.toContain('mobile');
      }

      const notifRes = await client.query(`
        SELECT title, message FROM in_app_notification
        WHERE society_id = $1 AND title LIKE '%GRV-CANARY-999%';
      `, [SOCIETY_A_ID]);

      for (const row of notifRes.rows) {
        expect(row.title).not.toContain(CANARY_MARKER);
        expect(row.message).not.toContain(CANARY_MARKER);
      }
    });

    // Verify emitted socket events
    const matchingSocketEvents = emittedSocketEvents.filter(
      (ev) => ev.payload?.eventId === anonEvent.id || JSON.stringify(ev.payload).includes('GRV-CANARY-999')
    );

    for (const ev of matchingSocketEvents) {
      const serialized = JSON.stringify(ev.payload);
      expect(serialized).not.toContain(CANARY_MARKER);
      expect(serialized).not.toContain('+91');
    }
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 7: ROW-LEVEL SECURITY CROSS-TENANT ISOLATION
  // ───────────────────────────────────────────────────────────────────────────
  it('7. RLS Isolation: user from Society B cannot read Society A activity feed or routing rules', async () => {
    // 1. Create a feed item and routing rule in Society A
    const eventId = crypto.randomUUID();
    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      await client.query(`
        INSERT INTO activity_feed_item (society_id, event_id, recipient_user_id, mode, level, title, message, payload)
        VALUES ($1, $2, $3, 'ALERT', 'CRITICAL', 'Secret Title', 'Secret Message', '{"test": "secret_data_society_a"}')
        ON CONFLICT DO NOTHING;
      `, [SOCIETY_A_ID, eventId, SECRETARY_USER_ID]);
    });

    // 2. Query as Society B user inside Society B tenant context (isSuperAdmin = false)
    await withTenantContext(SOCIETY_B_ID, SOCIETY_B_USER_ID, false, async (txDb, client) => {
      // Direct query on activity_feed_item
      const feedRes = await client.query(`SELECT * FROM activity_feed_item;`);
      // MUST NOT see any rows from Society A!
      for (const row of feedRes.rows) {
        expect(row.society_id).toBe(SOCIETY_B_ID);
        expect(row.society_id).not.toBe(SOCIETY_A_ID);
      }

      // Crafted query explicitly asking for Society A data
      const craftedFeedRes = await client.query(`
        SELECT * FROM activity_feed_item WHERE society_id = $1;
      `, [SOCIETY_A_ID]);
      expect(craftedFeedRes.rows.length).toBe(0);

      // Direct query on notification_routing_rule
      const ruleRes = await client.query(`SELECT * FROM notification_routing_rule;`);
      for (const row of ruleRes.rows) {
        expect(row.society_id).toBe(SOCIETY_B_ID);
        expect(row.society_id).not.toBe(SOCIETY_A_ID);
      }

      // Crafted query explicitly asking for Society A routing rules
      const craftedRuleRes = await client.query(`
        SELECT * FROM notification_routing_rule WHERE society_id = $1;
      `, [SOCIETY_A_ID]);
      expect(craftedRuleRes.rows.length).toBe(0);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 8: GRIEVANCE_EMERGENCY ROUTING
  // ───────────────────────────────────────────────────────────────────────────
  it('8. GRIEVANCE_EMERGENCY routes ALERT to Secretary (L1), Committee (L2), Chairman (L3), and FYI to Governing Body (L4)', async () => {
    const emergEvent: DomainEvent = {
      id: crypto.randomUUID(),
      society_id: SOCIETY_A_ID,
      type: GrievanceEventTypes.EMERGENCY,
      module: 'GRIEVANCE',
      severity: 'CRITICAL',
      actor_user_id: RESIDENT_USER_ID,
      actor_role: 'RESIDENT',
      entity_type: 'grievance',
      entity_id: 'grv-emerg-101',
      anonymous: false,
      payload: buildGrievanceEventPayload(
        {
          id: 'grv-emerg-101',
          ticket_number: 'GRV-EMERG-101',
          title: 'Main Gas Pipeline Leak in Basement',
          category: 'SECURITY',
          status: 'SUBMITTED',
          priority: 'EMERGENCY',
          current_level: 1,
        },
        false
      ),
      occurred_at: new Date(),
    };

    const recipients = await router.resolveRecipients(emergEvent);
    const recipientIds = recipients.map((r) => r.userId);

    // Verify all leadership levels resolved
    expect(recipientIds).toContain(SECRETARY_USER_ID);
    expect(recipientIds).toContain(COMMITTEE_USER_ID);
    expect(recipientIds).toContain(CHAIRMAN_USER_ID);
    expect(recipientIds).toContain(GOVERNING_BODY_ID);

    // Verify mode for each role: Secretary, Committee, Chairman get ALERT; Governing Body gets FYI
    const secRecip = recipients.find((r) => r.userId === SECRETARY_USER_ID);
    expect(secRecip?.mode).toBe('ALERT');

    const commRecip = recipients.find((r) => r.userId === COMMITTEE_USER_ID);
    expect(commRecip?.mode).toBe('ALERT');

    const chairRecip = recipients.find((r) => r.userId === CHAIRMAN_USER_ID);
    expect(chairRecip?.mode).toBe('ALERT');

    const gbRecip = recipients.find((r) => r.userId === GOVERNING_BODY_ID);
    expect(gbRecip?.mode).toBe('FYI');

    // Deliver event and check feed items
    await router.deliver(emergEvent);

    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      const feedRes = await client.query(`
        SELECT recipient_user_id, mode, level FROM activity_feed_item
        WHERE event_id = $1;
      `, [emergEvent.id]);

      const feedUsers = feedRes.rows.map((r: any) => ({ id: r.recipient_user_id, mode: r.mode }));
      expect(feedUsers.find((u: any) => u.id === SECRETARY_USER_ID)?.mode).toBe('ALERT');
      expect(feedUsers.find((u: any) => u.id === COMMITTEE_USER_ID)?.mode).toBe('ALERT');
      expect(feedUsers.find((u: any) => u.id === CHAIRMAN_USER_ID)?.mode).toBe('ALERT');
      expect(feedUsers.find((u: any) => u.id === GOVERNING_BODY_ID)?.mode).toBe('FYI');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 9: GRIEVANCE_OVERDUE ROUTING
  // ───────────────────────────────────────────────────────────────────────────
  it('9. GRIEVANCE_OVERDUE routes ALERT to current level and next level up', async () => {
    // Overdue at Level 2 (Committee) -> Current Level 2 and Next Level 3 (Chairman) get ALERT
    const overdueEvent: DomainEvent = {
      id: crypto.randomUUID(),
      society_id: SOCIETY_A_ID,
      type: GrievanceEventTypes.OVERDUE,
      module: 'GRIEVANCE',
      severity: 'CRITICAL',
      actor_user_id: null,
      actor_role: 'SYSTEM',
      entity_type: 'grievance',
      entity_id: 'grv-overdue-201',
      anonymous: false,
      payload: buildGrievanceEventPayload(
        {
          id: 'grv-overdue-201',
          ticket_number: 'GRV-OVERDUE-201',
          title: 'Elevator Maintenance SLA Breached',
          category: 'ELECTRICAL',
          status: 'ESCALATED',
          priority: 'URGENT',
          current_level: 2,
        },
        false
      ),
      occurred_at: new Date(),
    };

    const recipients = await router.resolveRecipients(overdueEvent);
    const commRecip = recipients.find((r) => r.userId === COMMITTEE_USER_ID);
    const chairRecip = recipients.find((r) => r.userId === CHAIRMAN_USER_ID);

    expect(commRecip).toBeDefined();
    expect(commRecip?.mode).toBe('ALERT');

    expect(chairRecip).toBeDefined();
    expect(chairRecip?.mode).toBe('ALERT');

    // Deliver and verify feed items
    await router.deliver(overdueEvent);

    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      const feedRes = await client.query(`
        SELECT recipient_user_id, mode FROM activity_feed_item
        WHERE event_id = $1 AND recipient_user_id IN ($2, $3);
      `, [overdueEvent.id, COMMITTEE_USER_ID, CHAIRMAN_USER_ID]);

      expect(feedRes.rows.length).toBe(2);
      expect(feedRes.rows[0].mode).toBe('ALERT');
      expect(feedRes.rows[1].mode).toBe('ALERT');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 10: RE-ALERT SWEEP (Configurable delays, next level up, max 3, L4 Super Admin, audit)
  // ───────────────────────────────────────────────────────────────────────────
  it('10. Re-alert sweep notifies next level above non-responder, respects configurable delays, caps at 3, stops at Level 4 by notifying Super Admin, and audits each re-alert', async () => {
    const alertEventId = crypto.randomUUID();
    const alertItemId = crypto.randomUUID();

    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      // 1. Configure delays in society settings
      await client.query(`
        INSERT INTO society_setting (society_id, key, value)
        VALUES 
          ($1, 'realert_delay_emergency_minutes', '5'),
          ($1, 'realert_delay_default_minutes', '15'),
          ($1, 'realert_max_attempts', '3')
        ON CONFLICT (society_id, key) DO UPDATE SET value = EXCLUDED.value;
      `, [SOCIETY_A_ID]);

      // 2. Insert unacknowledged ALERT item for Secretary (Level 1)
      await client.query(`
        INSERT INTO activity_feed_item (
          id, society_id, event_id, recipient_user_id, level, mode, title, message, payload, realert_count, created_at
        ) VALUES ($1, $2, $3, $4, 'CRITICAL', 'ALERT', 'Water Contamination Alert', 'Urgent action required', '{"grievance_id": "grv-wtr-1"}', 0, NOW() - INTERVAL '20 minutes');
      `, [alertItemId, SOCIETY_A_ID, alertEventId, SECRETARY_USER_ID]);
    });

    // Run sweep 1: Secretary (L1) did not acknowledge -> Level 2 (Committee) should be notified!
    const outboxService = new ActivityOutboxService(router, auditService, gateway);
    const escalated1 = await outboxService.sweepUnacknowledgedAlerts(true);
    expect(escalated1).toBeGreaterThanOrEqual(1);

    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      const parentRow = await client.query('SELECT realert_count FROM activity_feed_item WHERE id = $1;', [alertItemId]);
      expect(parentRow.rows[0].realert_count).toBe(1);

      // Child item should be created for Committee (L2)
      const childRows = await client.query(`
        SELECT recipient_user_id, realert_count, title FROM activity_feed_item
        WHERE parent_item_id = $1;
      `, [alertItemId]);
      expect(childRows.rows.length).toBeGreaterThanOrEqual(1);
      expect(childRows.rows[0].recipient_user_id).toBe(COMMITTEE_USER_ID);
      expect(childRows.rows[0].realert_count).toBe(1);

      // Verify audit log created
      const auditLog = await client.query(`
        SELECT action, "before", "after" FROM audit_log
        WHERE society_id = $1 AND action = 'ALERT_RENOTIFIED' AND entity_id = $2;
      `, [SOCIETY_A_ID, alertItemId]);
      expect(auditLog.rows.length).toBeGreaterThanOrEqual(1);
      expect(auditLog.rows[0].before.currentLevel).toBe(1);
      expect(auditLog.rows[0].after.nextLevel).toBe(2);
    });

    // Run sweep 2: Committee did not acknowledge -> Level 3 (Chairman) should be notified!
    await outboxService.sweepUnacknowledgedAlerts(true);
    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      const parentRow = await client.query('SELECT realert_count FROM activity_feed_item WHERE id = $1;', [alertItemId]);
      expect(parentRow.rows[0].realert_count).toBe(2);

      const l3Rows = await client.query(`
        SELECT recipient_user_id, realert_count FROM activity_feed_item
        WHERE parent_item_id = $1 AND realert_count = 2;
      `, [alertItemId]);
      expect(l3Rows.rows.length).toBeGreaterThanOrEqual(1);
      expect(l3Rows.rows[0].recipient_user_id).toBe(CHAIRMAN_USER_ID);
    });

    // Run sweep 3: Chairman did not acknowledge -> Level 4 (Governing Body) should be notified!
    await outboxService.sweepUnacknowledgedAlerts(true);
    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      const parentRow = await client.query('SELECT realert_count FROM activity_feed_item WHERE id = $1;', [alertItemId]);
      expect(parentRow.rows[0].realert_count).toBe(3);

      const l4Rows = await client.query(`
        SELECT recipient_user_id, realert_count FROM activity_feed_item
        WHERE parent_item_id = $1 AND realert_count = 3;
      `, [alertItemId]);
      expect(l4Rows.rows.length).toBeGreaterThanOrEqual(1);
      expect(l4Rows.rows[0].recipient_user_id).toBe(GOVERNING_BODY_ID);
    });

    // Run sweep 4: realert_count is now 3. Maximum 3 reached -> Should NOT re-alert again!
    await outboxService.sweepUnacknowledgedAlerts(true);
    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      const parentRow = await client.query('SELECT realert_count FROM activity_feed_item WHERE id = $1;', [alertItemId]);
      expect(parentRow.rows[0].realert_count).toBe(3); // strictly capped at 3
    });

    // Test Level 4 stopping at Super Admin
    const l4AlertId = crypto.randomUUID();
    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      await client.query(`
        INSERT INTO activity_feed_item (
          id, society_id, event_id, recipient_user_id, level, mode, title, message, payload, realert_count, created_at
        ) VALUES ($1, $2, $3, $4, 'CRITICAL', 'ALERT', 'Critical L4 Alert', 'Urgent GB alert', '{}', 0, NOW() - INTERVAL '20 minutes');
      `, [l4AlertId, SOCIETY_A_ID, crypto.randomUUID(), GOVERNING_BODY_ID]);
    });

    await outboxService.sweepUnacknowledgedAlerts(true);
    await withTenantContext(SOCIETY_A_ID, null, true, async (txDb, client) => {
      const superAdminChild = await client.query(`
        SELECT recipient_user_id, realert_count FROM activity_feed_item
        WHERE parent_item_id = $1;
      `, [l4AlertId]);
      expect(superAdminChild.rows.length).toBeGreaterThanOrEqual(1);

      // Audit log has nextLevel = 'SUPER_ADMIN'
      const auditLog = await client.query(`
        SELECT "before", "after" FROM audit_log
        WHERE society_id = $1 AND action = 'ALERT_RENOTIFIED' AND entity_id = $2;
      `, [SOCIETY_A_ID, l4AlertId]);
      expect(auditLog.rows.length).toBeGreaterThanOrEqual(1);
      expect(auditLog.rows[0].before.currentLevel).toBe(4);
      expect(auditLog.rows[0].after.nextLevel).toBe('SUPER_ADMIN');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 11: CROSS-SOCIETY TEST FOR A SUPER_ADMIN OF THE OTHER SOCIETY
  // ───────────────────────────────────────────────────────────────────────────
  it('11. Cross-Society Isolation: a user with SUPER_ADMIN role in Society B cannot query Society A records', async () => {
    const SUPER_ADMIN_B_ID = crypto.randomUUID();
    await withTenantContext(null, null, true, async (txDb, client) => {
      await client.query(`DELETE FROM app_user WHERE role = 'SUPER_ADMIN';`);
      const runId = crypto.randomBytes(4).toString('hex');
      await client.query(`
        INSERT INTO app_user (id, society_id, member_id, mobile, username, email, full_name, role, status)
        VALUES ($1, $2, 'MEM-B-SA-' || $3, '+9191' || substring($3, 1, 8), 'sa.beta.' || $3, 'sa.beta.' || $3 || '@test.com', 'Super Admin Beta', 'SUPER_ADMIN', 'ACTIVE')
        ON CONFLICT (id) DO NOTHING;
      `, [SUPER_ADMIN_B_ID, SOCIETY_B_ID, runId]);
    });

    // Query under Society B tenant context (isSuperAdmin = false)
    await withTenantContext(SOCIETY_B_ID, SUPER_ADMIN_B_ID, false, async (txDb, client) => {
      const feedRes = await client.query(`SELECT * FROM activity_feed_item WHERE society_id = $1;`, [SOCIETY_A_ID]);
      expect(feedRes.rows.length).toBe(0);

      const routingRes = await client.query(`SELECT * FROM notification_routing_rule WHERE society_id = $1;`, [SOCIETY_A_ID]);
      expect(routingRes.rows.length).toBe(0);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 12: ANONYMOUS SUBMISSION END-TO-END (GrievancesService -> Outbox -> Router)
  // ───────────────────────────────────────────────────────────────────────────
  it('12. Anonymous grievance submission end-to-end hides submitter identity across grievance, outbox, feed, notifications, socket, and audit', async () => {
    const CANARY_NAME = 'CANARY_E2E_SUBMITTER_NAME';
    const CANARY_FLAT = 'Z-999-CANARY';

    // Ensure a category exists for Society A
    let categoryId = '';
    await withTenantContext(SOCIETY_A_ID, null, true, async (_txDb, client) => {
      const catRes = await client.query(
        `INSERT INTO category (society_id, name_en, name_hi, icon, requires_photo, sort, active)
         VALUES ($1, 'Noise E2E', 'शोर', 'Volume2', false, 99, true)
         RETURNING id;`,
        [SOCIETY_A_ID]
      );
      categoryId = catRes.rows[0].id;
    });

    const outboxService = new ActivityOutboxService(router, auditService, gateway);
    const grievancesService = new GrievancesService(
      auditService,
      notificationsService,
      gateway,
      {} as any,
      { scheduleEscalationJobs: async () => {} } as any,
      outboxService
    );

    const created = await grievancesService.createGrievance(
      SOCIETY_A_ID,
      {
        userId: RESIDENT_USER_ID,
        role: 'RESIDENT',
        fullName: CANARY_NAME,
        flatNumber: CANARY_FLAT,
      },
      {
        title: 'Anonymous E2E Noise Complaint',
        description: 'Loud music after midnight near wing A',
        categoryId,
        priority: 'NORMAL',
        isAnonymous: true,
      } as any
    );

    expect(created).toBeDefined();
    expect(created.id).toBeDefined();
    expect(created.trackingCode).toBeDefined();

    // Wait for any in-flight setImmediate outbox tick or process pending events
    await new Promise((r) => setTimeout(r, 150));
    await outboxService.processPendingEvents();

    await withTenantContext(SOCIETY_A_ID, null, true, async (_txDb, client) => {
      // 0. Verify outbox row exists and was published cleanly without identity leakage
      const outboxRes = await client.query(
        `SELECT status, anonymous, actor_user_id, payload FROM domain_event_outbox
         WHERE society_id = $1 AND entity_id = $2;`,
        [SOCIETY_A_ID, created.id]
      );
      expect(outboxRes.rows.length).toBe(1);
      expect(outboxRes.rows[0].status).toBe('PUBLISHED');
      expect(outboxRes.rows[0].anonymous).toBe(true);
      expect(outboxRes.rows[0].actor_user_id).toBeNull();
      expect(JSON.stringify(outboxRes.rows[0].payload)).not.toContain(CANARY_NAME);
      expect(JSON.stringify(outboxRes.rows[0].payload)).not.toContain(CANARY_FLAT);
      // 1. Grievance row has submitter_user_id = NULL and encrypted anonymous_identity row exists
      const gRes = await client.query(
        `SELECT is_anonymous, submitter_user_id FROM grievance WHERE id = $1;`,
        [created.id]
      );
      expect(gRes.rows[0].is_anonymous).toBe(true);
      expect(gRes.rows[0].submitter_user_id).toBeNull();

      const anonIdRes = await client.query(
        `SELECT grievance_id FROM anonymous_identity WHERE grievance_id = $1;`,
        [created.id]
      );
      expect(anonIdRes.rows.length).toBe(1);

      // 2. Outbox & Feed rows contain zero identity leakage
      const feedRes = await client.query(
        `SELECT recipient_user_id, mode, title, message, payload FROM activity_feed_item
         WHERE society_id = $1 AND payload::text LIKE $2;`,
        [SOCIETY_A_ID, `%${created.publicId}%`]
      );
      expect(feedRes.rows.length).toBeGreaterThanOrEqual(1);
      for (const row of feedRes.rows) {
        const serialized = JSON.stringify(row);
        expect(serialized).not.toContain(CANARY_NAME);
        expect(serialized).not.toContain(CANARY_FLAT);
        expect(serialized).not.toContain(RESIDENT_USER_ID);
      }

      // 3. In-app notifications contain zero identity leakage
      const notifRes = await client.query(
        `SELECT title, message FROM in_app_notification
         WHERE society_id = $1 AND title LIKE $2;`,
        [SOCIETY_A_ID, `%${created.publicId}%`]
      );
      for (const row of notifRes.rows) {
        expect(row.title).not.toContain(CANARY_NAME);
        expect(row.message).not.toContain(CANARY_NAME);
        expect(row.title).not.toContain(CANARY_FLAT);
        expect(row.message).not.toContain(CANARY_FLAT);
      }

      // 4. Audit log for GRIEVANCE_CREATED has actor_id = NULL
      const auditRes = await client.query(
        `SELECT actor_id, after FROM audit_log
         WHERE society_id = $1 AND entity_id = $2 AND action = 'GRIEVANCE_CREATED';`,
        [SOCIETY_A_ID, created.id]
      );
      expect(auditRes.rows.length).toBe(1);
      expect(auditRes.rows[0].actor_id).toBeNull();
    });

    // 5. Socket payloads contain zero identity leakage
    const matchingSockets = emittedSocketEvents.filter((ev) =>
      JSON.stringify(ev.payload).includes(created.publicId)
    );
    for (const ev of matchingSockets) {
      const s = JSON.stringify(ev.payload);
      expect(s).not.toContain(CANARY_NAME);
      expect(s).not.toContain(CANARY_FLAT);
      expect(s).not.toContain(RESIDENT_USER_ID);
    }
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 13: AUDIT HASH CHAIN VERIFICATION AT END OF SUITE
  // ───────────────────────────────────────────────────────────────────────────
  it('13. Audit hash chain integrity verification passes on society audit log', async () => {
    await auditService.append({
      societyId: SOCIETY_A_ID,
      actorRole: 'SYSTEM',
      action: 'SUITE_END_VERIFY',
      entityType: 'test',
      entityId: 'test-end-13',
      after: { complete: true },
    });

    const result = await auditService.verify(SOCIETY_A_ID);
    if (!result.verified) {
      console.error('Audit verification failure:', JSON.stringify(result, null, 2));
    }
    expect(result.verified).toBe(true);
    expect(result.totalBlocks).toBeGreaterThan(0);
    console.log(`[AUDIT CHAIN VERIFIED] Verified ${result.totalBlocks} audit log rows for society ${SOCIETY_A_ID} with intact cryptographic hash chain.`);
  });
});
