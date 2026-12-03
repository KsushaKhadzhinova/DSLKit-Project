import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createDriver } from '../support/browser.js';
import { startSite } from '../support/server.js';
import { WaitlistPage } from '../pages/WaitlistPage.js';
import { ThanksPage } from '../pages/ThanksPage.js';

// The data are the test cases of lab 2 (testing-course/lab2/cases.js): one field differs from the valid set.
const VALID = { name: 'Анна Иванова', email: 'anna@example.com', notation: 'IDEF0', team: 5, consent: true };

const NEGATIVE = [
  { id: 'TC-WL-002', title: 'имя из 1 символа (ниже границы)', patch: { name: 'A' }, field: 'name', message: 'Имя не принято' },
  { id: 'TC-WL-008', title: 'email без символа @', patch: { email: 'anna.example.com' }, field: 'email', message: 'Адрес не принят' },
  { id: 'TC-WL-021', title: 'согласие на обработку не дано', patch: { consent: false }, field: 'consent', message: 'Без согласия' },
];

describe('DSLKit: форма заявки в бету', () => {
  let site;
  let driver;
  let form;

  before(async () => {
    site = await startSite();
  });

  after(async () => {
    await site?.stop();
  });

  // A new browser for every test: no shared storage, the order of the tests does not matter.
  beforeEach(async () => {
    driver = await createDriver();
    form = new WaitlistPage(driver, site.baseUrl);
    await form.load();
  });

  afterEach(async (context) => {
    if (!driver) return;
    try {
      if (context.passed === false || process.env.SHOTS === '1') {
        const folder = new URL('../screenshots/', import.meta.url);
        await mkdir(folder, { recursive: true });
        const id = context.name.match(/TC-WL-\d+/)?.[0] ?? 'test';
        const prefix = context.passed === false ? 'fail-' : '';
        await writeFile(new URL(`${prefix}${id}.png`, folder), await driver.takeScreenshot(), 'base64');
      }
    } finally {
      await driver.quit();
      driver = undefined;
    }
  });

  it('TC-WL-001 позитивный: корректная заявка принимается', async () => {
    assert.match(await form.privacyHref(), /privacy\.html$/);
    await form.fill(VALID);
    assert.equal(await form.isConsentChecked(), true);
    await form.submit();

    const thanks = new ThanksPage(driver, site.baseUrl);
    await thanks.waitUntilOpened();
    assert.equal(await thanks.heading(), 'Спасибо, вы в списке беты');

    const requests = await form.savedRequests();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].name, VALID.name);
    assert.equal(requests[0].email, VALID.email);
    assert.equal(requests[0].notation, 'idef0');
    assert.equal(requests[0].team, VALID.team);
  });

  for (const { id, title, patch, field, message } of NEGATIVE) {
    it(`${id} негативный: ${title}`, async () => {
      await form.fill({ ...VALID, ...patch });
      await form.submit();

      assert.deepEqual(await form.visibleErrors(), [field]);
      assert.ok((await form.errorText(field)).includes(message));
      assert.equal(await form.isMarkedInvalid(field), true);
      assert.equal(await form.activeElementId(), field);
      assert.equal(await form.currentPath(), '/index.html');
      assert.deepEqual(await form.savedRequests(), []);
    });
  }
});
