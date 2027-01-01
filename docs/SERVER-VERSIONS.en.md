# Diagram versions from the server (CW3)

For a project kept on the server (a signed-in user, a synced project) the "Versions" tab under the editor code shows a "Versions on the server" section. The local history (browser "commits") stays as it was.

## What it does

- **List.** Versions from the newest to the oldest: number, title, time. Read from `GET /projects/:id/versions`. The server keeps a limited number of the latest versions.
- **Compare with the current code.** The "Compare with the current code" button opens the existing comparison view (`diff-view.js`).
- **Compare two versions.** Tick two versions and press "Compare two versions". A third tick drops the oldest choice. The text of a version is read from `GET /projects/:id/versions/:rev`.
- **Restore.** The "Restore" button (and "Revert to this version" in the comparison view) puts the text of the version into the editor. Saving works as usual (Ctrl+S) and creates a new version; older ones are not erased.

## When the section is absent

A guest, a project that is not synced yet, and a page without `?p=` get no section.

## Implementation

`site/js/components/server-versions.js`, wired in `editor-tools.js`. Tests: `tests/site/server-versions.test.js`, `labs/05-javascript-interactivity/editor-server-versions.test.js`.
