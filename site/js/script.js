// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { watchPageErrors } from './utils/page-errors.js';
import { initAnalytics } from './analytics.js';
import { initAccordion } from './components/accordion.js';
import { initBackLink } from './components/back-link.js';
import { initBoard } from './components/board.js';
import { initAutomation } from './components/automation.js';
import { initClarify } from './components/clarify-panel.js';
import { initReviewPanel } from './components/review-panel.js';
import { initAppSearch } from './components/app-search.js';
import { initAuthForm, initAuthMenu } from './components/auth.js';
import { initAuthGate } from './components/auth-gate.js';
import { initPasswordReset } from './components/password-reset.js';
import { initEmailConfirm } from './components/email-confirm.js';
import { initBurger } from './components/burger.js';
import { initCanvasDrag } from './components/canvas-drag.js';
import { initDashboard } from './components/dashboard.js';
import { initDecision } from './components/decision.js';
import { initDocs } from './components/docs.js';
import { initLessons } from './components/lessons.js';
import { initExpert } from './components/expert.js';
import { initFilePick } from './components/file-pick.js';
import { initFonts } from './components/fonts.js';
import { initDiagramRunner } from './components/diagram-runner.js';
import { initEditor } from './components/editor.js';
import { initCodeInput } from './components/code-input.js';
import { initCodeComplete } from './components/code-complete.js';
import { initCodeSearch } from './components/code-search.js';
import { initWhatsNew } from './components/whats-new.js';
import { initEditorKeys } from './components/editor-keys.js';
import { initEditorActions } from './components/editor-actions.js';
import { initEditorPalette } from './components/editor-palette.js';
import { initEditorProperties } from './components/editor-properties.js';
import { initEditorProjects } from './components/editor-projects.js';
import { initTextStyle } from './components/text-style.js';
import { initEditorTools } from './components/editor-tools.js';
import { initExport } from './components/export-menu.js';
import { initImport } from './components/import-menu.js';
import { initLanguageDefault } from './components/language-default.js';
import { initLangSwitch } from './components/lang-switch.js';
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
import { initReportIssue } from './components/report-issue.js';
import { initInvitations, initShareDialog } from './components/share-dialog.js';
import { initCommentsPanel } from './components/comments-panel.js';
import { initFunnelEvents } from './components/funnel-events.js';
import { boot as start } from './boot.js';

export const COMPONENTS = [
  initAnalytics,
  initLanguageDefault,
  initTheme,
  initLangSwitch,
  initToasts,
  initBurger,
  initBackLink,
  initBoard,
  initAuthGate,
  initAuthMenu,
  initAccordion,
  initNotationFilter,
  initWaitlistForm,
  initReportIssue,
  initShareDialog,
  initCommentsPanel,
  initInvitations,
  initServerAdmin,
  initAuthForm,
  initPasswordReset,
  initEmailConfirm,
  initNativeValidation,
  initDashboard,
  initQuota,
  initWelcome,
  initDocs,
  initLessons,
  initExpert,
  initDecision,
  initAppSearch,
  initSettings,
  initFonts,
  initFilePick,
  initSecurity,
  initAccountTransfer,
  initEditor,
  initEditorProjects,
  initTextStyle,
  initCodeInput,
  initCodeComplete,
  initCodeSearch,
  initEditorActions,
  initEditorKeys,
  initEditorTools,
  initAutomation,
  initClarify,
  initReviewPanel,
  initEditorPalette,
  initEditorProperties,
  initExport,
  initImport,
  initTour,
  initWhatsNew,
  initCanvasDrag,
  initOrientation,
  initEditorLayout,
  initDiagramRunner,
  initFunnelEvents,
  initPopups,
];

export const boot = (root, { components = COMPONENTS, logger } = {}) => start(root, { components, logger });

/* node:coverage disable */
if (typeof document !== 'undefined') {
  watchPageErrors(document);
  boot(document);
  registerServiceWorker({ navigator: document.defaultView.navigator, root: document });
}
/* node:coverage enable */
