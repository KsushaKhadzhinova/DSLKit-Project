import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG, ORIGIN } from './seo.js';

export const ENDPOINT = 'https://api.indexnow.org/indexnow';
export const MAX_URLS = 10000;
const KEY_PATTERN = /^[0-9a-f]{8,128}$/;
const SITEMAP_FILE = /^sitemap(-\d+)?\.xml$/;

const locations = (xml) => [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]);

const checked = (address) => {
  const url = new URL(address);
  if (url.protocol !== 'https:' || url.origin !== ORIGIN) throw new Error(`Refusing an address outside ${ORIGIN}: ${address}`);
  return url.href;
};

export const sitemapUrls = (dir) => {
  const root = readFileSync(join(dir, 'sitemap.xml'), 'utf8');
  const found = root.includes('<sitemapindex')
    ? locations(root).flatMap((address) => {
        const name = checked(address).slice(ORIGIN.length + 1);
        if (!SITEMAP_FILE.test(name)) throw new Error(`Unexpected sitemap file: ${name}`);
        return locations(readFileSync(join(dir, name), 'utf8'));
      })
    : locations(root);
  return found.map(checked);
};

export const indexNowKey = (env = process.env, config = CONFIG) => {
  const key = env.INDEXNOW_KEY || config.indexNowKey;
  if (!KEY_PATTERN.test(key ?? '')) throw new Error('The IndexNow key must be 8 to 128 hex characters (INDEXNOW_KEY or tools/seo.config.json)');
  return key;
};

export const pingIndexNow = async ({ dir = 'dist', env = process.env, config = CONFIG, send = fetch } = {}) => {
  const key = indexNowKey(env, config);
  const urls = sitemapUrls(dir);
  if (urls.length === 0 || urls.length > MAX_URLS) throw new Error(`Expected 1 to ${MAX_URLS} addresses, found ${urls.length}`);
  const response = await send(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: new URL(ORIGIN).host, key, keyLocation: `${ORIGIN}/${key}.txt`, urlList: urls }),
  });
  return [{ count: urls.length, status: response.status }];
};
