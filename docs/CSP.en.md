# Content-Security-Policy for dslkit.app (dslkit-app service)

The single source of the policy is [tools/csp.js](../tools/csp.js); the Russian document [CSP.md](CSP.md) has the full inventory.

A Render `runtime: node` service does not accept a `headers:` block (static sites only), so `tools/server.js` sets the headers. The `CSP_REPORT_ONLY=1` variable in `render-app.yaml` sends the policy as `Content-Security-Policy-Report-Only`; `X-Content-Type-Options`, `Referrer-Policy`, `Cross-Origin-Opener-Policy` and the rest are unchanged.

Audit of site/: no inline scripts, `on…=` handlers, `<style>`, `style="…"`, `eval`, `new Function` or `document.write` (kept by `tools/csp-guard.test.js`). `innerHTML` receives only fixed icons and templates. The one relaxation is `style-src 'unsafe-inline'`, because of the SVG from the external rendering engine.

Rollout plan: 1) deploy with `CSP_REPORT_ONLY=1`; 2) watch the browser console and violation reports for a week; 3) with zero violations remove the variable in the Render panel and in `render-app.yaml` (the policy becomes enforcing); 4) add `upgrade-insecure-requests` separately, as in `panelHeader({ reportOnly: false })`. Steps 3 and 4 need the owner's confirmation.
