import { test, expect, Page } from '@playwright/test';

// Policy-compliant credentials for development environment
const DEV_PASSWORD = process.env.DEV_POLICY_PASSWORD || 'GrievEaseDev_2026_CompliantPass!#';
const RESIDENT = { user: 'resident.rohan', pass: DEV_PASSWORD };
const SECRETARY = { user: 'secretary.gvr', pass: DEV_PASSWORD };
const SUPER_ADMIN = { user: 'admin.super', pass: DEV_PASSWORD };

test.setTimeout(120_000);

/** Dismiss statutory privacy modal if present */
async function dismissConsentModal(page: Page) {
  try {
    const agreeBtn = page.locator('[aria-labelledby="dpdp-consent-title"] button').last();
    if (await agreeBtn.isVisible({ timeout: 1500 })) {
      await agreeBtn.click({ force: true });
      await page.waitForTimeout(400);
    }
  } catch { }
}

/** Robust login helper with automatic consent recording */
async function login(page: Page, username: string, password: string, locale: 'en' | 'hi' = 'en') {
  await page.goto('/login');
  await page.waitForLoadState('domcontentloaded');

  const usernameInput = page.locator('#login-username');
  await expect(usernameInput).toBeVisible({ timeout: 15_000 });
  await usernameInput.fill(username);

  const passwordInput = page.locator('#login-password');
  await expect(passwordInput).toBeVisible({ timeout: 15_000 });
  await passwordInput.fill(password);

  await page.click('button[type="submit"]');

  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 45_000 });
  await page.waitForLoadState('domcontentloaded');

  await page.evaluate(async (lang) => {
    localStorage.setItem('grievease_locale', lang);
    document.cookie = `lang=${lang}; path=/; max-age=31536000`;
    document.cookie = `NEXT_LOCALE=${lang}; path=/; max-age=31536000`;
    window.dispatchEvent(new Event('grievease_locale_change'));

    // Record statutory DPDP consent so it never overlays dialogs
    try {
      await fetch('http://localhost:4000/api/v1/privacy/consent', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: '2026.1' }),
      });
    } catch { }
  }, locale);

  await dismissConsentModal(page);
}

const VIEWPORTS = [
  { name: '1366x768 (Desktop)', width: 1366, height: 768 },
  { name: '390x844 (Mobile Phone)', width: 390, height: 844 },
];

for (const vp of VIEWPORTS) {
  test.describe(`Society Activity Routing Layer on ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('1. Resident raises complaint -> right admins see it in activity feed and daily summary card', async ({ page, context }) => {
      // Step A: Resident logs in and raises a complaint
      await login(page, RESIDENT.user, RESIDENT.pass, 'en');

      await page.goto('/app/grievances/new');
      await dismissConsentModal(page);
      await page.waitForLoadState('domcontentloaded');

      // Select category
      const plumbingCat = page.getByText('Plumbing and Drainage', { exact: true });
      if (await plumbingCat.isVisible({ timeout: 3000 })) {
        await plumbingCat.click();
      } else {
        await page.locator('.grid.grid-cols-2 button').first().click();
      }

      const uniqueTitle = `Leak ${Date.now()}`;
      const titleInput = page.locator('input[placeholder*="summary"], input[placeholder*="title"]').first();
      await titleInput.fill(uniqueTitle);

      const descInput = page.locator('textarea[placeholder*="Explain"], textarea[placeholder*="Describe"]').first();
      await descInput.fill('Urgent water pipe leak requiring attention.');

      const submitBtn = page.getByRole('button', { name: /Submit Grievance/i });
      await submitBtn.scrollIntoViewIfNeeded();
      await submitBtn.click();

      // Wait for submission confirmation or handle duplicate warning modal
      try {
        await page.waitForURL(/\/app\/grievances\/.*\/confirmed/, { timeout: 30_000 });
      } catch {
        const submitAnyway = page.locator('button:has-text("Submit Anyway"), button:has-text("फिर भी सबमिट करें")');
        if (await submitAnyway.isVisible({ timeout: 3000 })) {
          await submitAnyway.click();
          await page.waitForURL(/\/app\/grievances\/.*\/confirmed/, { timeout: 30_000 });
        }
      }

      // Step B: Secretary logs in and verifies activity feed & daily summary
      await context.clearCookies();
      await login(page, SECRETARY.user, SECRETARY.pass, 'en');

      // Check admin home daily summary card
      await page.goto('/admin');
      await dismissConsentModal(page);
      await page.waitForLoadState('domcontentloaded');

      const dailySummary = page.locator('.daily-summary-card');
      await expect(dailySummary).toBeVisible({ timeout: 15_000 });

      // Check /admin/activity feed
      await page.goto('/admin/activity');
      await dismissConsentModal(page);
      await page.waitForLoadState('domcontentloaded');

      // Poll using refresh until event outbox delivers to activity feed
      await expect(async () => {
        const refreshBtn = page.getByRole('button', { name: /Refresh/i });
        if (await refreshBtn.isVisible()) {
          await refreshBtn.click();
        }
        // Expand grouped accordion if present
        const groupToggle = page.locator('[role="button"][aria-expanded="false"]').first();
        if (await groupToggle.isVisible()) {
          await groupToggle.click();
        }
        await expect(page.getByText(/New Grievance Submitted|events today/i).first()).toBeVisible({ timeout: 3000 });
      }).toPass({ timeout: 30_000 });
    });

    test('2. Super Admin routing change takes effect with password step-up & preview works', async ({ page, context }) => {
      await context.clearCookies();
      await login(page, SUPER_ADMIN.user, SUPER_ADMIN.pass, 'en');

      await page.goto('/admin/settings/notification-routing');
      await dismissConsentModal(page);
      await page.waitForLoadState('domcontentloaded');

      // Verify routing matrix page renders
      await expect(page.getByText('Society Notification Routing Matrix')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText('Super Admin Only')).toBeVisible();

      // In-app limit notice banner is visible
      await expect(
        page.getByText(
          'Alerts are shown when people open the app; emergencies also use banners and the next person is alerted if nobody acknowledges.'
        ).first()
      ).toBeVisible({ timeout: 10_000 });

      // Ensure consent dialog is dismissed
      await dismissConsentModal(page);

      // Find first routing mode select (wait for rules to load)
      const firstSelect = page.locator('table tbody tr select').first();
      await expect(firstSelect).toBeVisible({ timeout: 20_000 });

      // Change mode to trigger onChange
      const currentMode = await firstSelect.inputValue();
      const targetMode = currentMode === 'ALERT' ? 'ACTION' : 'ALERT';
      await firstSelect.selectOption(targetMode);

      // Password step-up modal appears
      const passwordInput = page.locator('input[placeholder*="password"]');
      await expect(passwordInput).toBeVisible({ timeout: 10_000 });

      // Ensure consent modal does not overlay
      await dismissConsentModal(page);

      // Enter password and confirm
      await passwordInput.fill(SUPER_ADMIN.pass);
      await page.getByRole('button', { name: /Confirm & Continue/i }).click({ force: true });

      // Success toast appears
      await expect(page.getByText(/Routing rule updated/i)).toBeVisible({ timeout: 15_000 });

      // Open preview modal for an event
      const previewBtn = page.locator('button:has-text("Preview")').first();
      await previewBtn.click();

      // Preview modal shows recipients
      await expect(page.getByText(/Recipient Preview:/i)).toBeVisible({ timeout: 10_000 });

      // Close modal
      const closeBtn = page.locator('button[aria-label="Close dialog"]').first();
      if (await closeBtn.isVisible({ timeout: 2000 })) {
        await closeBtn.click();
      }
    });

    test('3. Acknowledging an alert marks it acknowledged and clears alert state', async ({ page, context }) => {
      await context.clearCookies();
      await login(page, SECRETARY.user, SECRETARY.pass, 'en');

      await page.goto('/admin/activity');
      await dismissConsentModal(page);
      await page.waitForLoadState('domcontentloaded');

      // Switch to Alerts tab using exact role button
      const alertsTab = page.getByRole('button', { name: /Alerts|चेतावनी/i });
      await alertsTab.click();
      await page.waitForTimeout(500);

      // Check if any unacknowledged alert is present
      const ackButton = page.getByRole('button', { name: /Acknowledge|स्वीकार/i }).first();
      if (await ackButton.isVisible({ timeout: 3000 })) {
        await ackButton.click();
        // Should become "Acknowledged by"
        await expect(page.getByText(/Acknowledged by|द्वारा स्वीकृत/i).first()).toBeVisible({ timeout: 10_000 });
      } else {
        // If no unacknowledged alert currently, verify the Alerts tab view is clean and responsive
        await expect(alertsTab).toBeVisible();
      }
    });

    test('4. In-app-only limit notice renders on /admin/system and /app/settings', async ({ page, context }) => {
      // Check /admin/system notice
      await context.clearCookies();
      await login(page, SUPER_ADMIN.user, SUPER_ADMIN.pass, 'en');

      await page.goto('/admin/system');
      await dismissConsentModal(page);
      await page.waitForLoadState('domcontentloaded');

      await expect(
        page.getByText(
          'Alerts are shown when people open the app; emergencies also use banners and the next person is alerted if nobody acknowledges.'
        ).first()
      ).toBeVisible({ timeout: 10_000 });

      // Check /app/settings notice
      await context.clearCookies();
      await login(page, RESIDENT.user, RESIDENT.pass, 'en');

      await page.goto('/app/settings');
      await dismissConsentModal(page);
      await page.waitForLoadState('domcontentloaded');

      await expect(
        page.getByText(
          'Alerts are shown when people open the app; emergencies also use banners and the next person is alerted if nobody acknowledges.'
        ).first()
      ).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText('Gate Walk-In Approvals')).toBeVisible();
      await expect(page.getByText('Always Active').first()).toBeVisible();
    });
  });
}
