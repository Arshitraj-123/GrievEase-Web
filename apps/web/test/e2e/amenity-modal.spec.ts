import { test, expect, Page } from '@playwright/test';

const SECRETARY = { user: 'secretary.gvr', pass: 'DemoUserPass123!' };

test.setTimeout(90_000);

/** Dismiss statutory privacy modal if present */
async function dismissConsentModal(page: Page) {
  try {
    const agreeBtn = page.locator(
      '[aria-labelledby="dpdp-consent-title"] button:has-text("Agree"), ' +
      '[aria-labelledby="dpdp-consent-title"] button:has-text("सहमत"), ' +
      'div[role="dialog"] button:has-text("Continue")'
    );
    if (await agreeBtn.isVisible({ timeout: 1500 })) {
      await agreeBtn.click();
      await page.waitForTimeout(300);
    }
  } catch {}
}

/** Login helper */
async function loginAsSecretary(page: Page, locale: 'en' | 'hi' = 'en') {
  await page.goto('/login');
  await page.waitForLoadState('networkidle');

  await page.fill('#login-username', SECRETARY.user);
  await page.fill('#login-password', SECRETARY.pass);
  await page.click('button[type="submit"]');

  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 45_000 });
  await page.waitForLoadState('networkidle');

  await page.evaluate((lang) => {
    localStorage.setItem('grievease_locale', lang);
    document.cookie = `lang=${lang}; path=/; max-age=31536000`;
    document.cookie = `NEXT_LOCALE=${lang}; path=/; max-age=31536000`;
    window.dispatchEvent(new Event('grievease_locale_change'));
  }, locale);

  await dismissConsentModal(page);
}

const VIEWPORTS = [
  { name: '1366x768 (Desktop 100%)', width: 1366, height: 768 },
  { name: '1092x614 (Desktop 125% scaling)', width: 1092, height: 614 },
  { name: '390x844 (Mobile Phone)', width: 390, height: 844 },
];

for (const vp of VIEWPORTS) {
  test.describe(`Amenity Form & ModalShell on ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test(`opens amenity form: header and Save button visible without scrolling page, middle area scrolls, page scroll locked, Esc & focus trap work`, async ({ page }) => {
      await loginAsSecretary(page, 'en');

      // Navigate to /admin/amenities
      await page.goto('/admin/amenities');
      await page.waitForLoadState('networkidle');
      await dismissConsentModal(page);

      // Verify page is loaded
      const addBtn = page.locator('[data-testid="add-amenity-btn"]');
      await expect(addBtn).toBeVisible({ timeout: 10_000 });

      // Click "Add Facility" to open modal
      await addBtn.click();

      const modalShell = page.locator('[data-testid="modal-shell"]');
      await expect(modalShell).toBeVisible({ timeout: 5_000 });

      const header = page.locator('[data-testid="modal-header"]');
      const footer = page.locator('[data-testid="modal-footer"]');
      const saveBtn = page.locator('[data-testid="modal-save-btn"]');
      const body = page.locator('[data-testid="modal-body"]');

      await expect(header).toBeVisible();
      await expect(saveBtn).toBeVisible();

      // 1. Assert header and Save button are both visible within viewport bounds without scrolling page
      const headerBox = await header.boundingBox();
      const saveBtnBox = await saveBtn.boundingBox();
      const footerBox = await footer.boundingBox();

      expect(headerBox).not.toBeNull();
      expect(saveBtnBox).not.toBeNull();
      expect(footerBox).not.toBeNull();

      // Header must be at/near top of viewport
      expect(headerBox!.y).toBeGreaterThanOrEqual(0);
      expect(headerBox!.y + headerBox!.height).toBeLessThan(vp.height);

      // Save button and Footer must be fully within the viewport bounds
      expect(saveBtnBox!.y).toBeGreaterThanOrEqual(0);
      expect(saveBtnBox!.y + saveBtnBox!.height).toBeLessThanOrEqual(vp.height);

      // 2. Assert page behind has scroll locked (overflow: hidden)
      const bodyOverflow = await page.evaluate(() => document.body.style.overflow);
      expect(bodyOverflow).toBe('hidden');

      // 3. Assert middle area (modal-body) is scrollable
      const scrollInfo = await body.evaluate((el) => ({
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        scrollTop: el.scrollTop,
      }));
      expect(scrollInfo.scrollHeight).toBeGreaterThan(scrollInfo.clientHeight);

      // Scroll the middle area
      await body.evaluate((el) => {
        el.scrollTop = 250;
      });
      const newScrollTop = await body.evaluate((el) => el.scrollTop);
      expect(newScrollTop).toBeGreaterThan(0);

      // 4. Assert header and save button REMAIN visible while middle area is scrolled
      await expect(header).toBeVisible();
      await expect(saveBtn).toBeVisible();

      // 5. Test Focus Trap
      // When opened, first field should receive focus
      await page.waitForTimeout(200);
      const isFocusedInside = await modalShell.evaluate((shell) => {
        return shell.contains(document.activeElement);
      });
      expect(isFocusedInside).toBe(true);

      // Test Shift+Tab wrap from first element to last
      const closeBtn = page.locator('[data-testid="modal-close-btn"]');
      await closeBtn.focus();
      await page.keyboard.press('Shift+Tab');
      // Active element should now be inside footer or last focusable element in dialog
      const focusAfterShiftTab = await modalShell.evaluate((shell) => {
        return shell.contains(document.activeElement);
      });
      expect(focusAfterShiftTab).toBe(true);

      // 6. Test Esc key closes the modal
      await page.keyboard.press('Escape');
      await expect(modalShell).toBeHidden({ timeout: 5_000 });

      // 7. Page behind scroll lock restored on close
      const bodyOverflowAfterClose = await page.evaluate(() => document.body.style.overflow);
      expect(bodyOverflowAfterClose).not.toBe('hidden');
    });

    test(`Hindi locale: renders sections, headings and plain labels with proper layout`, async ({ page }) => {
      await loginAsSecretary(page, 'hi');

      await page.goto('/admin/amenities');
      await page.waitForLoadState('networkidle');
      await dismissConsentModal(page);

      const addBtn = page.locator('[data-testid="add-amenity-btn"]');
      await expect(addBtn).toBeVisible({ timeout: 10_000 });
      await addBtn.click();

      const modalShell = page.locator('[data-testid="modal-shell"]');
      await expect(modalShell).toBeVisible({ timeout: 5_000 });

      const header = page.locator('[data-testid="modal-header"]');
      const saveBtn = page.locator('[data-testid="modal-save-btn"]');
      await expect(header).toBeVisible();
      await expect(saveBtn).toBeVisible();

      // Check plain labels exist in Hindi
      const modeSelect = page.locator('#field-mode');
      await expect(modeSelect).toContainText('एक फ्लैट पूरी सुविधा बुक करता है');

      // Close modal
      await page.keyboard.press('Escape');
      await expect(modalShell).toBeHidden({ timeout: 5_000 });
    });
  });
}
