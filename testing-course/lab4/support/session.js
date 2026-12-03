import { mkdir, writeFile } from 'node:fs/promises';
import { createDriver } from './browser.js';

// Не более трех попыток
const ATTEMPTS = 3;

// Failures of the browser itself (a crashed or hung renderer on a busy machine), never of a check of the test.
const BROWSER_CRASH =
  /NoSuchSessionError|SessionNotCreatedError|invalid session id|unable to receive message from renderer|timed out receiving message from renderer|disconnected: |tab crashed|ECONNRESET|ECONNREFUSED/i;

export const isBrowserCrash = (error) => BROWSER_CRASH.test(`${error?.name}: ${error?.message}`);

// Снимок окна браузера в файл
const saveScreenshot = async (driver, file) => {
  const folder = new URL('../screenshots/', import.meta.url);
  await mkdir(folder, { recursive: true });
  await writeFile(new URL(file, folder), await driver.takeScreenshot(), 'base64');
};

// Runs one test in a new browser. Only a browser crash starts it again; a failed assertion fails at once.
export const inBrowser = async (context, body, { create = createDriver, env = process.env, attempts = ATTEMPTS } = {}) => {
  const id = context.name.match(/TC-WL-\d+/)?.[0] ?? 'test';
  for (let attempt = 1; ; attempt += 1) {
    let driver;
    try {
      driver = await create(env);
      await body(driver);
      if (env.SHOTS === '1') await saveScreenshot(driver, `${id}.png`);
      return;
    } catch (error) {
      if (attempt < attempts && isBrowserCrash(error)) {
        context.diagnostic(`${id}: браузер перестал отвечать (${error.name}), попытка ${attempt + 1} из ${attempts}`);
        continue;
      }
      // A dead browser cannot take a screenshot, and that must not hide the real error.
      if (driver) await saveScreenshot(driver, `fail-${id}.png`).catch(() => {});
      throw error;
    } finally {
      await driver?.quit().catch(() => {});
    }
  }
};
