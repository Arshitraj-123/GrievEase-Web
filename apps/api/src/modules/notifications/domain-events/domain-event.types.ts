/**
 * Domain Event Types for GrievEase Society-Activity Routing Layer
 */

export type DomainEventSeverity = 'INFO' | 'ATTENTION' | 'CRITICAL';

export type NotificationRoutingMode = 'ACTION' | 'ALERT' | 'FYI' | 'SUMMARY' | 'OFF';

export type OutboxEventStatus = 'PENDING' | 'PUBLISHED' | 'FAILED' | 'DEAD_LETTER';

export interface DomainEvent<T = Record<string, any>> {
  id: string; // uuid
  society_id: string; // uuid
  type: string; // e.g. GRIEVANCE_SUBMITTED, GRIEVANCE_STATUS_CHANGED, etc.
  module: string; // e.g. 'GRIEVANCE'
  severity: DomainEventSeverity;
  actor_user_id: string | null;
  actor_role: string | null;
  entity_type: string; // 'grievance'
  entity_id: string; // grievance id
  anonymous: boolean;
  payload: T; // minimal allow-listed fields
  occurred_at: string | Date;
}

export interface NotificationRoutingRule {
  id: string;
  society_id: string;
  event_type: string;
  recipient_role?: string | null;
  governance_level?: number | null;
  mode: NotificationRoutingMode;
  enabled: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface ActivityFeedItem {
  id: string;
  society_id: string;
  event_id: string;
  recipient_user_id: string;
  level: DomainEventSeverity;
  mode: NotificationRoutingMode;
  title: string;
  message: string;
  payload: Record<string, any>;
  read_at?: Date | null;
  acknowledged_at?: Date | null;
  acknowledged_by?: string | null;
  created_at: Date;
}

export interface UserNotificationPref {
  id: string;
  society_id: string;
  user_id: string;
  event_type: string;
  mute: boolean; // Note: Only applies to FYI mode! ALERT and ACTION cannot be muted.
}

export interface ResolvedRecipient {
  userId: string;
  role?: string;
  governanceLevel?: number;
  mode: NotificationRoutingMode;
  language: 'en' | 'hi';
}

/**
 * Canonical Grievance Event Types
 */
export const GrievanceEventTypes = {
  SUBMITTED: 'GRIEVANCE_SUBMITTED',
  EMERGENCY: 'GRIEVANCE_EMERGENCY',
  ACKNOWLEDGED: 'GRIEVANCE_ACKNOWLEDGED',
  STATUS_CHANGED: 'GRIEVANCE_STATUS_CHANGED',
  ESCALATED: 'GRIEVANCE_ESCALATED',
  OVERDUE: 'GRIEVANCE_OVERDUE',
  REOPENED: 'GRIEVANCE_REOPENED',
  FLAGGED: 'GRIEVANCE_FLAGGED',
  RATED_LOW: 'GRIEVANCE_RATED_LOW',
  RESOLVED: 'GRIEVANCE_RESOLVED',
} as const;

/**
 * Canonical Visitors & Walk-Ins Event Types
 */
export const VisitorEventTypes = {
  PASS_CREATED: 'VISITOR_PASS_CREATED',
  WALKIN_REQUESTED: 'VISITOR_WALKIN_REQUESTED',
  BLOCKLIST_ATTEMPT: 'VISITOR_BLOCKLIST_ATTEMPT',
  OVERSTAY: 'VISITOR_OVERSTAY',
  GUARD_OVERRIDE: 'VISITOR_GUARD_OVERRIDE',
} as const;

/**
 * Canonical Deliveries Event Types
 */
export const DeliveryEventTypes = {
  ARRIVED: 'DELIVERY_ARRIVED',
  UNCOLLECTED_OVERDUE: 'DELIVERY_UNCOLLECTED_OVERDUE',
} as const;

/**
 * Canonical Domestic Staff Event Types
 */
export const StaffEventTypes = {
  REGISTERED: 'STAFF_REGISTERED',
  VERIFIED: 'STAFF_VERIFIED',
  BLOCKED: 'STAFF_BLOCKED',
} as const;

/**
 * Canonical Amenity Bookings Event Types
 */
export const AmenityEventTypes = {
  APPROVAL_NEEDED: 'AMENITY_APPROVAL_NEEDED',
  CANCELLED_WITH_FEE: 'AMENITY_CANCELLED_WITH_FEE',
  NO_SHOW: 'AMENITY_NO_SHOW',
} as const;

/**
 * Canonical Billing Event Types
 */
export const BillingEventTypes = {
  CASH_RECORDED: 'BILLING_CASH_RECORDED',
  VOID_TRANSACTION: 'BILLING_VOID_TRANSACTION',
  ADJUSTMENT_REQUESTED: 'BILLING_ADJUSTMENT_REQUESTED',
  DISPUTE_RAISED: 'BILLING_DISPUTE_RAISED',
  DAY_CLOSE_VARIANCE: 'BILLING_DAY_CLOSE_VARIANCE',
} as const;

/**
 * Canonical SOS Event Types
 */
export const SosEventTypes = {
  TIER1_MEDICAL: 'SOS_TIER1_MEDICAL',
  TIER2_FIRE: 'SOS_TIER2_FIRE',
  TIER3_SECURITY: 'SOS_TIER3_SECURITY',
} as const;

/**
 * Canonical Guard Operations Event Types
 */
export const GuardEventTypes = {
  INCIDENT_LOGGED: 'GUARD_INCIDENT_LOGGED',
  SHIFT_MISSED_HANDOVER: 'GUARD_SHIFT_MISSED_HANDOVER',
} as const;

/**
 * Canonical Vendor Task Event Types
 */
export const VendorEventTypes = {
  TASK_ASSIGNED: 'VENDOR_TASK_ASSIGNED',
  TASK_NOT_FIXED: 'VENDOR_TASK_NOT_FIXED',
  TASK_OVERDUE: 'VENDOR_TASK_OVERDUE',
} as const;

/**
 * Canonical Support Message Event Types
 */
export const SupportEventTypes = {
  TICKET_CREATED: 'SUPPORT_TICKET_CREATED',
  MESSAGE_RECEIVED: 'SUPPORT_MESSAGE_RECEIVED',
} as const;

/**
 * Canonical Security & Governance Event Types
 */
export const SecurityEventTypes = {
  SUPER_ADMIN_NEW_DEVICE: 'SECURITY_SUPER_ADMIN_NEW_DEVICE',
  BULK_IMPORT: 'SECURITY_BULK_IMPORT',
  ROLE_CHANGED: 'SECURITY_ROLE_CHANGED',
  IDENTITY_REVEAL: 'SECURITY_IDENTITY_REVEAL',
} as const;

/**
 * Default Routing Matrix Definitions across all Society Modules
 */
export const DEFAULT_ROUTING_MATRIX: Array<{
  eventType: string;
  recipientRole?: string | null;
  governanceLevel?: number | null;
  mode: NotificationRoutingMode;
}> = [
  // ─── 1. GRIEVANCE FLOW ───────────────────────────────────────────────────
  { eventType: GrievanceEventTypes.SUBMITTED, governanceLevel: 1, mode: 'ACTION' },
  { eventType: GrievanceEventTypes.SUBMITTED, governanceLevel: 2, mode: 'FYI' },
  { eventType: GrievanceEventTypes.SUBMITTED, governanceLevel: 3, mode: 'FYI' },
  { eventType: GrievanceEventTypes.SUBMITTED, governanceLevel: 4, mode: 'FYI' },
  { eventType: GrievanceEventTypes.EMERGENCY, governanceLevel: 1, mode: 'ALERT' },
  { eventType: GrievanceEventTypes.EMERGENCY, governanceLevel: 2, mode: 'ALERT' },
  { eventType: GrievanceEventTypes.EMERGENCY, governanceLevel: 3, mode: 'ALERT' },
  { eventType: GrievanceEventTypes.EMERGENCY, governanceLevel: 4, mode: 'FYI' },
  { eventType: GrievanceEventTypes.ACKNOWLEDGED, recipientRole: 'RESIDENT', mode: 'FYI' },
  { eventType: GrievanceEventTypes.ACKNOWLEDGED, governanceLevel: 1, mode: 'FYI' },
  { eventType: GrievanceEventTypes.STATUS_CHANGED, recipientRole: 'RESIDENT', mode: 'FYI' },
  { eventType: GrievanceEventTypes.STATUS_CHANGED, governanceLevel: 1, mode: 'FYI' },
  { eventType: GrievanceEventTypes.STATUS_CHANGED, governanceLevel: 2, mode: 'FYI' },
  { eventType: GrievanceEventTypes.STATUS_CHANGED, governanceLevel: 3, mode: 'FYI' },
  { eventType: GrievanceEventTypes.STATUS_CHANGED, governanceLevel: 4, mode: 'FYI' },
  { eventType: GrievanceEventTypes.ESCALATED, governanceLevel: 1, mode: 'ALERT' },
  { eventType: GrievanceEventTypes.ESCALATED, governanceLevel: 2, mode: 'ACTION' },
  { eventType: GrievanceEventTypes.ESCALATED, governanceLevel: 3, mode: 'FYI' },
  { eventType: GrievanceEventTypes.ESCALATED, governanceLevel: 4, mode: 'FYI' },
  { eventType: GrievanceEventTypes.OVERDUE, governanceLevel: 1, mode: 'ALERT' },
  { eventType: GrievanceEventTypes.OVERDUE, governanceLevel: 2, mode: 'ALERT' },
  { eventType: GrievanceEventTypes.OVERDUE, governanceLevel: 3, mode: 'ALERT' },
  { eventType: GrievanceEventTypes.OVERDUE, governanceLevel: 4, mode: 'ALERT' },
  { eventType: GrievanceEventTypes.REOPENED, governanceLevel: 1, mode: 'ACTION' },
  { eventType: GrievanceEventTypes.REOPENED, governanceLevel: 2, mode: 'ALERT' },
  { eventType: GrievanceEventTypes.REOPENED, recipientRole: 'RESIDENT', mode: 'FYI' },
  { eventType: GrievanceEventTypes.FLAGGED, governanceLevel: 1, mode: 'ALERT' },
  { eventType: GrievanceEventTypes.FLAGGED, governanceLevel: 2, mode: 'ALERT' },
  { eventType: GrievanceEventTypes.RATED_LOW, governanceLevel: 1, mode: 'ALERT' },
  { eventType: GrievanceEventTypes.RATED_LOW, governanceLevel: 2, mode: 'ALERT' },
  { eventType: GrievanceEventTypes.RESOLVED, recipientRole: 'RESIDENT', mode: 'ACTION' },
  { eventType: GrievanceEventTypes.RESOLVED, governanceLevel: 1, mode: 'FYI' },
  { eventType: GrievanceEventTypes.RESOLVED, governanceLevel: 2, mode: 'FYI' },
  { eventType: GrievanceEventTypes.RESOLVED, governanceLevel: 3, mode: 'FYI' },
  { eventType: GrievanceEventTypes.RESOLVED, governanceLevel: 4, mode: 'FYI' },

  // ─── 2. VISITORS & WALK-INS ──────────────────────────────────────────────
  { eventType: VisitorEventTypes.PASS_CREATED, recipientRole: 'RESIDENT', mode: 'FYI' },
  { eventType: VisitorEventTypes.PASS_CREATED, recipientRole: 'GUARD', mode: 'FYI' },
  { eventType: VisitorEventTypes.WALKIN_REQUESTED, recipientRole: 'RESIDENT', mode: 'ACTION' },
  { eventType: VisitorEventTypes.WALKIN_REQUESTED, recipientRole: 'GUARD', mode: 'FYI' },
  { eventType: VisitorEventTypes.BLOCKLIST_ATTEMPT, recipientRole: 'GUARD', mode: 'ALERT' },
  { eventType: VisitorEventTypes.BLOCKLIST_ATTEMPT, recipientRole: 'SECRETARY', mode: 'ALERT' },
  { eventType: VisitorEventTypes.BLOCKLIST_ATTEMPT, recipientRole: 'CHAIRMAN', mode: 'ALERT' },
  { eventType: VisitorEventTypes.OVERSTAY, recipientRole: 'GUARD', mode: 'ALERT' },
  { eventType: VisitorEventTypes.OVERSTAY, recipientRole: 'RESIDENT', mode: 'FYI' },
  { eventType: VisitorEventTypes.OVERSTAY, recipientRole: 'SECRETARY', mode: 'ALERT' },
  { eventType: VisitorEventTypes.GUARD_OVERRIDE, recipientRole: 'SECRETARY', mode: 'ACTION' },
  { eventType: VisitorEventTypes.GUARD_OVERRIDE, recipientRole: 'CHAIRMAN', mode: 'ALERT' },

  // ─── 3. DELIVERIES ───────────────────────────────────────────────────────
  { eventType: DeliveryEventTypes.ARRIVED, recipientRole: 'RESIDENT', mode: 'FYI' },
  { eventType: DeliveryEventTypes.UNCOLLECTED_OVERDUE, recipientRole: 'RESIDENT', mode: 'ACTION' },
  { eventType: DeliveryEventTypes.UNCOLLECTED_OVERDUE, recipientRole: 'GUARD', mode: 'FYI' },

  // ─── 4. DOMESTIC STAFF ───────────────────────────────────────────────────
  { eventType: StaffEventTypes.REGISTERED, recipientRole: 'SECRETARY', mode: 'ACTION' },
  { eventType: StaffEventTypes.VERIFIED, recipientRole: 'RESIDENT', mode: 'FYI' },
  { eventType: StaffEventTypes.VERIFIED, recipientRole: 'GUARD', mode: 'FYI' },
  { eventType: StaffEventTypes.BLOCKED, recipientRole: 'RESIDENT', mode: 'ALERT' },
  { eventType: StaffEventTypes.BLOCKED, recipientRole: 'GUARD', mode: 'ALERT' },
  { eventType: StaffEventTypes.BLOCKED, recipientRole: 'SECRETARY', mode: 'FYI' },

  // ─── 5. AMENITY BOOKINGS ─────────────────────────────────────────────────
  { eventType: AmenityEventTypes.APPROVAL_NEEDED, recipientRole: 'SECRETARY', mode: 'ACTION' },
  { eventType: AmenityEventTypes.APPROVAL_NEEDED, recipientRole: 'RESIDENT', mode: 'FYI' },
  { eventType: AmenityEventTypes.CANCELLED_WITH_FEE, recipientRole: 'RESIDENT', mode: 'FYI' },
  { eventType: AmenityEventTypes.CANCELLED_WITH_FEE, recipientRole: 'COMMITTEE', mode: 'FYI' },
  { eventType: AmenityEventTypes.CANCELLED_WITH_FEE, recipientRole: 'SECRETARY', mode: 'FYI' },
  { eventType: AmenityEventTypes.NO_SHOW, recipientRole: 'RESIDENT', mode: 'FYI' },
  { eventType: AmenityEventTypes.NO_SHOW, recipientRole: 'SECRETARY', mode: 'FYI' },

  // ─── 6. BILLING ──────────────────────────────────────────────────────────
  { eventType: BillingEventTypes.CASH_RECORDED, recipientRole: 'RESIDENT', mode: 'FYI' },
  { eventType: BillingEventTypes.CASH_RECORDED, recipientRole: 'COMMITTEE', mode: 'FYI' },
  { eventType: BillingEventTypes.CASH_RECORDED, recipientRole: 'SECRETARY', mode: 'FYI' },
  { eventType: BillingEventTypes.VOID_TRANSACTION, recipientRole: 'COMMITTEE', mode: 'ALERT' },
  { eventType: BillingEventTypes.VOID_TRANSACTION, recipientRole: 'SECRETARY', mode: 'ALERT' },
  { eventType: BillingEventTypes.VOID_TRANSACTION, recipientRole: 'CHAIRMAN', mode: 'ALERT' },
  { eventType: BillingEventTypes.ADJUSTMENT_REQUESTED, recipientRole: 'COMMITTEE', mode: 'ACTION' },
  { eventType: BillingEventTypes.ADJUSTMENT_REQUESTED, recipientRole: 'SECRETARY', mode: 'ALERT' },
  { eventType: BillingEventTypes.ADJUSTMENT_REQUESTED, recipientRole: 'CHAIRMAN', mode: 'ALERT' },
  { eventType: BillingEventTypes.DISPUTE_RAISED, recipientRole: 'COMMITTEE', mode: 'ACTION' },
  { eventType: BillingEventTypes.DISPUTE_RAISED, recipientRole: 'SECRETARY', mode: 'ALERT' },
  { eventType: BillingEventTypes.DISPUTE_RAISED, recipientRole: 'CHAIRMAN', mode: 'FYI' },
  { eventType: BillingEventTypes.DAY_CLOSE_VARIANCE, recipientRole: 'COMMITTEE', mode: 'ALERT' },
  { eventType: BillingEventTypes.DAY_CLOSE_VARIANCE, recipientRole: 'SECRETARY', mode: 'ALERT' },
  { eventType: BillingEventTypes.DAY_CLOSE_VARIANCE, recipientRole: 'CHAIRMAN', mode: 'ALERT' },

  // ─── 7. SOS (ALL TIERS) ──────────────────────────────────────────────────
  { eventType: SosEventTypes.TIER1_MEDICAL, recipientRole: 'GUARD', mode: 'ALERT' },
  { eventType: SosEventTypes.TIER1_MEDICAL, recipientRole: 'SECRETARY', mode: 'ALERT' },
  { eventType: SosEventTypes.TIER1_MEDICAL, recipientRole: 'RESIDENT', mode: 'ALERT' },
  { eventType: SosEventTypes.TIER1_MEDICAL, recipientRole: 'CHAIRMAN', mode: 'ALERT' },
  { eventType: SosEventTypes.TIER2_FIRE, recipientRole: 'GUARD', mode: 'ALERT' },
  { eventType: SosEventTypes.TIER2_FIRE, recipientRole: 'SECRETARY', mode: 'ALERT' },
  { eventType: SosEventTypes.TIER2_FIRE, recipientRole: 'RESIDENT', mode: 'ALERT' },
  { eventType: SosEventTypes.TIER2_FIRE, recipientRole: 'CHAIRMAN', mode: 'ALERT' },
  { eventType: SosEventTypes.TIER3_SECURITY, recipientRole: 'GUARD', mode: 'ALERT' },
  { eventType: SosEventTypes.TIER3_SECURITY, recipientRole: 'SECRETARY', mode: 'ALERT' },
  { eventType: SosEventTypes.TIER3_SECURITY, recipientRole: 'CHAIRMAN', mode: 'ALERT' },

  // ─── 8. GUARD INCIDENTS & SHIFTS ─────────────────────────────────────────
  { eventType: GuardEventTypes.INCIDENT_LOGGED, recipientRole: 'SECRETARY', mode: 'ALERT' },
  { eventType: GuardEventTypes.INCIDENT_LOGGED, recipientRole: 'CHAIRMAN', mode: 'ALERT' },
  { eventType: GuardEventTypes.INCIDENT_LOGGED, recipientRole: 'GUARD', mode: 'FYI' },
  { eventType: GuardEventTypes.SHIFT_MISSED_HANDOVER, recipientRole: 'SECRETARY', mode: 'ALERT' },
  { eventType: GuardEventTypes.SHIFT_MISSED_HANDOVER, recipientRole: 'CHAIRMAN', mode: 'ALERT' },

  // ─── 9. VENDOR TASKS ─────────────────────────────────────────────────────
  { eventType: VendorEventTypes.TASK_ASSIGNED, recipientRole: 'VENDOR', mode: 'ACTION' },
  { eventType: VendorEventTypes.TASK_ASSIGNED, recipientRole: 'RESIDENT', mode: 'FYI' },
  { eventType: VendorEventTypes.TASK_NOT_FIXED, recipientRole: 'SECRETARY', mode: 'ACTION' },
  { eventType: VendorEventTypes.TASK_NOT_FIXED, recipientRole: 'VENDOR', mode: 'ALERT' },
  { eventType: VendorEventTypes.TASK_NOT_FIXED, recipientRole: 'RESIDENT', mode: 'FYI' },
  { eventType: VendorEventTypes.TASK_OVERDUE, recipientRole: 'SECRETARY', mode: 'ALERT' },
  { eventType: VendorEventTypes.TASK_OVERDUE, recipientRole: 'VENDOR', mode: 'ALERT' },

  // ─── 10. SUPPORT MESSAGES ────────────────────────────────────────────────
  { eventType: SupportEventTypes.TICKET_CREATED, recipientRole: 'SECRETARY', mode: 'ACTION' },
  { eventType: SupportEventTypes.TICKET_CREATED, recipientRole: 'RESIDENT', mode: 'FYI' },
  { eventType: SupportEventTypes.MESSAGE_RECEIVED, recipientRole: 'SECRETARY', mode: 'ACTION' },
  { eventType: SupportEventTypes.MESSAGE_RECEIVED, recipientRole: 'RESIDENT', mode: 'ACTION' },

  // ─── 11. SECURITY EVENTS ─────────────────────────────────────────────────
  { eventType: SecurityEventTypes.SUPER_ADMIN_NEW_DEVICE, recipientRole: 'CHAIRMAN', mode: 'ALERT' },
  { eventType: SecurityEventTypes.SUPER_ADMIN_NEW_DEVICE, recipientRole: 'SECRETARY', mode: 'ALERT' },
  { eventType: SecurityEventTypes.BULK_IMPORT, recipientRole: 'CHAIRMAN', mode: 'ALERT' },
  { eventType: SecurityEventTypes.BULK_IMPORT, recipientRole: 'SECRETARY', mode: 'FYI' },
  { eventType: SecurityEventTypes.ROLE_CHANGED, recipientRole: 'CHAIRMAN', mode: 'ALERT' },
  { eventType: SecurityEventTypes.ROLE_CHANGED, recipientRole: 'SECRETARY', mode: 'ALERT' },
  { eventType: SecurityEventTypes.IDENTITY_REVEAL, recipientRole: 'CHAIRMAN', mode: 'ALERT' },
  { eventType: SecurityEventTypes.IDENTITY_REVEAL, recipientRole: 'SECRETARY', mode: 'ALERT' },
];
