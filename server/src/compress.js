'use strict';
const zlib = require('node:zlib');

const MIN_BYTES = 1024;

// Gzip for JSON answers: a list of diagrams with sources is large text and shrinks about tenfold.
function gzipJson(req, res, next) {
  if (!/\bgzip\b/.test(req.headers['accept-encoding'] || '')) return next();
  const json = res.json.bind(res);
  res.json = (body) => {
    const text = JSON.stringify(body);
    if (Buffer.byteLength(text) < MIN_BYTES || res.getHeader('content-encoding')) return json(body);
    res.vary('Accept-Encoding');
    res.set('Content-Encoding', 'gzip');
    res.type('application/json');
    return res.send(zlib.gzipSync(text));
  };
  return next();
}

module.exports = { gzipJson };
