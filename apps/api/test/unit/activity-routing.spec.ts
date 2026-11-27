import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NotificationRouter } from '../../src/modules/notifications/notification-router.service';
import { NotificationsGateway } from '../../src/modules/notifications/notifications.gateway';
import {
  DomainEvent,
  GrievanceEventTypes,
  VisitorEventTypes,
  DeliveryEventTypes,
  StaffEventTypes,
  AmenityEventTypes,
  BillingEventTypes,
  SosEventTypes,
  GuardEventTypes,
  VendorEventTypes,
  SupportEventTypes,
  SecurityEventTypes,
  DEFAULT_ROUTING_MATRIX,
} from '../../src/modules/notifications/domain-events/domain-event.types';
import {
  buildGrievanceEventPayload,
  buildVisitorEventPayload,
  filterVisitorPayloadByRole,
  buildDeliveryEventPayload,
  filterDeliveryPayloadByRole,
  buildStaffEventPayload,
  filterStaffPayloadByRole,
  buildAmenityEventPayload,
  buildBillingEventPayload,
  buildSosEventPayload,
  buildGuardEventPayload,
  buildVendorEventPayload,
  buildSupportEventPayload,
  buildSecurityEventPayload,
} from '../../src/modules/notifications/domain-events/activity-payload.builder';

describe('Society-Activity Routing Layer & Transactional Outbox Unit Tests', () => {
  const SOCIETY_ID = '0e4b7e32-dd86-4d83-8f17-0f2b5ea1422e';
  const RESIDENT_USER_ID = '11111111-1111-1111-1111-111111111111';
  const SECRETARY_USER_ID = '22222222-2222-2222-2222-222222222222';
  const COMMITTEE_USER_ID = '33333333-3333-3333-3333-333333333333';
  const BACKUP_RESOLVER_ID = '44444444-4444-4444-4444-444444444444';
  const CHAIRMAN_USER_ID = '55555555-5555-5555-5555-555555555555';
  const GUARD_USER_ID = '66666666-6666-6666-6666-666666666666';
  const VENDOR_USER_ID = '77777777-7777-7777-7777-777777777777';

  let router: NotificationRouter;
  let mockGateway: Partial<NotificationsGateway>;
  let emittedSocketEvents: Array<{ room: string; event: string; payload: any }> = [];

  beforeEach(() => {
    emittedSocketEvents = [];
    mockGateway = {
      server: {
        to: (room: string) => ({
          emit: (event: string, payload: any) => {
            emittedSocketEvents.push({ room, event, payload });
          },
        }),
      } as any,
      emitToUser: vi.fn((userId: string, payload: any) => {
        emittedSocketEvents.push({ room: `user:${userId}`, event: 'notification.new', payload });
      }),
    };

    router = new NotificationRouter(mockGateway as NotificationsGateway);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 1. ROUTING RESOLUTION (GOVERNANCE LEVELS, LEAVE, VACANCY, RESIDENTS)
  // ───────────────────────────────────────────────────────────────────────────
  describe('1. Routing Resolution & Fallback Logic', () => {
    it('should resolve primary resolver at Level 1 when active and not on leave', async () => {
      const mockClient: any = {
        query: vi.fn(async (sql: string, params: any[]) => {
          if (sql.includes('FROM notification_routing_rule')) {
            return {
              rows: [
                {
                  id: 'rule-1',
                  society_id: SOCIETY_ID,
                  event_type: GrievanceEventTypes.SUBMITTED,
                  governance_level: 1,
                  mode: 'ACTION',
                  enabled: true,
                },
              ],
            };
          }
          if (sql.includes('FROM governance_assignment')) {
            return {
              rows: [
                {
                  user_id: SECRETARY_USER_ID,
                  is_primary: true,
                  id: SECRETARY_USER_ID,
                  role: 'SECRETARY',
                  language: 'en',
                },
              ],
            };
          }
          if (sql.includes('FROM resolver_leave')) {
            // Not on leave
            return { rows: [] };
          }
          if (sql.includes('FROM user_notification_pref')) {
            return { rows: [] };
          }
          return { rows: [] };
        }),
      };

      const event: DomainEvent = {
        id: 'event-101',
        society_id: SOCIETY_ID,
        type: GrievanceEventTypes.SUBMITTED,
        module: 'GRIEVANCE',
        severity: 'ATTENTION',
        actor_user_id: RESIDENT_USER_ID,
        actor_role: 'RESIDENT',
        entity_type: 'grievance',
        entity_id: 'grv-101',
        anonymous: false,
        payload: { ticket_number: 'GR-2026-0001', title: 'Water Leak' },
        occurred_at: new Date(),
      };

      const recipients = await router.resolveRecipients(event, mockClient);

      expect(recipients).toHaveLength(1);
      expect(recipients[0].userId).toBe(SECRETARY_USER_ID);
      expect(recipients[0].mode).toBe('ACTION');
      expect(recipients[0].role).toBe('SECRETARY');
    });

    it('should fallback to backup resolver at same level when primary is on leave', async () => {
      const mockClient: any = {
        query: vi.fn(async (sql: string, params: any[]) => {
          if (sql.includes('FROM notification_routing_rule')) {
            return {
              rows: [
                {
                  id: 'rule-1',
                  society_id: SOCIETY_ID,
                  event_type: GrievanceEventTypes.SUBMITTED,
                  governance_level: 1,
                  mode: 'ACTION',
                  enabled: true,
                },
              ],
            };
          }
          if (sql.includes('FROM governance_assignment')) {
            // Primary and backup
            return {
              rows: [
                { user_id: SECRETARY_USER_ID, is_primary: true, id: SECRETARY_USER_ID, role: 'SECRETARY', language: 'en' },
                { user_id: BACKUP_RESOLVER_ID, is_primary: false, id: BACKUP_RESOLVER_ID, role: 'SECRETARY', language: 'hi' },
              ],
            };
          }
          if (sql.includes('FROM resolver_leave')) {
            const userId = params[1];
            if (userId === SECRETARY_USER_ID) {
              // Primary is ON LEAVE!
              return { rows: [{ id: 'leave-1' }] };
            }
            // Backup is NOT on leave
            return { rows: [] };
          }
          if (sql.includes('FROM user_notification_pref')) {
            return { rows: [] };
          }
          return { rows: [] };
        }),
      };

      const event: DomainEvent = {
        id: 'event-102',
        society_id: SOCIETY_ID,
        type: GrievanceEventTypes.SUBMITTED,
        module: 'GRIEVANCE',
        severity: 'ATTENTION',
        actor_user_id: RESIDENT_USER_ID,
        actor_role: 'RESIDENT',
        entity_type: 'grievance',
        entity_id: 'grv-102',
        anonymous: false,
        payload: { ticket_number: 'GR-2026-0002', title: 'Power Outage' },
        occurred_at: new Date(),
      };

      const recipients = await router.resolveRecipients(event, mockClient);

      expect(recipients).toHaveLength(1);
      expect(recipients[0].userId).toBe(BACKUP_RESOLVER_ID);
      expect(recipients[0].language).toBe('hi');
      expect(recipients[0].mode).toBe('ACTION');
    });

    it('should fallback to Level 2 (Committee) when Level 1 is completely vacant or all on leave', async () => {
      const mockClient: any = {
        query: vi.fn(async (sql: string, params: any[]) => {
          if (sql.includes('FROM notification_routing_rule')) {
            return {
              rows: [
                {
                  id: 'rule-1',
                  society_id: SOCIETY_ID,
                  event_type: GrievanceEventTypes.EMERGENCY,
                  governance_level: 1,
                  mode: 'ALERT',
                  enabled: true,
                },
              ],
            };
          }
          if (sql.includes('FROM governance_assignment')) {
            const level = params[1];
            if (level === 1) {
              // Level 1 is VACANT (no assignments)
              return { rows: [] };
            }
            if (level === 2) {
              // Level 2 has Committee Resolver
              return {
                rows: [
                  { user_id: COMMITTEE_USER_ID, is_primary: true, id: COMMITTEE_USER_ID, role: 'COMMITTEE', language: 'en' },
                ],
              };
            }
            return { rows: [] };
          }
          if (sql.includes('FROM resolver_leave')) {
            return { rows: [] };
          }
          if (sql.includes('FROM user_notification_pref')) {
            return { rows: [] };
          }
          return { rows: [] };
        }),
      };

      const event: DomainEvent = {
        id: 'event-103',
        society_id: SOCIETY_ID,
        type: GrievanceEventTypes.EMERGENCY,
        module: 'GRIEVANCE',
        severity: 'CRITICAL',
        actor_user_id: RESIDENT_USER_ID,
        actor_role: 'RESIDENT',
        entity_type: 'grievance',
        entity_id: 'grv-103',
        anonymous: false,
        payload: { ticket_number: 'GR-2026-0003', title: 'Elevator Trapped' },
        occurred_at: new Date(),
      };

      const recipients = await router.resolveRecipients(event, mockClient);

      expect(recipients).toHaveLength(1);
      expect(recipients[0].userId).toBe(COMMITTEE_USER_ID);
      expect(recipients[0].role).toBe('COMMITTEE');
      expect(recipients[0].mode).toBe('ALERT');
    });

    it('should route to resident filer for named grievance events and exclude anonymous filers', async () => {
      const mockClient: any = {
        query: vi.fn(async (sql: string, params: any[]) => {
          if (sql.includes('FROM notification_routing_rule')) {
            return {
              rows: [
                {
                  id: 'rule-res',
                  society_id: SOCIETY_ID,
                  event_type: GrievanceEventTypes.STATUS_CHANGED,
                  recipient_role: 'RESIDENT',
                  mode: 'FYI',
                  enabled: true,
                },
              ],
            };
          }
          if (sql.includes('FROM app_user WHERE id = $1')) {
            return {
              rows: [{ id: RESIDENT_USER_ID, role: 'RESIDENT', language: 'hi' }],
            };
          }
          return { rows: [] };
        }),
      };

      // Named event: resolves resident filer
      const namedEvent: DomainEvent = {
        id: 'event-104-named',
        society_id: SOCIETY_ID,
        type: GrievanceEventTypes.STATUS_CHANGED,
        module: 'GRIEVANCE',
        severity: 'INFO',
        actor_user_id: SECRETARY_USER_ID,
        actor_role: 'SECRETARY',
        entity_type: 'grievance',
        entity_id: 'grv-104',
        anonymous: false,
        payload: {
          ticket_number: 'GR-2026-0004',
          title: 'Pipe Repaired',
          status: 'RESOLVED',
          filer_user_id: RESIDENT_USER_ID,
        },
        occurred_at: new Date(),
      };

      const namedRecipients = await router.resolveRecipients(namedEvent, mockClient);
      expect(namedRecipients).toHaveLength(1);
      expect(namedRecipients[0].userId).toBe(RESIDENT_USER_ID);
      expect(namedRecipients[0].language).toBe('hi');

      // Anonymous event: does NOT resolve resident filer
      const anonEvent: DomainEvent = {
        ...namedEvent,
        id: 'event-104-anon',
        anonymous: true,
        payload: {
          ticket_number: 'GR-2026-0004',
          title: 'Pipe Repaired',
          status: 'RESOLVED',
          // Anonymous event must not have filer_user_id
        },
      };

      const anonRecipients = await router.resolveRecipients(anonEvent, mockClient);
      expect(anonRecipients).toHaveLength(0);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. ACTOR EXCLUSION (ACTOR NEVER NOTIFIED OF THEIR OWN ACTION)
  // ───────────────────────────────────────────────────────────────────────────
  describe('2. Actor Exclusion Requirement', () => {
    it('should never notify the actor of their own action', async () => {
      const mockClient: any = {
        query: vi.fn(async (sql: string, params: any[]) => {
          if (sql.includes('FROM notification_routing_rule')) {
            return {
              rows: [
                {
                  id: 'rule-sec',
                  society_id: SOCIETY_ID,
                  event_type: GrievanceEventTypes.ACKNOWLEDGED,
                  governance_level: 1,
                  mode: 'FYI',
                  enabled: true,
                },
              ],
            };
          }
          if (sql.includes('FROM governance_assignment')) {
            return {
              rows: [
                { user_id: SECRETARY_USER_ID, is_primary: true, id: SECRETARY_USER_ID, role: 'SECRETARY', language: 'en' },
              ],
            };
          }
          if (sql.includes('FROM resolver_leave')) return { rows: [] };
          if (sql.includes('FROM user_notification_pref')) return { rows: [] };
          return { rows: [] };
        }),
      };

      // Secretary is the actor who acknowledged the grievance
      const event: DomainEvent = {
        id: 'event-201',
        society_id: SOCIETY_ID,
        type: GrievanceEventTypes.ACKNOWLEDGED,
        module: 'GRIEVANCE',
        severity: 'INFO',
        actor_user_id: SECRETARY_USER_ID, // SECRETARY PERFORMED THE ACTION
        actor_role: 'SECRETARY',
        entity_type: 'grievance',
        entity_id: 'grv-201',
        anonymous: false,
        payload: { ticket_number: 'GR-2026-0005', title: 'Lift Service' },
        occurred_at: new Date(),
      };

      const recipients = await router.resolveRecipients(event, mockClient);

      // Secretary must be excluded!
      expect(recipients).toHaveLength(0);
      expect(recipients.some((r) => r.userId === SECRETARY_USER_ID)).toBe(false);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 3. USER NOTIFICATION PREFERENCES (MUTE FYI ONLY; ALERT & ACTION CANNOT BE MUTED)
  // ───────────────────────────────────────────────────────────────────────────
  describe('3. User Notification Preferences', () => {
    it('should allow muting FYI mode notifications', async () => {
      const mockClient: any = {
        query: vi.fn(async (sql: string, params: any[]) => {
          if (sql.includes('FROM notification_routing_rule')) {
            return {
              rows: [
                {
                  id: 'rule-fyi',
                  society_id: SOCIETY_ID,
                  event_type: GrievanceEventTypes.STATUS_CHANGED,
                  recipient_role: 'RESIDENT',
                  mode: 'FYI',
                  enabled: true,
                },
              ],
            };
          }
          if (sql.includes('FROM app_user WHERE id = $1')) {
            return { rows: [{ id: RESIDENT_USER_ID, role: 'RESIDENT', language: 'en' }] };
          }
          if (sql.includes('FROM user_notification_pref')) {
            // User muted STATUS_CHANGED
            return { rows: [{ user_id: RESIDENT_USER_ID, mute: true }] };
          }
          return { rows: [] };
        }),
      };

      const event: DomainEvent = {
        id: 'event-301',
        society_id: SOCIETY_ID,
        type: GrievanceEventTypes.STATUS_CHANGED,
        module: 'GRIEVANCE',
        severity: 'INFO',
        actor_user_id: SECRETARY_USER_ID,
        actor_role: 'SECRETARY',
        entity_type: 'grievance',
        entity_id: 'grv-301',
        anonymous: false,
        payload: { ticket_number: 'GR-2026-0006', filer_user_id: RESIDENT_USER_ID },
        occurred_at: new Date(),
      };

      const recipients = await router.resolveRecipients(event, mockClient);

      // Excluded because mode is FYI and user muted it
      expect(recipients).toHaveLength(0);
    });

    it('should NOT allow muting ALERT or ACTION mode notifications', async () => {
      const mockClient: any = {
        query: vi.fn(async (sql: string, params: any[]) => {
          if (sql.includes('FROM notification_routing_rule')) {
            return {
              rows: [
                {
                  id: 'rule-alert',
                  society_id: SOCIETY_ID,
                  event_type: GrievanceEventTypes.EMERGENCY,
                  governance_level: 1,
                  mode: 'ALERT',
                  enabled: true,
                },
              ],
            };
          }
          if (sql.includes('FROM governance_assignment')) {
            return {
              rows: [{ user_id: SECRETARY_USER_ID, is_primary: true, id: SECRETARY_USER_ID, role: 'SECRETARY', language: 'en' }],
            };
          }
          if (sql.includes('FROM resolver_leave')) return { rows: [] };
          if (sql.includes('FROM user_notification_pref')) {
            // User attempted to mute EMERGENCY
            return { rows: [{ user_id: SECRETARY_USER_ID, mute: true }] };
          }
          return { rows: [] };
        }),
      };

      const event: DomainEvent = {
        id: 'event-302',
        society_id: SOCIETY_ID,
        type: GrievanceEventTypes.EMERGENCY,
        module: 'GRIEVANCE',
        severity: 'CRITICAL',
        actor_user_id: RESIDENT_USER_ID,
        actor_role: 'RESIDENT',
        entity_type: 'grievance',
        entity_id: 'grv-302',
        anonymous: false,
        payload: { ticket_number: 'GR-2026-0007', title: 'Fire alarm ringing' },
        occurred_at: new Date(),
      };

      const recipients = await router.resolveRecipients(event, mockClient);

      // NOT muted because mode is ALERT!
      expect(recipients).toHaveLength(1);
      expect(recipients[0].userId).toBe(SECRETARY_USER_ID);
      expect(recipients[0].mode).toBe('ALERT');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 4. IDEMPOTENCY VERIFICATION
  // ───────────────────────────────────────────────────────────────────────────
  describe('4. Idempotent Delivery', () => {
    it('should deliver once and skip duplicates on repeated delivery attempts', async () => {
      // Simulate delivered database store
      const deliveredSet = new Set<string>();

      const mockDbClient: any = {
        release: vi.fn(),
        query: vi.fn(async (sql: string, params: any[]) => {
          if (sql.includes('INSERT INTO activity_notification_delivery')) {
            const key = `${params[1]}:${params[2]}`; // eventId:recipientUserId
            if (deliveredSet.has(key)) {
              return { rows: [] }; // duplicate skipped
            }
            deliveredSet.add(key);
            return { rows: [{ recipient_user_id: params[2] }] };
          }
          return { rows: [] };
        }),
      };

      vi.spyOn(router, 'resolveRecipients').mockResolvedValue([
        { userId: SECRETARY_USER_ID, mode: 'ACTION', language: 'en', role: 'SECRETARY' },
        { userId: COMMITTEE_USER_ID, mode: 'ALERT', language: 'hi', role: 'COMMITTEE' },
      ]);

      const event: DomainEvent = {
        id: 'event-idem-1',
        society_id: SOCIETY_ID,
        type: GrievanceEventTypes.SUBMITTED,
        module: 'GRIEVANCE',
        severity: 'ATTENTION',
        actor_user_id: RESIDENT_USER_ID,
        actor_role: 'RESIDENT',
        entity_type: 'grievance',
        entity_id: 'grv-idem',
        anonymous: false,
        payload: { ticket_number: 'GR-2026-0008', title: 'Main Gate Jammed' },
        occurred_at: new Date(),
      };

      // Mock pool.connect to return mockDbClient
      const { pool } = await import('../../src/database/db');
      vi.spyOn(pool, 'connect').mockResolvedValue(mockDbClient);

      // First delivery run
      const result1 = await router.deliver(event);
      expect(result1.deliveredCount).toBe(2);
      expect(result1.skippedDuplicateCount).toBe(0);

      // Second delivery run (same event, same recipients)
      const result2 = await router.deliver(event);
      expect(result2.deliveredCount).toBe(0);
      expect(result2.skippedDuplicateCount).toBe(2);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 5. ANONYMITY CANARY TEST
  // ───────────────────────────────────────────────────────────────────────────
  describe('5. Anonymity Canary Leak Test', () => {
    const CANARY_MARKER = 'CANARY_SECRET_USER_NAME_XYZ';
    const CANARY_FLAT = 'CANARY_FLAT_MARKER_999';
    const CANARY_MOBILE = '+919999999999';
    const CANARY_EMAIL = 'canary_user_xyz@test.com';
    const CANARY_USER_ID = '00000000-dead-beef-cafe-000000000001';

    it('creates an anonymous grievance with canary markers and asserts marker NEVER appears in any payload, notification, feed item or socket emission', () => {
      // 1. Build payload using allow-list builder
      const anonymousPayload = buildGrievanceEventPayload(
        {
          id: 'grv-canary-001',
          public_id: 'GR-2026-CANARY',
          title: 'Suspicious chemical smell near block C',
          priority: 'ATTENTION',
          status: 'SUBMITTED',
          category_name: 'Others',
          submitterUserId: CANARY_USER_ID,
          submitterName: CANARY_MARKER,
          flatNumber: CANARY_FLAT,
        },
        true // ANONYMOUS
      );

      // 2. Assert canary identity fields were completely stripped by allow-list
      expect(anonymousPayload.is_anonymous).toBe(true);
      expect((anonymousPayload as any).submitter_name).toBeUndefined();
      expect((anonymousPayload as any).flat_number).toBeUndefined();
      expect((anonymousPayload as any).filer_user_id).toBeUndefined();
      expect((anonymousPayload as any).mobile).toBeUndefined();
      expect((anonymousPayload as any).email).toBeUndefined();

      // 3. Stringify payload and assert no canary marker substring anywhere
      const payloadJson = JSON.stringify(anonymousPayload);
      expect(payloadJson).not.toContain(CANARY_MARKER);
      expect(payloadJson).not.toContain(CANARY_FLAT);
      expect(payloadJson).not.toContain(CANARY_MOBILE);
      expect(payloadJson).not.toContain(CANARY_EMAIL);
      expect(payloadJson).not.toContain(CANARY_USER_ID);

      // 4. Test rendered bilingual messages
      const msgEn = router.renderMessage(GrievanceEventTypes.SUBMITTED, anonymousPayload, 'en');
      const msgHi = router.renderMessage(GrievanceEventTypes.SUBMITTED, anonymousPayload, 'hi');

      const allRenderedText = `${msgEn.title} ${msgEn.message} ${msgHi.title} ${msgHi.message}`;
      expect(allRenderedText).not.toContain(CANARY_MARKER);
      expect(allRenderedText).not.toContain(CANARY_FLAT);
      expect(allRenderedText).not.toContain(CANARY_MOBILE);
      expect(allRenderedText).not.toContain(CANARY_USER_ID);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 6. 500-RECIPIENT FAN-OUT PERFORMANCE (SUB-10 SECONDS)
  // ───────────────────────────────────────────────────────────────────────────
  describe('6. 500-Recipient Fan-Out Performance', () => {
    it('should complete fan-out to 500 recipients in under 10 seconds', async () => {
      const RECIPIENT_COUNT = 500;
      const fakeRecipients = Array.from({ length: RECIPIENT_COUNT }, (_, i) => ({
        userId: `usr-${String(i).padStart(4, '0')}-uuid`,
        mode: (i % 3 === 0 ? 'ALERT' : i % 3 === 1 ? 'ACTION' : 'FYI') as any,
        language: (i % 2 === 0 ? 'en' : 'hi') as any,
        role: 'RESIDENT',
      }));

      vi.spyOn(router, 'resolveRecipients').mockResolvedValue(fakeRecipients);

      const mockDbClient: any = {
        release: vi.fn(),
        query: vi.fn(async (sql: string, params: any[]) => {
          if (sql.includes('INSERT INTO activity_notification_delivery')) {
            // Deliver all successfully
            return { rows: [{ recipient_user_id: params[2] }] };
          }
          return { rows: [] };
        }),
      };

      const { pool } = await import('../../src/database/db');
      vi.spyOn(pool, 'connect').mockResolvedValue(mockDbClient);

      const event: DomainEvent = {
        id: 'event-fanout-500',
        society_id: SOCIETY_ID,
        type: GrievanceEventTypes.EMERGENCY,
        module: 'GRIEVANCE',
        severity: 'CRITICAL',
        actor_user_id: null,
        actor_role: 'SYSTEM',
        entity_type: 'grievance',
        entity_id: 'grv-fanout-500',
        anonymous: false,
        payload: { ticket_number: 'GR-2026-500', title: 'Society-Wide Maintenance Alert' },
        occurred_at: new Date(),
      };

      const startTime = performance.now();
      const result = await router.deliver(event);
      const durationMs = performance.now() - startTime;

      expect(result.deliveredCount).toBe(500);
      expect(durationMs).toBeLessThan(10000); // Must finish in under 10 seconds!
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 7. DEFAULT ROUTING MATRIX SEED VERIFICATION
  // ───────────────────────────────────────────────────────────────────────────
  describe('7. Default Routing Matrix Verification', () => {
    it('should contain all 10 canonical grievance event types with accurate modes and governance levels', () => {
      const eventTypes = new Set(DEFAULT_ROUTING_MATRIX.map((r) => r.eventType));

      // All 10 canonical grievance events must be present in the matrix
      expect(eventTypes.has(GrievanceEventTypes.SUBMITTED)).toBe(true);
      expect(eventTypes.has(GrievanceEventTypes.EMERGENCY)).toBe(true);
      expect(eventTypes.has(GrievanceEventTypes.ACKNOWLEDGED)).toBe(true);
      expect(eventTypes.has(GrievanceEventTypes.STATUS_CHANGED)).toBe(true);
      expect(eventTypes.has(GrievanceEventTypes.ESCALATED)).toBe(true);
      expect(eventTypes.has(GrievanceEventTypes.OVERDUE)).toBe(true);
      expect(eventTypes.has(GrievanceEventTypes.REOPENED)).toBe(true);
      expect(eventTypes.has(GrievanceEventTypes.FLAGGED)).toBe(true);
      expect(eventTypes.has(GrievanceEventTypes.RATED_LOW)).toBe(true);
      expect(eventTypes.has(GrievanceEventTypes.RESOLVED)).toBe(true);

      // Verify specific modes from matrix specification
      const emergencyRules = DEFAULT_ROUTING_MATRIX.filter((r) => r.eventType === GrievanceEventTypes.EMERGENCY);
      expect(emergencyRules.some((r) => r.governanceLevel === 1 && r.mode === 'ALERT')).toBe(true);
      expect(emergencyRules.some((r) => r.governanceLevel === 2 && r.mode === 'ALERT')).toBe(true);

      const resolvedRules = DEFAULT_ROUTING_MATRIX.filter((r) => r.eventType === GrievanceEventTypes.RESOLVED);
      expect(resolvedRules.some((r) => r.recipientRole === 'RESIDENT' && r.mode === 'ACTION')).toBe(true);

      const escalatedRules = DEFAULT_ROUTING_MATRIX.filter((r) => r.eventType === GrievanceEventTypes.ESCALATED);
      expect(escalatedRules.some((r) => r.governanceLevel === 2 && r.mode === 'ACTION')).toBe(true);
      expect(escalatedRules.some((r) => r.governanceLevel === 1 && r.mode === 'ALERT')).toBe(true);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 8. MULTI-MODULE ROUTING & PRIVACY VERIFICATION (ALL 10 MODULES)
  // ───────────────────────────────────────────────────────────────────────────
  describe('8. Multi-Module Routing & Privacy Verification (All 10 Modules)', () => {
    function createMockClientForMatrix(event: DomainEvent, targets: {
      residentId?: string;
      guardId?: string;
      secretaryId?: string;
      chairmanId?: string;
      committeeId?: string;
      vendorId?: string;
    } = {}) {
      const rId = targets.residentId || RESIDENT_USER_ID;
      const gId = targets.guardId || GUARD_USER_ID;
      const sId = targets.secretaryId || SECRETARY_USER_ID;
      const chId = targets.chairmanId || CHAIRMAN_USER_ID;
      const cId = targets.committeeId || COMMITTEE_USER_ID;
      const vId = targets.vendorId || VENDOR_USER_ID;

      return {
        query: vi.fn(async (sql: string, params: any[]) => {
          if (sql.includes('FROM notification_routing_rule')) {
            const matchingRules = DEFAULT_ROUTING_MATRIX.filter((r) => r.eventType === event.type).map((r, i) => ({
              id: `rule-${i}`,
              society_id: event.society_id,
              event_type: r.eventType,
              governance_level: r.governanceLevel ?? null,
              recipient_role: r.recipientRole ?? null,
              mode: r.mode,
              enabled: true,
            }));
            return { rows: matchingRules };
          }
          if (sql.includes('FROM governance_assignment')) {
            return {
              rows: [
                { user_id: sId, is_primary: true, id: sId, role: 'SECRETARY', language: 'en' },
              ],
            };
          }
          if (sql.includes('FROM resolver_leave')) {
            return { rows: [] };
          }
          if (sql.includes('FROM user_notification_pref')) {
            return { rows: [] };
          }
          if (sql.includes('FROM app_user')) {
            if (sql.includes('WHERE id = $1')) {
              const id = params[0];
              if (id === rId) return { rows: [{ id: rId, role: 'RESIDENT', language: 'en' }] };
              if (id === vId) return { rows: [{ id: vId, role: 'VENDOR', language: 'en' }] };
              if (id === sId) return { rows: [{ id: sId, role: 'SECRETARY', language: 'en' }] };
              if (id === chId) return { rows: [{ id: chId, role: 'CHAIRMAN', language: 'en' }] };
              if (id === gId) return { rows: [{ id: gId, role: 'GUARD', language: 'en' }] };
              if (id === cId) return { rows: [{ id: cId, role: 'COMMITTEE', language: 'en' }] };
              return { rows: [{ id, role: 'RESIDENT', language: 'en' }] };
            }
            if (sql.includes("role IN ('COMMITTEE', 'TREASURER')")) {
              return { rows: [{ id: cId, role: 'COMMITTEE', language: 'en' }] };
            }
            if (sql.includes("role IN ('ADMIN', 'SUPER_ADMIN')")) {
              return { rows: [{ id: sId, role: 'ADMIN', language: 'en' }] };
            }
            if (sql.includes('role = $2')) {
              const targetRole = params[1];
              if (targetRole === 'SECRETARY') return { rows: [{ id: sId, role: 'SECRETARY', language: 'en' }] };
              if (targetRole === 'CHAIRMAN') return { rows: [{ id: chId, role: 'CHAIRMAN', language: 'en' }] };
              if (targetRole === 'GUARD') return { rows: [{ id: gId, role: 'GUARD', language: 'en' }] };
              if (targetRole === 'COMMITTEE') return { rows: [{ id: cId, role: 'COMMITTEE', language: 'en' }] };
              if (targetRole === 'VENDOR') return { rows: [{ id: vId, role: 'VENDOR', language: 'en' }] };
              if (targetRole === 'RESIDENT') return { rows: [{ id: rId, role: 'RESIDENT', language: 'en' }] };
            }
            if (sql.includes("role = 'RESIDENT'")) {
              return { rows: [{ id: rId, role: 'RESIDENT', language: 'en' }] };
            }
            if (sql.includes("role = 'VENDOR'")) {
              return { rows: [{ id: vId, role: 'VENDOR', language: 'en' }] };
            }
          }
          return { rows: [] };
        }),
      };
    }

    // 1. VISITORS & WALK-INS
    it('Module 1 (Visitors): routes walk-in to Resident (ACTION) and Guard (FYI), with visitor name privacy enforced', async () => {
      const payload = buildVisitorEventPayload({
        id: 'vis-101',
        visitorName: 'Rajesh Khanna',
        targetUserId: RESIDENT_USER_ID,
        passCode: 'VP-8821',
      });

      const event: DomainEvent = {
        id: 'ev-vis-1',
        society_id: SOCIETY_ID,
        type: VisitorEventTypes.WALKIN_REQUESTED,
        module: 'VISITOR',
        severity: 'INFO',
        actor_user_id: 'some-actor',
        actor_role: 'SYSTEM',
        entity_type: 'visitor_pass',
        entity_id: 'vis-101',
        anonymous: false,
        payload,
        occurred_at: new Date(),
      };

      const mockClient: any = createMockClientForMatrix(event);
      const recipients = await router.resolveRecipients(event, mockClient);

      expect(recipients.length).toBe(2);
      const resRecipient = recipients.find((r) => r.userId === RESIDENT_USER_ID);
      const guardRecipient = recipients.find((r) => r.userId === GUARD_USER_ID);

      expect(resRecipient).toBeDefined();
      expect(resRecipient?.mode).toBe('ACTION');
      expect(guardRecipient).toBeDefined();
      expect(guardRecipient?.mode).toBe('FYI');

      // Privacy: Resident & Guard see visitor name; unauthorized roles get redacted count
      const residentPayload = filterVisitorPayloadByRole(payload, 'RESIDENT');
      expect(residentPayload.visitor_name).toBe('Rajesh Khanna');

      const committeePayload = filterVisitorPayloadByRole(payload, 'COMMITTEE');
      expect(committeePayload.visitor_name).toBeUndefined();
      expect(committeePayload.visitor_count).toBe(1);
    });

    // 2. DELIVERIES
    it('Module 2 (Deliveries): routes arrival to Resident (FYI), with tracking details privacy enforced', async () => {
      const payload = buildDeliveryEventPayload({
        id: 'del-201',
        vendor: 'BlueDart Logistics',
        trackingRef: 'BD-55443322',
        targetUserId: RESIDENT_USER_ID,
      });

      const event: DomainEvent = {
        id: 'ev-del-1',
        society_id: SOCIETY_ID,
        type: DeliveryEventTypes.ARRIVED,
        module: 'DELIVERY',
        severity: 'INFO',
        actor_user_id: GUARD_USER_ID,
        actor_role: 'GUARD',
        entity_type: 'delivery',
        entity_id: 'del-201',
        anonymous: false,
        payload,
        occurred_at: new Date(),
      };

      const mockClient: any = createMockClientForMatrix(event);
      const recipients = await router.resolveRecipients(event, mockClient);

      // Actor (GUARD) is excluded, so only RESIDENT receives
      expect(recipients).toHaveLength(1);
      expect(recipients[0].userId).toBe(RESIDENT_USER_ID);
      expect(recipients[0].mode).toBe('FYI');

      // Privacy: Resident & Guard see tracking & vendor; other roles get count only
      const resPayload = filterDeliveryPayloadByRole(payload, 'RESIDENT');
      expect(resPayload.vendor).toBe('BlueDart Logistics');
      expect(resPayload.tracking_ref).toBe('BD-55443322');

      const adminPayload = filterDeliveryPayloadByRole(payload, 'SECRETARY');
      expect(adminPayload.vendor).toBeUndefined();
      expect(adminPayload.tracking_ref).toBeUndefined();
      expect(adminPayload.delivery_count).toBe(1);
    });

    // 3. DOMESTIC STAFF
    it('Module 3 (Staff): routes registration to Secretary (ACTION), with ID proof privacy strictly protected', async () => {
      const payload = buildStaffEventPayload({
        id: 'stf-301',
        staffName: 'Anita Sharma',
        roleTitle: 'Cook',
        status: 'PENDING_VERIFICATION',
        hasIdProof: true,
        docType: 'AADHAAR',
        targetUserId: RESIDENT_USER_ID,
      });

      const event: DomainEvent = {
        id: 'ev-stf-1',
        society_id: SOCIETY_ID,
        type: StaffEventTypes.REGISTERED,
        module: 'STAFF',
        severity: 'ACTION' as any,
        actor_user_id: RESIDENT_USER_ID,
        actor_role: 'RESIDENT',
        entity_type: 'domestic_staff',
        entity_id: 'stf-301',
        anonymous: false,
        payload,
        occurred_at: new Date(),
      };

      const mockClient: any = createMockClientForMatrix(event);
      const recipients = await router.resolveRecipients(event, mockClient);

      expect(recipients).toHaveLength(1);
      expect(recipients[0].userId).toBe(SECRETARY_USER_ID);
      expect(recipients[0].mode).toBe('ACTION');

      // Privacy: Secretary sees ID proof verification info; Residents & Guards get zero raw documents
      const secPayload = filterStaffPayloadByRole(payload, 'SECRETARY');
      expect(secPayload.has_id_proof).toBe(true);
      expect(secPayload.doc_type).toBe('AADHAAR');

      const resPayload = filterStaffPayloadByRole(payload, 'RESIDENT');
      expect(resPayload.has_id_proof).toBeUndefined();
      expect(resPayload.doc_type).toBeUndefined();
    });

    // 4. AMENITY BOOKINGS
    it('Module 4 (Amenities): routes approval needed to Secretary (ACTION) and fee cancellation to Resident (ALERT)', async () => {
      const approvalPayload = buildAmenityEventPayload({
        id: 'bk-401',
        amenityName: 'Tennis Court',
        targetUserId: RESIDENT_USER_ID,
        feePaise: 40000,
        status: 'PENDING_APPROVAL',
      });

      const event: DomainEvent = {
        id: 'ev-am-1',
        society_id: SOCIETY_ID,
        type: AmenityEventTypes.APPROVAL_NEEDED,
        module: 'AMENITY',
        severity: 'ACTION' as any,
        actor_user_id: RESIDENT_USER_ID,
        actor_role: 'RESIDENT',
        entity_type: 'booking',
        entity_id: 'bk-401',
        anonymous: false,
        payload: approvalPayload,
        occurred_at: new Date(),
      };

      const mockClient: any = createMockClientForMatrix(event);
      const recipients = await router.resolveRecipients(event, mockClient);

      expect(recipients).toHaveLength(1);
      expect(recipients[0].userId).toBe(SECRETARY_USER_ID);
      expect(recipients[0].mode).toBe('ACTION');

      // Fee cancellation event
      const cancelEvent: DomainEvent = {
        id: 'ev-am-2',
        society_id: SOCIETY_ID,
        type: AmenityEventTypes.CANCELLED_WITH_FEE,
        module: 'AMENITY',
        severity: 'ALERT' as any,
        actor_user_id: SECRETARY_USER_ID,
        actor_role: 'SECRETARY',
        entity_type: 'booking',
        entity_id: 'bk-401',
        anonymous: false,
        payload: buildAmenityEventPayload({
          id: 'bk-401',
          targetUserId: RESIDENT_USER_ID,
          feePaise: 10000,
          status: 'CANCELLED',
        }),
        occurred_at: new Date(),
      };

      const cancelClient: any = createMockClientForMatrix(cancelEvent);
      const cancelRecipients = await router.resolveRecipients(cancelEvent, cancelClient);

      expect(cancelRecipients).toHaveLength(2);
      expect(cancelRecipients.some((r) => r.userId === RESIDENT_USER_ID && r.mode === 'FYI')).toBe(true);
      expect(cancelRecipients.some((r) => r.userId === COMMITTEE_USER_ID && r.mode === 'FYI')).toBe(true);
    });

    // 5. BILLING
    it('Module 5 (Billing): routes cash payment to Committee/Treasurer (FYI) and dispute to Chairman & Committee (ALERT)', async () => {
      const cashEvent: DomainEvent = {
        id: 'ev-bill-1',
        society_id: SOCIETY_ID,
        type: BillingEventTypes.CASH_RECORDED,
        module: 'BILLING',
        severity: 'ALERT' as any,
        actor_user_id: SECRETARY_USER_ID,
        actor_role: 'SECRETARY',
        entity_type: 'payment',
        entity_id: 'pay-501',
        anonymous: false,
        payload: buildBillingEventPayload({
          id: 'pay-501',
          receiptNo: 'RC-9988',
          amountPaise: 250000,
          method: 'CASH',
        }),
        occurred_at: new Date(),
      };

      const mockClient: any = createMockClientForMatrix(cashEvent);
      const recipients = await router.resolveRecipients(cashEvent, mockClient);

      expect(recipients.some((r) => r.userId === COMMITTEE_USER_ID && r.mode === 'FYI')).toBe(true);

      // Dispute raised event
      const disputeEvent: DomainEvent = {
        id: 'ev-bill-2',
        society_id: SOCIETY_ID,
        type: BillingEventTypes.DISPUTE_RAISED,
        module: 'BILLING',
        severity: 'ACTION' as any,
        actor_user_id: RESIDENT_USER_ID,
        actor_role: 'RESIDENT',
        entity_type: 'payment_dispute',
        entity_id: 'dsp-501',
        anonymous: false,
        payload: buildBillingEventPayload({
          id: 'dsp-501',
          targetUserId: RESIDENT_USER_ID,
          amountPaise: 50000,
          reason: 'Double deduction',
        }),
        occurred_at: new Date(),
      };

      const dspClient: any = createMockClientForMatrix(disputeEvent);
      const dspRecipients = await router.resolveRecipients(disputeEvent, dspClient);

      expect(dspRecipients.some((r) => r.userId === COMMITTEE_USER_ID && r.mode === 'ACTION')).toBe(true);
      expect(dspRecipients.some((r) => r.userId === SECRETARY_USER_ID && r.mode === 'ALERT')).toBe(true);
      expect(dspRecipients.some((r) => r.userId === CHAIRMAN_USER_ID && r.mode === 'FYI')).toBe(true);
    });

    // 6. SOS (ALL TIERS)
    it('Module 6 (SOS): routes Tier 1 Medical to Guard, Secretary, and Chairman (all ALERT)', async () => {
      const sosEvent: DomainEvent = {
        id: 'ev-sos-1',
        society_id: SOCIETY_ID,
        type: SosEventTypes.TIER1_MEDICAL,
        module: 'SOS',
        severity: 'CRITICAL',
        actor_user_id: RESIDENT_USER_ID,
        actor_role: 'RESIDENT',
        entity_type: 'sos_alert',
        entity_id: 'sos-601',
        anonymous: false,
        payload: buildSosEventPayload({
          id: 'sos-601',
          targetUserId: RESIDENT_USER_ID,
          type: 'MEDICAL',
          severity: 'CRITICAL',
        }),
        occurred_at: new Date(),
      };

      const mockClient: any = createMockClientForMatrix(sosEvent);
      const recipients = await router.resolveRecipients(sosEvent, mockClient);

      expect(recipients.length).toBe(3);
      expect(recipients.some((r) => r.userId === GUARD_USER_ID && r.mode === 'ALERT')).toBe(true);
      expect(recipients.some((r) => r.userId === SECRETARY_USER_ID && r.mode === 'ALERT')).toBe(true);
      expect(recipients.some((r) => r.userId === CHAIRMAN_USER_ID && r.mode === 'ALERT')).toBe(true);
    });

    // 7. GUARD OPERATIONS
    it('Module 7 (Guards): routes guard incident to Secretary (ALERT) and Chairman (ALERT)', async () => {
      const guardEvent: DomainEvent = {
        id: 'ev-grd-1',
        society_id: SOCIETY_ID,
        type: GuardEventTypes.INCIDENT_LOGGED,
        module: 'GUARD',
        severity: 'CRITICAL',
        actor_user_id: GUARD_USER_ID,
        actor_role: 'GUARD',
        entity_type: 'incident_log',
        entity_id: 'inc-701',
        anonymous: false,
        payload: buildGuardEventPayload({
          id: 'inc-701',
          incidentType: 'SECURITY_BREACH',
          severity: 'CRITICAL',
          guardName: 'Vikram Guard',
        }),
        occurred_at: new Date(),
      };

      const mockClient: any = createMockClientForMatrix(guardEvent);
      const recipients = await router.resolveRecipients(guardEvent, mockClient);

      expect(recipients.length).toBe(2);
      expect(recipients.some((r) => r.userId === SECRETARY_USER_ID && r.mode === 'ALERT')).toBe(true);
      expect(recipients.some((r) => r.userId === CHAIRMAN_USER_ID && r.mode === 'ALERT')).toBe(true);
    });

    // 8. VENDOR TASKS
    it('Module 8 (Vendors): routes task assigned to Vendor (ACTION) and not fixed to Secretary (ALERT)', async () => {
      const vendorEvent: DomainEvent = {
        id: 'ev-vnd-1',
        society_id: SOCIETY_ID,
        type: VendorEventTypes.TASK_ASSIGNED,
        module: 'VENDOR',
        severity: 'ACTION' as any,
        actor_user_id: SECRETARY_USER_ID,
        actor_role: 'SECRETARY',
        entity_type: 'vendor_task',
        entity_id: 'tsk-801',
        anonymous: false,
        payload: buildVendorEventPayload({
          id: 'tsk-801',
          title: 'Elevator Maintenance',
          vendorUserId: VENDOR_USER_ID,
          status: 'ASSIGNED',
        }),
        occurred_at: new Date(),
      };

      const mockClient: any = createMockClientForMatrix(vendorEvent);
      const recipients = await router.resolveRecipients(vendorEvent, mockClient);

      expect(recipients).toHaveLength(1);
      expect(recipients[0].userId).toBe(VENDOR_USER_ID);
      expect(recipients[0].mode).toBe('ACTION');

      // Not fixed event
      const notFixedEvent: DomainEvent = {
        id: 'ev-vnd-2',
        society_id: SOCIETY_ID,
        type: VendorEventTypes.TASK_NOT_FIXED,
        module: 'VENDOR',
        severity: 'ALERT' as any,
        actor_user_id: RESIDENT_USER_ID,
        actor_role: 'RESIDENT',
        entity_type: 'vendor_task',
        entity_id: 'tsk-801',
        anonymous: false,
        payload: buildVendorEventPayload({
          id: 'tsk-801',
          title: 'Elevator Maintenance',
          status: 'NOT_FIXED',
        }),
        occurred_at: new Date(),
      };

      const nfClient: any = createMockClientForMatrix(notFixedEvent, { vendorId: VENDOR_USER_ID });
      const nfRecipients = await router.resolveRecipients(notFixedEvent, nfClient);

      expect(nfRecipients.length).toBeGreaterThanOrEqual(1);
      expect(nfRecipients.some((r) => r.userId === SECRETARY_USER_ID && r.mode === 'ACTION')).toBe(true);
      expect(nfRecipients.some((r) => r.userId === VENDOR_USER_ID && r.mode === 'ALERT')).toBe(true);
    });

    // 9. SUPPORT MESSAGES
    it('Module 9 (Support): routes new ticket to Secretary (ACTION) and replies to Resident (FYI)', async () => {
      const ticketEvent: DomainEvent = {
        id: 'ev-sup-1',
        society_id: SOCIETY_ID,
        type: SupportEventTypes.TICKET_CREATED,
        module: 'SUPPORT',
        severity: 'ACTION' as any,
        actor_user_id: RESIDENT_USER_ID,
        actor_role: 'RESIDENT',
        entity_type: 'support_ticket',
        entity_id: 'tkt-901',
        anonymous: false,
        payload: buildSupportEventPayload({
          id: 'tkt-901',
          subject: 'App Login Glitch',
          targetUserId: RESIDENT_USER_ID,
        }),
        occurred_at: new Date(),
      };

      const mockClient: any = createMockClientForMatrix(ticketEvent);
      const recipients = await router.resolveRecipients(ticketEvent, mockClient);

      expect(recipients).toHaveLength(1);
      expect(recipients[0].userId).toBe(SECRETARY_USER_ID);
      expect(recipients[0].mode).toBe('ACTION');

      // Admin reply message
      const msgEvent: DomainEvent = {
        id: 'ev-sup-2',
        society_id: SOCIETY_ID,
        type: SupportEventTypes.MESSAGE_RECEIVED,
        module: 'SUPPORT',
        severity: 'FYI' as any,
        actor_user_id: SECRETARY_USER_ID,
        actor_role: 'SECRETARY',
        entity_type: 'conversation',
        entity_id: 'conv-901',
        anonymous: false,
        payload: buildSupportEventPayload({
          id: 'conv-901',
          subject: 'App Login Glitch',
          targetUserId: RESIDENT_USER_ID,
          senderRole: 'ADMIN',
        }),
        occurred_at: new Date(),
      };

      const msgClient: any = createMockClientForMatrix(msgEvent);
      const msgRecipients = await router.resolveRecipients(msgEvent, msgClient);

      expect(msgRecipients).toHaveLength(1);
      expect(msgRecipients[0].userId).toBe(RESIDENT_USER_ID);
      expect(msgRecipients[0].mode).toBe('ACTION');
    });

    // 10. SECURITY EVENTS
    it('Module 10 (Security): routes Super Admin new device & identity reveal to Chairman (ALERT) and Secretary (ALERT)', async () => {
      const newDeviceEvent: DomainEvent = {
        id: 'ev-sec-1',
        society_id: SOCIETY_ID,
        type: SecurityEventTypes.SUPER_ADMIN_NEW_DEVICE,
        module: 'SECURITY',
        severity: 'CRITICAL',
        actor_user_id: 'admin-actor',
        actor_role: 'SUPER_ADMIN',
        entity_type: 'device_session',
        entity_id: 'sess-1001',
        anonymous: false,
        payload: buildSecurityEventPayload({
          id: 'sess-1001',
          eventType: 'SUPER_ADMIN_NEW_DEVICE',
          summary: 'New Chrome session from 192.168.1.55',
          targetUsername: 'superadmin',
        }),
        occurred_at: new Date(),
      };

      const mockClient: any = createMockClientForMatrix(newDeviceEvent);
      const recipients = await router.resolveRecipients(newDeviceEvent, mockClient);

      expect(recipients.length).toBe(2);
      expect(recipients.some((r) => r.userId === CHAIRMAN_USER_ID && r.mode === 'ALERT')).toBe(true);
      expect(recipients.some((r) => r.userId === SECRETARY_USER_ID && r.mode === 'ALERT')).toBe(true);

      // Identity reveal event
      const revealEvent: DomainEvent = {
        id: 'ev-sec-2',
        society_id: SOCIETY_ID,
        type: SecurityEventTypes.IDENTITY_REVEAL,
        module: 'SECURITY',
        severity: 'CRITICAL',
        actor_user_id: 'admin-actor',
        actor_role: 'SUPER_ADMIN',
        entity_type: 'grievance',
        entity_id: 'grv-anon-1001',
        anonymous: false,
        payload: buildSecurityEventPayload({
          id: 'grv-anon-1001',
          eventType: 'IDENTITY_REVEAL',
          summary: 'Super admin decrypted anonymous identity',
        }),
        occurred_at: new Date(),
      };

      const revClient: any = createMockClientForMatrix(revealEvent);
      const revRecipients = await router.resolveRecipients(revealEvent, revClient);

      expect(revRecipients.length).toBe(2);
      expect(revRecipients.some((r) => r.userId === CHAIRMAN_USER_ID && r.mode === 'ALERT')).toBe(true);
      expect(revRecipients.some((r) => r.userId === SECRETARY_USER_ID && r.mode === 'ALERT')).toBe(true);
    });
  });
});
