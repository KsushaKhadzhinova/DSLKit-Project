// Contest C (user scenarios). Optional suite: not part of npm test, the device matrix or the default config.
// Each test describes the behaviour a user expects. test.fail() marks a defect that exists today: when the defect is fixed the
// test starts to pass, Playwright reports "expected to fail", and the marker is to be removed.
import { test, expect } from '@playwright/test';

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    // Only once per tab: a reload must keep what the page itself wrote.
    if (!sessionStorage.getItem('c-seed')) {
      sessionStorage.setItem('c-seed', '1');
      localStorage.setItem('dslkit.tour-done', 'true');
    }
  });
});

// C-01. A guest opens a starter from the home page, edits it, sees "Saved" and reloads the page (F5, or a mobile browser that discarded the tab).
// The edit is in localStorage (dslkit.drafts, slot "new"), the status says "Saved", but nothing offers it back: offerDraft() in
// editor-projects.js returns early for every address with ?template=, and every starter link of the site has it.
test.fail('C-01 an edit of a starter survives a reload, or the draft is offered back', async ({ page }) => {
  await page.goto('/app/editor.html?template=dfd');
  const code = page.locator('textarea.code__input');
  await expect(code).toBeVisible();
  const marker = 'process 9 "zz-contest-c-marker"';
  await code.fill(`${await code.inputValue()}\n${marker}`);
  await expect(page.getByText(/Сохранено/)).toBeVisible({ timeout: 10_000 });
  await page.reload();
  await page.waitForTimeout(1500);
  const kept = (await code.inputValue()).includes('zz-contest-c-marker');
  const offered = await page.getByRole('button', { name: /Восстановить|Вернуть|Да, вернуть/ }).isVisible();
  expect(kept || offered, 'edit lost without a word after "Saved"').toBe(true);
});

// C-02. The same in English.
test.fail('C-02 (en) an edit of a starter survives a reload, or the draft is offered back', async ({ page }) => {
  await page.goto('/en/app/editor.html?template=dfd');
  const code = page.locator('textarea.code__input');
  await expect(code).toBeVisible();
  await code.fill(`${await code.inputValue()}\nprocess 9 "zz-contest-c-marker"`);
  await expect(page.getByText(/Saved/)).toBeVisible({ timeout: 10_000 });
  await page.reload();
  await page.waitForTimeout(1500);
  const kept = (await code.inputValue()).includes('zz-contest-c-marker');
  const offered = await page.getByRole('button', { name: /Restore|Revert|Yes, revert/ }).isVisible();
  expect(kept || offered, 'edit lost without a word after "Saved"').toBe(true);
});
