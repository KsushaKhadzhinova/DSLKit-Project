// A PDF page with one JPEG picture, written by hand so the export needs no library. The page has the size of the drawing in points.
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

// The width and height of a JPEG, read from its first "start of frame" marker; null when the bytes are not a JPEG.
export const jpegSize = (bytes) => {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    // Fill bytes (extra 0xFF) may precede a marker; markers without a length (TEM, RSTn) carry no data.
    if (bytes[at + 1] === 0xff) {
      at += 1;
      continue;
    }
    const marker = bytes[at + 1];
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null;
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    if (SOF.has(marker)) return { height: (bytes[at + 5] << 8) | bytes[at + 6], width: (bytes[at + 7] << 8) | bytes[at + 8] };
    at += 2 + length;
  }
  return null;
};

const latin = (text) => Uint8Array.from(text, (char) => char.charCodeAt(0));

// PDF viewers accept a page of at most 14400 points (200 inches) on a side; a larger page is scaled down, the picture keeps its proportions.
export const MAX_PAGE_POINTS = 14400;

// width and height are the page size in points; the picture fills the page.
export const pdfFromJpeg = ({ jpeg, width, height }) => {
  const picture = jpegSize(jpeg);
  if (!picture) throw new Error('The picture is not a JPEG.');
  const shrink = Math.min(1, MAX_PAGE_POINTS / width, MAX_PAGE_POINTS / height);
  const [pageWidth, pageHeight] = [Math.max(1, Math.round(width * shrink)), Math.max(1, Math.round(height * shrink))];
  const page = `${pageWidth} ${pageHeight}`;
  // cm takes six numbers: the matrix [w 0 0 h 0 0] scales the unit square of the picture to the page.
  const content = `q ${pageWidth} 0 0 ${pageHeight} 0 0 cm /Im0 Do Q`;
  const objects = [
    latin('<< /Type /Catalog /Pages 2 0 R >>'),
    latin('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    latin(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`),
    null,
    latin(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`),
  ];
  const chunks = [latin('%PDF-1.4\n')];
  const offsets = [];
  let size = chunks[0].length;
  const push = (chunk) => {
    chunks.push(chunk);
    size += chunk.length;
  };
  objects.forEach((body, index) => {
    offsets.push(size);
    push(latin(`${index + 1} 0 obj\n`));
    if (body) push(body);
    else {
      push(
        latin(
          `<< /Type /XObject /Subtype /Image /Width ${picture.width} /Height ${picture.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
        ),
      );
      push(jpeg);
      push(latin('\nendstream'));
    }
    push(latin('\nendobj\n'));
  });
  const table = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  const xrefAt = size;
  push(
    latin(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`),
  );
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
};
