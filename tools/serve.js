import { staticServer } from './server.js';

// Only this computer reaches the server by default: other devices on the network cannot connect, and the AI proxy
// cannot be used from them. SERVE_HOST (for example 0.0.0.0) is an explicit opt-in to listen on other interfaces.
export const listenHost = (env) => env.SERVE_HOST || '127.0.0.1';

const [dir, port] = process.argv.slice(2);
export const server = staticServer(dir).listen(Number(port), listenHost(process.env), () =>
  console.log(`http://${server.address().address}:${server.address().port}`),
);
