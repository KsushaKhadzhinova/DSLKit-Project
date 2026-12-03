// Builds course-project/note.docx from note.md with the shared report converter, which is not changed here.
// The converter lives on the practical 2 report branch until it reaches main, so it is read with git from TOOLS_REF.
//   node course-project/tools/build-note.mjs           (Windows with Word: counts pages and splits long tables)
//   node course-project/tools/build-note.mjs --no-word (only converts, uses the stored note.layout.json)
// Added on top of the converter: the coursework title page, plain numbered lists, «Продолжение таблицы N».
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const course = fileURLToPath(new URL('..', import.meta.url));
const ref = process.env.TOOLS_REF ?? 'origin/wip/t38-pz2-report';
const work = mkdtempSync(join(tmpdir(), 'course-note-'));
mkdirSync(join(work, 'tools'));
writeFileSync(join(work, 'tools', 'package.json'), '{"type":"module"}');
for (const name of ['docx.js', 'zip.js', 'docx-pages.ps1']) {
  writeFileSync(join(work, 'tools', name), execFileSync('git', ['-C', course, 'show', `${ref}:tools/${name}`]));
}
const load = (name) => import(pathToFileURL(join(work, 'tools', name)).href);
const { markdownToDocx, lintDocx } = await load('docx.js');
const { zip, unzip } = await load('zip.js');

const md = readFileSync(join(course, 'note.md'), 'utf8');
const read = (p) => readFileSync(join(course, p));
const layoutFile = join(course, 'note.layout.json');
const layout = existsSync(layoutFile) ? JSON.parse(readFileSync(layoutFile, 'utf8')) : { pages: [], splits: {} };

// runs follow the rules of the converter: Latin letters in italic
const run = (text, extra = '') =>
  text
    .split(/([A-Za-z]+)/)
    .filter(Boolean)
    .map((p) => `<w:r><w:rPr>${extra}${/^[A-Za-z]/.test(p) ? '<w:i/><w:iCs/>' : ''}</w:rPr><w:t xml:space="preserve">${p}</w:t></w:r>`)
    .join('');
const line = (text, { jc = 'center', before = 0, after = 0, bold = false } = {}) =>
  `<w:p><w:pPr><w:pStyle w:val="Plain"/><w:spacing w:before="${before}" w:after="${after}"/><w:jc w:val="${jc}"/></w:pPr>${run(text, bold ? '<w:b/>' : '')}</w:p>`;
const titlePage = [
  line('Министерство образования Республики Беларусь'),
  line('Учреждение образования'),
  line('«Белорусский государственный университет информатики и радиоэлектроники»', { after: 320 }),
  line('Факультет информационных технологий и управления', { jc: 'left', after: 240 }),
  line('Кафедра информационных технологий автоматизированных систем', { jc: 'left', after: 240 }),
  line('Дисциплина: Интернет-технологии и веб-программирование', { jc: 'left', after: 1400 }),
  line('ПОЯСНИТЕЛЬНАЯ ЗАПИСКА', { bold: true, after: 120 }),
  line('к курсовой работе на тему', { after: 240 }),
  line('«Разработка веб-приложения DSLKit: редактор диаграмм как кода»', { bold: true, after: 480 }),
  line('Вариант № 100', { after: 1600 }),
  line('Выполнила: ст. гр. 320604 К. А. Хаджинова', { jc: 'right', after: 480 }),
  line('Проверила: Н. В. Хаджинова', { jc: 'right' }),
  `<w:p><w:pPr><w:pStyle w:val="Plain"/><w:framePr w:w="9355" w:hRule="auto" w:wrap="around" w:vAnchor="margin" w:hAnchor="margin" w:xAlign="center" w:yAlign="bottom"/><w:jc w:val="center"/></w:pPr>${run('Минск 2026')}</w:p>`,
].join('');

// splits: {"table number": [row numbers that start a new page]}, row 0 is the heading row
const splitTables = (xml, splits) => {
  let n = 0;
  return xml.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, (table) => {
    const at = splits[(n += 1)];
    if (!at?.length) return table;
    const head = table.slice(0, table.indexOf('<w:tr>'));
    const rows = table.match(/<w:tr>[\s\S]*?<\/w:tr>/g);
    const cuts = [0, ...at, rows.length];
    return cuts
      .slice(0, -1)
      .map((from, i) => {
        const part = rows.slice(from, cuts[i + 1]);
        const body = `${head}${i ? rows[0] : ''}${part.join('')}</w:tbl>`;
        const mark = `<w:p><w:pPr><w:pStyle w:val="TableCaption"/><w:pageBreakBefore/></w:pPr>${run(`Продолжение таблицы ${n}`)}</w:p>`;
        return i ? mark + body : body;
      })
      .join('');
  });
};

// no column is narrower than its longest word (about 130 twips a character of 12 pt text), the others give the room
const widenColumns = (xml) =>
  xml.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, (table) => {
    const widths = [...table.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map((m) => Number(m[1]));
    const least = widths.map(() => 0);
    for (const row of table.match(/<w:tr>[\s\S]*?<\/w:tr>/g)) {
      row.match(/<w:tc>[\s\S]*?<\/w:tc>/g).forEach((cell, j) => {
        const text = [...cell.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('');
        const longest = Math.max(0, ...text.split(/[\s/]+/).map((w) => w.length));
        least[j] = Math.max(least[j], Math.min(2600, longest * 130 + 200));
      });
    }
    const need = widths.reduce((sum, w, j) => sum + Math.max(0, least[j] - w), 0);
    const spare = widths.reduce((sum, w, j) => sum + Math.max(0, w - least[j]), 0);
    if (!need || spare < need) return table;
    const out = widths.map((w, j) => (w < least[j] ? least[j] : Math.floor(w - ((w - least[j]) / spare) * need)));
    let g = 0;
    let c = 0;
    return table
      .replace(/<w:gridCol w:w="\d+"\/>/g, () => `<w:gridCol w:w="${out[g++]}"/>`)
      .replace(/<w:tcW w:w="\d+"/g, () => `<w:tcW w:w="${out[c++ % out.length]}"`);
  });

// the converter keeps figures low (two on a page), the diagrams need the room to stay readable
const enlargeDiagrams = (xml) => {
  const sources = [...md.matchAll(/^!\[.*\]\((.*)\)$/gm)].map((m) => m[1]);
  let n = 0;
  return xml.replace(/<w:drawing>[\s\S]*?<\/w:drawing>/g, (drawing) => {
    const src = sources[n++];
    if (!src.startsWith('diagrams/')) return drawing;
    const png = read(src);
    const w = png.readUInt32BE(16) * 9525;
    const h = png.readUInt32BE(20) * 9525;
    const scale = Math.min(5220000 / w, 5400000 / h, 1.4);
    return drawing.replace(/(<(?:wp:extent|a:ext) )cx="\d+" cy="\d+"/g, `$1cx="${Math.round(w * scale)}" cy="${Math.round(h * scale)}"`);
  });
};

const make = ({ pages, splits }) => {
  const files = unzip(markdownToDocx(md, { lang: 'ru', variant: 100, read, pages }));
  let xml = files['word/document.xml'].toString('utf8');
  const from = xml.indexOf('<w:body>') + '<w:body>'.length;
  const to = xml.indexOf('<w:p><w:pPr><w:pStyle w:val="TOCHeading"/>');
  if (to < 0) throw new Error('the converter changed: no contents heading found');
  xml = xml.slice(0, from) + titlePage + xml.slice(to);
  // numbered lines are lists here, not control questions
  xml = xml.replace(/<w:p><w:pPr><w:pStyle w:val="Question"\/>[\s\S]*?<\/w:p>/g, (p) => p.replace('w:val="Question"', 'w:val="Normal"').replace('<w:keepNext/>', '').replace(/<w:b\/>/g, ''));
  files['word/document.xml'] = Buffer.from(splitTables(enlargeDiagrams(widenColumns(xml)), splits));
  return zip(files);
};

// the 1st table of the body is the 1st table of the text: the title page of this document has none
const countWithWord = (docx) => {
  const path = join(work, 'note.docx');
  writeFileSync(path, docx);
  execFileSync('powershell', ['-NoProfile', '-File', join(course, 'tools', 'layout.ps1'), path, join(work, 'layout.json')], { stdio: 'inherit' });
  return JSON.parse(readFileSync(join(work, 'layout.json'), 'utf8').replace(/^﻿/, ''));
};

if (!process.argv.includes('--no-word')) {
  layout.splits = {};
  layout.pages = [];
  for (let pass = 0; pass < 8; pass += 1) {
    const found = countWithWord(make(layout));
    let changed = JSON.stringify(found.pages) !== JSON.stringify(layout.pages);
    layout.pages = found.pages;
    layout.total = found.total;
    // one split per pass: it moves everything after it
    const first = found.breaks[0];
    if (first) {
      // parts of an already split table are separate tables for Word, "origin" maps them back
      const done = [];
      for (let t = 1; done.length < first.table; t += 1) {
        const starts = [0, ...(layout.splits[t] ?? [])];
        for (const s of starts) done.push([t, s]);
      }
      const [table, offset] = done[first.table - 1];
      const row = offset ? offset + first.row - 1 : first.row;
      layout.splits[table] = [...(layout.splits[table] ?? []), row].sort((a, b) => a - b);
      changed = true;
    }
    if (!changed) break;
  }
  writeFileSync(layoutFile, `${JSON.stringify(layout)}\n`);
}

const docx = make(layout);
writeFileSync(join(course, 'note.docx'), docx);
const errors = lintDocx(docx, { pages: layout.pages.length > 0, figureHeight: false });
console.log(`note.docx written, pages: ${layout.total}, split tables: ${JSON.stringify(layout.splits)}`);
console.log(errors.length ? errors.join('\n') : 'DOCX rules: no errors');
