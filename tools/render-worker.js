import { parentPort } from 'node:worker_threads';
import { analyze, generateSource, renderSource } from './render-api.js';

// Runs the parsers and renderers off the main thread, so a heavy diagram cannot stop the server.
// A thrown error ends the worker; the server answers 500 and starts a new one.
parentPort.on('message', ({ id, op, source, lang, format }) => {
  let result;
  if (op === 'render') result = renderSource(source, lang);
  else if (op === 'generate') result = generateSource(source, format, lang);
  else {
    const { model, problems, valid } = analyze(source, lang);
    result = { notation: model.notation ?? null, valid, problems, ...(op === 'parse' ? { model } : {}) };
  }
  parentPort.postMessage({ id, result });
});
