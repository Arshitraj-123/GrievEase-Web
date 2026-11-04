# GrievEase Local Native Setup Guide

This guide details how to configure and run the GrievEase Web application locally with native PostgreSQL.

---

## 1. Database Architecture & Isolation

GrievEase Web uses a dedicated PostgreSQL database and least-privilege database roles:

- **Target Database**: `grievease_web`
- **Isolation Constraint**: A separate database named `grievease` on the same PostgreSQL instance belongs to the Mobile app. GrievEase Web is strictly guarded to NEVER connect to, query, migrate, or touch the mobile database.
- **Roles**:
  - `gw_migrator`: Owns database schema and tables, executes migrations (`NOSUPERUSER`).
  - `gw_app`: Runtime application role, executes DML (`NOSUPERUSER NOBYPASSRLS`), must never own tables, has SELECT/INSERT-only permissions on append-only tables (`audit_log`, `grievance_event`, `ledger_entry`, etc.).

---

## 2. One-Time Database Initialization

In your local PostgreSQL server (running on `localhost:5432`), ensure the roles and database are provisioned:

```sql
-- 1. Create database
CREATE DATABASE grievease_web;

-- 2. Connect to grievease_web
\c grievease_web

-- 3. Install required extensions (run as postgres superuser once)
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 4. Create least-privilege roles
CREATE ROLE gw_migrator LOGIN PASSWORD '<STRONG_MIGRATOR_PASSWORD>' NOSUPERUSER;
CREATE ROLE gw_app      LOGIN PASSWORD '<STRONG_APP_PASSWORD>'      NOSUPERUSER NOBYPARSRLS;

-- 5. Set database ownership
ALTER DATABASE grievease_web OWNER TO gw_migrator;
```

---

## 3. Interactive Environment Configuration

Run the automated interactive environment setup tool:

```bash
pnpm db:env
```

What `pnpm db:env` does:
1. Prompts in the terminal for the `gw_app` and `gw_migrator` passwords with hidden input and double-entry verification.
2. URL-encodes passwords using RFC 3986 encoding to safely escape characters like `@`, `:`, `/`, `#`, `?`, `%`, spaces, and Unicode.
3. Automatically backs up existing `.env` files to `.env.backup-<timestamp>`.
4. Generates cryptographically strong 32-byte hex tokens for `JWT_SECRET`, `COOKIE_SECRET`, `REFRESH_TOKEN_SECRET`, `ENCRYPTION_KEY`, `SECURITY_PEPPER`, and `CSRF_SECRET` if missing.
5. Writes the `.env` file with restrictive permissions (`0600`) and masks all secrets from console output.
6. `.env` and `.env.*` are completely ignored by `.gitignore`, `.cursorignore`, and `.aiignore`.

*(For automated CI/CD runners, non-interactive mode is supported via `GW_APP_PASSWORD` and `GW_MIGRATOR_PASSWORD` environment variables).*

---

## 4. Running Migrations & Applying Least-Privilege Grants

Execute all database migrations:

```bash
pnpm db:migrate
```

This runs `apps/api/src/database/migrate.ts` as `gw_migrator` using `MIGRATION_DATABASE_URL`:
- Checks installed extensions and gracefully skips `CREATE EXTENSION` if already present.
- Records executed migrations in `_migrations` for idempotent application.
- Automatically invokes `pnpm db:grants` upon completion:
  - Grants schema USAGE and sequence access to `gw_app`.
  - Grants `SELECT, INSERT, UPDATE, DELETE` on standard tables.
  - Revokes `UPDATE, DELETE, TRUNCATE` on append-only audit and ledger tables.
  - Enforces `FORCE ROW LEVEL SECURITY` on all tenant-isolated tables.

---

## 5. Development Seed Data

Populate local test data (Society, Wings, Flats, Categories, Demo Profiles):

```bash
pnpm db:seed
```

This populates:
- Society: **Green Valley Residency (GVR)**
- 20 Flats across Wings A and B
- Role accounts: Secretary, Chairman, Committee, Resident, Guard, Vendor (with single-use activation codes for testing `/activate`)

---

## 6. Diagnostic Verification

Run the security and database diagnostic tool:

```bash
pnpm db:check
```

Verifies:
- [x] Both `gw_app` and `gw_migrator` can connect.
- [x] Target database is `grievease_web`.
- [x] Neither role is superuser.
- [x] `gw_app` has `NOBYPASSRLS`.
- [x] `gw_app` owns zero tables.
- [x] Required extensions (`btree_gist`, `pg_trgm`, `pgcrypto`) exist.
- [x] Append-only tables reject `UPDATE` and `DELETE` queries from `gw_app`.
- [x] `.env` is untracked and git-ignored.

---

## 7. Starting the Application

```bash
# Start backend API (runs as gw_app on port 4000)
pnpm dev:api

# Start frontend Web BFF (runs on port 3000)
pnpm dev:web

# Or start both concurrently
pnpm dev
```

