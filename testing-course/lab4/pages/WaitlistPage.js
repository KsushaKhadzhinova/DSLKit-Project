import { By } from 'selenium-webdriver';
import { BasePage } from './BasePage.js';

const FIELDS = ['name', 'email', 'notation', 'team', 'comment', 'consent'];

// The beta sign-up form on the main page of DSLKit.
export class WaitlistPage extends BasePage {
  // Локаторы формы (приватные)
  #name = By.id('name');
  #email = By.id('email');
  #notation = By.id('notation');
  #team = By.id('team');
  #comment = By.id('comment');
  #consent = By.id('consent');
  #privacyLink = By.css('label[for="consent"] a');
  #submit = By.css('#waitlist-form button[type="submit"]');

  // Открыть главную и дождаться готовности формы
  async load() {
    await this.open('/index.html');
    await this.visible(this.#submit);
    // The script of the page switches native validation off: after that the form is ready for the tests.
    await this.driver.wait(async () => this.driver.executeScript("return document.querySelector('#waitlist-form').noValidate"), 20_000);
  }

  // Fills only the fields that are given.
  async fill({ name, email, notation, team, comment, consent }) {
    if (name !== undefined) await this.type(this.#name, name);
    if (email !== undefined) await this.type(this.#email, email);
    if (notation !== undefined) await this.selectByText(this.#notation, notation);
    if (team !== undefined) await this.type(this.#team, String(team));
    if (comment !== undefined) await this.type(this.#comment, comment);
    if (consent !== undefined) await this.setChecked(this.#consent, consent);
  }

  // Нажать кнопку отправки
  async submit() {
    await this.click(this.#submit);
  }

  async isConsentChecked() {
    return this.isSelected(this.#consent);
  }

  async privacyHref() {
    return this.attribute(this.#privacyLink, 'href');
  }

  // Names of the fields whose error message is on the screen.
  async visibleErrors() {
    const errors = [];
    for (const field of FIELDS) {
      const found = await this.driver.findElements(By.id(`${field}-error`));
      if (found.length > 0 && (await found[0].isDisplayed())) errors.push(field);
    }
    return errors;
  }

  // Текст ошибки поля
  async errorText(field) {
    return this.text(By.id(`${field}-error`));
  }

  // Помечено ли поле как неверное
  async isMarkedInvalid(field) {
    return (await this.attribute(By.id(field), 'aria-invalid')) === 'true';
  }

  // Заявки из localStorage
  async savedRequests() {
    // The storage helper of the site keeps JSON under a prefixed or plain key, so every "waitlist" key is read.
    return this.driver.executeScript(`
      const key = Object.keys(localStorage).find((name) => name.endsWith('waitlist'));
      return key ? JSON.parse(localStorage.getItem(key)) : [];
    `);
  }
}
