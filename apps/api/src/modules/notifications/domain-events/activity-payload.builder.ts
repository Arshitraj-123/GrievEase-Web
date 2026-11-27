/**
 * Allow-list based payload builder for Society Domain Events
 * Ensures strict zero-PII privacy guarantee for anonymous events.
 */

export interface GrievanceEventData {
  id: string;
  publicId?: string;
  public_id?: string;
  ticket_number?: string;
  ticketNumber?: string;
  title: string;
  priority?: string;
  status: string;
  categoryName?: string;
  category_name?: string;
  category?: string;
  slaDueAt?: string | Date;
  sla_due_at?: string | Date;
  currentLevel?: number;
  current_level?: number;
  fromLevel?: number;
  from_level?: number;
  toLevel?: number;
  to_level?: number;
  closureNote?: string;
  stars?: number;
  flagReason?: string;
  // Identity fields (only included if NOT anonymous)
  submitterUserId?: string | null;
  submitter_user_id?: string | null;
  filer_user_id?: string | null;
  filerUserId?: string | null;
  submitterName?: string | null;
  filer_name?: string | null;
  filerName?: string | null;
  flatNumber?: string | null;
  flat_number?: string | null;
  mobile?: string | null;
}

export function buildGrievanceEventPayload(
  data: GrievanceEventData,
  isAnonymous: boolean
): Record<string, any> {
  const ticketNumber = data.publicId || data.public_id || data.ticket_number || data.ticketNumber || '';
  const categoryName = data.categoryName || data.category_name || data.category || 'General';
  const priority = data.priority || 'MEDIUM';
  const slaDueAt = data.slaDueAt || data.sla_due_at;
  const currentLevel = data.currentLevel ?? data.current_level ?? 1;
  const fromLevel = data.fromLevel ?? data.from_level ?? null;
  const toLevel = data.toLevel ?? data.to_level ?? null;

  if (isAnonymous) {
    // STRICT ALLOW-LIST FOR ANONYMOUS EVENTS:
    // Never include name, flat, mobile, phone, email, or user id!
    return {
      grievance_id: data.id,
      ticket_number: ticketNumber,
      title: data.title,
      priority,
      status: data.status,
      category_name: categoryName,
      sla_due_at: slaDueAt ? new Date(slaDueAt).toISOString() : null,
      current_level: currentLevel,
      from_level: fromLevel,
      to_level: toLevel,
      is_anonymous: true,
      closure_note: data.closureNote || null,
      stars: data.stars ?? null,
      flag_reason: data.flagReason || null,
    };
  }

  // ALLOW-LIST FOR NAMED EVENTS:
  return {
    grievance_id: data.id,
    ticket_number: ticketNumber,
    title: data.title,
    priority,
    status: data.status,
    category_name: categoryName,
    sla_due_at: slaDueAt ? new Date(slaDueAt).toISOString() : null,
    current_level: currentLevel,
    from_level: fromLevel,
    to_level: toLevel,
    is_anonymous: false,
    closure_note: data.closureNote || null,
    stars: data.stars ?? null,
    flag_reason: data.flagReason || null,
    // Permitted submitter references for named events
    filer_user_id: data.submitterUserId || data.submitter_user_id || data.filer_user_id || data.filerUserId || null,
    submitter_name: data.submitterName || data.filer_name || data.filerName || null,
    flat_number: data.flatNumber || data.flat_number || null,
  };
}

// ─── 2. VISITORS & WALK-INS PRIVACY BUILDER ─────────────────────────────────

export interface VisitorEventData {
  id: string;
  passCode?: string;
  visitorName?: string;
  vehicleNo?: string;
  purpose?: string;
  flatId?: string;
  flatNumber?: string;
  targetUserId?: string;
  status?: string;
  isOverstay?: boolean;
  isOverride?: boolean;
  isBlocklistAttempt?: boolean;
}

export function buildVisitorEventPayload(
  data: VisitorEventData,
  isException: boolean = false
): Record<string, any> {
  return {
    visitor_id: data.id,
    pass_code: data.passCode || null,
    flat_id: data.flatId || null,
    flat_number: data.flatNumber || null,
    target_user_id: data.targetUserId || null,
    status: data.status || 'ACTIVE',
    is_exception: isException || Boolean(data.isBlocklistAttempt || data.isOverride || data.isOverstay),
    visitor_name: data.visitorName || null,
    vehicle_no: data.vehicleNo || null,
    purpose: data.purpose || null,
  };
}

export function filterVisitorPayloadByRole(
  payload: Record<string, any>,
  role?: string,
  eventType?: string
): Record<string, any> {
  const isException =
    payload.is_exception ||
    eventType === 'VISITOR_BLOCKLIST_ATTEMPT' ||
    eventType === 'VISITOR_GUARD_OVERRIDE';

  // Privacy Rule: Visitor names reach only roles that need them (RESIDENT host, GUARD, or security exceptions)
  if (role === 'RESIDENT' || role === 'GUARD' || isException) {
    return { ...payload };
  }

  // Everyone else gets counts and exceptions
  const filtered = { ...payload };
  delete filtered.visitor_name;
  delete filtered.vehicle_no;
  filtered.visitor_count = 1;
  return filtered;
}

// ─── 3. DELIVERIES PRIVACY BUILDER ──────────────────────────────────────────

export interface DeliveryEventData {
  id: string;
  flatId?: string;
  flatNumber?: string;
  targetUserId?: string;
  vendor?: string;
  trackingRef?: string;
  packetCount?: number;
  status?: string;
  isOverdue?: boolean;
}

export function buildDeliveryEventPayload(data: DeliveryEventData): Record<string, any> {
  return {
    delivery_id: data.id,
    flat_id: data.flatId || null,
    flat_number: data.flatNumber || null,
    target_user_id: data.targetUserId || null,
    vendor: data.vendor || 'Courier',
    tracking_ref: data.trackingRef || null,
    packet_count: data.packetCount || 1,
    status: data.status || 'ARRIVED',
    is_overdue: Boolean(data.isOverdue),
  };
}

export function filterDeliveryPayloadByRole(
  payload: Record<string, any>,
  role?: string
): Record<string, any> {
  // Privacy Rule: Delivery vendor and tracking details reach only RESIDENT and GUARD; everyone else gets counts
  if (role === 'RESIDENT' || role === 'GUARD') {
    return { ...payload };
  }

  const filtered = { ...payload };
  delete filtered.vendor;
  delete filtered.tracking_ref;
  filtered.delivery_count = payload.packet_count || 1;
  return filtered;
}

// ─── 4. DOMESTIC STAFF PRIVACY BUILDER ──────────────────────────────────────

export interface StaffEventData {
  id: string;
  staffName: string;
  roleTitle?: string;
  phone?: string;
  status: string;
  hasIdProof?: boolean;
  docType?: string;
  targetUserId?: string;
}

export function buildStaffEventPayload(data: StaffEventData): Record<string, any> {
  return {
    staff_id: data.id,
    staff_name: data.staffName,
    role_title: data.roleTitle || 'Domestic Staff',
    status: data.status,
    has_id_proof: Boolean(data.hasIdProof),
    doc_type: data.docType || null,
    target_user_id: data.targetUserId || null,
  };
}

export function filterStaffPayloadByRole(
  payload: Record<string, any>,
  role?: string
): Record<string, any> {
  // Privacy Rule: Staff documents and verification details reach only Secretary/Admin
  // Raw files and IDs are NEVER broadcast. Residents and Guards receive only verified badge info.
  const filtered = { ...payload };
  if (role !== 'SECRETARY' && role !== 'SUPER_ADMIN' && role !== 'CHAIRMAN') {
    delete filtered.doc_type;
    delete filtered.has_id_proof;
  }
  return filtered;
}

// ─── 5. AMENITY BOOKINGS BUILDER ───────────────────────────────────────────

export function buildAmenityEventPayload(data: {
  id: string;
  amenityId?: string;
  amenityName?: string;
  flatId?: string;
  flatNumber?: string;
  targetUserId?: string;
  slotDate?: string;
  slotStart?: string;
  slotEnd?: string;
  feePaise?: number;
  status?: string;
  reason?: string;
}): Record<string, any> {
  return {
    booking_id: data.id,
    amenity_id: data.amenityId || null,
    amenity_name: data.amenityName || 'Amenity',
    flat_id: data.flatId || null,
    flat_number: data.flatNumber || null,
    target_user_id: data.targetUserId || null,
    slot_date: data.slotDate || null,
    slot_start: data.slotStart || null,
    slot_end: data.slotEnd || null,
    fee_paise: data.feePaise || 0,
    status: data.status || 'CONFIRMED',
    reason: data.reason || null,
  };
}

// ─── 6. BILLING BUILDER ────────────────────────────────────────────────────

export function buildBillingEventPayload(data: {
  id: string;
  receiptNo?: string;
  flatId?: string;
  flatNumber?: string;
  targetUserId?: string;
  amountPaise?: number;
  method?: string;
  variancePaise?: number;
  status?: string;
  reason?: string;
}): Record<string, any> {
  return {
    billing_entity_id: data.id,
    receipt_no: data.receiptNo || null,
    flat_id: data.flatId || null,
    flat_number: data.flatNumber || null,
    target_user_id: data.targetUserId || null,
    amount_paise: data.amountPaise || 0,
    payment_method: data.method || 'CASH',
    variance_paise: data.variancePaise || 0,
    status: data.status || 'RECORDED',
    reason: data.reason || null,
  };
}

// ─── 7. SOS BUILDER ────────────────────────────────────────────────────────

export function buildSosEventPayload(data: {
  id: string;
  type?: string;
  tier?: string;
  flatId?: string;
  flatNumber?: string;
  flat_number?: string;
  flat_id?: string;
  location?: string;
  targetUserId?: string;
  status?: string;
  isDrill?: boolean;
  severity?: string;
}): Record<string, any> {
  return {
    sos_id: data.id,
    sos_type: data.type || data.tier || 'EMERGENCY',
    tier: data.tier || 'TIER_1',
    flat_id: data.flatId || data.flat_id || null,
    flat_number: data.flatNumber || data.flat_number || null,
    location: data.location || 'Society Premises',
    target_user_id: data.targetUserId || null,
    broadcast_all_residents: true,
    status: data.status || 'ACTIVE',
    is_drill: Boolean(data.isDrill),
  };
}

// ─── 8. GUARD OPERATIONS BUILDER ───────────────────────────────────────────

export function buildGuardEventPayload(data: {
  id: string;
  incidentType?: string;
  severity?: string;
  guardId?: string;
  guardName?: string;
  shiftId?: string;
  description?: string;
}): Record<string, any> {
  return {
    incident_id: data.id,
    incident_type: data.incidentType || 'GENERAL',
    severity: data.severity || 'ATTENTION',
    guard_id: data.guardId || null,
    guard_name: data.guardName || 'Security Guard',
    shift_id: data.shiftId || null,
    description: data.description || null,
  };
}

// ─── 9. VENDOR TASKS BUILDER ───────────────────────────────────────────────

export function buildVendorEventPayload(data: {
  id: string;
  title: string;
  vendorId?: string;
  vendorName?: string;
  vendorUserId?: string;
  flatId?: string;
  flatNumber?: string;
  targetUserId?: string;
  status?: string;
  dueDate?: string;
}): Record<string, any> {
  return {
    task_id: data.id,
    title: data.title,
    vendor_id: data.vendorId || null,
    vendor_name: data.vendorName || 'Contractor',
    vendor_user_id: data.vendorUserId || null,
    flat_id: data.flatId || null,
    flat_number: data.flatNumber || null,
    target_user_id: data.targetUserId || null,
    status: data.status || 'ASSIGNED',
    due_date: data.dueDate || null,
  };
}

// ─── 10. SUPPORT MESSAGES BUILDER ──────────────────────────────────────────

export function buildSupportEventPayload(data: {
  id: string;
  subject: string;
  targetUserId?: string;
  status?: string;
  senderRole?: string;
}): Record<string, any> {
  return {
    ticket_id: data.id,
    subject: data.subject,
    target_user_id: data.targetUserId || null,
    status: data.status || 'OPEN',
    sender_role: data.senderRole || 'RESIDENT',
  };
}

// ─── 11. SECURITY & GOVERNANCE EVENTS BUILDER ──────────────────────────────

export function buildSecurityEventPayload(data: {
  id: string;
  eventType: string;
  summary: string;
  actorRole?: string;
  targetUserId?: string;
  targetUsername?: string;
  ipObscured?: string;
  deviceLabel?: string;
}): Record<string, any> {
  return {
    security_event_id: data.id,
    event_type: data.eventType,
    summary: data.summary,
    actor_role: data.actorRole || 'SUPER_ADMIN',
    target_user_id: data.targetUserId || null,
    target_username: data.targetUsername || null,
    ip_obscured: data.ipObscured || null,
    device_label: data.deviceLabel || null,
  };
}
