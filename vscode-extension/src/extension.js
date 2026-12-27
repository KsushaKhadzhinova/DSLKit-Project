'use strict';
const { check, render, previewHtml } = require('./logic.js');
const { loadMain } = require('./core.js');

const isDsl = (doc) => doc.languageId === 'dslkit';

// `vscode` and `load` are parameters so that tests can replace them.
const activate = (context, vscode = require('vscode'), load = loadMain) => {
  const diagnostics = vscode.languages.createDiagnosticCollection('dslkit');
  let panel;
  let current;
  const options = () => {
    const config = vscode.workspace.getConfiguration('dslkit');
    return { lang: config.get('language'), standard: config.get('standard') };
  };

  const validate = async (doc) => {
    if (!isDsl(doc)) return;
    const { problems, failure } = await check(await load(), doc.getText(), options());
    const list = problems.map((item) => {
      const line = Math.min(item.line, Math.max(0, doc.lineCount - 1));
      const range = new vscode.Range(line, 0, line, doc.lineAt(line).text.length);
      const found = new vscode.Diagnostic(range, item.message, item.severity === 'error' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning);
      found.code = item.code;
      found.source = 'dslkit';
      return found;
    });
    if (failure) list.push(new vscode.Diagnostic(new vscode.Range(0, 0, 0, 0), failure, vscode.DiagnosticSeverity.Error));
    diagnostics.set(doc.uri, list);
  };

  const refresh = async () => {
    const editor = vscode.window.activeTextEditor;
    if (!panel || !editor || !isDsl(editor.document)) return;
    panel.webview.html = previewHtml(await render(await load(), editor.document.getText(), options()));
  };

  const open = async () => {
    if (!panel) {
      panel = vscode.window.createWebviewPanel('dslkitPreview', 'DSLKit', vscode.ViewColumn.Beside, {});
      panel.onDidDispose(() => {
        panel = undefined;
      });
    }
    await refresh();
  };

  const touch = async (doc) => {
    await validate(doc);
    await refresh();
  };

  context.subscriptions.push(
    diagnostics,
    vscode.commands.registerCommand('dslkit.preview', open),
    vscode.workspace.onDidOpenTextDocument(validate),
    vscode.workspace.onDidChangeTextDocument((event) => touch(event.document)),
    vscode.workspace.onDidCloseTextDocument((doc) => diagnostics.delete(doc.uri)),
    vscode.window.onDidChangeActiveTextEditor(refresh),
  );
  vscode.workspace.textDocuments.forEach(validate);
};

const deactivate = () => undefined;

module.exports = { activate, deactivate };
