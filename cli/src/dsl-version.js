// The version of the DSL is written in the file as a comment line before the header: `// dsl-version: 1`.
// A file without the line is read as the current version.
export const CURRENT_DSL_VERSION = 1;

const LINE = /^\/\/\s*dsl-version:\s*(\d{1,6})\s*$/;

export const readDslVersion = (source) => {
  for (const raw of String(source).split(/\r?\n/)) {
    const text = raw.trim();
    if (text === '') continue;
    const match = LINE.exec(text);
    if (match) return Number(match[1]);
    // Only the comment lines before the header may carry the version.
    if (!text.startsWith('//')) break;
  }
  return CURRENT_DSL_VERSION;
};

export const isSupportedVersion = (version) => version >= 1 && version <= CURRENT_DSL_VERSION;
