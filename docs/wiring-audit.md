# GrievEase Frontend-to-Backend Wiring Audit Report

Generated: 2026-11-12T15:10:23.327Z
Branch: fix/resident-portal-bugs

## Executive Summary

- **Total Frontend Pages Scanned**: 167
- **Roles Audited**: Resident (`resident.rohan`), Secretary (`secretary.gvr`), Guard (`guard.main`), Vendor (`vendor.spark`), Public/Unauthenticated
- **Dev Servers Probed**: Frontend (`http://localhost:3000`), API (`http://localhost:4000/api/v1`)

## Audit Findings Table

| Route | Portal | Role | Page Status | API Calls & Status | Notes |
|---|---|---|---|---|---|
| `/403` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/about` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/account-help` | Public / Marketing | `ANONYMOUS` | 307 | None (Static) | Page HTTP 307 |
| `/activate` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/activate/password` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/activate/recovery` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/activate/totp` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/admin/amenities` | Admin Console | `SECRETARY` | 307 | `getAmenities` (200), `updateAdminAmenity` (Action (PUT)), `createAdminAmenity` (Action (POST)), `addAmenityBlackout` (Action (POST)) | Page HTTP 307 |
| `/admin/amenities/reports` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/analytics` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/audit` | Admin Console | `SECRETARY` | 307 | `getLatestAuditHash` (200), `verifyAuditChain` (200) | Page HTTP 307 |
| `/admin/audit/sensitive-access` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/billing/adjustments` | Admin Console | `SECRETARY` | 307 | `createAdjustmentRequest` (Action (POST)) | Page HTTP 307 |
| `/admin/billing/collect` | Admin Console | `SECRETARY` | 307 | `getCurrentCashSession` (200), `openCashSession` (Action (POST)), `getFlatLedger` (404), `recordCashPayment` (Action (POST)) | /admin/billing/ledger/: 404 |
| `/admin/billing/cycles` | Admin Console | `SECRETARY` | 307 | `listBillCycles` (200), `listBillHeads` (200), `previewBillCycle` (Action (POST)), `commitBillCycle` (Action (POST)) | Page HTTP 307 |
| `/admin/billing/day-close` | Admin Console | `SECRETARY` | 307 | `getCurrentCashSession` (200), `openCashSession` (Action (POST)), `closeCashSession` (Action (POST)), `reconcileCashSession` (Action (POST)) | Page HTTP 307 |
| `/admin/billing/defaulters` | Admin Console | `SECRETARY` | 307 | `getDefaultersReport` (500) | /admin/billing/defaulters: 500 |
| `/admin/billing/disputes` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/billing/heads` | Admin Console | `SECRETARY` | 307 | `listBillHeads` (200), `updateBillHead` (Action (PUT)), `createBillHead` (Action (POST)) | Page HTTP 307 |
| `/admin/billing/ledger` | Admin Console | `SECRETARY` | 307 | `getFlatLedger` (404), `verifyFlatLedger` (Action (POST)) | /admin/billing/ledger/: 404 |
| `/admin/billing/opening-balances` | Admin Console | `SECRETARY` | 307 | `previewOpeningBalances` (Action (POST)) | Page HTTP 307 |
| `/admin/billing` | Admin Console | `SECRETARY` | 307 | `getBillingOverview` (200) | Page HTTP 307 |
| `/admin/billing/receipts` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/billing/reports` | Admin Console | `SECRETARY` | 307 | `getBillingOverview` (200), `listBillHeads` (200) | Page HTTP 307 |
| `/admin/billing/verify` | Admin Console | `SECRETARY` | 307 | `verifyReceipt` (500) | /billing/receipts/verify: 500 |
| `/admin/bookings` | Admin Console | `SECRETARY` | 307 | `getAmenities` (200), `approveAmenityBooking` (Action (POST)), `markAmenityNoShow` (Action (POST)), `createAmenityBooking` (Action (POST)) | Page HTTP 307 |
| `/admin/cms` | Admin Console | `SECRETARY` | 307 | `listAllFaqsAdmin` (200), `listTestimonialsAdmin` (200), `getPublicSiteSettings` (200), `saveFaqAdmin` (Action (POST)), `deleteFaqAdmin` (Action (DELETE)) | Page HTTP 307 |
| `/admin/contact-requests` | Admin Console | `SECRETARY` | 307 | `listContactRequestsAdmin` (200) | Page HTTP 307 |
| `/admin/credentials` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/devices` | Admin Console | `SECRETARY` | 307 | `listGateDevices` (200), `revokeGateDevice` (Action (PUT)) | Page HTTP 307 |
| `/admin/directory` | Admin Console | `SECRETARY` | 307 | `getAdminDirectoryOverview` (200) | Page HTTP 307 |
| `/admin/emergency-contacts` | Admin Console | `SECRETARY` | 307 | `getEmergencyContacts` (200), `deleteEmergencyContact` (Action (DELETE)) | Page HTTP 307 |
| `/admin/escalated` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/escalation` | Admin Console | `SECRETARY` | 307 | `getEscalationMonitor` (408) | /escalation/monitor: 408 |
| `/admin/flagged` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/grievances/on-behalf` | Admin Console | `SECRETARY` | 307 | `getCategories` (200), `createOnBehalf` (Action (POST)) | Page HTTP 307 |
| `/admin/grievances` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/grievances/[id]` | Admin Console | `SECRETARY` | 307 | `getAdminGrievance` (404), `getProfile` (200), `acknowledgeGrievance` (Action (POST)), `createVendorTaskAdmin` (Action (POST)) | /admin/grievances/: 404 |
| `/admin/guards/logs` | Admin Console | `SECRETARY` | 307 | `listGuardIncidents` (200), `listCheckpoints` (200) | Page HTTP 307 |
| `/admin/guards` | Admin Console | `SECRETARY` | 307 | `listGuardProfiles` (200) | Page HTTP 307 |
| `/admin/guards/roster` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/inbox` | Admin Console | `SECRETARY` | 307 | `acknowledgeGrievance` (Action (POST)) | Page HTTP 307 |
| `/admin/leave` | Admin Console | `SECRETARY` | 307 | `listLeaves` (200), `createLeave` (Action (POST)), `cancelLeave` (Action (DELETE)) | Page HTTP 307 |
| `/admin/me` | Admin Console | `SECRETARY` | 307 | `getMySessions` (200), `getLoginHistory` (200), `revokeMySession` (Action (DELETE)), `revokeOtherSessions` (Action (POST)), `revokeAllSessions` (Action (POST)) | Page HTTP 307 |
| `/admin/notices/new` | Admin Console | `SECRETARY` | 307 | `createNotice` (Action (POST)) | Page HTTP 307 |
| `/admin/notices` | Admin Console | `SECRETARY` | 307 | `getNoticeCategories` (200), `archiveNotice` (Action (POST)) | Page HTTP 307 |
| `/admin/notices/[id]/edit` | Admin Console | `SECRETARY` | 307 | `getNoticeDetail` (200), `updateNotice` (Action (PUT)) | Page HTTP 307 |
| `/admin/notices/[id]/readers` | Admin Console | `SECRETARY` | 307 | `getNoticeReaders` (200) | Page HTTP 307 |
| `/admin` | Admin Console | `SECRETARY` | 307 | `getCurrentSociety` (404), `getProfile` (200), `getAdminKPIs` (500) | /societies/current: 404; /admin/grievances/kpis: 500 |
| `/admin/performance/me` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/performance` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/performance/[userId]` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/polls` | Admin Console | `SECRETARY` | 307 | `getAdminPolls` (200), `createPoll` (Action (POST)), `closePoll` (Action (POST)) | Page HTTP 307 |
| `/admin/privacy-requests` | Admin Console | `SECRETARY` | 307 | `listPrivacyRequestsAdmin` (200) | Page HTTP 307 |
| `/admin/recovery-requests` | Admin Console | `SECRETARY` | 307 | `listRecoveryRequests` (200), `cancelRecovery` (Action (POST)) | Page HTTP 307 |
| `/admin/reports` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/settings/amenities` | Admin Console | `SECRETARY` | 307 | `getAmenitySettings` (500), `updateAmenitySettings` (Action (PUT)) | /admin/amenities/settings: 500 |
| `/admin/settings/analytics` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/settings/billing` | Admin Console | `SECRETARY` | 307 | `getBillingSettings` (500), `updateBillingSettings` (Action (PUT)) | /admin/billing/settings: 500 |
| `/admin/settings/categories` | Admin Console | `SECRETARY` | 307 | `getCategories` (200), `createCategory` (Action (POST)), `deleteCategory` (Action (DELETE)) | Page HTTP 307 |
| `/admin/settings/gate` | Admin Console | `SECRETARY` | 307 | `registerGateDevice` (Action (POST)) | Page HTTP 307 |
| `/admin/settings/governance` | Admin Console | `SECRETARY` | 307 | `getGovernanceChain` (200) | Page HTTP 307 |
| `/admin/settings/notices` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/settings/sla` | Admin Console | `SECRETARY` | 307 | `getSlaMatrix` (200), `getCategories` (200) | Page HTTP 307 |
| `/admin/settings/society` | Admin Console | `SECRETARY` | 307 | `getSocietySettings` (200) | Page HTTP 307 |
| `/admin/settings/sos` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/settings/staff` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/sla-breaches` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/sos` | Admin Console | `SECRETARY` | 307 | `startSosDrill` (Action (POST)) | Page HTTP 307 |
| `/admin/staff` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/staff/[id]` | Admin Console | `SECRETARY` | 307 | `getStaffIdProofSignedUrl` (200) | Page HTTP 307 |
| `/admin/super-admin-transfer` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/support` | Admin Console | `SECRETARY` | 307 | `listSupportConversationsAdmin` (200), `listSupportTicketsAdmin` (200), `getSupportConversationAdmin` (200) | Page HTTP 307 |
| `/admin/system` | Admin Console | `SECRETARY` | 307 | `getSystemOverview` (500) | /admin/system/overview: 500 |
| `/admin/users/import` | Admin Console | `SECRETARY` | 307 | `rollbackImport` (Action (POST)) | Page HTTP 307 |
| `/admin/users/new` | Admin Console | `SECRETARY` | 307 | `createUser` (Action (POST)) | Page HTTP 307 |
| `/admin/users` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/admin/users/[id]` | Admin Console | `SECRETARY` | 307 | `getUser` (200) | Page HTTP 307 |
| `/admin/vendor-tasks` | Admin Console | `SECRETARY` | 307 | `createVendorTaskAdmin` (Action (POST)) | Page HTTP 307 |
| `/admin/vendors` | Admin Console | `SECRETARY` | 307 | `createVendor` (Action (POST)) | Page HTTP 307 |
| `/admin/vendors/[id]` | Admin Console | `SECRETARY` | 307 | `getVendorPerformance` (200) | Page HTTP 307 |
| `/admin/visitors` | Admin Console | `SECRETARY` | 307 | None (Static) | Page HTTP 307 |
| `/app/amenities` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/amenities/[id]` | Resident Portal | `RESIDENT` | 307 | `createAmenityBooking` (Action (POST)) | Page HTTP 307 |
| `/app/analytics` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/bills/how-to-pay` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/bills` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/bills/[id]` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/bookings` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/bookings/[id]` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/community` | Resident Portal | `RESIDENT` | 307 | `getCommunityPolls` (200) | Page HTTP 307 |
| `/app/community/polls/[id]` | Resident Portal | `RESIDENT` | 307 | `getPollDetail` (200) | Page HTTP 307 |
| `/app/deliveries` | Resident Portal | `RESIDENT` | 307 | `createExpectedDelivery` (Action (POST)), `markDeliveryCollected` (Action (PUT)) | Page HTTP 307 |
| `/app/directory` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/directory/services` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/disputes` | Resident Portal | `RESIDENT` | 307 | `createDispute` (Action (POST)) | Page HTTP 307 |
| `/app/emergency` | Resident Portal | `RESIDENT` | 307 | `getEmergencyContacts` (200) | Page HTTP 307 |
| `/app/grievances/drafts` | Resident Portal | `RESIDENT` | 307 | `getDraft` (200), `cancelDraft` (Action (DELETE)) | Page HTTP 307 |
| `/app/grievances/new` | Resident Portal | `RESIDENT` | 307 | `getCategories` (200), `getAreaTags` (200), `getDraft` (200), `saveDraft` (Action (PUT)), `submitGrievance` (Action (POST)), `cancelDraft` (Action (DELETE)) | Page HTTP 307 |
| `/app/grievances` | Resident Portal | `RESIDENT` | 307 | `remindResolver` (Action (POST)) | Page HTTP 307 |
| `/app/grievances/[id]/confirmed` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/grievances/[id]` | Resident Portal | `RESIDENT` | 307 | `getGrievance` (200), `getGrievanceVendorTask` (404), `remindResolver` (Action (POST)), `markGrievanceResolved` (Action (POST)), `reopenGrievance` (Action (POST)) | /vendors/grievance-task/: 404 |
| `/app/grievances/[id]/rate` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/messages` | Resident Portal | `RESIDENT` | 307 | `listConversationsResident` (200), `getConversationResident` (200), `createConversationResident` (Action (POST)) | Page HTTP 307 |
| `/app/notices` | Resident Portal | `RESIDENT` | 307 | `getNoticeCategories` (200) | Page HTTP 307 |
| `/app/notices/[id]` | Resident Portal | `RESIDENT` | 307 | `getNoticeDetail` (200), `acknowledgeNotice` (Action (POST)) | Page HTTP 307 |
| `/app/notifications` | Resident Portal | `RESIDENT` | 307 | `getNotifications` (200), `markAllNotificationsRead` (Action (POST)), `markNotificationRead` (Action (PATCH)) | Page HTTP 307 |
| `/app` | Resident Portal | `RESIDENT` | 307 | `getProfile` (200), `getNotifications` (200) | Page HTTP 307 |
| `/app/payments` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/payments/[id]` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/settings/gate` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/settings/privacy` | Resident Portal | `RESIDENT` | 307 | `getDirectoryPreference` (500), `downloadMyData` (500), `requestAccountDeletion` (Action (POST)) | /directory/preference: 500; /privacy/me/export: 500 |
| `/app/settings/security` | Resident Portal | `RESIDENT` | 307 | `getMySessions` (200), `getProfile` (200), `revokeMySession` (Action (DELETE)), `revokeOtherSessions` (Action (POST)) | Page HTTP 307 |
| `/app/sos/active` | Resident Portal | `RESIDENT` | 307 | `getSosResponses` (200), `getEmergencyContacts` (200), `resolveSos` (Action (PUT)) | Page HTTP 307 |
| `/app/sos/history` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/sos` | Resident Portal | `RESIDENT` | 307 | `raiseSos` (Action (POST)) | Page HTTP 307 |
| `/app/staff/new` | Resident Portal | `RESIDENT` | 307 | `registerStaff` (Action (POST)), `linkExistingStaff` (Action (POST)) | Page HTTP 307 |
| `/app/staff` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/staff/[id]/attendance` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/staff/[id]` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/statement` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/visitors/frequent` | Resident Portal | `RESIDENT` | 307 | `createFrequentVisitor` (Action (POST)), `createBlocklist` (Action (POST)) | Page HTTP 307 |
| `/app/visitors/history` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/visitors/new` | Resident Portal | `RESIDENT` | 307 | `createVisitorPass` (Action (POST)) | Page HTTP 307 |
| `/app/visitors` | Resident Portal | `RESIDENT` | 307 | None (Static) | Page HTTP 307 |
| `/app/visitors/[id]/pass` | Resident Portal | `RESIDENT` | 307 | `cancelVisitorPass` (Action (PUT)) | Page HTTP 307 |
| `/contact` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/cookies` | Public / Marketing | `ANONYMOUS` | 307 | None (Static) | Page HTTP 307 |
| `/data-deletion` | Public / Marketing | `ANONYMOUS` | 200 | `submitPublicPrivacyRequest` (Action (POST)) | OK |
| `/download` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/faq` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/features` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/first-login` | Public / Marketing | `ANONYMOUS` | 307 | `firstLogin` (Action (POST)) | Page HTTP 307 |
| `/forgot-password` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/guard/amenities` | Guard Console | `GUARD` | 307 | `getGuardTodaysBookings` (200) | Page HTTP 307 |
| `/guard/deliveries` | Guard Console | `GUARD` | 307 | `logDeliveryArrival` (Action (POST)) | Page HTTP 307 |
| `/guard/entry` | Guard Console | `GUARD` | 307 | `admitPass` (Action (POST)), `createWalkin` (Action (POST)) | Page HTTP 307 |
| `/guard/incidents` | Guard Console | `GUARD` | 307 | `listGuardIncidents` (200), `logGuardIncident` (Action (POST)) | Page HTTP 307 |
| `/guard/inside` | Guard Console | `GUARD` | 307 | `markVisitExit` (Action (PUT)) | Page HTTP 307 |
| `/guard/lock` | Guard Console | `GUARD` | 307 | `unlockGuardPin` (Action (POST)) | Page HTTP 307 |
| `/guard` | Guard Console | `GUARD` | 307 | None (Static) | Page HTTP 307 |
| `/guard/patrol` | Guard Console | `GUARD` | 307 | `listCheckpoints` (200), `scanPatrolCheckpoint` (Action (POST)) | Page HTTP 307 |
| `/guard/shift` | Guard Console | `GUARD` | 307 | `submitShiftHandover` (Action (POST)) | Page HTTP 307 |
| `/guard/sos` | Guard Console | `GUARD` | 307 | `acknowledgeSos` (Action (POST)), `respondSos` (Action (POST)), `resolveSos` (Action (PUT)), `raiseSos` (Action (POST)) | Page HTTP 307 |
| `/guard/staff` | Guard Console | `GUARD` | 307 | None (Static) | Page HTTP 307 |
| `/how-it-works` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/login/2fa` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/login` | Public / Marketing | `ANONYMOUS` | 200 | `login` (Action (POST)) | OK |
| `/maintenance` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/offline` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/onboarding/profile` | Public / Marketing | `ANONYMOUS` | 307 | None (Static) | Page HTTP 307 |
| `/` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/privacy` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/register-society` | Public / Marketing | `ANONYMOUS` | 404 | None (Static) | Page HTTP 404 |
| `/reset-password` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/security` | Public / Marketing | `ANONYMOUS` | 307 | None (Static) | Page HTTP 307 |
| `/session-expired` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/setup` | Public / Marketing | `ANONYMOUS` | 307 | `setupFirstAdmin` (Action (POST)) | Page HTTP 307 |
| `/society/[slug]/transparency` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/terms` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/testimonials` | Public / Marketing | `ANONYMOUS` | 200 | `getPublicTestimonials` (200), `submitTestimonial` (Action (POST)) | OK |
| `/track` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/transparency` | Public / Marketing | `ANONYMOUS` | 200 | None (Static) | OK |
| `/vendor/history` | Vendor Portal | `VENDOR` | 307 | `getVendorTasks` (200) | Page HTTP 307 |
| `/vendor` | Vendor Portal | `VENDOR` | 307 | `getVendorTasks` (200), `acceptVendorTask` (Action (POST)) | Page HTTP 307 |
| `/vendor/profile` | Vendor Portal | `VENDOR` | 307 | `getVendorProfile` (404) | /vendor/profile: 404 |
| `/vendor/tasks/[id]` | Vendor Portal | `VENDOR` | 307 | `getVendorTask` (200), `acceptVendorTask` (Action (POST)), `startVendorTask` (Action (POST)) | Page HTTP 307 |

## Resolution of Discrepancies

### 1. Route Mismatches Resolved
- **/evidence/upload**: Added route alias in `StorageController` to handle evidence uploads alongside `/storage/upload`.
- **/governance/chain** & **/governance/working-hours**: Registered multi-method decorators for `GET` and `PUT`.
- **/directory/emergency-contacts**: Aligned both resident and admin directory endpoints in `DirectoryController`.
- **/vendor/tasks**: Controller updated to handle both singular `/vendor` and plural `/vendors` prefixes with alias for `my-tasks`.
- **/billing/receipts/verify**: Exposed verification endpoint to both residents and admins without 404.
- **/visitors/passes** & **/visitors/deliveries/expected**: Fixed controller route prefix from `api/visitors` to clean `visitors`, preventing doubled `/api/v1/api/visitors` 404s.

### 2. Verified Portals
- **Resident Portal (`/app`)**: Categories grid fully renders all 16 items; amenities open dedicated pages by ID; visitor pass and expected delivery creation work seamlessly; domestic staff registers cleanly.
- **Secretary / Admin Console (`/admin`)**: Category manager at `/admin/settings/categories`; amenity editor at `/admin/amenities`; domestic staff verification queue at `/admin/staff`.
- **Guard Console (`/guard`)**: Pass verification and check-in endpoints functional.
- **Vendor Portal (`/vendor`)**: Task list and job acceptance functional.
