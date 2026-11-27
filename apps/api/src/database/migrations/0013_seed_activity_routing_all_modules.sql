-- ==============================================================================
-- 0013: Seed Society-Activity Routing Rules for All Modules
-- ==============================================================================

INSERT INTO notification_routing_rule (society_id, event_type, recipient_role, governance_level, mode, enabled)
SELECT s.id, r.event_type, r.recipient_role, r.governance_level, r.mode, true
FROM society s
CROSS JOIN (VALUES
  -- 2. Visitors & Walk-Ins
  ('VISITOR_PASS_CREATED', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  ('VISITOR_PASS_CREATED', 'GUARD'::varchar, NULL::integer, 'FYI'::varchar),
  ('VISITOR_WALKIN_REQUESTED', 'RESIDENT'::varchar, NULL::integer, 'ACTION'::varchar),
  ('VISITOR_WALKIN_REQUESTED', 'GUARD'::varchar, NULL::integer, 'FYI'::varchar),
  ('VISITOR_BLOCKLIST_ATTEMPT', 'GUARD'::varchar, NULL::integer, 'ALERT'::varchar),
  ('VISITOR_BLOCKLIST_ATTEMPT', 'SECRETARY'::varchar, NULL::integer, 'ALERT'::varchar),
  ('VISITOR_BLOCKLIST_ATTEMPT', 'CHAIRMAN'::varchar, NULL::integer, 'ALERT'::varchar),
  ('VISITOR_OVERSTAY', 'GUARD'::varchar, NULL::integer, 'ALERT'::varchar),
  ('VISITOR_OVERSTAY', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  ('VISITOR_OVERSTAY', 'SECRETARY'::varchar, NULL::integer, 'ALERT'::varchar),
  ('VISITOR_GUARD_OVERRIDE', 'SECRETARY'::varchar, NULL::integer, 'ACTION'::varchar),
  ('VISITOR_GUARD_OVERRIDE', 'CHAIRMAN'::varchar, NULL::integer, 'ALERT'::varchar),

  -- 3. Deliveries
  ('DELIVERY_ARRIVED', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  ('DELIVERY_UNCOLLECTED_OVERDUE', 'RESIDENT'::varchar, NULL::integer, 'ACTION'::varchar),
  ('DELIVERY_UNCOLLECTED_OVERDUE', 'GUARD'::varchar, NULL::integer, 'FYI'::varchar),

  -- 4. Domestic Staff
  ('STAFF_REGISTERED', 'SECRETARY'::varchar, NULL::integer, 'ACTION'::varchar),
  ('STAFF_VERIFIED', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  ('STAFF_VERIFIED', 'GUARD'::varchar, NULL::integer, 'FYI'::varchar),
  ('STAFF_BLOCKED', 'RESIDENT'::varchar, NULL::integer, 'ALERT'::varchar),
  ('STAFF_BLOCKED', 'GUARD'::varchar, NULL::integer, 'ALERT'::varchar),
  ('STAFF_BLOCKED', 'SECRETARY'::varchar, NULL::integer, 'FYI'::varchar),

  -- 5. Amenity Bookings
  ('AMENITY_APPROVAL_NEEDED', 'SECRETARY'::varchar, NULL::integer, 'ACTION'::varchar),
  ('AMENITY_APPROVAL_NEEDED', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  ('AMENITY_CANCELLED_WITH_FEE', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  ('AMENITY_CANCELLED_WITH_FEE', 'COMMITTEE'::varchar, NULL::integer, 'FYI'::varchar),
  ('AMENITY_CANCELLED_WITH_FEE', 'SECRETARY'::varchar, NULL::integer, 'FYI'::varchar),
  ('AMENITY_NO_SHOW', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  ('AMENITY_NO_SHOW', 'SECRETARY'::varchar, NULL::integer, 'FYI'::varchar),

  -- 6. Billing
  ('BILLING_CASH_RECORDED', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  ('BILLING_CASH_RECORDED', 'COMMITTEE'::varchar, NULL::integer, 'FYI'::varchar),
  ('BILLING_CASH_RECORDED', 'SECRETARY'::varchar, NULL::integer, 'FYI'::varchar),
  ('BILLING_VOID_TRANSACTION', 'COMMITTEE'::varchar, NULL::integer, 'ALERT'::varchar),
  ('BILLING_VOID_TRANSACTION', 'SECRETARY'::varchar, NULL::integer, 'ALERT'::varchar),
  ('BILLING_VOID_TRANSACTION', 'CHAIRMAN'::varchar, NULL::integer, 'ALERT'::varchar),
  ('BILLING_ADJUSTMENT_REQUESTED', 'COMMITTEE'::varchar, NULL::integer, 'ACTION'::varchar),
  ('BILLING_ADJUSTMENT_REQUESTED', 'SECRETARY'::varchar, NULL::integer, 'ALERT'::varchar),
  ('BILLING_ADJUSTMENT_REQUESTED', 'CHAIRMAN'::varchar, NULL::integer, 'ALERT'::varchar),
  ('BILLING_DISPUTE_RAISED', 'COMMITTEE'::varchar, NULL::integer, 'ACTION'::varchar),
  ('BILLING_DISPUTE_RAISED', 'SECRETARY'::varchar, NULL::integer, 'ALERT'::varchar),
  ('BILLING_DISPUTE_RAISED', 'CHAIRMAN'::varchar, NULL::integer, 'FYI'::varchar),
  ('BILLING_DAY_CLOSE_VARIANCE', 'COMMITTEE'::varchar, NULL::integer, 'ALERT'::varchar),
  ('BILLING_DAY_CLOSE_VARIANCE', 'SECRETARY'::varchar, NULL::integer, 'ALERT'::varchar),
  ('BILLING_DAY_CLOSE_VARIANCE', 'CHAIRMAN'::varchar, NULL::integer, 'ALERT'::varchar),

  -- 7. SOS (All Tiers)
  ('SOS_TIER1_MEDICAL', 'GUARD'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SOS_TIER1_MEDICAL', 'SECRETARY'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SOS_TIER1_MEDICAL', 'RESIDENT'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SOS_TIER1_MEDICAL', 'CHAIRMAN'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SOS_TIER2_FIRE', 'GUARD'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SOS_TIER2_FIRE', 'SECRETARY'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SOS_TIER2_FIRE', 'RESIDENT'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SOS_TIER2_FIRE', 'CHAIRMAN'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SOS_TIER3_SECURITY', 'GUARD'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SOS_TIER3_SECURITY', 'SECRETARY'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SOS_TIER3_SECURITY', 'CHAIRMAN'::varchar, NULL::integer, 'ALERT'::varchar),

  -- 8. Guard Operations
  ('GUARD_INCIDENT_LOGGED', 'SECRETARY'::varchar, NULL::integer, 'ALERT'::varchar),
  ('GUARD_INCIDENT_LOGGED', 'CHAIRMAN'::varchar, NULL::integer, 'ALERT'::varchar),
  ('GUARD_INCIDENT_LOGGED', 'GUARD'::varchar, NULL::integer, 'FYI'::varchar),
  ('GUARD_SHIFT_MISSED_HANDOVER', 'SECRETARY'::varchar, NULL::integer, 'ALERT'::varchar),
  ('GUARD_SHIFT_MISSED_HANDOVER', 'CHAIRMAN'::varchar, NULL::integer, 'ALERT'::varchar),

  -- 9. Vendor Tasks
  ('VENDOR_TASK_ASSIGNED', 'VENDOR'::varchar, NULL::integer, 'ACTION'::varchar),
  ('VENDOR_TASK_ASSIGNED', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  ('VENDOR_TASK_NOT_FIXED', 'SECRETARY'::varchar, NULL::integer, 'ACTION'::varchar),
  ('VENDOR_TASK_NOT_FIXED', 'VENDOR'::varchar, NULL::integer, 'ALERT'::varchar),
  ('VENDOR_TASK_NOT_FIXED', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  ('VENDOR_TASK_OVERDUE', 'SECRETARY'::varchar, NULL::integer, 'ALERT'::varchar),
  ('VENDOR_TASK_OVERDUE', 'VENDOR'::varchar, NULL::integer, 'ALERT'::varchar),

  -- 10. Support Messages
  ('SUPPORT_TICKET_CREATED', 'SECRETARY'::varchar, NULL::integer, 'ACTION'::varchar),
  ('SUPPORT_TICKET_CREATED', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  ('SUPPORT_MESSAGE_RECEIVED', 'SECRETARY'::varchar, NULL::integer, 'ACTION'::varchar),
  ('SUPPORT_MESSAGE_RECEIVED', 'RESIDENT'::varchar, NULL::integer, 'ACTION'::varchar),

  -- 11. Security Events
  ('SECURITY_SUPER_ADMIN_NEW_DEVICE', 'CHAIRMAN'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SECURITY_SUPER_ADMIN_NEW_DEVICE', 'SECRETARY'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SECURITY_BULK_IMPORT', 'CHAIRMAN'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SECURITY_BULK_IMPORT', 'SECRETARY'::varchar, NULL::integer, 'FYI'::varchar),
  ('SECURITY_ROLE_CHANGED', 'CHAIRMAN'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SECURITY_ROLE_CHANGED', 'SECRETARY'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SECURITY_IDENTITY_REVEAL', 'CHAIRMAN'::varchar, NULL::integer, 'ALERT'::varchar),
  ('SECURITY_IDENTITY_REVEAL', 'SECRETARY'::varchar, NULL::integer, 'ALERT'::varchar)
) AS r(event_type, recipient_role, governance_level, mode)
ON CONFLICT (society_id, event_type, recipient_role, governance_level) DO NOTHING;
