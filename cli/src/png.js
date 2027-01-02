import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const PACKAGE = '@resvg/resvg-wasm';

export const defaults = {
  load: () => import(PACKAGE),
  wasm: () => readFileSync(createRequire(import.meta.url).resolve(`${PACKAGE}/index_bg.wasm`)),
  font: (path) => readFileSync(path),
};

let ready = false;

// SVG text -> PNG bytes through the optional package. Errors carry a key of texts.js:
// `pngMissing` (package not installed) or `badFont` (font file unreadable).
export const rasterize = async (svg, fonts = [], deps = defaults) => {
  let mod;
  try {
    mod = await deps.load();
  } catch {
    throw Object.assign(new Error(PACKAGE), { key: 'pngMissing' });
  }
  let buffers;
  try {
    buffers = fonts.map((path) => new Uint8Array(deps.font(path)));
  } catch {
    throw Object.assign(new Error('font'), { key: 'badFont' });
  }
  if (!ready) {
    await mod.initWasm(deps.wasm());
    ready = true;
  }
  const resvg = new mod.Resvg(svg, { background: '#ffffff', font: { loadSystemFonts: false, fontBuffers: buffers } });
  return resvg.render().asPng();
};

export const resetForTests = () => {
  ready = false;
};
