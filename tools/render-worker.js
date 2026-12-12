import { parentPort } from 'node:worker_threads';
import { analyze, generateSource, renderSource } from './render-api.js';

// Runs the parsers and renderers off the main thread, so a heavy diagram cannot stop the server.
parentPort.on('message', ({ id, op, source, lang, format }) => {
  try {
    let result;
    if (op === 'render') result = renderSource(source, lang);
    else if (op === 'generate') result = generateSource(source, format, lang);
    else {
      const { model, problems, valid } = analyze(source, lang);
      result = { notation: model.notation ?? null, valid, problems, ...(op === 'parse' ? { model } : {}) };
    }
    parentPort.postMessage({ id, result });
  } catch (error) {
    parentPort.postMessage({ id, error: String(error?.message ?? error) });
  }
});
