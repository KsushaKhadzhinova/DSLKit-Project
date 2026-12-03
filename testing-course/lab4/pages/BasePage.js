import { until } from 'selenium-webdriver';
import { Select } from 'selenium-webdriver/lib/select.js';

const TIMEOUT = 10_000;

// Parent of all Page Objects: explicit waits and the basic operations on elements live here only.
export class BasePage {
  #driver;
  #baseUrl;

  constructor(driver, baseUrl) {
    if (new.target === BasePage) throw new TypeError('BasePage is abstract');
    this.#driver = driver;
    this.#baseUrl = baseUrl;
  }

  get driver() {
    return this.#driver;
  }

  async open(path) {
    await this.#driver.get(`${this.#baseUrl}${path}`);
  }

  async find(locator) {
    return this.#driver.wait(until.elementLocated(locator), TIMEOUT);
  }

  async visible(locator) {
    const element = await this.find(locator);
    return this.#driver.wait(until.elementIsVisible(element), TIMEOUT);
  }

  // The page scrolls smoothly, so the element is moved into view at once before a click.
  async click(locator) {
    const element = await this.visible(locator);
    await this.#driver.executeScript("arguments[0].scrollIntoView({block: 'center', behavior: 'instant'})", element);
    await this.#driver.wait(until.elementIsEnabled(element), TIMEOUT);
    await element.click();
  }

  async type(locator, text) {
    const element = await this.visible(locator);
    await element.clear();
    await element.sendKeys(text);
  }

  async selectByText(locator, text) {
    await new Select(await this.visible(locator)).selectByVisibleText(text);
  }

  async setChecked(locator, checked) {
    if ((await this.isSelected(locator)) !== checked) await this.click(locator);
  }

  async isSelected(locator) {
    return (await this.find(locator)).isSelected();
  }

  async isDisplayed(locator) {
    return (await this.find(locator)).isDisplayed();
  }

  async attribute(locator, name) {
    return (await this.find(locator)).getAttribute(name);
  }

  async text(locator) {
    return (await this.visible(locator)).getText();
  }

  async waitForPath(suffix) {
    await this.#driver.wait(until.urlContains(suffix), TIMEOUT);
  }

  async currentPath() {
    return new URL(await this.#driver.getCurrentUrl()).pathname;
  }

  async activeElementId() {
    return this.#driver.switchTo().activeElement().getAttribute('id');
  }
}
