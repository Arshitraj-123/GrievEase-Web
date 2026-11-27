-- ==============================================================================
-- 0014: Routing Defaults Fix, Idempotent Seed & Re-Alert Configuration
-- ==============================================================================

-- 1. Extend activity_feed_item to cleanly track re-alerting counts & parent items
ALTER TABLE activity_feed_item
  ADD COLUMN IF NOT EXISTS realert_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS parent_item_id UUID REFERENCES activity_feed_item(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_activity_feed_realert ON activity_feed_item(mode, acknowledged_at, realert_count, created_at)
  WHERE mode = 'ALERT';

-- 2. Remove dead rows where the resident filer is also the actor
DELETE FROM notification_routing_rule
WHERE event_type = 'GRIEVANCE_SUBMITTED'
  AND recipient_role = 'RESIDENT';

-- 3. Seed/Update Routing Defaults (Idempotent: DO NOT overwrite existing rules that societies already edited)
INSERT INTO notification_routing_rule (society_id, event_type, recipient_role, governance_level, mode, enabled)
SELECT s.id, r.event_type, r.recipient_role, r.governance_level, r.mode, true
FROM society s
CROSS JOIN (VALUES
  -- 1. SUBMITTED: Level 1 ACTION; Committee (L2), Chairman (L3), Governing Body (L4) get FYI feed rows
  ('GRIEVANCE_SUBMITTED', NULL::varchar, 1::integer, 'ACTION'::varchar),
  ('GRIEVANCE_SUBMITTED', NULL::varchar, 2::integer, 'FYI'::varchar),
  ('GRIEVANCE_SUBMITTED', NULL::varchar, 3::integer, 'FYI'::varchar),
  ('GRIEVANCE_SUBMITTED', NULL::varchar, 4::integer, 'FYI'::varchar),

  -- 2. RESOLVED: Level 1 FYI; Committee (L2), Chairman (L3), Governing Body (L4) get FYI feed rows
  ('GRIEVANCE_RESOLVED', NULL::varchar, 1::integer, 'FYI'::varchar),
  ('GRIEVANCE_RESOLVED', NULL::varchar, 2::integer, 'FYI'::varchar),
  ('GRIEVANCE_RESOLVED', NULL::varchar, 3::integer, 'FYI'::varchar),
  ('GRIEVANCE_RESOLVED', NULL::varchar, 4::integer, 'FYI'::varchar),

  -- 3. STATUS_CHANGED: Level 1 FYI; Committee (L2), Chairman (L3), Governing Body (L4) get FYI feed rows
  ('GRIEVANCE_STATUS_CHANGED', NULL::varchar, 1::integer, 'FYI'::varchar),
  ('GRIEVANCE_STATUS_CHANGED', NULL::varchar, 2::integer, 'FYI'::varchar),
  ('GRIEVANCE_STATUS_CHANGED', NULL::varchar, 3::integer, 'FYI'::varchar),
  ('GRIEVANCE_STATUS_CHANGED', NULL::varchar, 4::integer, 'FYI'::varchar),

  -- 4. EMERGENCY: ALERT to Secretary (L1), Committee (L2) and Chairman (L3); FYI to Governing Body (L4)
  ('GRIEVANCE_EMERGENCY', NULL::varchar, 1::integer, 'ALERT'::varchar),
  ('GRIEVANCE_EMERGENCY', NULL::varchar, 2::integer, 'ALERT'::varchar),
  ('GRIEVANCE_EMERGENCY', NULL::varchar, 3::integer, 'ALERT'::varchar),
  ('GRIEVANCE_EMERGENCY', NULL::varchar, 4::integer, 'FYI'::varchar),

  -- 5. OVERDUE: ALERT to current level and next level up
  ('GRIEVANCE_OVERDUE', NULL::varchar, 1::integer, 'ALERT'::varchar),
  ('GRIEVANCE_OVERDUE', NULL::varchar, 2::integer, 'ALERT'::varchar),
  ('GRIEVANCE_OVERDUE', NULL::varchar, 3::integer, 'ALERT'::varchar),
  ('GRIEVANCE_OVERDUE', NULL::varchar, 4::integer, 'ALERT'::varchar),

  -- 6. ESCALATED: Holder of to_level gets ACTION, previous level gets ALERT, levels above get FYI
  ('GRIEVANCE_ESCALATED', NULL::varchar, 1::integer, 'ALERT'::varchar),
  ('GRIEVANCE_ESCALATED', NULL::varchar, 2::integer, 'ACTION'::varchar),
  ('GRIEVANCE_ESCALATED', NULL::varchar, 3::integer, 'FYI'::varchar),
  ('GRIEVANCE_ESCALATED', NULL::varchar, 4::integer, 'FYI'::varchar)
) AS r(event_type, recipient_role, governance_level, mode)
ON CONFLICT (society_id, event_type, recipient_role, governance_level) DO NOTHING;

-- 4. Ensure society_setting has default re-alert configs per severity
INSERT INTO society_setting (society_id, key, value)
SELECT s.id, v.key, v.value
FROM society s
CROSS JOIN (VALUES
  ('realert_delay_emergency_minutes', '10'),
  ('realert_delay_default_minutes', '30'),
  ('realert_max_attempts', '3')
) AS v(key, value)
ON CONFLICT (society_id, key) DO NOTHING;
