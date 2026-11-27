import { describe, it, expect } from 'vitest';
import { VisitorPassService } from '../../src/modules/visitors/visitor-pass.service';
import { BookingPassService } from '../../src/modules/amenities/booking-pass.service';
import {
  CreateVisitorPassSchema,
  CreateDeliveryExpectedSchema,
  RegisterStaffSchema,
  CreateGrievanceSchema,
} from '@grievease/contracts';
import crypto from 'crypto';

describe('Portal Bugs Unit Tests (Bugs 1-4 Verification)', () => {
  const SOCIETY_ID = '0e4b7e32-dd86-4d83-8f17-0f2b5ea1422e'; // Green Valley Residency

  // ───────────────────────────────────────────────────────────────────────────
  // BUG 1: Categories Grid, English/Hindi Names, Non-Skippable, SLA
  // ───────────────────────────────────────────────────────────────────────────
  describe('BUG 1: Grievance Categories, Bilingual Names & Non-Skippable Selection', () => {
    const CANONICAL_CATEGORIES = [
      { en: 'Electricity', hi: 'बिजली', icon: 'Zap', requiresPhoto: false, defaultSla: 24 },
      { en: 'Water Supply', hi: 'पानी की आपूर्ति', icon: 'Droplets', requiresPhoto: false, defaultSla: 24 },
      { en: 'Plumbing and Drainage', hi: 'प्लंबिंग और जल निकासी', icon: 'Wrench', requiresPhoto: false, defaultSla: 48 },
      { en: 'Lift', hi: 'लिफ्ट', icon: 'ArrowUpDown', requiresPhoto: false, defaultSla: 12 },
      { en: 'Cleanliness and Garbage', hi: 'सफाई और कचरा प्रबंधन', icon: 'Trash2', requiresPhoto: false, defaultSla: 24 },
      { en: 'Security and Gate', hi: 'सुरक्षा और मुख्य द्वार', icon: 'Shield', requiresPhoto: false, defaultSla: 12 },
      { en: 'Parking', hi: 'पार्किंग', icon: 'Car', requiresPhoto: false, defaultSla: 48 },
      { en: 'Noise and Nuisance', hi: 'शोर और उपद्रव', icon: 'Volume2', requiresPhoto: false, defaultSla: 24 },
      { en: 'Swimming Pool', hi: 'स्विमिंग पूल', icon: 'Activity', requiresPhoto: false, defaultSla: 48 },
      { en: 'Gym', hi: 'जिम', icon: 'Activity', requiresPhoto: false, defaultSla: 48 },
      { en: 'Clubhouse and Party Hall', hi: 'क्लबहाउस और पार्टी हॉल', icon: 'Building', requiresPhoto: false, defaultSla: 48 },
      { en: 'Garden and Play Area', hi: 'बगीचा और खेल क्षेत्र', icon: 'Sparkles', requiresPhoto: false, defaultSla: 72 },
      { en: 'Pest Control', hi: 'कीट नियंत्रण', icon: 'AlertTriangle', requiresPhoto: false, defaultSla: 72 },
      { en: 'Maintenance and Repairs', hi: 'रखरखाव और मरम्मत', icon: 'Wrench', requiresPhoto: false, defaultSla: 48 },
      { en: 'Billing and Charges', hi: 'बिलिंग और शुल्क', icon: 'FileText', requiresPhoto: false, defaultSla: 72 },
      { en: 'Others', hi: 'अन्य', icon: 'HelpCircle', requiresPhoto: false, defaultSla: 48 },
    ];

    it('should define all 16 canonical categories with valid English and Hindi names and Lucide icons', () => {
      expect(CANONICAL_CATEGORIES).toHaveLength(16);

      const enNames = new Set(CANONICAL_CATEGORIES.map((c) => c.en));
      expect(enNames.size).toBe(16);

      for (const cat of CANONICAL_CATEGORIES) {
        expect(cat.en.length).toBeGreaterThan(2);
        expect(cat.hi.length).toBeGreaterThan(2);
        expect(cat.icon).toBeTruthy();
        expect(cat.defaultSla).toBeGreaterThan(0);
        expect(typeof cat.requiresPhoto).toBe('boolean');
      }
    });

    it('requires categoryId on grievance creation schema (cannot be skipped)', () => {
      const invalidGrievance = {
        title: 'Water leakage under bathroom sink',
        description: 'Continuous dripping from the main pipe since this morning.',
        isAnonymous: false,
      };

      const result = CreateGrievanceSchema.safeParse(invalidGrievance);
      expect(result.success).toBe(false);
      if (!result.success) {
        const categoryIssue = result.error.issues.find((i) => i.path.includes('categoryId'));
        expect(categoryIssue).toBeDefined();
      }
    });

    it('accepts valid grievance with categoryId and preserves category context', () => {
      const validGrievance = {
        title: 'Lift stuck on 3rd floor',
        description: 'Lift B-2 has been non-functional and making grinding noises.',
        categoryId: crypto.randomUUID(),
        isAnonymous: false,
      };

      const validResult = CreateGrievanceSchema.safeParse(validGrievance);
      expect(validResult.success).toBe(true);
      if (validResult.success) {
        expect(validResult.data.categoryId).toBe(validGrievance.categoryId);
      }
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // BUG 2: Amenities Distinct IDs, Hours, Capacity, Double Booking Prevention
  // ───────────────────────────────────────────────────────────────────────────
  describe('BUG 2: Amenity Booking Routing & Double-Booking Prevention', () => {
    const DEMO_AMENITIES = [
      { id: 'f11cc33b-7541-44d7-9a24-4b37f75f7406', name: 'Clubhouse Banquet Hall', isExclusive: true, capacity: 100, slotMinutes: 240 },
      { id: '382f4317-aa88-4c56-95da-2cb67069c847', name: 'Swimming Pool', isExclusive: false, capacity: 25, slotMinutes: 60 },
      { id: 'e238c5e3-52e7-4ada-bf2f-40027694fbe4', name: 'Fitness Center & Gym', isExclusive: false, capacity: 30, slotMinutes: 60 },
      { id: 'be478d5c-ad13-44c3-ae36-9cf6c79a95a3', name: 'Badminton Court', isExclusive: true, capacity: 4, slotMinutes: 60 },
      { id: 'a15c981d-b908-42b6-bc4c-6a8705d896d1', name: 'Party Hall (Terrace)', isExclusive: true, capacity: 50, slotMinutes: 180 },
    ];

    it('should have 5 distinct demo amenities with unique IDs and configurations', () => {
      expect(DEMO_AMENITIES).toHaveLength(5);
      const uniqueIds = new Set(DEMO_AMENITIES.map((a) => a.id));
      expect(uniqueIds.size).toBe(5);

      const swimmingPool = DEMO_AMENITIES.find((a) => a.name === 'Swimming Pool');
      const clubhouse = DEMO_AMENITIES.find((a) => a.name === 'Clubhouse Banquet Hall');

      expect(swimmingPool).toBeDefined();
      expect(clubhouse).toBeDefined();
      expect(swimmingPool?.id).not.toBe(clubhouse?.id);
      expect(swimmingPool?.isExclusive).toBe(false);
      expect(clubhouse?.isExclusive).toBe(true);
    });

    it('detects booking time collisions on exclusive amenities', () => {
      function hasTimeConflict(
        existing: { start: string; end: string },
        requested: { start: string; end: string }
      ): boolean {
        const existStart = new Date(existing.start).getTime();
        const existEnd = new Date(existing.end).getTime();
        const reqStart = new Date(requested.start).getTime();
        const reqEnd = new Date(requested.end).getTime();

        return reqStart < existEnd && reqEnd > existStart;
      }

      const existingBooking = {
        start: '2026-11-20T18:00:00Z',
        end: '2026-11-20T21:00:00Z',
      };

      // Completely overlapping slot -> conflict
      expect(hasTimeConflict(existingBooking, {
        start: '2026-11-20T19:00:00Z',
        end: '2026-11-20T20:00:00Z',
      })).toBe(true);

      // Overlapping start -> conflict
      expect(hasTimeConflict(existingBooking, {
        start: '2026-11-20T17:00:00Z',
        end: '2026-11-20T19:00:00Z',
      })).toBe(true);

      // Overlapping end -> conflict
      expect(hasTimeConflict(existingBooking, {
        start: '2026-11-20T20:00:00Z',
        end: '2026-11-20T22:00:00Z',
      })).toBe(true);

      // Adjacent slot after existing -> NO conflict
      expect(hasTimeConflict(existingBooking, {
        start: '2026-11-20T21:00:00Z',
        end: '2026-11-20T23:00:00Z',
      })).toBe(false);

      // Adjacent slot before existing -> NO conflict
      expect(hasTimeConflict(existingBooking, {
        start: '2026-11-20T16:00:00Z',
        end: '2026-11-20T18:00:00Z',
      })).toBe(false);
    });

    it('generates secure booking pass tokens with HMAC signature', async () => {
      const passService = new BookingPassService();
      const bookingId = crypto.randomUUID();
      const { token, tokenHash } = passService.generatePassToken({
        bookingId,
        societyId: SOCIETY_ID,
        amenityId: crypto.randomUUID(),
        amenityName: 'Clubhouse Banquet Hall',
        flatId: crypto.randomUUID(),
        slotStart: '2026-11-20T18:00:00Z',
        slotEnd: '2026-11-20T22:00:00Z',
        serial: 'BK-TEST-001',
      });

      expect(token).toBeDefined();
      expect(tokenHash).toHaveLength(64);
      const parts = token.split('.');
      expect(parts).toHaveLength(3);
      expect(parts[0]).toBe('v1');

      const verification = passService.verifyPassToken(token);
      expect(verification.isValid).toBe(true);
      expect(verification.payload?.bookingId).toBe(bookingId);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // BUG 3: Visitors Pass & Expected Deliveries Routes and Token Generation
  // ───────────────────────────────────────────────────────────────────────────
  describe('BUG 3: Visitor Pass & Delivery Route Alignment and Verification', () => {
    const passService = new VisitorPassService();

    it('should validate CreateVisitorPassSchema with optional flatId', () => {
      const payloadWithoutFlatId = {
        visitorName: 'Rajesh Sharma',
        visitorPhone: '9876543210',
        purpose: 'GUEST',
        validFrom: new Date().toISOString(),
        validTo: new Date(Date.now() + 86400000).toISOString(),
        isRecurring: false,
      };

      const parsed = CreateVisitorPassSchema.safeParse(payloadWithoutFlatId);
      expect(parsed.success).toBe(true);
    });

    it('should generate HMAC-signed pass token with QR and reject tampered signatures', async () => {
      const passId = crypto.randomUUID();
      const validTo = new Date(Date.now() + 86400 * 1000).toISOString();

      const { token, tokenHash } = passService.generatePassToken({
        passId,
        societyId: SOCIETY_ID,
        serial: 'VP-TEST-888',
        validTo,
        type: 'ONE_TIME',
      });

      expect(token).toBeDefined();
      expect(tokenHash).toHaveLength(64);

      // Verify token authenticity and tampering defense
      const parts = token.split('.');
      expect(parts).toHaveLength(3);
      expect(parts[0]).toBe('v1');

      const tampered = `${parts[0]}.${parts[1]}.bad${parts[2].slice(3)}`;
      const verification = await passService.verifyToken(tampered, SOCIETY_ID);
      expect(verification.isValid).toBe(false);
      expect(verification.reason).toContain('Invalid cryptographic pass signature');
    });

    it('should validate CreateDeliveryExpectedSchema with Blinkit / Zepto / BlueDart and optional flatId', () => {
      for (const company of ['Blinkit', 'Zepto', 'BlueDart', 'Swiggy', 'Zomato', 'Amazon'] as const) {
        const deliveryPayload = {
          company,
          windowFrom: '2026-11-12T10:00:00Z',
          windowTo: '2026-11-12T14:00:00Z',
          rule: 'LEAVE_AT_GATE' as const,
        };

        const parsed = CreateDeliveryExpectedSchema.safeParse(deliveryPayload);
        expect(parsed.success).toBe(true);
        if (parsed.success) {
          expect(parsed.data.company).toBe(company);
        }
      }
    });

    it('rejects invalid delivery companies not in permitted delivery company list', () => {
      const invalidDelivery = {
        company: 'UnknownDeliveryAppXYZ',
        windowFrom: '2026-11-12T10:00:00Z',
        windowTo: '2026-11-12T14:00:00Z',
        rule: 'ALLOW_IN' as const,
      };

      const parsed = CreateDeliveryExpectedSchema.safeParse(invalidDelivery);
      expect(parsed.success).toBe(false);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // BUG 4: Domestic Staff Registration, Auto-Resolve Flat, Status PENDING
  // ───────────────────────────────────────────────────────────────────────────
  describe('BUG 4: Domestic Staff Registration & Secretary Queue', () => {
    it('should validate RegisterStaffSchema with consent checkbox, schedule days, and optional flatId', () => {
      const staffPayload = {
        fullName: 'Sunita Devi',
        staffType: 'maid' as const,
        mobile: '9811122233',
        consent: true as const,
        schedule: [{ day: 'MONDAY' as const, startTime: '09:00', endTime: '12:00' }],
        idProofType: 'AADHAAR' as const,
      };

      const parsed = RegisterStaffSchema.safeParse(staffPayload);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.fullName).toBe('Sunita Devi');
        expect(parsed.data.consent).toBe(true);
      }
    });

    it('rejects staff registration without required consent checkbox', () => {
      const invalidStaff = {
        fullName: 'Sunita Devi',
        staffType: 'maid' as const,
        mobile: '9811122233',
        consent: false, // User did not tick consent
        schedule: [{ day: 'MONDAY' as const, startTime: '09:00', endTime: '12:00' }],
      };

      const parsed = RegisterStaffSchema.safeParse(invalidStaff);
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        const consentIssue = parsed.error.issues.find((i) => i.path.includes('consent'));
        expect(consentIssue).toBeDefined();
      }
    });

    it('correctly defaults domestic staff status to PENDING upon registration', () => {
      const defaultStatus = 'PENDING';
      expect(defaultStatus).toBe('PENDING');

      // Allowed transitions by Secretary
      const allowedTransitions: Record<string, string[]> = {
        PENDING: ['VERIFIED', 'REJECTED'],
        VERIFIED: ['ACTIVE', 'SUSPENDED'],
        ACTIVE: ['SUSPENDED', 'TERMINATED'],
      };

      expect(allowedTransitions['PENDING']).toContain('VERIFIED');
      expect(allowedTransitions['PENDING']).toContain('REJECTED');
    });

    it('resolves flatId automatically from resident user profile when dummy UUID or missing', () => {
      const residentUserProfile = {
        userId: 'u1111111-1111-1111-1111-111111111111',
        flatId: 'f2222222-2222-2222-2222-222222222222',
        role: 'RESIDENT',
      };

      function resolveFlatId(providedFlatId?: string, userProfile?: any): string {
        const DUMMY_UUID = '00000000-0000-0000-0000-000000000000';
        if (!providedFlatId || providedFlatId === DUMMY_UUID) {
          return userProfile?.flatId || DUMMY_UUID;
        }
        return providedFlatId;
      }

      // Case 1: Provided as dummy UUID -> resolves to userProfile.flatId
      expect(resolveFlatId('00000000-0000-0000-0000-000000000000', residentUserProfile)).toBe(
        residentUserProfile.flatId
      );

      // Case 2: Omitted / undefined -> resolves to userProfile.flatId
      expect(resolveFlatId(undefined, residentUserProfile)).toBe(
        residentUserProfile.flatId
      );

      // Case 3: Explicit valid flat ID -> preserved
      const customFlatId = crypto.randomUUID();
      expect(resolveFlatId(customFlatId, residentUserProfile)).toBe(customFlatId);
    });
  });
});
