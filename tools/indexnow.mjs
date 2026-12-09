import { curlCommand, indexNowPayload } from './indexnow.js';

const payload = indexNowPayload({ dir: process.argv[2] ?? 'dist' });
console.log(JSON.stringify(payload, null, 2));
console.error(`${payload.urlList.length} addresses. Send with: ${curlCommand()}`);
