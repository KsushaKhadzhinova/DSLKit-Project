// XML 1.0 forbids most control characters (NUL, U+0001..U+0008, VT, FF, U+000E..U+001F); a file that holds one does not open.
const FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;

export const stripXmlControl = (text) => String(text).replace(FORBIDDEN, '');
