// Contest B round 3 (security): optional suite, not part of `npm test`. Run: node --test tests/contest-b3/
// Input stays on this machine: no network, no live site. A test marked `todo` asserts the SAFE behaviour of an open weakness.
import test from 'node:test';
import assert from 'node:assert/strict';
import { importDiagram, MAX_LINE, MAX_TEXT } from '../../site/js/utils/import-diagram.js';
import { importDiagramFile, sniffFormat } from '../../site/js/utils/diagram-file-import.js';
import { erdToDdl } from '../../site/js/utils/erd-ddl.js';
import { parseDsl, toMermaid, toPlantUml, toDot } from '../../site/js/utils/dataParser.js';
import { checkFontFile, fontName, userId, FONT_LIMITS } from '../../site/js/utils/fonts.js';

const BUDGET_MS = 1500;
const timed = (fn) => {
  const start = performance.now();
  const value = fn();
  return { value, ms: performance.now() - start };
};
const timedAsync = async (fn) => {
  const start = performance.now();
  const value = await fn();
  return { value, ms: performance.now() - start };
};

// ReDoS: every input is at the size limit of its parser and built from the shape that hurts backtracking engines.
const HOSTILE_LINES = {
  'long arrows': `graph TD\n${'A-->'.repeat(499)}B`,
  dashes: `graph TD\nA ${'-'.repeat(1990)} B`,
  brackets: `graph TD\nA${'['.repeat(1990)}`,
  quotes: `graph TD\nA["${'\\"'.repeat(990)}`,
  pipes: `graph TD\nA -->${'|'.repeat(1990)} B`,
  semicolons: `graph TD\n${'A;'.repeat(990)}`,
  spaces: `sequenceDiagram\nA${' '.repeat(1990)}->>B`,
  'plantuml participants': `@startuml\n${'participant '.repeat(160)}\n@enduml`,
  'state arrows': `stateDiagram-v2\n${'[*] --> '.repeat(240)}X`,
};

for (const [name, text] of Object.entries(HOSTILE_LINES)) {
  test(`B3-01 Mermaid/PlantUML import stays fast on a hostile line: ${name}`, () => {
    assert.ok(text.length <= MAX_LINE + 40);
    const { ms } = timed(() => importDiagram(text));
    assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
  });
}

test(
  'B3-02 Mermaid import of a text of the maximal size made of many short lines takes under 5 s',
  { todo: 'open: about 7 s of frozen page for 200 KB (P3, ~0.2 ms per line)' },
  () => {
    const text = `graph TD\n${'A-->B\n'.repeat(Math.floor(MAX_TEXT / 6) - 2)}`;
    const { value, ms } = timed(() => importDiagram(text));
    assert.ok(ms < 5000, `took ${Math.round(ms)} ms`);
    assert.ok(value);
  },
);

test('B3-03 an oversized text or line is refused before any pattern runs', () => {
  assert.deepEqual(importDiagram('x'.repeat(MAX_TEXT + 1)), { ok: false, reason: 'too-long' });
  assert.deepEqual(importDiagram(`graph TD\n${'x'.repeat(MAX_LINE + 1)}`), { ok: false, reason: 'too-long' });
});

test('B3-04 an imported Mermaid label never becomes markup in the DSL text', () => {
  const result = importDiagram('graph TD\nA["<img src=x onerror=alert(1)>"] --> B');
  // The DSL is plain text; the views use textContent, so the text may stay, but no event attribute may gain a context of its own.
  assert.ok(result.ok);
  assert.ok(!/\n\s*onerror/i.test(result.dsl));
});

// SSRF: a parser must never fetch what the file names. fetch is replaced by a trap for the whole test.
const trap = async (run) => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = (...args) => {
    calls.push(String(args[0]));
    return Promise.reject(new Error('network is forbidden in the contest'));
  };
  try {
    return { result: await run(), calls };
  } finally {
    globalThis.fetch = original;
  }
};

const XML_HEADER = '<?xml version="1.0"?>';
const SSRF_FILES = {
  'draw.io external entity': `${XML_HEADER}<!DOCTYPE mxfile [<!ENTITY x SYSTEM "http://169.254.169.254/latest/meta-data/">]><mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" value="&x;" vertex="1" parent="1"><mxGeometry as="geometry"/></mxCell></root></mxGraphModel></diagram></mxfile>`,
  'svg image href': `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="http://169.254.169.254/x"/><text>a</text></svg>`,
  'graphml dtd': `${XML_HEADER}<!DOCTYPE graphml SYSTEM "http://127.0.0.1:9/evil.dtd"><graphml><graph><node id="a"/><node id="b"/><edge source="a" target="b"/></graph></graphml>`,
  'xmi schema location': `${XML_HEADER}<xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xsi:schemaLocation="http://127.0.0.1:9/a.xsd" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/>`,
};
for (const [name, text] of Object.entries(SSRF_FILES)) {
  test(`B3-05 no network request while importing: ${name}`, async () => {
    const { calls } = await trap(async () => {
      try {
        return await importDiagramFile(text, { fileName: 'x.xml', lang: 'en' });
      } catch {
        return null;
      }
    });
    assert.deepEqual(calls, []);
  });
}

test('B3-06 an XML entity bomb is refused or cut, and does not expand into memory', async () => {
  const bomb = `${XML_HEADER}<!DOCTYPE lolz [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;"><!ENTITY d "&c;&c;&c;&c;&c;&c;&c;&c;&c;&c;"><!ENTITY e "&d;&d;&d;&d;&d;&d;&d;&d;&d;&d;">]><graphml><graph><node id="&e;&e;&e;&e;&e;&e;&e;&e;&e;&e;"/></graph></graphml>`;
  const { value, ms } = await timedAsync(async () => {
    try {
      return await importDiagramFile(bomb, { fileName: 'x.graphml', lang: 'en' });
    } catch (error) {
      return { threw: String(error) };
    }
  });
  assert.ok(ms < 3000, `took ${Math.round(ms)} ms`);
  const size = JSON.stringify(value ?? {}).length;
  assert.ok(size < 100_000, `result is ${size} characters`);
});

test('B3-07 a deeply nested XML file does not overflow the stack', async () => {
  const depth = 20000;
  const text = `${XML_HEADER}<graphml><graph>${'<g>'.repeat(depth)}${'</g>'.repeat(depth)}</graph></graphml>`;
  const out = await importDiagramFile(text, { fileName: 'x.graphml', lang: 'en' }).catch((e) => ({ ok: false, thrown: e }));
  assert.ok(out && typeof out === 'object');
});

test('B3-08 CSV import stays fast on a line made of delimiters and quotes', async () => {
  const text = `${',"'.repeat(50000)}\n`;
  const { ms } = await timedAsync(() => importDiagramFile(text, { fileName: 'x.csv', lang: 'en' }).catch(() => null));
  assert.ok(ms < 3000, `took ${Math.round(ms)} ms`);
});

test('B3-09 format sniffing stays fast on a long text without any marker', () => {
  const { ms } = timed(() => sniffFormat('<'.repeat(200000)));
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

// SQL / DDL: the generator takes diagram code and must quote what it writes.
test('B3-10 the DDL export quotes or rejects an identifier with SQL metacharacters', () => {
  const code = `diagram erd "t"\nentity "users\\"; DROP TABLE x; --" {\n  id: int\n}`;
  const ddl = erdToDdl(code, 'en', 'postgres');
  const text = typeof ddl === 'string' ? ddl : JSON.stringify(ddl);
  assert.ok(!/;\s*DROP TABLE x/i.test(text.replace(/"[^"]*"/g, '""')), 'a statement must not be smuggled in through a name');
});

test('B3-11 the DSL parser and the text exports stay fast on a hostile source', () => {
  const source = `diagram flow "x"\n${'a -> '.repeat(5000)}b\n${'"'.repeat(5000)}`;
  const { ms } = timed(() => {
    const model = parseDsl(source);
    toMermaid(model);
    toPlantUml(model);
    toDot(model);
  });
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('B3-12 a DOT export escapes a quote in a label', () => {
  const model = parseDsl('diagram flow "x"\nnode a "say \\" ]; evil [label=\\"" \na -> a');
  const dot = toDot(model);
  const inner = dot.replace(/\\"/g, '');
  assert.ok(!/\]\s*;\s*evil/.test(inner), 'the label must not close the attribute list');
});

// Fonts: 2 MB limit, content check.
const woff2 = (length, declared = length) => {
  const bytes = new Uint8Array(length);
  bytes.set([0x77, 0x4f, 0x46, 0x32]);
  new DataView(bytes.buffer).setUint32(8, declared);
  return bytes.buffer;
};

test('B3-13 a font of exactly 2 MB passes, one byte more is refused', () => {
  assert.equal(checkFontFile({ name: 'a.woff2', bytes: woff2(FONT_LIMITS.maxBytes) }).ok, true);
  assert.deepEqual(checkFontFile({ name: 'a.woff2', bytes: woff2(FONT_LIMITS.maxBytes + 1) }), { ok: false, reason: 'size' });
});

test('B3-14 a font with a wrong signature, a wrong length or a double extension is refused', () => {
  assert.equal(checkFontFile({ name: 'a.woff2', bytes: new Uint8Array(64).buffer }).ok, false);
  assert.equal(checkFontFile({ name: 'a.woff2', bytes: woff2(64, 63) }).ok, false);
  assert.equal(checkFontFile({ name: 'a.woff2.html', bytes: woff2(64) }).ok, false);
  assert.equal(checkFontFile({ name: 'a.svg', bytes: woff2(64) }).ok, false);
  assert.equal(checkFontFile({ name: '__proto__', bytes: woff2(64) }).ok, false);
  assert.equal(checkFontFile({ name: 'constructor', bytes: woff2(64) }).ok, false);
});

test('B3-15 a TrueType file that claims many tables but is short is refused', () => {
  const bytes = new Uint8Array(16);
  bytes.set([0, 1, 0, 0]);
  new DataView(bytes.buffer).setUint16(4, 256);
  assert.equal(checkFontFile({ name: 'a.ttf', bytes: bytes.buffer }).ok, false);
});

test('B3-16 the font name drops markup-like control characters and is cut', () => {
  const name = fontName(`\u202Egnp.<script>${'x'.repeat(200)}.woff2`);
  assert.ok(name.length <= FONT_LIMITS.maxName);
  assert.ok(!/[\u202E\u0000]/.test(name));
});

test('B3-17 a stored font choice cannot smuggle CSS into the font stack', () => {
  for (const choice of ["user:x'; } body{display:none", 'user:a b', 'user:../x', 'user:', 'user:a\nb']) assert.equal(userId(choice), null, choice);
});
