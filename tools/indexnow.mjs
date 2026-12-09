import { pingIndexNow } from './indexnow.js';

const results = await pingIndexNow({ dir: process.argv[2] ?? 'dist' });
for (const { count, status } of results) console.log(`IndexNow: ${count} addresses sent, answer ${status}`);
process.exitCode = results.every(({ status }) => status === 200 || status === 202) ? 0 : 1;
