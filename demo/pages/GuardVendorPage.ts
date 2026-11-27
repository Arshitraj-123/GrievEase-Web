import { BasePage } from './BasePage';

export class GuardVendorPage extends BasePage {
  async gotoGuardConsole() {
    await this.page.goto('/guard');
    await this.page.waitForLoadState('domcontentloaded');
  }

  async gotoVendorPortal() {
    await this.page.goto('/vendor');
    await this.page.waitForLoadState('domcontentloaded');
  }

  async guardLoginWithPin(pin: string) {
    const pinInput = this.page.locator('input[type="password"], input[name="pin"]').first();
    const hasPinInput = await pinInput.isVisible().catch(() => false);
    if (hasPinInput) {
      await this.humanType('input[type="password"], input[name="pin"]', pin);
      await this.humanClick('button[type="submit"], button:has-text("Unlock")');
      await this.page.waitForTimeout(600);
      return;
    }

    // Touch number pad keypad on /guard/lock
    const digits = pin.replace(/\D/g, '');
    for (const d of digits) {
      const btn = this.page.locator(`button:text-is("${d}")`).first();
      if (await btn.isVisible().catch(() => false)) {
        await btn.click();
        await this.page.waitForTimeout(150);
      }
    }
    const unlockBtn = this.page
      .locator('button:has-text("UNLOCK CONSOLE"), button:has-text("Unlock"), button[type="submit"]')
      .first();
    if (await unlockBtn.isVisible().catch(() => false)) {
      await unlockBtn.click();
      await this.page.waitForTimeout(600);
    }
  }

  async verifyVisitorPass(passCode: string) {
    // If currently on guard overview, navigate or click into verify entry
    if (this.page.url().endsWith('/guard')) {
      const entryLink = this.page.locator('a[href*="/guard/entry"]').first();
      if (await entryLink.isVisible().catch(() => false)) {
        await entryLink.click();
        await this.page.waitForLoadState('domcontentloaded');
      } else {
        await this.page.goto('/guard/entry');
        await this.page.waitForLoadState('domcontentloaded');
      }
    }

    const codeInput = this.page
      .locator('input[name="passCode"], input[placeholder*="Pass"], input[type="text"]')
      .first();
    if (await codeInput.isVisible().catch(() => false)) {
      await this.humanType('input[name="passCode"], input[placeholder*="Pass"], input[type="text"]', passCode);
      await this.humanClick('button:has-text("VERIFY PASSCODE"), button:has-text("Verify"), button[type="submit"]');
      await this.page.waitForTimeout(600);
      return;
    }

    // Touch number pad on /guard/entry (6 digits)
    const digits = passCode.replace(/\D/g, '').padEnd(6, '0').slice(0, 6);
    for (const d of digits) {
      const btn = this.page.locator(`button:text-is("${d}")`).first();
      if (await btn.isVisible().catch(() => false)) {
        await btn.click();
        await this.page.waitForTimeout(150);
      }
    }
    const verifyBtn = this.page
      .locator('button:has-text("VERIFY PASSCODE"), button:has-text("Verify"), button[type="submit"]')
      .first();
    if (await verifyBtn.isVisible().catch(() => false)) {
      await verifyBtn.click();
      await this.page.waitForTimeout(600);
    }
  }

  async vendorCompleteTask(taskId: string, closureNotes: string) {
    const taskCard = this.page.locator(`text=${taskId}`).first();
    if (await taskCard.isVisible().catch(() => false)) {
      await taskCard.click();
      await this.page.waitForTimeout(400);

      const notesInput = this.page.locator('textarea[name="notes"], textarea').first();
      if (await notesInput.isVisible().catch(() => false)) {
        await this.humanType('textarea[name="notes"], textarea', closureNotes);
      }

      const completeBtn = this.page
        .locator('button:has-text("Mark Job Completed"), button:has-text("Mark Completed"), button:has-text("Complete")')
        .first();
      if (await completeBtn.isVisible().catch(() => false)) {
        await completeBtn.click();
        await this.page.waitForTimeout(600);
      }
    }
  }
}

