// The size limit of what the editor and the import menu accept: 1 MB of UTF-8 (a character takes at most 3 bytes in the BMP, 4 for two UTF-16 units).
export const MAX_INPUT_BYTES = 1024 * 1024;

const encoder = new TextEncoder();

export const isTooLarge = (text) => {
  if (text.length * 3 <= MAX_INPUT_BYTES) return false;
  if (text.length > MAX_INPUT_BYTES) return true;
  return encoder.encode(text).length > MAX_INPUT_BYTES;
};
