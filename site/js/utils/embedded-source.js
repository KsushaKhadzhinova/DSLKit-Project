// The DSLKit code travels inside the files it exports (SVG and draw.io): as one base64 attribute, so the file imports back without loss.
import { parseDiagram } from '../notations/index.js';

export const SVG_SOURCE_ATTRIBUTE = 'data-dslkit-source';
export const SVG_TEXT_ATTRIBUTE = 'data-dslkit-text';
export const DRAWIO_SOURCE_ATTRIBUTE = 'dslkit-source';
export const DRAWIO_SIGNATURE_ATTRIBUTE = 'dslkit-signature';

export const encodeSource = (text) => {
  const bytes = new TextEncoder().encode(String(text));
  let binary = '';
  for (let start = 0; start < bytes.length; start += 8192) binary += String.fromCharCode(...bytes.subarray(start, start + 8192));
  return btoa(binary);
};

// The code from an attribute value, or null when the value is not base64 of a diagram with a known notation.
export const embeddedResult = (value) => {
  try {
    const code = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(String(value ?? '')), (char) => char.charCodeAt(0)));
    const model = parseDiagram(code);
    return model.empty || !model.notation ? null : { ok: true, notation: model.notation, code, warnings: [] };
  } catch {
    return null;
  }
};

// A short fingerprint of the blocks and lines of a draw.io page: when the file was edited in draw.io it differs, and the shapes win over the stored code.
export const signature = (labels, edgeCount) => {
  let hash = 0x811c9dc5;
  for (const char of JSON.stringify([[...labels].sort(), edgeCount])) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  return hash.toString(16);
};
