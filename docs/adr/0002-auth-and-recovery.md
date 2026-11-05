# ADR 0002: Offline-First Authentication & Account Recovery Architecture

## Context and Problem Statement
GrievEase is deployed in private residential infrastructure where external SaaS identity providers, SMS gateways, cloud OTP vendors, and third-party CAPTCHAs are strictly disallowed by client policy. Key operational realities:
- No public self-registration: Accounts represent vetted residential tenancies and staff.
- No third-party phone/SMS OTP: SMS is costly, vulnerable to SIM-swap attacks, and introduces third-party dependency.
- High security for administrative tiers: Resident grievance records, committee votes, and financial logs require strict non-repudiation.
- Resilient recovery for residents without administrative bottlenecks, yet protected against social engineering.

## Decision

### 1. Account Provisioning & Activation
- Accounts are created via bulk spreadsheet import or individually by the Super Admin.
- **Issuance Modes**:
  - `ACCOUNT_ISSUANCE_MODE = TEMP_PASSWORD` (Default): Starting password generated (14 characters, printed once on confidential slip) or specified by Super Admin (meeting password policy), stored as Argon2id hash with `must_change_password=true`. Username defaults to member ID. On first login, the user is required to set their own permanent password (plus recovery codes and security questions for resident/guard/vendor; admin roles never use security questions or recovery codes).
  - `ACCOUNT_ISSUANCE_MODE = ACTIVATION_CODE`: 10-character activation code printed on confidential slip, verified against member details before password setup.

### 2. Multi-Tier Authentication & Brute-Force Defense
- **Single-Factor with Robust Compensating Controls (`ADMIN_SECOND_FACTOR=NONE`)**: Per client policy, second-factor verification (TOTP/SMS) is eliminated. Compensating controls are strictly enforced:
  - 14+ character password policy (or 18+ char passphrase) for administrative accounts.
  - 30-minute inactivity timeout for admin sessions.
  - Mandatory password re-entry step-up for privileged operations.
  - Governance in-app alerts on new-device logins by Super Admin.
  - Dual-approver requirement for statutory anonymous identity reveals.
- **Argon2id Hashing**: Time cost 3, memory cost 64MB, parallelism 2.
- **Constant-Time Verification**: Unknown usernames execute a dummy Argon2id hash check to prevent timing-based user enumeration.
- **Self-Hosted Proof-of-Work (PoW)**:
  - After 3 consecutive login failures, the API returns a challenge `{ nonce, difficulty }`.
  - The client must compute a counter such that `SHA-256(nonce + counter)` starts with `difficulty` zero characters.
  - Rate-limiting enforces a 15-minute lockout with exponential backoff after 5 failures.

### 3. Role-Segregated Recovery Paths
- **Admin Roles (`SECRETARY`, `COMMITTEE`, `CHAIRMAN`, `GOVERNING_BODY`, `SUPER_ADMIN`)**:
  - Admin accounts are strictly barred from using security questions or resident recovery codes.
  - Admin credential reset is initiated exclusively via Super Admin (with session revocation and forced password reset at next login) or offline server CLI.
- **Resident Roles (`RESIDENT`, `GUARD`, `VENDOR`)**:
  - **Path A (Recovery Codes)**: 10 single-use codes provided once at activation/first login. Immediate reset, code burned, remaining codes regenerated.
  - **Path B (Custom Security Questions)**:
    - User authors 3 custom questions and answers.
    - Answers are normalized (trimmed, lowercase, punctuation removed), minimum 6 chars, rejected if matching personal details.
    - Argon2id hashed with per-answer salt + server pepper.
    - Starting recovery returns deterministic fake questions for unknown users to eliminate enumeration.
    - Answering all 3 correctly generates a device-bound reset ticket and triggers a mandatory 24-hour cooling-off window (`RECOVERY_DELAY_HOURS`).
    - During cooling-off, in-app alerts are broadcast to all existing sessions, and the request appears on `/admin/recovery-requests` where an admin can cancel fraudulent requests or accelerate it after in-person verification.

### 4. Super Admin Handover and Break-Glass
- **Planned Handover**: Super Admin nominates an active member -> Nominee accepts while authenticated with their OWN account -> Current Super Admin confirms with password re-entry step-up -> Atomic swap, outgoing admin demoted to RESIDENT, all outgoing sessions revoked. Anti-credential sharing is strictly enforced.
- **Break-Glass (CLI)**: `pnpm admin:emergency-transfer` executed on server shell with two recorded Governing Body witnesses, ensuring operational continuity if an admin is incapacitated without TOTP dependency.
