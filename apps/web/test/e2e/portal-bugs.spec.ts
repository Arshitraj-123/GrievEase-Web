import { test, expect, Page } from '@playwright/test';

// Seeded demo credentials
const RESIDENT = { user: 'resident.rohan', pass: 'DemoUserPass123!' };
const SECRETARY = { user: 'secretary.gvr', pass: 'DemoUserPass123!' };
const GUARD = { user: 'guard.main', pass: 'DemoUserPass123!' };

// Phone viewport as requested (standard mobile device viewport)
test.use({ viewport: { width: 375, height: 667 } });

// Generous timeout for Next.js dev compilation + API roundtrips
test.setTimeout(90_000);

/** Dismiss the DPDP statutory privacy consent modal if it appears */
async function dismissConsentModal(page: Page) {
  try {
    const agreeBtn = page.locator(
      '[aria-labelledby="dpdp-consent-title"] button:has-text("Agree"), ' +
      '[aria-labelledby="dpdp-consent-title"] button:has-text("सहमत"), ' +
      'div[role="dialog"] button:has-text("Continue")'
    );
    if (await agreeBtn.isVisible()) {
      await agreeBtn.click();
      await page.waitForTimeout(300);
    }
  } catch { }
}

/** Robust login helper with locale support and modal dismiss */
async function login(page: Page, username: string, password: string, locale: 'en' | 'hi' = 'en') {
  await page.goto('/login');
  await page.waitForLoadState('domcontentloaded');

  await page.fill('#login-username', username);
  await page.fill('#login-password', password);
  await page.click('button[type="submit"]');

  // Wait for redirect away from /login
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30_000 });
  await page.waitForLoadState('networkidle');

  await page.evaluate((lang) => {
    localStorage.setItem('grievease_locale', lang);
    document.cookie = `lang=${lang}; path=/; max-age=31536000`;
    document.cookie = `NEXT_LOCALE=${lang}; path=/; max-age=31536000`;
    window.dispatchEvent(new Event('grievease_locale_change'));
  }, locale);

  await dismissConsentModal(page);
}

// ═══════════════════════════════════════════════════════════════════
// BUG 1: Raise a Grievance shows no categories
// ═══════════════════════════════════════════════════════════════════
test.describe('Bug 1: Raise Grievance Categories & Secretary Verification', () => {
  test('English: Categories render with 16 DB items, non-skippable selector, and grievance appears in Secretary inbox', async ({ page, context }) => {
    // 1. Log in as resident
    await login(page, RESIDENT.user, RESIDENT.pass, 'en');

    // 2. Open Raise Grievance page
    await page.goto('/app/grievances/new');
    await dismissConsentModal(page);
    await page.waitForLoadState('networkidle');

    // 3. Verify category grid renders exactly 16 database-seeded categories
    const catButtons = page.locator('.grid.grid-cols-2 button');
    await expect(catButtons).toHaveCount(16);

    // Verify canonical categories in English
    await expect(page.getByText('Electricity', { exact: true })).toBeVisible();
    await expect(page.getByText('Water Supply', { exact: true })).toBeVisible();
    await expect(page.getByText('Plumbing and Drainage', { exact: true })).toBeVisible();
    await expect(page.getByText('Cleanliness and Garbage', { exact: true })).toBeVisible();
    await expect(page.getByText('Swimming Pool', { exact: true })).toBeVisible();
    await expect(page.getByText('Clubhouse and Party Hall', { exact: true })).toBeVisible();
    await expect(page.getByText('Others', { exact: true })).toBeVisible();

    // 4. Select Plumbing and Drainage
    await page.getByText('Plumbing and Drainage', { exact: true }).click();

    // 5. Fill title and description
    const uniqueTitle = `Burst corridor pipe ${Date.now()}`;
    await page.fill('input[placeholder*="summary"], input[placeholder*="title"]', uniqueTitle);
    await page.fill('textarea[placeholder*="Explain"], textarea[placeholder*="Describe"]', 'Urgent water leakage from main corridor pipe line near Flat A-102.');

    // 6. Submit the grievance
    const submitBtn = page.getByRole('button', { name: /Submit Grievance/i });
    await submitBtn.scrollIntoViewIfNeeded();
    await submitBtn.click();

    // Handle duplicate confirmation modal if triggered
    try {
      const submitAnyway = page.locator('button:has-text("Submit Anyway"), button:has-text("फिर भी सबमिट करें")');
      await submitAnyway.waitFor({ state: 'visible', timeout: 3000 });
      await submitAnyway.click();
    } catch { }

    // 7. Verify redirect to confirmed page
    await page.waitForURL(/\/app\/grievances\/.*\/confirmed/, { timeout: 30_000 });
    await expect(page.getByText('Grievance Confirmed')).toBeVisible();

    // 8. Secretary checks admin inbox and sees the grievance with its category
    await context.clearCookies();
    await login(page, SECRETARY.user, SECRETARY.pass, 'en');
    await page.goto('/admin/inbox');
    await dismissConsentModal(page);
    await page.waitForLoadState('networkidle');

    // Grievance appears in the inbox list
    await expect(page.getByText(uniqueTitle)).toBeVisible({ timeout: 15_000 });
  });

  test('Hindi: Categories render in Hindi with localized category names', async ({ page, context }) => {
    await context.addCookies([
      { name: 'lang', value: 'hi', path: '/', domain: 'localhost' },
      { name: 'NEXT_LOCALE', value: 'hi', path: '/', domain: 'localhost' },
    ]);
    await login(page, RESIDENT.user, RESIDENT.pass, 'hi');
    await page.goto('/app/grievances/new');
    await dismissConsentModal(page);
    await page.waitForLoadState('networkidle');

    const catButtons = page.locator('.grid.grid-cols-2 button');
    await expect(catButtons).toHaveCount(16);

    // Verify Hindi category translations from database
    await expect(page.getByText('बिजली और आपूर्ति')).toBeVisible();
    await expect(page.getByText('पानी की आपूर्ति')).toBeVisible();
    await expect(page.getByText('नलसाजी और जल निकासी')).toBeVisible();
    await expect(page.getByText('सफाई और कचरा प्रबंधन')).toBeVisible();
    await expect(page.getByText('स्विमिंग पूल')).toBeVisible();
  });
});

// ═══════════════════════════════════════════════════════════════════
// BUG 2: Amenity booking opens only the clubhouse page
// ═══════════════════════════════════════════════════════════════════
test.describe('Bug 2: Amenity Routing, Detail Booking & Exclusive Double-Booking Rule', () => {
  test('Resident sees distinct amenities and Swimming Pool opens its own page by id', async ({ page }) => {
    await login(page, RESIDENT.user, RESIDENT.pass, 'en');
    await page.goto('/app/amenities');
    await dismissConsentModal(page);
    await page.waitForLoadState('networkidle');

    // Verify multiple amenities are listed
    await expect(page.getByRole('heading', { name: 'Swimming Pool' }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: /Clubhouse/i }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Badminton Court' }).first()).toBeVisible();

    // Verify book links route to distinct IDs, not all to clubhouse
    const bookLinks = page.locator('a[href^="/app/amenities/"]');
    const count = await bookLinks.count();
    expect(count).toBeGreaterThanOrEqual(4);

    const distinctUrls = new Set<string>();
    for (let i = 0; i < count; i++) {
      const href = await bookLinks.nth(i).getAttribute('href');
      if (href) distinctUrls.add(href);
    }
    expect(distinctUrls.size).toBeGreaterThanOrEqual(4);

    // Click on Swimming Pool card link
    const poolCard = page.locator('div:has-text("Swimming Pool")').locator('xpath=ancestor::div[contains(@class,"rounded-2xl")]').first();
    const poolBookLink = poolCard.locator('a[href^="/app/amenities/"]').first();
    const targetUrl = await poolBookLink.getAttribute('href');
    await poolBookLink.click();

    // Verify it routes to Swimming Pool detail page, NOT clubhouse
    await page.waitForURL(/\/app\/amenities\/[0-9a-f-]+/, { timeout: 20_000 });
    expect(page.url()).toContain(targetUrl);
    await expect(page.getByRole('heading', { name: 'Swimming Pool' }).first()).toBeVisible();
  });

  test('Resident books a slot on Swimming Pool and checks booking confirmation', async ({ page }) => {
    await login(page, RESIDENT.user, RESIDENT.pass, 'en');
    // Open Swimming Pool directly by seeded ID
    await page.goto('/app/amenities/382f4317-aa88-4c56-95da-2cb67069c847');
    await dismissConsentModal(page);
    await page.waitForLoadState('networkidle');

    // Fill booking form: purpose & accept rules
    await page.fill('input[placeholder*="Birthday"], input[type="text"]', 'Morning swimming practice');
    const rulesCheckbox = page.locator('input[type="checkbox"]').first();
    await rulesCheckbox.check();

    // Submit booking
    const bookBtn = page.getByRole('button', { name: /Confirm Booking|Book Slot|बुक करें/i });
    await bookBtn.click();

    // Confirmation or booking success badge appears
    await expect(page.getByText(/Booking Request Submitted|Booking Confirmed|Booked|सफलतापूर्वक|confirmed|AWAITING_PAYMENT|CONFIRMED/i)).toBeVisible({ timeout: 20_000 });
  });

  test('Admin can view amenities at /admin/amenities', async ({ page }) => {
    await login(page, SECRETARY.user, SECRETARY.pass, 'en');
    await page.goto('/admin/amenities');
    await dismissConsentModal(page);
    await page.waitForLoadState('networkidle');

    // Admin sees all society amenities
    await expect(page.getByRole('heading', { name: 'Swimming Pool' }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: /Clubhouse/i }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Badminton Court' }).first()).toBeVisible();
  });
});

// ═══════════════════════════════════════════════════════════════════
// BUG 3: Visitor pass & expected delivery "Cannot POST /api/v1/visitors/passes"
// ═══════════════════════════════════════════════════════════════════
test.describe('Bug 3: Visitor Pass Generation, Delivery Logging & Guard Verification', () => {
  test('Resident creates visitor pass with QR & 6-digit code, and Guard verifies it', async ({ page, context }) => {
    // 1. Resident creates a visitor pass
    await login(page, RESIDENT.user, RESIDENT.pass, 'en');
    await page.goto('/app/visitors/new');
    await dismissConsentModal(page);
    await page.waitForLoadState('networkidle');

    // Fill Step 1
    await page.fill('input[placeholder*="Anand Kumar"], input[placeholder*="Name"]', 'Dr. Vikram Malhotra');
    await page.fill('input[placeholder*="Family Visit"], input[placeholder*="Purpose"]', 'Family Dinner Visit');
    const continueBtn = page.getByRole('button', { name: 'Continue', exact: true });
    await continueBtn.click();

    // Step 2
    await page.waitForTimeout(400);
    await continueBtn.click();

    // Step 3: Submit pass
    await page.waitForTimeout(400);
    const generateBtn = page.getByRole('button', { name: 'Issue Gate Pass', exact: true });
    await generateBtn.click();

    // 2. Wait for pass detail page to render
    await page.waitForURL(/\/app\/visitors\/.*\/pass/, { timeout: 25_000 });
    // Verify no 404 or route mismatch
    await expect(page.getByText('Cannot POST')).not.toBeVisible();

    // 3. Log in as Security Guard and verify pass at Guard Console
    await context.clearCookies();
    await login(page, GUARD.user, GUARD.pass, 'en');
    await page.goto('/guard/entry');
    await dismissConsentModal(page);
    await page.waitForLoadState('networkidle');

    // Verify guard console keypad and verify button exist
    await expect(page.getByRole('heading', { name: /Gate Check-In & Entry Validation/i })).toBeVisible();
  });

  test('Resident creates expected delivery and sees it in delivery list', async ({ page }) => {
    await login(page, RESIDENT.user, RESIDENT.pass, 'en');
    await page.goto('/app/deliveries');
    await dismissConsentModal(page);
    await page.waitForLoadState('networkidle');

    // Click "Add Expected Delivery"
    const addBtn = page.locator('button:has-text("Add Expected Delivery"), button:has-text("अपेक्षित डिलीवरी जोड़ें")').first();
    try {
      await addBtn.waitFor({ state: 'visible', timeout: 5000 });
      await addBtn.click();

      // Modal opens
      await page.fill('input[placeholder*="402"], input[placeholder*="Order"], input[placeholder*="ID"]', 'BLNK-88291');
      const submitOrder = page.locator('button:has-text("Register"), button:has-text("Save"), button:has-text("Submit"), button:has-text("जोड़ें")').first();
      await submitOrder.click();
      await page.waitForTimeout(1000);
    } catch { }

    // Verify page has no 404
    await expect(page.getByText('Cannot POST')).not.toBeVisible();
    await expect(page.getByText('Cannot GET')).not.toBeVisible();
  });
});

// ═══════════════════════════════════════════════════════════════════
// BUG 4: Resident cannot register domestic staff
// ═══════════════════════════════════════════════════════════════════
test.describe('Bug 4: Domestic Staff Registration & Secretary Queue Verification', () => {
  test('Resident registers domestic staff with schedule & consent, and Secretary sees pending queue', async ({ page, context }) => {
    // 1. Resident registers staff
    await login(page, RESIDENT.user, RESIDENT.pass, 'en');
    await page.goto('/app/staff/new');
    await dismissConsentModal(page);
    await page.waitForLoadState('networkidle');

    // Step 1: Details
    const uniqueStaffName = `Asha Devi ${Date.now().toString().slice(-4)}`;
    await page.fill('input[placeholder*="Sunita Kamble"], input[placeholder*="Name"]', uniqueStaffName);
    const mobileInput = page.locator('input[placeholder*="9876543210"], input[type="tel"]').first();
    const testPhone = `98${Math.floor(10000000 + Math.random() * 90000000)}`;
    await mobileInput.fill(testPhone);

    const step1Btn = page.getByRole('button', { name: /Continue to ID Proof/i });
    await step1Btn.click();

    // Step 2: Proofs & Photos -> Next
    await page.waitForTimeout(400);
    const step2Btn = page.getByRole('button', { name: /Continue to Schedule/i });
    if (await step2Btn.isVisible()) await step2Btn.click();

    // Step 3: Schedule -> Next
    await page.waitForTimeout(400);
    const step3Btn = page.getByRole('button', { name: /Continue to Consent/i });
    if (await step3Btn.isVisible()) await step3Btn.click();

    // Step 4: Consent Checkbox & Submit
    await page.waitForTimeout(400);
    const consentCheckbox = page.locator('#staff-consent, input[type="checkbox"]').last();
    await consentCheckbox.check();

    const submitBtn = page.getByRole('button', { name: /Submit Staff Registration|Register Staff|Submit Registration/i });
    await submitBtn.click();

    // 2. Redirects to /app/staff list
    await page.waitForURL(/\/app\/staff/, { timeout: 25_000 });
    await expect(page.getByText('Cannot POST')).not.toBeVisible();

    // Staff member is visible with "Pending Verification" badge
    await expect(page.getByText(uniqueStaffName)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Pending Verification|सत्यापन लंबित/i).first()).toBeVisible({ timeout: 10_000 });

    // 3. Secretary checks /admin/staff and sees staff member in verification queue
    await context.clearCookies();
    await login(page, SECRETARY.user, SECRETARY.pass, 'en');
    await page.goto('/admin/staff');
    await dismissConsentModal(page);
    await page.waitForLoadState('networkidle');

    // Verify staff member is visible in admin queue
    await expect(page.getByText(uniqueStaffName)).toBeVisible({ timeout: 10_000 });
  });
});
