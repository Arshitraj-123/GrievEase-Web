-- ==============================================================================
-- 0012: Society-Activity Routing Layer, Transactional Outbox, Feed & Routing Rules
-- ==============================================================================

-- 1. Domain Event Outbox (Transactional Outbox)
CREATE TABLE IF NOT EXISTS domain_event_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id UUID NOT NULL REFERENCES society(id) ON DELETE CASCADE,
  type VARCHAR(100) NOT NULL,
  module VARCHAR(50) NOT NULL DEFAULT 'GRIEVANCE',
  severity VARCHAR(20) NOT NULL DEFAULT 'INFO', -- 'INFO', 'ATTENTION', 'CRITICAL'
  actor_user_id UUID REFERENCES app_user(id) ON DELETE SET NULL,
  actor_role VARCHAR(50),
  entity_type VARCHAR(50) NOT NULL,
  entity_id VARCHAR(100) NOT NULL,
  anonymous BOOLEAN NOT NULL DEFAULT FALSE,
  payload JSONB NOT NULL DEFAULT '{}',
  occurred_at TIMESTAMP NOT NULL DEFAULT NOW(),
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'PUBLISHED', 'FAILED', 'DEAD_LETTER'
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  processed_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_domain_event_outbox_status ON domain_event_outbox(status, created_at);
CREATE INDEX IF NOT EXISTS idx_domain_event_outbox_society ON domain_event_outbox(society_id, occurred_at);

-- 2. Notification Routing Rule
CREATE TABLE IF NOT EXISTS notification_routing_rule (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id UUID NOT NULL REFERENCES society(id) ON DELETE CASCADE,
  event_type VARCHAR(100) NOT NULL,
  recipient_role VARCHAR(50),
  governance_level INTEGER,
  mode VARCHAR(20) NOT NULL DEFAULT 'FYI', -- 'ACTION', 'ALERT', 'FYI', 'SUMMARY', 'OFF'
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_routing_rule UNIQUE (society_id, event_type, recipient_role, governance_level)
);

CREATE INDEX IF NOT EXISTS idx_notification_routing_lookup ON notification_routing_rule(society_id, event_type, enabled);

-- 3. Activity Feed Item
CREATE TABLE IF NOT EXISTS activity_feed_item (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id UUID NOT NULL REFERENCES society(id) ON DELETE CASCADE,
  event_id UUID NOT NULL,
  recipient_user_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  level VARCHAR(20) NOT NULL DEFAULT 'INFO',
  mode VARCHAR(20) NOT NULL DEFAULT 'FYI',
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}',
  read_at TIMESTAMP,
  acknowledged_at TIMESTAMP,
  acknowledged_by UUID REFERENCES app_user(id) ON DELETE SET NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_feed_recipient ON activity_feed_item(society_id, recipient_user_id, read_at, created_at);
CREATE INDEX IF NOT EXISTS idx_activity_feed_unacked_alert ON activity_feed_item(mode, acknowledged_at, created_at) WHERE mode = 'ALERT';

-- 4. User Notification Preference (Mute FYI only; ALERT and ACTION cannot be muted)
CREATE TABLE IF NOT EXISTS user_notification_pref (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id UUID NOT NULL REFERENCES society(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  event_type VARCHAR(100) NOT NULL,
  mute BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_user_notification_pref UNIQUE (society_id, user_id, event_type)
);

CREATE INDEX IF NOT EXISTS idx_user_notification_pref ON user_notification_pref(society_id, user_id, event_type);

-- 5. Delivery Tracking for Exact Idempotency
CREATE TABLE IF NOT EXISTS activity_notification_delivery (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id UUID NOT NULL REFERENCES society(id) ON DELETE CASCADE,
  event_id UUID NOT NULL,
  recipient_user_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  delivered_at TIMESTAMP NOT NULL DEFAULT NOW(),
  status VARCHAR(20) NOT NULL DEFAULT 'DELIVERED',
  CONSTRAINT uq_event_recipient_delivery UNIQUE (event_id, recipient_user_id)
);

CREATE INDEX IF NOT EXISTS idx_delivery_event_recipient ON activity_notification_delivery(event_id, recipient_user_id);

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================
ALTER TABLE domain_event_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_routing_rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_feed_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_notification_pref ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_notification_delivery ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS domain_event_outbox_tenant_policy ON domain_event_outbox;
CREATE POLICY domain_event_outbox_tenant_policy ON domain_event_outbox
  FOR ALL USING (check_tenant_access(society_id));

DROP POLICY IF EXISTS notification_routing_rule_tenant_policy ON notification_routing_rule;
CREATE POLICY notification_routing_rule_tenant_policy ON notification_routing_rule
  FOR ALL USING (check_tenant_access(society_id));

DROP POLICY IF EXISTS activity_feed_item_tenant_policy ON activity_feed_item;
CREATE POLICY activity_feed_item_tenant_policy ON activity_feed_item
  FOR ALL USING (check_tenant_access(society_id));

DROP POLICY IF EXISTS user_notification_pref_tenant_policy ON user_notification_pref;
CREATE POLICY user_notification_pref_tenant_policy ON user_notification_pref
  FOR ALL USING (check_tenant_access(society_id));

DROP POLICY IF EXISTS activity_delivery_tenant_policy ON activity_notification_delivery;
CREATE POLICY activity_delivery_tenant_policy ON activity_notification_delivery
  FOR ALL USING (check_tenant_access(society_id));

-- ==============================================================================
-- SEED DEFAULT ROUTING MATRIX FOR ALL SOCIETIES
-- ==============================================================================
INSERT INTO notification_routing_rule (society_id, event_type, recipient_role, governance_level, mode, enabled)
SELECT s.id, r.event_type, r.recipient_role, r.governance_level, r.mode, true
FROM society s
CROSS JOIN (VALUES
  -- 1. Submitted
  ('GRIEVANCE_SUBMITTED', NULL::varchar, 1::integer, 'ACTION'::varchar),
  ('GRIEVANCE_SUBMITTED', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  -- 2. Emergency / Urgent
  ('GRIEVANCE_EMERGENCY', NULL::varchar, 1::integer, 'ALERT'::varchar),
  ('GRIEVANCE_EMERGENCY', NULL::varchar, 2::integer, 'ALERT'::varchar),
  ('GRIEVANCE_EMERGENCY', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  -- 3. Acknowledged
  ('GRIEVANCE_ACKNOWLEDGED', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  ('GRIEVANCE_ACKNOWLEDGED', NULL::varchar, 1::integer, 'FYI'::varchar),
  -- 4. Status Changed
  ('GRIEVANCE_STATUS_CHANGED', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  ('GRIEVANCE_STATUS_CHANGED', NULL::varchar, 1::integer, 'FYI'::varchar),
  -- 5. Escalated
  ('GRIEVANCE_ESCALATED', NULL::varchar, 2::integer, 'ACTION'::varchar),
  ('GRIEVANCE_ESCALATED', NULL::varchar, 1::integer, 'ALERT'::varchar),
  ('GRIEVANCE_ESCALATED', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  -- 6. Overdue
  ('GRIEVANCE_OVERDUE', NULL::varchar, 1::integer, 'ALERT'::varchar),
  ('GRIEVANCE_OVERDUE', NULL::varchar, 2::integer, 'ALERT'::varchar),
  ('GRIEVANCE_OVERDUE', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  -- 7. Reopened
  ('GRIEVANCE_REOPENED', NULL::varchar, 1::integer, 'ACTION'::varchar),
  ('GRIEVANCE_REOPENED', NULL::varchar, 2::integer, 'ALERT'::varchar),
  ('GRIEVANCE_REOPENED', 'RESIDENT'::varchar, NULL::integer, 'FYI'::varchar),
  -- 8. Flagged
  ('GRIEVANCE_FLAGGED', NULL::varchar, 1::integer, 'ALERT'::varchar),
  ('GRIEVANCE_FLAGGED', NULL::varchar, 2::integer, 'ALERT'::varchar),
  -- 9. Rated 1-2 Stars
  ('GRIEVANCE_RATED_LOW', NULL::varchar, 1::integer, 'ALERT'::varchar),
  ('GRIEVANCE_RATED_LOW', NULL::varchar, 2::integer, 'ALERT'::varchar),
  -- 10. Resolved
  ('GRIEVANCE_RESOLVED', 'RESIDENT'::varchar, NULL::integer, 'ACTION'::varchar),
  ('GRIEVANCE_RESOLVED', NULL::varchar, 1::integer, 'FYI'::varchar)
) AS r(event_type, recipient_role, governance_level, mode)
ON CONFLICT (society_id, event_type, recipient_role, governance_level) DO NOTHING;
