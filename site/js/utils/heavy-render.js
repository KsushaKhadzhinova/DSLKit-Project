// Big diagrams are laid out in a Web Worker; without Worker (tests, old browsers) or when it fails, the main thread does the same work.
export const HEAVY_CHARS = 15000;
export const isHeavy = (source) => source.length >= HEAVY_CHARS;

let counter = 0;

export const renderHeavy = (source, fallback, { WorkerClass = globalThis.Worker, url = new URL('../workers/render-worker.js', import.meta.url) } = {}) => {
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
      worker.onmessage = ({ data }) => finish(data.id === id ? data.svg : undefined);
      worker.onerror = () => finish();
      worker.postMessage({ id, source });
    } catch {
      finish();
    }
  });
};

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
