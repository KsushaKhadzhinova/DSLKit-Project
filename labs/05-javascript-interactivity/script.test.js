import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { COMPONENTS, boot } from '../../site/js/script.js';

const load = (page) => new JSDOM(readFileSync(`site/${page}`, 'utf8'), { url: 'http://localhost/' }).window.document;

test('the landing page starts the theme, burger, FAQ and filter components', () => {
  assert.deepEqual(boot(load('index.html')), [
    'initTheme',
    'initLangSwitch',
    'initToasts',
    'initBurger',
    'initAuthMenu',
    'initAccordion',
    'initNotationFilter',
    'initReportIssue',
  ]);
});

test('the English landing page starts the same components', () => {
  assert.equal(boot(load('en/index.html')).length, 8);
});

test('the dashboard, the settings and the editor start their own components', () => {
  assert.deepEqual(boot(load('app/dashboard.html')), [
    'initTheme',
    'initLangSwitch',
    'initToasts',
    'initAuthGate',
    'initAuthMenu',
    'initDashboard',
    'initQuota',
    'initAppSearch',
    'initTour',
    'initPopups',
  ]);
  assert.deepEqual(boot(load('app/settings.html')), [
    'initTheme',
    'initLangSwitch',
    'initToasts',
    'initAuthMenu',
    'initNativeValidation',
    'initQuota',
    'initAppSearch',
    'initSettings',
    'initFonts',
    'initFilePick',
    'initSecurity',
    'initAccountTransfer',
    'initTour',
  ]);
  assert.deepEqual(boot(load('app/editor.html')), [
    'initTheme',
    'initLangSwitch',
    'initToasts',
    'initAuthMenu',
    'initReportIssue',
    'initShareDialog',
    'initCommentsPanel',
    'initNativeValidation',
    'initEditor',
    'initEditorProjects',
    'initTextStyle',
    'initCodeInput',
    'initCodeComplete',
    'initCodeSearch',
    'initEditorActions',
    'initEditorKeys',
    'initEditorTools',
    'initAutomation',
    'initClarify',
    'initReviewPanel',
    'initEditorPalette',
    'initEditorProperties',
    'initExport',
    'initImport',
    'initTour',
    'initWhatsNew',
    'initCanvasDrag',
    'initOrientation',
    'initEditorLayout',
    'initDiagramRunner',
    'initFunnelEvents',
    'initPopups',
  ]);
});

test('the welcome page lists templates and shows the quota', () => {
  assert.deepEqual(boot(load('app/welcome.html')), [
    'initTheme',
    'initLangSwitch',
    'initToasts',
    'initAuthMenu',
    'initQuota',
    'initWelcome',
    'initAppSearch',
    'initTour',
  ]);
});

test('the sign-in and registration pages start the form', () => {
  for (const page of ['app/register.html', 'en/app/register.html'])
    assert.deepEqual(boot(load(page)), ['initTheme', 'initLangSwitch', 'initToasts', 'initReportIssue', 'initAuthForm', 'initNativeValidation'], page);
  for (const page of ['app/login.html', 'en/app/login.html'])
    assert.deepEqual(
      boot(load(page)),
      ['initTheme', 'initLangSwitch', 'initToasts', 'initReportIssue', 'initAuthForm', 'initNativeValidation', 'initFilePick', 'initAccountTransfer'],
      page,
    );
});

test('a page without interactive markup starts only the theme and the report button', () => {
  assert.deepEqual(boot(load('errors/404.html')), ['initTheme', 'initToasts', 'initReportIssue']);
});

test('a failing component is reported and the others still start', () => {
  const logger = { error: mock.fn() };
  const broken = function brokenComponent() {
    throw new Error('boom');
  };
  const started = boot(load('index.html'), { components: [broken, ...COMPONENTS], logger });
  assert.equal(logger.error.mock.callCount(), 1);
  assert.match(logger.error.mock.calls[0].arguments[0], /brokenComponent failed/);
  assert.equal(started.length, 8);
});

test('the expert and decision pages start their own components', () => {
  assert.deepEqual(boot(load('app/expert.html')), [
    'initTheme',
    'initLangSwitch',
    'initToasts',
    'initAuthMenu',
    'initNativeValidation',
    'initQuota',
    'initExpert',
    'initAppSearch',
    'initTour',
  ]);
  assert.deepEqual(boot(load('en/app/decision.html')), [
    'initTheme',
    'initLangSwitch',
    'initToasts',
    'initAuthMenu',
    'initQuota',
    'initDecision',
    'initAppSearch',
    'initTour',
  ]);
});
