// Contest D (export "PDF (GOST)", print sheet with a title block). Optional suite: not part of npm test or the default config.
// test.fail() marks a defect that exists today: when it is fixed the test passes, Playwright reports "expected to fail", and the marker is to be removed.
// Measured and NOT reproduced (no test): slow 3G load of the built editor (about 420 KB, canvas in 15 s), export panel on 320 px and 390 px phones,
// the other export formats on a phone, page count of the print sheet for every size, orientation and frame.
import { test, expect } from '@playwright/test';

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => localStorage.setItem('dslkit.tour-done', 'true'));
});

// D-01. "PDF (GOST)" (data-export="doc-pdf") never produces a file: sheetSvg() in site/js/utils/model-docs.js puts x/y/width/height in front of the
// <svg> tag of the drawing, which already has its own width and height, so the XML is not well formed ("Attribute width redefined") and the
// export ends with "Не удалось подготовить файл". Same on desktop and on a 320 px phone.
for (const [name, path, viewport] of [
  ['ru desktop', '/app/editor.html', { width: 1280, height: 800 }],
  ['en desktop', '/en/app/editor.html', { width: 1280, height: 800 }],
  ['ru 320 px', '/app/editor.html', { width: 320, height: 568 }],
]) {
  test.fail(`D-01 (${name}) the GOST PDF export gives a file`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(path);
    await page.waitForSelector('.canvas__remote:not([hidden]) svg');
    await page.locator('details.editor-menu--export > summary').click();
    const download = page.waitForEvent('download', { timeout: 15_000 });
    await page.locator('[data-export="doc-pdf"]').evaluate((button) => button.click());
    expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
  });
}

// D-02. The print sheet with a title block: a title without spaces (an identifier, a long word) keeps the table of the stamp on one line, so the stamp
// becomes wider than the frame and runs off the sheet (measured: 2098 px stamp in a 1085 px frame). The cell has no word-break or overflow rule.
test.fail('D-02 a long unbroken title keeps the title block inside the frame', async ({ page }) => {
  await page.goto('/app/editor.html');
  const html = await page.evaluate(async () => {
    const { printPage } = await import('/js/utils/print-sheet.js');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 400" width="800" height="400"><rect width="800" height="400" fill="#def"/></svg>';
    return printPage({
      title: 'A'.repeat(200),
      svgText: svg,
      width: 800,
      height: 400,
      sheet: 'A4',
      orientation: 'auto',
      frame: 'stamp',
      notation: 'BPMN',
      date: '01.01.2027',
      lang: 'en',
    });
  });
  await page.setContent(html);
  await page.emulateMedia({ media: 'print' });
  const { stamp, frame } = await page.evaluate(() => ({
    stamp: document.querySelector('.stamp').getBoundingClientRect().width,
    frame: document.querySelector('.frame').getBoundingClientRect().width,
  }));
  expect(stamp, 'the stamp must not be wider than the frame').toBeLessThanOrEqual(frame + 1);
});
