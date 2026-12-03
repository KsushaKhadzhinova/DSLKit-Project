import { Builder, Browser } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import edge from 'selenium-webdriver/edge.js';
import firefox from 'selenium-webdriver/firefox.js';

// BROWSER: edge (default), chrome or firefox. HEADED=1 shows the window.
// Selenium Manager (built into selenium-webdriver) downloads the matching driver by itself.
export const createDriver = (env = process.env) => {
  const name = (env.BROWSER || 'edge').toLowerCase();
  // Без окна, пока HEADED не равен 1
  const headless = env.HEADED !== '1';
  const size = '--window-size=1366,900';
  const chromium = (options) =>
    options.addArguments(size, '--lang=ru', '--disable-gpu', '--disable-extensions', '--no-first-run', ...(headless ? ['--headless=new'] : []));
  const builder = new Builder();

  // Выбор браузера по переменной BROWSER
  if (name === 'edge') return builder.forBrowser(Browser.EDGE).setEdgeOptions(chromium(new edge.Options())).build();
  if (name === 'chrome') return builder.forBrowser(Browser.CHROME).setChromeOptions(chromium(new chrome.Options())).build();
  if (name === 'firefox') {
    const options = new firefox.Options().windowSize({ width: 1366, height: 900 });
    if (headless) options.addArguments('-headless');
    return builder.forBrowser(Browser.FIREFOX).setFirefoxOptions(options).build();
  }
  throw new Error(`Unknown BROWSER "${name}": use edge, chrome or firefox`);
};
