import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG, ORIGIN } from './seo.js';

export const ENDPOINT = 'https://api.indexnow.org/indexnow';
const BATCH = 10000;

const locations = (xml) => [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]);

export const sitemapUrls = (dir) => {
  const root = readFileSync(join(dir, 'sitemap.xml'), 'utf8');
  if (!root.includes('<sitemapindex')) return locations(root);
  return locations(root).flatMap((address) => locations(readFileSync(join(dir, address.slice(ORIGIN.length + 1)), 'utf8')));
};

export const pingIndexNow = async ({ dir = 'dist', config = CONFIG, send = fetch, endpoint = ENDPOINT } = {}) => {
  if (!config.indexNowKey) throw new Error('indexNowKey is empty in tools/seo.config.json');
  const urls = sitemapUrls(dir);
  const results = [];
  for (let start = 0; start < urls.length; start += BATCH) {
    const response = await send(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: new URL(ORIGIN).host,
        key: config.indexNowKey,
        keyLocation: `${ORIGIN}/${config.indexNowKey}.txt`,
        urlList: urls.slice(start, start + BATCH),
      }),
    });
    results.push({ count: Math.min(BATCH, urls.length - start), status: response.status });
  }
  return results;
};
