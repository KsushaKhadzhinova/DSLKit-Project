// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { watchPageErrors } from './utils/page-errors.js';
import { initAnalytics } from './analytics.js';
import { initAccordion } from './components/accordion.js';
import { initBackLink } from './components/back-link.js';
import { initAutomation } from './components/automation.js';
import { initClarify } from './components/clarify-panel.js';
import { initReviewPanel } from './components/review-panel.js';
import { initAppSearch } from './components/app-search.js';
import { initAuthForm, initAuthMenu } from './components/auth.js';
import { initAuthGate } from './components/auth-gate.js';
import { initPasswordReset } from './components/password-reset.js';
import { initBurger } from './components/burger.js';
import { initCanvasDrag } from './components/canvas-drag.js';
import { initDashboard } from './components/dashboard.js';
import { initDecision } from './components/decision.js';
import { initDocs } from './components/docs.js';
import { initExpert } from './components/expert.js';
import { initFonts } from './components/fonts.js';
import { initDiagramRunner } from './components/diagram-runner.js';
import { initEditor } from './components/editor.js';
import { initCodeInput } from './components/code-input.js';
import { initEditorActions } from './components/editor-actions.js';
import { initEditorPalette } from './components/editor-palette.js';
import { initEditorProperties } from './components/editor-properties.js';
import { initEditorProjects } from './components/editor-projects.js';
import { initEditorTools } from './components/editor-tools.js';
import { initExport } from './components/export-menu.js';
import { initImport } from './components/import-menu.js';
import { initLangSwitch } from './components/lang-switch.js';
import { initPricing } from './components/pricing.js';
import { registerServiceWorker } from './components/pwa.js';
import { initOrientation } from './components/orientation.js';
import { initEditorLayout } from './components/editor-layout.js';
import { initNativeValidation } from './components/native-validation.js';
import { initNotationFilter } from './components/notation-filter.js';
import { initPopups } from './components/popups.js';
import { initSecurity } from './components/security.js';
import { initAccountTransfer } from './components/account-transfer.js';
import { initSettings } from './components/settings.js';
import { initTheme } from './components/theme.js';
import { initQuota } from './components/quota.js';
import { initTour } from './components/tour.js';
import { initToasts } from './components/toast.js';
import { initWelcome } from './components/welcome.js';
import { initServerAdmin } from './components/server-admin.js';
import { initWaitlistForm } from './components/waitlist-form.js';
import { getStorage } from './utils/storage.js';

export const COMPONENTS = [
  initAnalytics,
  initTheme,
  initLangSwitch,
  initToasts,
  initBurger,
  initBackLink,
  initAuthGate,
  initAuthMenu,
  initAccordion,
  initNotationFilter,
  initWaitlistForm,
  initServerAdmin,
  initPricing,
  initAuthForm,
  initPasswordReset,
  initNativeValidation,
  initDashboard,
  initQuota,
  initWelcome,
  initDocs,
  initExpert,
  initDecision,
  initAppSearch,
  initSettings,
  initFonts,
  initSecurity,
  initAccountTransfer,
  initEditor,
  initEditorProjects,
  initCodeInput,
  initEditorActions,
  initEditorTools,
  initAutomation,
  initClarify,
  initReviewPanel,
  initEditorPalette,
  initEditorProperties,
  initExport,
  initImport,
  initTour,
  initCanvasDrag,
  initOrientation,
  initEditorLayout,
  initDiagramRunner,
  initPopups,
];

// Starts every component that finds its markup on the page; a failing component is reported and does not stop the others.
export const boot = (root, { components = COMPONENTS, logger = console } = {}) => {
  const storage = getStorage(root.defaultView);
  const started = [];
  components.forEach((init) => {
    try {
      if (init({ root, storage })) started.push(init.name);
    } catch (error) {
      logger.error(`DSLKit: component ${init.name} failed`, error);
    }
  });
  // The placeholders of the markup stay hidden until the components have written the real content.
  root.documentElement.classList.add('is-ready');
  return started;
};

/* node:coverage disable */
if (typeof document !== 'undefined') {
  watchPageErrors(document);
  boot(document);
  registerServiceWorker({ navigator: document.defaultView.navigator, root: document });
}
/* node:coverage enable */
