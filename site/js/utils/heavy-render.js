// Big diagrams are laid out in a Web Worker; without Worker (tests, old browsers) or when it fails, the main thread does the same work.
export const HEAVY_CHARS = 15000;
export const PARSE_CHARS = 200000;
export const isParseHeavy = (source) => source.length >= PARSE_CHARS;
export const isHeavy = (source) => source.length >= HEAVY_CHARS;

let counter = 0;

const ask = (message, pick, fallback, { WorkerClass = globalThis.Worker, url = new URL('../workers/render-worker.js', import.meta.url) } = {}) => {
  if (typeof WorkerClass !== 'function') return Promise.resolve(fallback());
  return new Promise((resolve) => {
    let worker;
    const finish = (value) => {
      worker?.terminate();
      resolve(value ?? fallback());
    };
    try {
      worker = new WorkerClass(url, { type: 'module' });
      counter += 1;
      const id = counter;
      worker.onmessage = ({ data }) => finish(data.id === id ? pick(data) : undefined);
      worker.onerror = () => finish();
      worker.postMessage({ id, ...message });
    } catch {
      finish();
    }
  });
};

export const renderHeavy = (source, fallback, options) => ask({ source }, (data) => data.svg, fallback, options);

// Parsing a huge source (from PARSE_CHARS characters) goes to the same worker; on any failure the main thread parses it.
export const parseHeavy = (source, fallback, options) => ask({ source, op: 'parse' }, (data) => data.model, fallback, options);

// The input of an engine: at once for a small source, as a promise for a big one of the own engine, which the worker draws.
// undefined means a newer run has taken over.
export const createInputBuilder = (render = renderHeavy) => {
  let seq = 0;
  return (engine, model, text) => {
    seq += 1;
    const mine = seq;
    const build = () => engine.build(model, text);
    if (engine.type || !isHeavy(text)) return build();
    return render(text, build).then((input) => (mine === seq ? input : undefined));
  };
};

// The model of a source: at once for a normal one, as a promise for a huge one. undefined means a newer run has taken over.
export const createModelParser = (parse, heavy = parseHeavy) => {
  let seq = 0;
  return (text) => {
    seq += 1;
    const mine = seq;
    if (!isParseHeavy(text)) return parse(text);
    return heavy(text, () => parse(text)).then((model) => (mine === seq ? model : undefined));
  };
};
