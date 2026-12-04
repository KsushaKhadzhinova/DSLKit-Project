import { By } from 'selenium-webdriver';
import { BasePage } from './BasePage.js';

// Страница благодарности
export class ThanksPage extends BasePage {
  #heading = By.css('#main h1');

  // Ждать перехода по адресу
  async waitUntilOpened() {
    await this.waitForPath('/thanks');
  }

  // Текст заголовка
  async heading() {
    return this.text(this.#heading);
  }
}
