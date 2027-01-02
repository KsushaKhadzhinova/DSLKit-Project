import { renderLocal } from '../engines/local-engine.js';
import { parseDiagram } from '../notations/index.js';

// Runs inside the Web Worker: the source comes in, the SVG text goes out. The page never waits for the layout of a big diagram.
export const renderMessage = ({ id, source, op }) => {
  try {
    if (op === 'parse') return { id, model: parseDiagram(source) };
    return { id, svg: renderLocal(parseDiagram(source)) };
  } catch (error) {
    return { id, error: String(error?.message ?? error) };
  }
};

export const attach = (scope) => {
  if (typeof scope.WorkerGlobalScope !== 'undefined') scope.onmessage = ({ data }) => scope.postMessage(renderMessage(data));
};

attach(globalThis);
