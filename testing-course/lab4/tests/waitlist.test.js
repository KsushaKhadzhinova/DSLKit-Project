import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { inBrowser } from '../support/session.js';
import { startSite } from '../support/server.js';
import { WaitlistPage } from '../pages/WaitlistPage.js';
import { ThanksPage } from '../pages/ThanksPage.js';

// The data are the test cases of lab 2 (testing-course/lab2/cases.js): one field differs from the valid set.
// Эталон: корректные данные формы
const VALID = { name: 'Анна Иванова', email: 'anna@example.com', notation: 'IDEF0', team: 5, consent: true };

// Негативные случаи: в каждом изменено одно поле
const NEGATIVE = [
  { id: 'TC-WL-002', title: 'имя из 1 символа (ниже границы)', patch: { name: 'A' }, field: 'name', message: 'Имя не принято' },
  { id: 'TC-WL-008', title: 'email без символа @', patch: { email: 'anna.example.com' }, field: 'email', message: 'Адрес не принят' },
  { id: 'TC-WL-021', title: 'согласие на обработку не дано', patch: { consent: false }, field: 'consent', message: 'Без согласия' },
];

describe('DSLKit: форма заявки в бету', () => {
  let site;

  // Сайт запускается один раз на весь набор
  before(async () => {
    site = await startSite();
  });

  // Остановка сайта после всех тестов
  after(async () => {
    await site?.stop();
  });

  // A new browser for every test: no shared storage, the order of the tests does not matter.
  // Новый браузер и открытая форма для теста
  const onForm = (context, body) =>
    inBrowser(context, async (driver) => {
      const form = new WaitlistPage(driver, site.baseUrl);
      await form.load();
      await body(form, driver);
    });

  // Позитивный сценарий
  it('TC-WL-001 позитивный: корректная заявка принимается', (context) =>
    onForm(context, async (form, driver) => {
      assert.match(await form.privacyHref(), /privacy.html$/);
      await form.fill(VALID);
      assert.equal(await form.isConsentChecked(), true);
      await form.submit();

      // Ожидание страницы благодарности
      const thanks = new ThanksPage(driver, site.baseUrl);
      await thanks.waitUntilOpened();
      assert.equal(await thanks.heading(), 'Спасибо, вы в списке беты');

      // Проверка сохраненной заявки
      const requests = await form.savedRequests();
      assert.equal(requests.length, 1);
      assert.equal(requests[0].name, VALID.name);
      assert.equal(requests[0].email, VALID.email);
      assert.equal(requests[0].notation, 'idef0');
      assert.equal(requests[0].team, VALID.team);
    }));

  // Негативные сценарии: по тесту на каждый случай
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
