import { fileURLToPath } from 'node:url';
import { staticServer } from '../../../tools/server.js';

const SITE = fileURLToPath(new URL('../../../site', import.meta.url));

// BASE_URL points the tests at an already running site; without it the project's own server starts on a free port.
export const startSite = async (env = process.env) => {
  if (env.BASE_URL) return { baseUrl: env.BASE_URL.replace(/\/$/, ''), stop: async () => {} };
  // Порт 0: система выбирает свободный
  const server = staticServer(SITE).listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject));
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    stop: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
};
