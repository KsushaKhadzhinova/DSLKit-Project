# Licenses

- Repository root (core, site, client, CLI, documentation, templates): MIT, file `LICENSE`. Copyright holder in the file: KsushaKhadzhinova (taken from the repository owner's git config; the owner confirms the wording).
- `server/`: AGPL-3.0-only, file `server/LICENSE`, `license` field in `server/package.json`.
- `cli/`: MIT, file `cli/LICENSE`, `license` field in `cli/package.json`.

## Dependency compatibility

Check: `npm run licenses:check` (script `ci/check-licenses.mjs`). The MIT part accepts permissive licenses only; `server/` additionally accepts copyleft compatible with AGPL-3.0.

Root dependencies as of 2026-12-27 (320 packages): MIT 255, Apache-2.0 29, ISC 17, BSD-2-Clause 7, BSD-3-Clause 5, BlueOak-1.0.0 3, MPL-2.0 1, 0BSD 1, GPL-3.0-or-later 1.

The only exception: `@cspell/dict-ru_ru` (GPL-3.0-or-later). It is a spell-check dictionary, a dev-only dependency that is neither shipped nor linked into the product, so it does not affect the MIT license. The exception is recorded in `ci/check-licenses.mjs`.

Apache-2.0 and MPL-2.0 are compatible with MIT (their notices are kept on distribution). All listed licenses are compatible with AGPL-3.0.

This report is not legal advice.
