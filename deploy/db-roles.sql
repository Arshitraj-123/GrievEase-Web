-- GrievEase Least-Privilege PostgreSQL Database Roles Configuration
-- Target Database: grievease_web (Isolated from mobile database "grievease")

-- ==============================================================================
-- 1. Create Migration Role (gw_migrator)
-- Owns the database and schema objects; NOSUPERUSER; runs migrations
-- ==============================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'gw_migrator') THEN
    CREATE ROLE gw_migrator WITH LOGIN PASSWORD 'CHANGE_ME_MIGRATOR_PASSWORD' NOSUPERUSER;
  END IF;
END
$$;

GRANT CONNECT ON DATABASE grievease_web TO gw_migrator;
GRANT USAGE, CREATE ON SCHEMA public TO gw_migrator;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO gw_migrator;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO gw_migrator;

-- ==============================================================================
-- 2. Create Application Runtime Role (gw_app)
-- Standard REST API & Web BFF; NOSUPERUSER; NOBYPASSRLS; never owns tables
-- ==============================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'gw_app') THEN
    CREATE ROLE gw_app WITH LOGIN PASSWORD 'CHANGE_ME_APP_PASSWORD' NOSUPERUSER NOBYPARSRLS;
  END IF;
END
$$;

GRANT CONNECT ON DATABASE grievease_web TO gw_app;
GRANT USAGE ON SCHEMA public TO gw_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO gw_app;
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM gw_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO gw_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gw_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO gw_app;

-- Append-only tables (audit logs, ledger entries, events): SELECT and INSERT only
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_log FROM gw_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE grievance_event FROM gw_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE ledger_entry FROM gw_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE notice_version FROM gw_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE staff_attendance FROM gw_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE escalation_log FROM gw_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE delivery_log FROM gw_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE patrol_log FROM gw_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE incident_log FROM gw_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE booking_event FROM gw_app;
