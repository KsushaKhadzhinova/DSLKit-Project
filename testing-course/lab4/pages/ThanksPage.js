import { By } from 'selenium-webdriver';
import { BasePage } from './BasePage.js';

export class ThanksPage extends BasePage {
  #heading = By.css('#main h1');

  async waitUntilOpened() {
    await this.waitForPath('/thanks');
  }

  async heading() {
    return this.text(this.#heading);
  }
}
