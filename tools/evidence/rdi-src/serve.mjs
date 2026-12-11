import http from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
const root = resolve('dist');
const types = { '.html': 'text/html', '.js': 'text/javascript' };
http.createServer((req, res) => {
  const p = req.url.split('?')[0].replace(/^\/$/, '/index.html');
  try { const file = resolve(root, '.' + p); if (!file.startsWith(root + sep)) throw new Error('outside'); const body = readFileSync(file); res.setHeader('content-type', types[p.slice(p.lastIndexOf('.'))] || 'text/plain'); res.end(body); } catch { res.statusCode = 404; res.end('no'); }
}).listen(5190, '127.0.0.1');
