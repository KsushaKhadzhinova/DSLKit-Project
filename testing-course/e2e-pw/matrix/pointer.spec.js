// Mouse, touch and pen (pointer events) on one device, switching inside one session.
import { test, expect } from '@playwright/test';
import { seed, collectErrors } from './helpers.js';

test('mouse, touch and pen in one session do not break the canvas', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'pen input through CDP is Chromium only');
  await seed(context);
  const errors = collectErrors(page);
  await page.goto('/app/editor.html?template=dfd');
  const svg = page.locator('.canvas__remote svg');
  await expect(svg).toHaveCount(1);
  const box = await svg.boundingBox();
  const x = box.x + Math.min(60, box.width / 2);
  const y = box.y + Math.min(60, box.height / 2);
  const cdp = await context.newCDPSession(page);
  const types = [];
  await page.exposeFunction('seenPointer', (t) => types.push(t));
  await page.evaluate(() => addEventListener('pointerdown', (e) => window.seenPointer(e.pointerType), true));
  for (const kind of ['mouse', 'touch', 'pen', 'mouse', 'pen', 'touch']) {
    if (kind === 'touch') {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      const pointerType = kind === 'pen' ? 'pen' : 'mouse';
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1, pointerType });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 15, y: y + 8, button: 'left', pointerType });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + 15, y: y + 8, button: 'left', clickCount: 1, pointerType });
    }
  }
  await expect.poll(() => types.length).toBeGreaterThanOrEqual(6);
  expect(new Set(types)).toEqual(new Set(['mouse', 'touch', 'pen']));
  await expect(svg).toHaveCount(1);
  expect(errors).toEqual([]);
});
