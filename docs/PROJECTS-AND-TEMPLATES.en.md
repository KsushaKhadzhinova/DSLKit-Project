# Projects and templates: how it is explained to the user

Russian version: [PROJECTS-AND-TEMPLATES.md](PROJECTS-AND-TEMPLATES.md).

## The rule

- **Templates** are ready starting points. They are not the user's, and they sit in a read-only gallery ("Templates", "Shared examples"). "Use template" opens a copy in the editor; the copy joins "My projects" when it is saved.
- **Projects** are the user's own saved diagrams. A new account and a guest start with zero projects.

## Names and edits from two tabs

- The name of a project or a template is at most 80 characters, as on the server: the rename field says so, a longer name from the code is cut.
- A project without a title is named in the language of the page on any device.
- When the open template was changed in another tab, the editor asks: "Keep mine", "Take theirs" or "Save a copy".
- A save that changes nothing adds no version on the server.

## What changed

- A one-line explanation sits under the headings "My projects", "My templates", "Shared examples" and "Trash" (`#section-lead`, texts in `LABELS.leads` of `site/js/components/dashboard.js`).
- An empty project list shows the block `#projects-empty`: "No projects yet. Pick a template or create a blank diagram." with two buttons: "Pick a template" (`welcome.html`) and "Blank diagram" (`editor.html`).
- The "Templates" page has the note `.welcome__note`, and the card caption is now "Use template".
- The editor tour: the "Templates" step says a template is not the user's and that its copy is edited.
- Seeding is removed: `initDashboard` and `initEditorProjects` no longer call `store.seed(starterProjects())`, and registration does not add examples to the new account (`adoptGuestWork`). The server never seeded: it stores only projects the user saved (`server/src/routes-projects.js`); the seeders live in the teaching parts `course-project` and `part-2`.

## Existing users

Nothing is deleted. Examples that an older version added (`seed: true`) stay in the list, the `seeded` flag is not touched, and the empty state is not shown while the list has records. `store.seed` and `seeds.js` are kept (covered by tests); no page calls them now.

## Checks

- Unit tests: `projects-seed.test.js`, `projects.test.js`, `quota-welcome.test.js`, `home-user-paths.test.js` (coverage 100 %).
- E2E: `testing-course/full/auth-e2e.py`, checks `AUTH-*-05` and `AUTH-*-05b` (a new account: zero projects, the empty state, both buttons through `click_ui`).

## Where used in other projects and the IDEF0 A0 ↔ A1 link

Below the "Where used" list, the block properties panel (T029, minimal version) shows "In other projects": projects of the same notation whose code names the same identifier, with the line and a `?p=<id>` link. In IDEF0 the link goes by names: the diagram named like a box (A1) is its decomposition; the parent of an A0 box is the diagram that has a box named like this diagram. Nothing is stored: the links are read from the code of the projects.
