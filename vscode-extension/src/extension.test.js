'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { mkdtempSync, mkdirSync, writeFileSync, readFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { inflateRawSync } = require('node:zlib');
const { activate, deactivate } = require('./extension.js');
const { check, render, previewHtml, escape } = require('./logic.js');
const { loadMain, mainPath } = require('./core.js');
const { trace, copyCore } = require('./bundle.js');
const { zip } = require('./zip.js');
const { vsix, manifest } = require('./vsix.js');

const GOOD = 'diagram uml-class "A"\n';
const BAD = 'diagram nonsense "x"\n';

// A good source comes from the real templates, so the tests follow the registry.
const goodPromise = import('../../site/js/notations/index.js').then((m) => m.templateFor('uml-class', 'en'));

const fakeMain =
  (code, out = '', err = '', text = 'text') =>
  async (args, io) => {
    if (out) io.out(out);
    if (err) io.err(err);
    io.write('x', 'y');
    assert.equal(io.read(), text);
    return code;
  };

test('check: problems get 0-based lines; a bad version is a failure', async () => {
  const report = JSON.stringify({
    notation: 'n',
    problems: [
      { line: 3, severity: 'error', code: 'c', message: 'm' },
      { line: 0, severity: 'warning', code: 'w', message: 'x' },
    ],
  });
  const result = await check(fakeMain(1, report), 'text', { lang: 'ru', standard: true });
  assert.deepEqual(
    result.problems.map((p) => p.line),
    [2, 0],
  );
  assert.equal(result.notation, 'n');
  const failed = await check(fakeMain(2, '', 'bad version'), 'text');
  assert.deepEqual(failed, { problems: [], failure: 'bad version' });
});

test('render: svg or error', async () => {
  assert.deepEqual(await render(fakeMain(0, '<svg/>'), 'text', { lang: 'ru' }), { svg: '<svg/>' });
  assert.deepEqual(await render(fakeMain(1, '', 'nope'), 'text'), { error: 'nope' });
});

test('preview html: image for svg, escaped text for errors', () => {
  assert.match(previewHtml({ svg: '<svg/>' }), /src="data:image\/svg\+xml;base64,PHN2Zy8\+"/);
  const html = previewHtml({ error: '<b>"&' });
  assert.match(html, /&#60;b&#62;&#34;&#38;/);
  assert.equal(escape('a'), 'a');
});

test('real core: check and render', async () => {
  const main = await loadMain();
  const good = await goodPromise;
  assert.deepEqual((await check(main, good)).problems, []);
  const bad = await check(main, BAD);
  assert.ok(bad.problems.length > 0);
  assert.ok(bad.problems.every((p) => p.line >= 0));
  assert.match((await render(main, good)).svg, /^<svg/);
  assert.ok((await render(main, BAD)).error);
  assert.ok((await check(main, '// dsl-version: 99\n' + GOOD)).failure);
});

test('core path: bundled copy wins over the repository CLI', () => {
  const root = mkdtempSync(join(tmpdir(), 'dslkit-core-'));
  assert.equal(mainPath(root), join(root, '..', 'cli', 'src', 'main.js'));
  mkdirSync(join(root, 'core', 'cli', 'src'), { recursive: true });
  writeFileSync(join(root, 'core', 'cli', 'src', 'main.js'), '');
  assert.equal(mainPath(root), join(root, 'core', 'cli', 'src', 'main.js'));
  assert.match(mainPath(), /cli[\\/]src[\\/]main\.js$/);
});

test('bundle: traces relative imports and copies them with their layout', () => {
  const base = mkdtempSync(join(tmpdir(), 'dslkit-src-'));
  mkdirSync(join(base, 'a'));
  writeFileSync(join(base, 'a', 'main.js'), "import { x } from './b.js';\nimport('../c.js');\nimport fs from 'node:fs';\n");
  writeFileSync(join(base, 'a', 'b.js'), "export * from '../c.js';\n");
  writeFileSync(join(base, 'c.js'), 'export const x = 1;\n');
  const files = trace(join(base, 'a', 'main.js'));
  assert.equal(files.length, 3);
  const target = mkdtempSync(join(tmpdir(), 'dslkit-out-'));
  const names = copyCore(join(base, 'a', 'main.js'), base, target);
  assert.deepEqual(names.sort(), ['a/b.js', 'a/main.js', 'c.js']);
  assert.equal(readFileSync(join(target, 'c.js'), 'utf8'), 'export const x = 1;\n');
});

test('zip: entries can be read back', () => {
  const buf = zip([
    { name: 'a.txt', data: 'hello hello hello' },
    { name: 'd/b.txt', data: Buffer.from('b') },
  ]);
  assert.equal(buf.readUInt32LE(0), 0x04034b50);
  const end = buf.length - 22;
  assert.equal(buf.readUInt32LE(end), 0x06054b50);
  assert.equal(buf.readUInt16LE(end + 10), 2);
  const size = buf.readUInt32LE(18);
  const nameLen = buf.readUInt16LE(26);
  assert.equal(buf.subarray(30, 30 + nameLen).toString(), 'a.txt');
  assert.equal(inflateRawSync(buf.subarray(30 + nameLen, 30 + nameLen + size)).toString(), 'hello hello hello');
});

test('vsix: manifest, content types and files under extension/', () => {
  const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));
  assert.match(manifest(pkg), /Id="dslkit-vscode" Version="0\.1\.0" Publisher="dslkit"/);
  const text = vsix(pkg, [{ name: 'package.json', data: '{}' }]).toString('latin1');
  assert.ok(text.includes('[Content_Types].xml'));
  assert.ok(text.includes('extension.vsixmanifest'));
  assert.ok(text.includes('extension/package.json'));
});

// A small stand-in for the vscode API.
const harness = (docs, active) => {
  const handlers = {};
  const state = { sets: [], deleted: [], panels: [], configs: { language: 'en', standard: false } };
  const vscode = {
    Range: class {
      constructor(...a) {
        this.a = a;
      }
    },
    Diagnostic: class {
      constructor(range, message, severity) {
        Object.assign(this, { range, message, severity });
      }
    },
    DiagnosticSeverity: { Error: 0, Warning: 1 },
    ViewColumn: { Beside: -2 },
    languages: { createDiagnosticCollection: () => ({ set: (u, l) => state.sets.push([u, l]), delete: (u) => state.deleted.push(u) }) },
    commands: {
      registerCommand: (name, fn) => {
        handlers[name] = fn;
        return { name };
      },
    },
    workspace: {
      textDocuments: docs,
      getConfiguration: () => ({ get: (key) => state.configs[key] }),
      onDidOpenTextDocument: (fn) => {
        handlers.open = fn;
      },
      onDidChangeTextDocument: (fn) => {
        handlers.change = fn;
      },
      onDidCloseTextDocument: (fn) => {
        handlers.close = fn;
      },
    },
    window: {
      get activeTextEditor() {
        return active.editor;
      },
      onDidChangeActiveTextEditor: (fn) => {
        handlers.editor = fn;
      },
      createWebviewPanel: () => {
        const panel = {
          webview: { html: '' },
          onDidDispose: (fn) => {
            panel.dispose = fn;
          },
        };
        state.panels.push(panel);
        return panel;
      },
    },
  };
  return { vscode, handlers, state };
};

const doc = (text, languageId = 'dslkit') => {
  const lines = text.split('\n');
  return { languageId, uri: { id: text }, lineCount: lines.length, getText: () => text, lineAt: (n) => ({ text: lines[n] }) };
};

test('extension: diagnostics, preview and lifecycle', async () => {
  const good = await goodPromise;
  const bad = doc(BAD);
  const active = { editor: undefined };
  const { vscode, handlers, state } = harness([bad, doc('x', 'text')], active);
  const context = { subscriptions: [] };
  activate(context, vscode);
  assert.equal(context.subscriptions.length, 6);
  await new Promise((r) => setTimeout(r, 200));
  const [uri, list] = state.sets.at(-1);
  assert.equal(uri, bad.uri);
  assert.ok(list.length > 0 && list[0].source === 'dslkit' && list[0].code);
  assert.equal(state.sets.length, 1);

  // A problem beyond the last line is clamped; a failure is added as a diagnostic.
  const tail = doc('// dsl-version: 99\n' + good);
  await handlers.open(tail);
  assert.ok(state.sets.at(-1)[1].some((d) => d.severity === 0));
  await handlers.open(doc(good));
  assert.deepEqual(state.sets.at(-1)[1], []);

  // Preview: nothing without a dslkit editor, then a panel that follows the text.
  await handlers['dslkit.preview']();
  assert.equal(state.panels[0].webview.html, '');
  active.editor = { document: doc(good) };
  await handlers['dslkit.preview']();
  assert.match(state.panels[0].webview.html, /data:image\/svg\+xml/);
  active.editor = { document: doc(BAD) };
  await handlers.change({ document: doc(BAD) });
  assert.match(state.panels[0].webview.html, /<pre>/);
  active.editor = { document: doc('x', 'text') };
  state.panels[0].webview.html = 'kept';
  await handlers.editor();
  assert.equal(state.panels[0].webview.html, 'kept');
  active.editor = undefined;
  await handlers.editor();
  handlers.close({ uri: 'u' });
  assert.deepEqual(state.deleted, ['u']);
  await handlers['dslkit.preview']();
  assert.equal(state.panels.length, 1);
  state.panels[0].dispose();
  active.editor = { document: doc(good) };
  await handlers['dslkit.preview']();
  assert.equal(state.panels.length, 2);
  assert.equal(deactivate(), undefined);
});

test('extension: the default load uses the real core', async () => {
  const { vscode, state } = harness([doc(BAD)], { editor: undefined });
  activate({ subscriptions: [] }, vscode, undefined);
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(state.sets.length >= 1);
});

test('extension: warnings are warnings and far lines are clamped', async () => {
  const report = JSON.stringify({ notation: 'n', problems: [{ line: 50, severity: 'warning', code: 'w', message: 'm' }] });
  const { vscode, state } = harness([], { editor: undefined });
  const handlers = {};
  vscode.workspace.onDidOpenTextDocument = (fn) => {
    handlers.open = fn;
  };
  activate({ subscriptions: [] }, vscode, async () => fakeMain(1, report, '', 'a'));
  await handlers.open(doc('a'));
  const [, list] = state.sets.at(-1);
  assert.equal(list[0].severity, 1);
  assert.deepEqual(list[0].range.a, [0, 0, 0, 1]);
});
