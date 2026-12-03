import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { inBrowser } from '../support/session.js';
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

  before(async () => {
    site = await startSite();
  });

  after(async () => {
    await site?.stop();
  });

  // A new browser for every test: no shared storage, the order of the tests does not matter.
  const onForm = (context, body) =>
    inBrowser(context, async (driver) => {
      const form = new WaitlistPage(driver, site.baseUrl);
      await form.load();
      await body(form, driver);
    });

  it('TC-WL-001 позитивный: корректная заявка принимается', (context) =>
    onForm(context, async (form, driver) => {
      assert.match(await form.privacyHref(), /privacy.html$/);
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
    }));

  for (const { id, title, patch, field, message } of NEGATIVE) {
    it(`${id} негативный: ${title}`, (context) =>
      onForm(context, async (form) => {
        await form.fill({ ...VALID, ...patch });
        await form.submit();

        assert.deepEqual(await form.visibleErrors(), [field]);
        assert.ok((await form.errorText(field)).includes(message));
        assert.equal(await form.isMarkedInvalid(field), true);
        assert.equal(await form.activeElementId(), field);
        assert.equal(await form.currentPath(), '/index.html');
        assert.deepEqual(await form.savedRequests(), []);
      }));
  }
});
