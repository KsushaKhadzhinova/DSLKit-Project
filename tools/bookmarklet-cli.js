import { bookmarkletUrl } from './bookmarklet.js';

const [origin, lang] = process.argv.slice(2);
const url = bookmarkletUrl({ origin, lang });
if (url === null) {
  console.error('Usage: npm run bookmarklet -- [https://site-address] [ru|en]');
  process.exit(1);
}
console.log(url);
