# GrievEase Security Architecture & Model

## 1. Security Principles & Threat Posture

GrievEase operates under a strict **Zero-Trust, Zero-Third-Party** architecture:
- **No Third-Party Dependencies**: No SMS providers, external email gateways, SaaS identity vendors, cloud CAPTCHAs, or external CDNs.
- **Air-Gapped / Self-Hosted Readiness**: All cryptographic operations, challenges, and notifications operate strictly on the client-owned infrastructure.
- **Defence-in-Depth**: Security is enforced at the network, HTTP, application module, and database engine layers.

---

## 2. Authentication & Identity Architecture

### 2.1 Password Security
- **Hashing Algorithm**: Argon2id (`memoryCost: 65536` [64 MB], `timeCost: 3`, `parallelism: 2`).
- **Complexity Requirements**:
  - Minimum 10 characters for Residents, Guards, and Vendors.
  - Minimum 12 characters for Admin roles (`SECRETARY`, `COMMITTEE`, `CHAIRMAN`, `GOVERNING_BODY`, `SUPER_ADMIN`).
  - Evaluated against a local offline blacklist of top 100,000 common passwords.
  - Reject passwords containing username, mobile number, flat number, or dictionary words.
- **Timing Attack Mitigation**:
  - `POST /api/v1/auth/login` executes a dummy Argon2id hash computation when a username is not found, guaranteeing identical execution times for valid vs. invalid usernames.
  - Uniform generic error: `Invalid credentials`.

### 2.2 Proof-of-Work (PoW) Rate Defense
- After 3 consecutive login failures for an IP or account, the API mandates a PoW challenge (`GET /api/v1/auth/challenge`).
- The server generates a random 32-byte hexadecimal nonce and assigns a difficulty parameter (e.g. 4 leading zeros).
- The client solves `SHA-256(nonce + solution)` in a dedicated Web Worker and submits `challengeSolution`.
- Nonces expire in 2 minutes and can only be consumed once.
- 5 consecutive failures triggers an exponential 15-minute account lockout and emits an admin alert.

### 2.3 Session Lifecycle & Token Management
- **Access Token**: Short-lived (15 minutes) signed JSON Web Token (JWT).
- **Refresh Token**: Stored as a cryptographically secure random token in an `httpOnly`, `Secure`, `SameSite=Lax` cookie. Prefixed with `__Host-` when running over HTTPS.
- **Automatic Token Rotation**: Every refresh generates a new refresh token and invalidates the previous one.
- **Token Reuse Detection**: If a revoked or already-used refresh token is presented, the entire session family (`family_id`) is immediately terminated.
- **Inactivity Timeout**: Sessions inactive for >30 minutes for administrative roles (and >60 minutes for standard members) are invalidated server-side.
- **Concurrency Cap**: Maximum 5 concurrent sessions per user account.
- **CSRF Defense**: Double-submit cookie token paired with `X-CSRF-Token` header.
- **Session Controls**: Users can view timestamped device login history and trigger "Log Out All Devices" to revoke all active refresh families.

### 2.4 Authentication Model & Client Accepted Risk (`ADMIN_SECOND_FACTOR=NONE`)
- Per explicit client operational specifications, second-factor verification (TOTP / authenticator apps / SMS) has been eliminated for all roles across the platform.
- **Client Accepted Risk**: The system records the setting `ADMIN_SECOND_FACTOR=NONE` alongside the client risk acceptance statement:
  > *"Client accepted risk: Second factor (TOTP) eliminated for all roles. Compensating controls strictly enforced: 14+ character admin password policy, 30m idle session timeout, mandatory password re-entry step-up on sensitive actions, dual-approver identity reveal, and in-app alerts on privileged actions."*
- **Compensating Security Controls**:
  1. **Strict Password Policy**: Administrative accounts require a minimum of 14 characters (or an 18+ character passphrase of 4+ words) tested against a bundled common-password blacklist.
  2. **Short Inactivity Timeout**: Admin sessions expire after 30 minutes of inactivity.
  3. **Mandatory Step-Up Password Re-Entry**: Password re-entry is required to obtain a 5-minute elevated token for sensitive actions: bulk import commits, role changes, creating admin accounts, credential resets, slip downloads, identity reveal, and admin transfer.
  4. **Governance In-App Alerts**: In-app alerts are dispatched to Chairman and Governing Body on any new-device/IP login by the Super Admin, bulk user imports, role changes, and identity reveal requests.
  5. **Dual-Approver Identity Reveal**: Statutory reveal of an anonymous complaint submitter requires a second distinct approver (Chairman or Governing Body member; never the initiator).
  6. **Optional IP Allow-List**: Access to `/admin` and provisioning can be restricted to designated IP ranges via `ADMIN_IP_ALLOWLIST`.
  7. **Per-User Login Audit**: Full visibility into active sessions and login history with one-click revocation.

### 2.5 Step-Up Authentication
- Operations carrying elevated risk require an active 5-minute step-up claim (`POST /api/v1/auth/step-up`) verified via current password re-entry:
  - Committing bulk spreadsheet imports
  - Role modifications and Super Admin transfer
  - Reissuing activation codes or resetting credentials
  - Generating and downloading credential slips
  - Submitting statutory anonymous identity reveal requests

---

## 3. Account Provisioning & Activation

1. Accounts are created in `INVITED` state solely by the Super Admin.
2. A 10-character code is selected from unambiguous characters: `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` (avoiding 0, O, 1, I, L).
3. The plain-text code is printed once onto a confidential physical credential slip (or PDF with QR) and stored as a one-way hash with a 7-day expiration.
4. The user completes `/activate` by supplying `username`, `activationCode`, and `verifyDetail` (Flat Number or Date of Birth).
5. 5 incorrect activation attempts lock the activation token permanently.

---

## 4. Multi-Tenant Isolation & Row-Level Security (RLS)

- Every business entity stores `society_id`.
- PostgreSQL Row-Level Security (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`) enforces isolation at the database engine level.
- Database connections run within a transaction where session parameters are set:
  ```sql
  SET LOCAL app.current_society = '00000000-0000-0000-0000-000000000000';
  SET LOCAL app.current_user = '00000000-0000-0000-0000-000000000000';
  ```
- Any query attempting to read or modify data belonging to another society is rejected by PostgreSQL, preventing Insecure Direct Object References (IDOR).

---

## 5. Tamper-Proof Cryptographic Audit Trail

- The `audit_log` table stores:
  - Sequence number (`seq`) per society
  - Actor ID, Actor Role, Timestamp, Action, Entity Type, Entity ID
  - Before/After state snapshots
  - IP Address and Device fingerprint
  - `prev_hash` and `hash = SHA-256(prev_hash + canonical_json_of_entry)`
- **Database-Level Immutability**:
  - PostgreSQL trigger `audit_log_immutable_trigger` intercepts `UPDATE`, `DELETE`, and `TRUNCATE` operations, throwing an immediate exception.
- **Verification**:
  - `pnpm audit:verify --society=<id>` traverses the entire chain from genesis (`prev_hash = '0'.repeat(64)`) to verify mathematical integrity.
  - A scheduled task or CLI exports the latest hash daily for offline custody (e.g., recorded in committee meeting minutes).

---

## 6. Super Admin Governance & Break-Glass Protocol

### 6.1 Constraint
- A PostgreSQL partial unique index enforces that at most ONE active `SUPER_ADMIN` can exist in the system:
  ```sql
  CREATE UNIQUE INDEX one_active_super_admin ON app_user (role)
  WHERE role = 'SUPER_ADMIN' AND status = 'ACTIVE';
  ```

### 6.2 Planned Resignation / Handover
1. Super Admin nominates an active member on `/admin/super-admin-transfer` (72-hour expiry, cancellable anytime).
2. Nominee accepts the nomination while signed in with their OWN account. Direct credential sharing is strictly prohibited and warned against.
3. Current Super Admin confirms the transfer with mandatory password re-entry step-up.
4. An atomic database transaction swaps the roles, terminates all existing sessions of the outgoing admin, sets the outgoing admin's new role (default `RESIDENT`), notifies Chairman and Governing Body, and writes an immutable audit trail entry.

### 6.3 Emergency Break-Glass (Server Shell)
In the event of sudden absence or complete lockout of the Super Admin:
- Execution requires direct server shell access:
  ```bash
  pnpm admin:emergency-transfer --new-admin-id=<member_id> --witness1="Secretary Name" --witness2="Chairman Name"
  ```
- The command verifies that the nominee is an active member, reassigns the `SUPER_ADMIN` role, terminates previous sessions, marks `must_change_password=true`, and appends a tamper-proof entry to the audit log recording the identity of both witnesses.
- A high-visibility banner is shown to all administrators at their next login.

---

## 7. Network and Deployment Hardening

- **Headers**: Helmet with strict Content Security Policy (`default-src 'self'`).
- **CORS**: Strict origin whitelist configured via `CORS_ORIGINS`.
- **IP Restriction**: Optional `ADMIN_IP_ALLOWLIST` restricts administrative endpoints to designated trusted subnets.
- **Cookies**: `HttpOnly`, `SameSite=Lax`, `Secure`, and `__Host-` prefix on HTTPS.
- **PII Redaction**: Application logger redacts passwords, tokens, activation codes, security answers, and starting credentials from console and file logs.

---

## 8. Anonymous Grievance Cryptography & Identity Protection Model

### 8.1 Zero-Identity Storage Guarantee
- Anonymous grievances NEVER persist `submitter_user_id` or `flat_id` in the `grievance` record.
- Submitter identity is encapsulated into a separate `anonymous_identity` table:
  - **Cipher**: AES-256-GCM.
  - **Envelope**: `iv` (12 bytes) + `ciphertext` + `authTag` (16 bytes).
  - **Key Custody**: Key derived from `ANON_ENCRYPTION_KEY` environment variable with version tracking (`key_version`). Rotation preserves historical keys for decryption.
- The `anonymous_identity` table is completely segregated from day-to-day resolvers; no resolver or committee member query can access this table.

### 8.2 Submitter Blind Index
- To allow residents to query their own anonymous grievances without maintaining an identity link in the database, the API computes an HMAC:
  ```
  submitter_blind_index = HMAC-SHA256(ANON_ENCRYPTION_KEY, society_id + ":" + user_id)
  ```
- Because HMAC is deterministic for the resident session but cryptographically irreversible without `ANON_ENCRYPTION_KEY`, residents query their own complaints seamlessly.
- Rate-limiting (default 5 grievances per 24 hours per resident) uses `submitter_user_id` for named submissions and `submitter_blind_index` for anonymous submissions, preventing abuse while preserving anonymity.

### 8.3 Single-Use Tracking Code
- Upon submission of an anonymous grievance, a 12-character high-entropy tracking code is presented **ONCE** to the resident.
- Only the `SHA-256` hash of this code is persisted (`tracking_code_hash`).
- This code allows anonymous follow-up and public tracking via `/track` without exposing any personal identifiers or session cookies.

### 8.4 Break-Glass Identity Reveal Protocol
- **Authorization**: `SUPER_ADMIN` only.
- **Pre-Conditions**:
  1. Active elevated step-up token (`X-Step-Up-Token` or cookie, valid for 5 minutes).
  2. Mandatory written legal/security justification (minimum 30 characters).
- **Execution & Audit**:
  1. Decrypts identity in a narrow, memory-isolated function.
  2. Appends an immutable row to `identity_reveal` and `audit_log` recording the actor ID, reason, and timestamp (decrypted PII is NEVER written to logs or audit snapshots).
  3. Dispatches immediate high-priority in-app alerts to all members of the `GOVERNING_BODY` and the `CHAIRMAN`.
  4. Returns the decrypted identity only to the requesting Super Admin. Bulk reveal endpoints are strictly prohibited.
