// Documentation texts (English). Body format: ## and ### headings, paragraphs, - and 1. lists, ``` code blocks, **bold**, `code`, [text](address).
export const DOCS = {
  project: [
    {
      id: 'what-is-dslkit',
      title: 'What is DSLKit',
      body: `DSLKit is a web editor for diagrams as code. You write the diagram as text
in a compact language, and the editor draws it next to the code at once and
checks it against the rules of the chosen notation.

## Why it is useful

- Text is easy to store, compare and copy: a diagram is plain lines.
- The rules of the notation are checked automatically: the editor shows
  errors and warnings with the line number.
- The same code can be drawn by the own engine in the browser, by the
  DSLKit server or by the external Kroki service.

## What is supported

40 notations: IDEF0, IDEF1, IDEF1X, IDEF3, IDEF4, IDEF5, DFD, ERD, BPMN,
Petri nets, GOST 19.701-90 flowcharts, graphs and DAGs, all the main UML
kinds (class, object, component, deployment, package, use case, activity,
state, sequence, communication, timing and others), node trees, mind maps,
organisation charts, C4, network diagrams, decision trees, PERT, RACI
matrices, WBS and eEPC.

## What the code looks like

The first line is always the header: \`diagram <notation> "Title"\`. UML
adds the kind: \`diagram uml class "Shop"\`. The next lines hold elements
and links:

\`\`\`
diagram dfd "Online order"
entity Customer
process 1 "Validate order"
flow Customer -> 1 "order"
flow 1 -> Customer "receipt"
\`\`\`

The full language reference is the file docs/DSL-REFERENCE.md of the
repository, and the step-by-step guides are in the "Guides" section of this
documentation.`,
    },
    {
      id: 'screens-overview',
      title: 'Overview of the screens',
      body: `The application has several pages.

- **Home** (index.html): the description of the product, examples and the
  waiting-list form.
- **Sign up** (register.html) and **sign in** (login.html): creating an
  account and signing in.
- **My projects** (dashboard.html): the list of your diagrams. The page is
  for signed-in users only: a guest is sent to the sign-in page.
- **Templates** (welcome.html, "Welcome"): choosing a notation for a new
  diagram, an empty file, import of PlantUML and Mermaid, a 5-step tour.
- **My templates**, **Shared** and **Trash**: sections of the same
  "My projects" page, switched in the side menu.
- **Editor** (editor.html): the code on the left, the canvas on the right,
  the problems panel at the bottom.
- **Settings** (settings.html): the rendering engine, the theme and the
  editor options.

The top bar of every application page has the diagram search (Ctrl+K), the
"New diagram" button, the language switch, the account menu and the
settings icon. The side menu has the sections and the quota bar
"Beta: N of 20 diagrams a day".

Each screen is described in detail in the next sections.`,
    },
    {
      id: 'account-and-storage',
      title: 'Account and data storage in the browser',
      body: `DSLKit has no server-side user database.
**Accounts, projects, templates and settings are kept**
**in the localStorage of your browser**,
and every key has the prefix \`dslkit.\`.

## Signing up and in

- Sign-up asks for a name, an email, a password and its confirmation. The
  email is lower-cased and must be unique in this browser.
- The password is never stored. Only a PBKDF2-SHA-256 hash (100,000
  iterations) with a random salt is saved. At sign-in the password is
  hashed again and compared in constant time.
- The session is a random token: a record in the list of sessions and a
  pointer in this browser. It lives up to 7 days with "Remember me" and up
  to 12 hours without it, and ends after 30 minutes without activity (the
  numbers are in \`site/js/config/auth.js\`). The Sign out button removes
  it, and signing in in another tab is seen in this one at once. Old
  sessions of the form \`{ userId }\` are upgraded when first read.
- A wrong email and a wrong password give the same message, so nobody can
  learn which addresses are registered.
- Hashing needs a secure context: open the site over https or on localhost.

## Password, lockout and the second factor

- Password rules: 8 to 128 characters, not in the small bundled list of
  common passwords (digits and signs around a word do not help), not a
  repeat of one or two characters, not equal to the email, the part before
  "@" or the name. The strength bar shows a level from 0 to 4.
- After 5 wrong sign-ins in a row the address is locked for 30 seconds;
  every next failure doubles the pause (15 minutes at most), and a
  countdown is shown. The counter is kept for unregistered addresses too,
  so the answer does not reveal whether an account exists.
- Changing the password needs the old one and ends every other session.
  Deleting the account is confirmed with the password.
- The settings ("Account and security") list the sessions: device, time of
  sign-in and of the last activity, with "Revoke" and
  "Revoke all other sessions".
- Two-factor authentication (optional): one-time TOTP codes of RFC 6238
  (SHA-1, 30 seconds, 6 digits), one step of tolerance, a code cannot be
  used twice. Instead of a QR code the secret and an \`otpauth://\` link
  are shown. Eight recovery codes are shown once and kept only as hashes.
  Once it is on, a code is needed at every sign-in.
- Rights come from one table (\`site/js/auth/permissions.js\`):
  \`diagram.create\`, \`diagram.unlimited\`, \`docs.developer\`,
  \`admin.users\`. An admin sees the accounts of this browser and changes
  roles; the last admin cannot be demoted.
- The security log in the settings: sign-in, failure, lockout, password
  change, second-factor change, role change, revoked session.

## The honest limits

This is a study model of accounts in a browser, not server-grade
protection: everything is in localStorage, and whoever opens the browser
profile or the console can read and change accounts, sessions, roles and
the log. The lockout and the session times are checked by the browser
itself. What a server must do is written in
\`docs/agent-reports/feature-auth.en.md\`.

## What this means for security

- Data does not leave the browser unless you choose the "DSLKit server" or
  Kroki engine: then only the diagram code is sent.
- Anyone with access to your browser profile has access to your projects.
  Do not use a shared computer without signing out.
- Clearing the site data in the browser deletes accounts and projects for
  good.
- Accounts in one browser are kept apart: projects live under the key
  \`projects.<account id>\`, the projects of a guest under \`projects\`.

## Moving the data

The data belongs to the browser and the site address. The guide
"How to move projects to another computer" explains how to carry it over.`,
    },
    {
      id: 'projects-crudl',
      title: 'Projects: create, read, update, delete, list',
      body: `A project is a diagram with a title, a notation, the code, the time of
creation and the time of the last change.

## Creating

- The "New diagram" button leads to the "Templates" page: choose a notation
  or an empty file.
- A new diagram becomes a project at the first change of its code or at
  saving (Ctrl+S, the Save button). The title comes from the header
  \`diagram ... "Title"\`.
- A shared example becomes a project with the "Save a copy to My projects"
  button. "Like" only marks the example and copies nothing.
- On the first visit the list is filled with starter diagrams (one per
  notation, some marked as published). They appear once and do not come
  back after deleting.

## Reading and the list

- A card shows the title, the notation, the "published" mark and the time
  of the change. Press the title to open the project in the editor (address
  \`editor.html?p=<id>\`).
- Filter by notation (buttons and the "Other notations…" list), search by
  title, sort: newest first, oldest first, by name. The choice is
  remembered.

## Updating

- The card menu "⋯" → "Rename" changes the title. In the editor changes are
  saved by autosave one second after the last edit, if it is on.

## Deleting

- "Move to trash" puts a project into the trash after a confirmation. The
  trash is described in the next section.

The store keeps at most 200 projects in one list.`,
    },
    {
      id: 'trash',
      title: 'Trash (30 days)',
      body: `A deleted project is not erased at once, it goes to the trash.

- Open the "Trash" section in the side menu. A card shows when the project
  was deleted and in how many days it will be erased.
- **Restore** returns the project to "My projects" with its old content.
- **Delete forever** erases one project after a confirmation, it cannot be
  undone.
- **Empty the trash** (the button appears when the trash is not empty)
  erases every project of the trash after a confirmation.
- A project that stayed in the trash for 30 days is deleted automatically
  the next time the project list opens.
- A project in the trash cannot be opened in the editor until it is
  restored.

Note: a deleted project still counts in the daily quota for the day of its
creation.`,
    },
    {
      id: 'shared-examples',
      title: 'Shared examples, likes and copying',
      body: `The "Shared" section holds one ready example for every notation of the
editor. These are the same templates the editor puts in. Templates are
starting points that are not yours: they are read-only and never change.
"My projects" holds only your own saved diagrams, and a new account starts
with none of them (the empty list offers "Pick a template" and
"Blank diagram").

- The title of an example opens the editor with it
  (\`editor.html?template=<notation>\`). No project is created until you
  change the code.
- **Like** is a like mark (♡ becomes ♥ "Liked"). It copies nothing;
  pressing it again removes the mark.
- **Save a copy to "My projects"** is a copy of the example in your
  projects. It counts as a new diagram of the day and is refused with a
  message once the limit is used up.
- **Add to "My templates"** is a copy in your templates.

Likes are kept separately for every account (and for a guest). Filter,
search and sort work as in "My projects".`,
    },
    {
      id: 'my-templates',
      title: 'My templates',
      body: `"My templates" are your own starting points. They are kept apart from the
projects, with no trash and no quota.

- Create a template: the project menu "Save as a template", the
  "Save as a template" item of the editor menu "⋯", or the "New template"
  button of the section (it asks for a name and opens the editor with an
  IDEF0 starter).
- Pressing the title of a template starts a new diagram from its code
  (\`editor.html?my=<id>\`).
- "Edit the template" opens it for editing (\`editor.html?tpl=<id>\`):
  saving updates the template itself and does not create a project.
- "Rename" changes the title, "Delete the template" erases it after a
  confirmation with no way back.

The templates of every account are isolated, like the projects.`,
    },
    {
      id: 'quota',
      title: 'The "20 diagrams a day" quota',
      body: `In the beta version the side menu and the editor panel show the bar
"Beta: N of 20 diagrams a day".

- N is the real number of diagrams created today (by the calendar day in
  UTC: the count restarts at 00:00 UTC, the server counts the same way).
- New projects count, copies of shared examples among them. Starter
  diagrams of the first visit and edits of existing projects do not count.
- A deleted project stays in the count.
- A twenty-first new project of a day is not created: the editor says
  "Beta limit: 20 new diagrams a day", and the copy of a shared example is
  refused with the same message. Templates are not limited. The limit
  renews at 00:00 UTC.
- The limit does not apply to the roles "developer" and "admin": instead of
  "N of 20" the label says "Beta: N created today, no daily limit". The
  role is turned on with a code on the "Documentation" page.

The bar is refreshed on every page of the application.`,
    },
    {
      id: 'editor',
      title: 'The editor: code, canvas, bottom panel',
      body: `The editor has several zones.

## The top bar

- **Run** (Ctrl+Enter) draws the diagram. While the code has errors the
  button is disabled and the reason is written next to it; Ctrl+Enter then
  moves the focus to the first problem.
- **Undo / Redo**: a history of up to 100 states of the code; the buttons
  are disabled when there is no step to take.
- **Save** (Ctrl+S) saves the project.
- The close button of a tab asks only when there are unsaved changes; if
  the save is refused, the file stays open.
- The board tools: Element, Connect, Rename, Delete (see the section on the
  toolbar).
- The menu "⋯": Check, Format, Share (copies the code to the clipboard),
  Save as a template, the choice of notation, Auto layout (resets manual
  pos= places), import, export, tour, "Refresh from the server", the
  autosave switch, theme, account, language. The gear icon leads to the
  settings.

- The tour: a short one (4 steps) opens by default; the menu "⋯" and the
  link [Extended tutorial](editor.html?tour=full) start the full one (11
  steps). Progress and the choice are remembered.

## The left column

The activity bar: Files (the explorer with the project list and the quota),
Templates (the list of notations), Search (Ctrl+F), Git, AI assistant.
Pressing a file in the explorer opens the project.

## Code and canvas

- **Code**: a field with highlighting; Tab inserts two spaces, Enter keeps
  the indent and adds one more after "{", and "}" on an empty indented line
  steps one level back. A line with an error is highlighted.
- **Canvas**: the diagram and the zoom buttons (+, −, fit; from 10% to
  800%, each step ×1.25; Ctrl + wheel zooms toward the pointer; a diagram
  is fitted to the window when opened). The button at the end of the bottom
  panel tabs collapses and expands the panel. The dividers between the
  explorer, the code, the canvas and the bottom panel are dragged with a
  mouse or a finger, or moved with the arrow keys when focused; Home or a
  double click resets, and the sizes and the folded panel are remembered.
  Dragging the empty canvas moves the view (also with Space held, and with
  one finger), two fingers zoom. On a narrow screen one of the two zones is
  shown, switched by "Code / Canvas".
- The status line: the notation, the cursor position, the engine, the
  autosave state, the number of errors and warnings.

## The bottom panel

- **Problems**: the list of errors and warnings; the "file:line" link puts
  the cursor on the line; the "Fix" button hands the error to the
  assistant.
- **Free mode**: the button «Strict notation / Free mode» above the problem
  list switches the notation check off for one diagram. Any block and link
  is accepted (an unknown block is drawn as a plain one), rules become
  folded hints, syntax errors stay. The mode is a field of the project
  (\`mode\`) and shows in the text as \`// dslkit-mode: free\`. Such a
  diagram does not conform to the standard of its notation. Going back to
  strict shows the number of violations and changes nothing.
- **Assistant**: an offline rule-based helper (no network, no external AI):
  "Fix errors", "Explain the diagram", "Format".
- **Output**: the log of runs (the last 50).
- **Versions**: the history of the diagram. A version is kept by every
  Save, by the Commit button and by the autosave (at most once in five
  minutes); the button **Restore** brings the code of that version back.

While you type, a small list of suggestions appears under the line:
keywords of the notation from the diagram header at the start of a line,
notation names after \`diagram\`, the nodes of the diagram after a link
keyword or \`->\`, and names from the code elsewhere. A screen reader
announces the list, and on a narrow screen it spans the full width. **Tab**
inserts the first suggestion, **Arrow keys** choose another one and
**Enter** inserts it; **Enter** alone is still a line break; **Esc**
closes.

The **What's new** item of the menu lists the latest changes of the editor;
a dot on it shows notes you have not read yet.

One second after you stop typing the diagram and the problems update
themselves; the code is also saved to \`editor-source\`.`,
    },
    {
      id: 'board-toolbar',
      title: 'The board toolbar and dragging',
      body: `The top bar of the editor has the board tools next to Save. Each of them
changes the code, and the code redraws the diagram, so the code and the
picture always agree.

- **Element** opens a menu of shapes for the current notation. Press a
  shape to add it (the layout picks the place) or drag it onto the canvas:
  the block appears where you release the pointer, and moves down if the
  place is taken.
- **Connect** turns on the link mode. Choose the link type in the list,
  press the source block, then the target block. Esc cancels the mode. A
  block cannot be linked to itself.
- **Rename** (or a double click on a block) opens a field over the block:
  Enter keeps the label, Esc cancels. If the element has no label its name
  is changed in the code.
- **Delete** (or Delete / Backspace on a selected block) removes the block
  with its links; messages that only mention its name in the text after the
  colon stay. The Undo button or Ctrl+Z (with the cursor outside the code
  field) brings it back.
- A **link** (arrow) is highlighted on hover and shows its code in a hint;
  it is selected by a click, or by Tab and Enter: its code line is marked.
  **Delete** removes the link, **F2** or a double click changes its label;
  the Rename and Delete buttons act on it too. Not for IDEF0, sequence and
  Gantt diagrams.
- **Where used** in the properties panel of the selected block lists the
  lines that declare it and the links it takes part in; a click on a line
  goes to it in the code. Mentions in labels and message texts do not
  count.

Every change passes a strict gate: if it would create a new error of the
notation it is refused, and the status line tells why.


## Dragging blocks

The blocks of the own engine can be moved with the mouse, a finger or the
arrow keys: an arrow moves by 10 units, Shift+arrow by 50. The new place is
written to the code as \`pos=120x80\`. "Auto layout" in the "⋯" menu
removes all \`pos=\` and brings back the automatic layout. Dragging works
only for the own engine.`,
    },
    {
      id: 'hotkeys',
      title: 'Hotkeys',
      body: `- **Ctrl+Enter**: run (draw) the diagram.
- **Ctrl+S**: save the project (and the editor code).
- **Ctrl+F**: open search and replace over the code.
- **Ctrl+K**: the "Search diagrams" field of the top bar of the application
  pages (the project list, templates, the help and others). The editor
  itself has no such field: projects open from the explorer, and the search
  in the code is Ctrl+F.
- **Ctrl+= or +** zooms the canvas in, **Ctrl+- or -** zooms it out,
  **Ctrl+0** fits the diagram to the window. They work while the pointer is
  over the canvas or the focus is in it, and not while typing in a field.
- **Tab**: an indent in the code, **Enter**: a new line that keeps the
  indent.
- **Esc**: close the search or Git panel, cancel the Connect mode, close
  the rename field or the tour.
- **Delete / Backspace** on a selected block: delete the block.
- **Arrows** on a block: move by 10, **Shift+arrows**: by 50.
- **Enter / Space** on a block in the Connect mode: pick the block.
- **Left/Right arrows, Home, End** on the file tabs: switch tabs.

On a Mac, Cmd works instead of Ctrl.`,
    },
    {
      id: 'export-import',
      title: 'Export and import',
      body: `## Export

The "⋯" menu of the editor saves the diagram that is on the canvas now
(press Run first):

- **SVG** is a vector drawing; **PNG** and **JPEG** are raster pictures;
  **Visio** is a \`.vsdx\` file for Microsoft Visio and free viewers with
  shapes, text and connectors (straight lines are glued to their blocks; a
  drawing made by Kroki cannot be exported to Visio); **draw.io** is a
  \`.drawio\` file for diagrams.net with real shapes and connectors you can
  edit in draw.io (a drawing made by Kroki is placed as one picture);
  **HTML** is a self-contained page with the drawing and the code; **PDF**
  is one page with the drawing; **ZIP** is the whole diagram in one archive
  (the code, SVG, PNG, HTML and, where exact, PlantUML and Mermaid). \n-
  **Print** (in the export menu): choose the sheet (A5, A4, A3, A2,
  Letter), the orientation and the frame (none, simple, or with a title
  block holding the title, the notation, the date and the sheet); the print
  dialog of the browser opens with that paper already set. A diagram
  written to **Visio** can be imported back from a \`.vsdx\` file: the
  blocks and all the lines return.\n\nThe buttons **Copy PNG** and
  **Copy SVG** put the drawing on the clipboard (the image to paste into a
  document, the SVG as text).
- **Documentation (GOST)** is a description of the diagram made from its
  model: **Markdown** (the figure, the tables of blocks and links, the
  code), **Word** (\`.docx\`) and **PDF** with a frame and a title block
  (margins 20 and 5 mm, GOST 2.104), the caption "Figure 1 –" under the
  figure and "Table 1 –" above a table (GOST 7.32). In the PDF the frame is
  exact; in Word the frame and the block are a page border and a footer.
- **Drawing theme** (in the export menu): light, dark, GOST (black on
  white, no block colours) and print black and white (grey fills). The
  theme applies to SVG, PNG, JPEG, PDF, draw.io, HTML, ZIP and printing;
  text always gets a colour with a contrast of at least 4.5 to 1 (WCAG).
  The drawing on the canvas does not change. The choice is remembered in
  the browser.
- The file name comes from the title of the diagram. If the canvas is empty
  the editor asks you to run first. If the canvas is empty the editor asks
  you to run first.

## Import

"Import from a file" and "Import from the clipboard" turn Mermaid or
PlantUML text into DSLKit code and replace the code of the editor with it.

- Files: \`.puml, .plantuml, .pu, .mmd, .mermaid, .md, .txt, .dsl\`.
- Understood: **Mermaid flowcharts**, **sequence diagrams** and
  **state diagrams** (Mermaid and PlantUML). Anything else is reported as
  "not supported", nothing is guessed.
- If some constructs are not carried over they are listed in the message.
- Limit: 200,000 characters in total and 2,000 characters in a line.
- The imported code is checked and drawn at once; the import can be undone
  with the Undo button.`,
    },
    {
      id: 'settings',
      title: 'Settings: theme, language, rendering engine',
      body: `The "Settings" page keeps the choices in the browser (key \`settings\`).

## Theme

Light, dark or auto (follows the system). The theme can also be switched
quickly from the "⋯" menu of the editor. The choice is kept in the key
\`theme\`.

## Language

The Russian and English versions are different pages: the "English" link
(and "Русский" back) in the top bar. The link keeps the open page, section
and project.

## Rendering engine

The "Diagram rendering engine" choice is read at every run:

- **Own engine (in the browser)** is the default. It draws by itself, with
  no network, works offline, supports dragging of blocks and all the
  notations.
- **DSLKit server (own API)** sends the code to \`/api/render\` of your
  server (\`tools/serve.js\` must run) and gets the SVG. See the guide
  "How to connect your own rendering API".
- **Kroki · Graphviz / Mermaid / PlantUML**: the code is translated to the
  language and sent to the Kroki service (kroki.io). The network is needed;
  answers are cached for 24 hours. If a notation cannot produce the chosen
  language, the first suitable one is used and the status says so.

## The rest

Code font size, line numbers, autocomplete, the canvas grid (dots, lines,
none) and autosave are remembered in the settings and applied when the
editor opens; autosave also works from the editor menu.

Font (Inter by default), size and colour of the diagram text: defaults in
the settings, per diagram in the Export menu. Kept with the project and
used by every export.`,
    },
    {
      id: 'offline-pwa',
      title: 'Working offline (PWA)',
      body: `DSLKit installs as a web application and works without a network.

- The service worker (file sw.js, cache version \`dslkit-v3\`) saves the
  pages, styles, scripts and icons on the first visit.
- Pages load "network first": with a network you see the fresh version,
  without one the saved copy.
- Requests to other servers (Kroki) always go to the network and are not
  cached by the worker.
- The own engine and all the checks run fully in the browser, so you can
  write and draw diagrams without the internet. The Kroki and
  "DSLKit server" engines are not available offline: the editor shows a
  saved copy of the drawing if there is one.
- The address bar or the browser menu offers "Install app"
  (manifest.webmanifest).

If you see an old version after a site update, reload the page twice or
clear the site data (projects are deleted with it, so move them first).`,
    },
    {
      id: 'developer-docs',
      title: 'The "developer" role and documentation',
      body: `Everybody reads the documentation: guests and signed-in users.
**Only a user with the role "developer" can change it.**

## How to get the role

1. Sign in.
2. Open the [role form](docs.html#developer) on the "Documentation" page:
   the block "Role developer" is hidden until this link is opened.
3. Enter the developer code and press "Turn the role on". The role is
   written to your account.
4. The "Leave the role" button gives the ordinary rights back.

The code is given by the owner of the project. Only the hash of the code is
kept in the program (the file site/js/config/roles.js), a new hash is set
with \`npm run dev:code -- "new code"\`.

## What a developer can do

- The "Edit" button of a section opens its text in Markdown. "Save" keeps
  the change in the browser, "Reset to the original" brings the original
  text back, "Cancel" closes the editor.
- A changed section is marked "Changed by a developer".
- An ordinary user does not see the edit buttons, and the store of the
  documentation refuses a write without the role.

Note: the site works without a server, so the role is checked in the
browser. This guards against accidental changes, not against a determined
visitor. Changes of the documentation are kept in this browser; to change
the original texts for everybody, edit the files site/js/docs/content.ru.js
and content.en.js.

## Who the "Code" section is for

The "Code" section is written for developers: architecture, the language,
notations, engines and the API, storage, tests. From the editor it is
reached with the item "Code documentation" of the "⋯" menu.`,
    },
    {
      id: 'faq',
      title: 'Frequently asked questions and troubleshooting',
      body: `## "My projects" opens the sign-in page at once

The page is for signed-in users only. Sign in or sign up.

## Projects are gone

The data lives in the localStorage of this very browser, address and
account. Check that you opened the same address (localhost and 127.0.0.1
are different stores) and signed in to the same account. Clearing the site
data erases everything.

## The Run button is disabled

The code has errors. Open the "Problems" panel, press the "file:line" link
and fix the line. Warnings do not block the run.

## "Unknown notation" or "Give the UML diagram kind"

Check the header: \`diagram idef0\`, \`diagram uml class\`. The list of
notations and UML kinds is in the text of the message.

## "Block is not closed"

Every "{" needs its "}". The "Format" button sets the indents and helps to
see the gap.

## The diagram is not drawn through Kroki or the server

Check the network and the engine chosen in the settings. For the
"DSLKit server" run \`npm start\`. The reason is shown above the canvas: no
network, a timeout, too many requests (code 429) or a server error code.
Switch to the own engine, it needs no network.

## Sign-up does not work

The browser must offer safe storage: https or localhost. Private mode and a
full storage also prevent saving. If the account is made on the server,
confirm the email first: open the link from the letter (valid for 24 hours)
and choose the password there. Sign-in does not work before that.

## A block cannot be dragged

Dragging works for the own engine. Choose it in the settings.

## The import did not accept the text

Mermaid flowcharts, sequence diagrams and state diagrams are supported.
Other kinds (class, ER, Gantt) are not imported.`,
    },
    {
      id: 'auto-build',
      title: 'Automatic build',
      body: `The "Automatic build" wizard turns a description, code in another language
or a picture into DSLKit code. It opens from the button on the Templates
page, from the "Automatic build" item of the "⋯" menu of the editor (group
"Automation") and from the assistant command "build from description: …".

## Sources

- **Description.** An idea in words: "First the customer places an order,
  then the manager checks the stock. If the goods are in stock then ship
  the order, otherwise tell the customer."
- **Code or file.** Mermaid, PlantUML or DSLKit text; a .dsl, .mmd, .puml
  or .txt file can be chosen with the button or dropped on the wizard or on
  the code of the editor.
- **Picture.** A photo or a screenshot of a diagram (png, jpeg, webp, gif).

Choose the notation yourself or leave "Detect automatically": then the
expert system suggests it.

## With AI and without

With a key on the server, Claude (the Anthropic API) builds from
descriptions, code and pictures. The DSLKit parser always checks the
answer; if it has errors, they go back to the model, up to twice. The check
uses the rules of the notation registry in the strict mode (the standard
mode when the request says so), and the rules of the detected notation are
added to the next request. The wizard shows the number of attempts and the
warnings.

Without a key the wizard says
"AI is not connected: add the key to the .env of the server" and works in
the simplified mode **by rules** (a reading of phrase patterns, not a
neural network): BPMN, GOST flowchart, ERD, DFD and sequence diagram from a
text in Russian or English, plus the import of Mermaid and PlantUML.
Pictures are not supported without a key: describe the diagram in text or
load code.

## What the wizard shows

The preview of the code, the check (errors and warnings with lines), the
review of the expert system, the "Insert into the editor" button and the
history of latest requests in the browser. A build can be cancelled.

## How to turn the AI on

Put the settings in the .env file on the server (the names of the variables
are in .env.example: AI_PROVIDER, ANTHROPIC_API_KEY for Anthropic,
AI_API_KEY and AI_BASE_URL for free OpenAI-compatible providers: Google
Gemini, Groq, OpenRouter, Mistral; AI_MODEL, AI_DAILY_LIMIT,
AI_MAX_IMAGE_MB) and start the server with \`npm run start:ai\`. An example
for the free Gemini: AI_PROVIDER=openai,
AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/,
AI_MODEL=gemini-3.1-flash-lite. PDF is read only by the Anthropic provider.
The key is read only from the environment of the server and never reaches
the page, the logs or the answers.`,
    },
    {
      id: 'expert-system',
      title: 'Expert',
      body: `The expert system works on "if — then" rules with certainty factors (as in
MYCIN): when several rules support one conclusion, the certainty grows. It
is not a neural network: every conclusion can be opened to see which facts
and rules led to it.

## Two knowledge bases

- **Which notation to choose.** The description of the task and the answers
  to questions ("What do you describe?",
  "Is it an algorithm of a program?") give a ranking of notations.
- **Diagram review.** The facts come from the model of the diagram: the
  number of elements, cycles, dangling elements, no start or end, long and
  repeated labels, a mix of languages, identifiers in different case, a
  diagram that is too large. The recommendations go by importance, with
  line numbers.

## Where to use it

The "Expert" page in the side menu (dialog, trace, list of rules) and the
"Expert" tab in the bottom panel of the editor (the review of the diagram
on the screen).

## Rules

The rules are data in site/js/expert. Everyone can read them. Only the role
"developer" can change a rule, reset it to the original and reset all
rules, like the documentation: the changes are kept in the browser on top
of the originals.`,
    },
    {
      id: 'decision-support',
      title: 'Decision support',
      body: `The "Decisions" page helps to choose the best option by several criteria.
Three methods:

- **Weighted sum.** Scores are scaled to 0…1 with the direction ("more" or
  "less" is better), multiplied by the weights and added.
- **Analytic hierarchy process (AHP).** Criteria are compared in pairs on
  the Saaty scale (1 equal, 3 moderately more important, 5 strongly, 7 very
  strongly, 9 extremely). The weights are the principal eigenvector of the
  matrix; the consistency index and the consistency ratio CR are shown. If
  CR is above 0.1 the judgements contradict each other and the page warns
  about it.
- **TOPSIS.** The alternative closest to the ideal one and farthest from
  the worst one wins.

## What you get

The ranking, bars of the scores, an explanation, the sensitivity analysis
(how the winner changes when the weight of one criterion goes from 0 to 1),
the export to Markdown and to a DSLKit diagram (a decision tree). Tasks can
be saved in the browser: every user has a list of his own.

Ready templates: choice of a notation, choice of a rendering engine (own,
DSLKit server, Kroki), choice of an export format and your own task.`,
    },
  ],
  guides: [
    {
      id: 'russian-names',
      title: 'Names in Russian',
      body: `Every name in a diagram can be written in Russian: the labels in quotes and
the identifiers of the elements themselves.

## What can be Russian

- Labels in quotes: \`entity Клиент "Покупатель магазина"\`.
- Identifiers of elements: \`entity Клиент\`,
  \`process Оформление "Оформление заказа"\`, \`class Счёт\`. Russian and
  Latin letters, digits, a dot, an underscore and a hyphen are allowed.
- Attributes, fields and methods in ERD and UML: \`идентификатор: int pk\`,
  \`+ баланс: Деньги\`, \`+ снять(сумма: Деньги): void\`.
- Values of the attributes of elements, for example the owner of a port:
  \`port вход "вход" of=двигатель\`.
- The title of the diagram in the header: \`diagram erd "Магазин"\`.

## What stays English

The keywords of the language are not translated: \`diagram\`, \`entity\`,
\`process\`, \`flow\`, \`relationship\`, \`class\`, \`input\`, \`control\`,
\`output\`. The names of the notations in the header are English too:
\`diagram dfd\`, \`diagram uml class\`.

## Example: an ERD of a shop entirely in Russian

\`\`\`
diagram erd "Магазин"
entity Клиент {
  идентификатор: int pk
  имя: string
}
entity Заказ {
  номер: int pk
  клиент_id: int fk -> Клиент
}
relationship Клиент 1:N Заказ "оформляет"
\`\`\`

## New elements from the toolbar

On the Russian page the "Element" button adds blocks with Russian names:
"Процесс", "Сущность", "Блок функции" (with an input, a rule and an
output). On the English page the names are English.

## Typical mistakes

- A space in an identifier: \`entity Заказ клиента\` gives the error
  "Unrecognized line". Write \`Заказ_клиента\` or \`ЗаказКлиента\` and put
  the nice name in quotes.
- Write an identifier the same way everywhere: \`Клиент\` and \`клиент\`
  are different elements for the editor.
- Escape quotes inside a quoted label with a backslash.`,
    },
    {
      id: 'first-diagram',
      title: 'Your first diagram in 5 minutes',
      body: `## Goal

Create, check, draw and save your first diagram.

## Steps

1. Sign up or sign in (buttons in the top bar), then press "New diagram".
2. On the "Templates" page choose "IDEF0": the editor opens with a ready
   example.
3. Change the title in the first line and the name of block A1.
4. Add one more block and an arrow. The full code:

\`\`\`
diagram idef0 "Order process"
box A1 "Receive order" {
 input: Order
 control: Sales policy
 output: Accepted order
 mechanism: Manager
}
box A2 "Check stock" {
 input: Accepted order
 control: Stock rules
 output: Reserved goods
}
box A3 "Ship goods" {
 input: Reserved goods
 control: Delivery rules
 output: Shipment
 mechanism: Courier
}
arrow A1.output -> A2.input
arrow A2.output -> A3.input
\`\`\`

5. Look at the canvas: the diagram redraws itself a second after you type,
   and Ctrl+Enter draws at once.
6. Press Ctrl+S. The status line says "Saved to My projects", and the
   project is seen on the "My projects" page.

## Expected result

Three blocks from left to right joined by arrows on the canvas;
"No problems" in the problems panel; the project in the list.

## Typical mistakes

- A typo in the word \`control\` gives "Unrecognized line" on that line.
- A box without \`control\` or \`output\` is reported as having no control
  or no output. In most notations a forgotten \`}\` gives
  "Block is not closed".
- A header that is not on the first line: the diagram is taken for IDEF0
  with a warning.`,
    },
    {
      id: 'idef0-context',
      title: 'IDEF0: context and decomposition',
      body: `## Goal

Build the context diagram A-0 with one box and break it into 3 to 6 boxes
(decomposition).

## Step 1. The context diagram

There is one A-0 box; it must have an output and a control.

\`\`\`
diagram idef0 "Shop: context"
box A-0 "Run online shop" {
 input: Customer order
 control: Sales policy
 output: Delivered goods
 mechanism: Staff
}
\`\`\`

## Step 2. Decomposition

Create a new diagram and describe the boxes A1…A3 inside A-0. The numbers
go in a row, an arrow goes from \`output\` of one box to \`input\`,
\`control\` or \`mechanism\` of another.

\`\`\`
diagram idef0 "Shop: decomposition"
box A1 "Receive order" {
 input: Customer order
 control: Sales policy
 output: Accepted order
 mechanism: Manager
}
box A2 "Pick goods" {
 input: Accepted order
 control: Stock rules
 output: Packed goods
 mechanism: Storekeeper
}
box A3 "Deliver" {
 input: Packed goods
 control: Delivery rules
 output: Delivered goods
 mechanism: Courier
}
arrow A1.output -> A2.input
arrow A2.output -> A3.input
\`\`\`

## Expected result

Context: one box with four sides (input, control, output, mechanism).
Decomposition: three boxes joined by a chain of arrows.

## Typical mistakes

- More than six or fewer than three boxes on a decomposition: the warning
  "it should have 3 to 6".
- More than one box in the context: a warning.
- A box without \`output\` or \`control\`: an error naming the box.
- An arrow that does not leave from \`output\`: an error.
- A gap in the numbers (A1, A3): a warning.`,
    },
    {
      id: 'dfd-levels',
      title: 'DFD levels 0 to 2',
      body: `## Goal

Show a system on three levels of detail.

## Level 0 (context): one process and the external entities

\`\`\`
diagram dfd "Level 0"
entity Customer
process 0 "Online shop"
flow Customer -> 0 "order"
flow 0 -> Customer "receipt"
\`\`\`

## Level 1: processes and a store

\`\`\`
diagram dfd "Level 1"
entity Customer
process 1 "Accept order"
process 2 "Take payment"
store D1 "Orders"
flow Customer -> 1 "order"
flow 1 -> D1 "valid order"
flow D1 -> 2 "order to pay"
flow 2 -> Customer "receipt"
\`\`\`

## Level 2: detail of process 1

Sub-process numbers begin with the number of the parent (1.1, 1.2).

\`\`\`
diagram dfd "Level 2: process 1"
entity Customer
process 1.1 "Check items"
process 1.2 "Calculate total"
flow Customer -> 1.1 "order"
flow 1.1 -> 1.2 "checked items"
flow 1.2 -> Customer "total"
\`\`\`

## Expected result

Three diagrams with matching flows: what enters process 1 on level 1 enters
its sub-processes on level 2.

## Typical mistakes

- A flow between two entities or stores is an error: at least one end must
  be a process.
- A flow without a label is a warning.
- A process without inflows (a "miracle") or without outflows (a
  "black hole") is an error.
- A store that is only written or only read is a warning.`,
    },
    {
      id: 'erd-shop',
      title: 'ERD of a shop',
      body: `## Goal

Describe the entities of a shop, their attributes and relations.

## Steps

1. Create an ERD diagram (the "ERD" template).
2. Describe the entities with \`entity\` blocks with attributes of the form
   \`name: type key\` (\`pk\`, \`fk -> Entity\`, \`unique\`).
3. Add the relations \`relationship A 1:N B "label"\` (also \`1:1\` and
   \`N:M\`).

\`\`\`
diagram erd "Shop"
entity Customer {
  id: int pk
  email: string unique
}
entity Order {
  id: int pk
  customer_id: int fk -> Customer
  total: decimal
}
entity Product {
  id: int pk
  name: string
}
relationship Customer 1:N Order "places"
relationship Order N:M Product "contains"
\`\`\`

## Expected result

Three entities as tables with attributes and relation lines with the
cardinality at the ends. Export: SVG, PNG, draw.io.

## Typical mistakes

- A relation with an unknown entity: "Unknown element".
- Two entities with the same name: "already declared".
- An entity without relations gets the warning "not connected to anything".
- For pure relational data modelling by IDEF1X use the notation \`idef1x\`.`,
    },
    {
      id: 'uml-class-sequence',
      title: 'UML: classes and sequences',
      body: `## Goal

Describe the structure of a shop by a class diagram and the message
exchange of checkout by a sequence diagram.

## Step 1. Classes

Class members: \`+\` public, \`-\` private. Relations: \`--|>\`
inheritance, \`..|>\` realization, \`-->\` association, \`*--\`
composition, \`o--\` aggregation, \`..>\` dependency. Quotes hold the
multiplicity.

\`\`\`
diagram uml class "Shop"
interface Payable {
  + pay(amount: Money): Receipt
}
abstract class Person {
  - name: String
  + getName(): String
}
class Customer {
  - email: String
  + placeOrder(item: Item): Order
}
class Order {
  + total(): Money
}
class Item {
  + price: Money
}
Customer --|> Person
Order ..|> Payable
Customer "1" --> "0..*" Order : places
Order "1" *-- "1..*" Item : contains
\`\`\`

## Step 2. Sequence

Arrows: \`->\` call, \`-->\` reply, \`->>\` asynchronous message.

\`\`\`
diagram uml sequence "Checkout"
actor Customer
participant Shop "Online shop"
participant Bank
Customer -> Shop : place order
Shop -> Bank : charge card
Bank --> Shop : approved
Shop ->> Customer : confirmation email
Shop --> Customer : order accepted
\`\`\`

## Expected result

A class diagram with arrows of different kinds; a sequence diagram with
lifelines and messages from top to bottom.

## Typical mistakes

- The kind is missing in the UML header: "Give the UML diagram kind".
- A relation with a class that does not exist: "Unknown element".
- A message from a participant that is not declared with \`actor\` or
  \`participant\`.`,
    },
    {
      id: 'bpmn-order',
      title: 'BPMN: order process',
      body: `## Goal

Describe order handling with the fork "in stock?".

## Steps

1. Begin with a \`start\` event and finish with \`end\`.
2. Actions are \`task\`, forks are \`exclusive\` (one branch) or
   \`parallel\` (all branches).
3. Join elements with \`flow a -> b "label"\`, label the branches of a
   gateway.
4. Merge the branches with a second gateway.

\`\`\`
diagram bpmn "Order handling"
start s "Order received"
task t1 "Check order"
exclusive g1 "In stock?"
task t2 "Ship goods"
task t3 "Notify customer"
exclusive g2
end e "Done"
flow s -> t1
flow t1 -> g1
flow g1 -> t2 "yes"
flow g1 -> t3 "no"
flow t2 -> g2
flow t3 -> g2
flow g2 -> e
\`\`\`

## Expected result

A flow from left to right: start, task, a diamond gateway, two branches, a
second gateway, the end.

## Typical mistakes

- A flow that leads an element into itself is an error.
- An element without flows is the warning "not connected to anything".
- An unknown element type gives "Unrecognized line": check the words
  \`start task exclusive parallel intermediate end\`.`,
    },
    {
      id: 'petri-net',
      title: 'A Petri net',
      body: `## Goal

Model a producer and a consumer with a buffer of two slots.

## Steps

1. Places are declared with \`place\`, initial tokens with \`tokens=N\`.
2. Transitions are \`transition\`.
3. Arcs \`arc a -> b\` go only between a place and a transition; the weight
   is \`weight=N\`.

\`\`\`
diagram petri "Producer and consumer"
place free "Free slots" tokens=2
place used "Used slots"
transition put "Produce"
transition take "Consume"
arc free -> put
arc put -> used
arc used -> take
arc take -> free
\`\`\`

## Expected result

Two places (circles), two transitions (rectangles), arcs; two tokens in the
place "Free slots". The transition "Produce" can fire while there are free
slots.

## Typical mistakes

- An arc between two places or two transitions is an error.
- An arc to an unknown element: "Unknown element".
- A transition without incoming arcs is a source of tokens: check that this
  is intended.`,
    },
    {
      id: 'gost-flowchart',
      title: 'A flowchart by GOST',
      body: `## Goal

Draw the algorithm of the sum of numbers 1…n by GOST 19.701-90.

## Steps

1. Symbols: \`start\`/\`end\` (terminator), \`io\` (input-output),
   \`preparation\`, \`process\`, \`decision\`. There are also
   \`predefined\`, \`manual\`, \`document\`, \`connector\`, \`offpage\`,
   \`storage\`, \`display\`, \`keyboard\` (manual input), \`loopstart\` and
   \`loopend\` (loop limits), \`concurrent\` (parallel actions). Data and
   links of GOST 19.701-90: \`stored\` (stored data, 3.1.1.2), \`memory\`
   (internal storage, 3.1.2.1), \`sequential\` (sequential-access storage,
   3.1.2.2), \`card\` (card, 3.1.2.6), \`papertape\` (paper tape, 3.1.2.7),
   \`transfer\` (control transfer, 3.3.2.1), \`channel\` (communication
   link, 3.3.2.2), \`skip\` (omission, 3.4.4). The form of these eight is
   not confirmed against the figures of the standard.
2. Two labelled branches leave a decision: "Yes" and "No".
3. A loop is a flow back to the decision.

\`\`\`
diagram gost "Sum of numbers"
start s "Start"
io in "Input n"
preparation p "sum = 0"
loopstart ls "i = 1..n"
process a "sum = sum + i, i = i + 1"
loopend le "i = 1..n"
io out "Output sum"
end e "End"
flow s -> in
flow in -> p
flow p -> ls
flow ls -> a
flow a -> le
flow le -> out
flow out -> e
\`\`\`

## Expected result

A vertical flowchart with a check diamond and the return arrow of the loop.

## Typical mistakes

- A decision with one branch only or branches without labels.
- A flow from a block into itself is an error.
- Several "Start" blocks.`,
    },
    {
      id: 'idef0-dslkit-model',
      title: 'IDEF0: model of the DSLKit service',
      body: `## Goal

Describe a whole service in two diagrams, as a course work does: the
context A-0 and the decomposition A0.

## Steps

1. In A-0 one box stands for the whole system. Inputs enter from the left,
   controls (rules, restrictions) from the top, mechanisms (people,
   systems) from below, outputs leave on the right.
2. Name the arrows of the context once and keep the same names on the
   boundary of the decomposition.
3. In A0 give every box a control and an output; join boxes with \`arrow
   A1.output -> A2.input</B>, the name of the output must equal the name of
   the input.
4. A feedback goes from an output to a control of an earlier box (here the
   usage data of A3 go to the control of A1).
5. Number the boxes in a row from 1 and keep 3 to 6 boxes on a
   decomposition.

\`\`\`
diagram idef0 "DSLKit: context"
box A-0 "Provide the diagram-as-code service DSLKit" {
 input: Registration data
 input: Diagram idea (DSL description)
 input: Administration requests
 control: Tariff terms, legislation
 control: Notation rules (UML, IDEF0, BPMN)
 control: Security and storage policy
 control: Rendering and export settings
 output: Built diagram (SVG, PNG)
 output: Saved projects and versions
 output: Service report
 mechanism: DSLKit web editor
 mechanism: API server and database
 mechanism: Kroki rendering service
 mechanism: Authorisation module
}
\`\`\`

\`\`\`
diagram idef0 "DSLKit: decomposition"
box A1 "Register and manage access" {
 input: Registration data
 control: Tariff terms, legislation
 control: Usage and quota data
 output: Role and tariff limits
 mechanism: Authorisation module
}
box A2 "Write and check DSL code" {
 input: Diagram idea (DSL description)
 control: Notation rules (UML, IDEF0, BPMN)
 control: Role and tariff limits
 output: Checked code
 output: Project source code
 mechanism: DSLKit web editor
}
box A3 "Build and export the diagram" {
 input: Checked code
 control: Rendering and export settings
 output: Built diagram (SVG, PNG)
 output: Diagram
 output: Usage and quota data
 mechanism: Kroki rendering service
}
box A4 "Store projects and administer" {
 input: Administration requests
 input: Project source code
 input: Diagram
 control: Security and storage policy
 output: Saved projects and versions
 output: Service report
 mechanism: API server and database
}
arrow A1.output -> A2.control
arrow A2.output -> A3.input
arrow A2.output -> A4.input
arrow A3.output -> A4.input
arrow A3.output -> A1.control
\`\`\`

## Expected result

A-0: one box with three inputs, four controls, three outputs and four
mechanisms. A0: four boxes in a chain with the feedback from the third box
to the first.

## Typical mistakes

- Different names of one arrow at its two ends: the warning about the name.
- A box without a control or without an output.
- Fewer than 3 or more than 6 boxes on a decomposition.
- A gap in the numbering of the boxes.`,
    },
    {
      id: 'epc-registration',
      title: 'eEPC: registration chain',
      body: `## Goal

Describe a process of the lower level as a chain of events and functions:
how a visitor registers and gets access to the editor.

## Steps

1. Start the chain with an \`event</B> and finish it with an event: a
   function does not start or end a chain.
2. Alternate events and functions. A decision is made by a function, its
   result is an event.
3. Split and join the flow with a connector:
   \`and</B> (all branches), \`xor</B> (exactly one branch), \`or</B> (one
   or several).
4. Give every event and every function one incoming and one outgoing flow,
   branching goes through a connector.
5. Return to an earlier step through a merging connector, as the branch of
   errors does in the example (it returns to the input of the data).

\`\`\`
diagram epc "Registration"
event e1 "Registration form opened"
xor g2 "Merge"
function f1 "Enter registration data"
event e2 "Data entered"
function f2 "Check registration data"
xor g1 "Result"
event e3 "Data valid"
event e4 "Data invalid"
function f3 "Create account"
function f4 "Show errors"
event e5 "Account created"
event e6 "Errors shown"
function f5 "Open access to the editor"
event e7 "Access to the editor opened"
flow e1 -> g2
flow g2 -> f1
flow f1 -> e2
flow e2 -> f2
flow f2 -> g1
flow g1 -> e3
flow g1 -> e4
flow e3 -> f3
flow f3 -> e5
flow e5 -> f5
flow f5 -> e7
flow e4 -> f4
flow f4 -> e6
flow e6 -> g2
\`\`\`

## Expected result

A chain from top to bottom: events and functions alternate, a connector
after the check splits the flow into the valid and the invalid branch, the
invalid branch returns to the input through a merging connector.

## Typical mistakes

- Two functions or two events in a row: the error
  "two elements of one kind".
- A chain that starts or ends with a function.
- A split with \`xor</B> or \`or</B> right after an event: the decision
  belongs to a function.
- Several flows leave one event or one function: use a connector.
- An element without flows: the warning "not connected to anything".`,
    },
    {
      id: 'bsc-strategy-map',
      title: 'Balanced scorecard: strategy map',
      body: `## Goal

Show the strategy of a company as goals in four perspectives and the measures that check them (a balanced scorecard, BSC).

## Steps

1. Write every goal as \`goal\` with a perspective: \`perspective=finance\`, \`customer\`, \`process\` or \`learning\`. Keep up to 25 goals.
2. Write every measure as \`measure\` with a type: \`type=lead\` (leading, predicts the result) or \`type=lag\` (lagging, confirms it). Keep up to 3 measures per goal.
3. Tie each goal to its measure: \`measuredby f1 -> m1\`.
4. Join the goals with \`influence cause -> effect\`. A cause lies lower than its effect: learning, then process, then customer, then finance.
5. Give the strength of an influence with \`weight=\`: 0.25, 0.5, 1, 2 or 4. The stronger the influence, the thicker the arrow.

\`\`\`
diagram bsc "Strategy map"
goal f1 "Grow revenue" perspective=finance
goal c1 "Retain customers" perspective=customer
goal p1 "Deliver faster" perspective=process
goal l1 "Train the staff" perspective=learning
measure m1 "Revenue growth, %" type=lag
measure m2 "Repeat purchases, %" type=lag
measure m3 "Delivery time, days" type=lead
measure m4 "Training hours per person" type=lead
influence l1 -> p1 weight=1
influence p1 -> c1 weight=2
influence c1 -> f1 weight=4
measuredby f1 -> m1
measuredby c1 -> m2
measuredby p1 -> m3
measuredby l1 -> m4
\`\`\`

## Expected result

A map of four goals joined by arrows from the learning up to the finance, each goal with a dashed link from its measure.

## Typical mistakes

- A goal without a perspective, or with a perspective that is not one of the four.
- A measure without a type or not tied to a goal.
- An influence that runs from a higher perspective down: the warning "the influence runs down".
- A strength other than 0.25, 0.5, 1, 2 or 4.
- A loop of influences: a cause cannot be its own effect.`,
    },
    {
      id: 'org-team-structure',
      title: 'Organisation chart of a team',
      body: `## Goal

Show who leads whom in a team: the structure that defines the owners of
processes and goals.

## Steps

1. Units are \`unit</B>, people and posts are \`person</B>.
2. Join them with \`leads boss -> subordinate</B>: the arrow goes from the
   leader down.
3. Keep one head on the top: a tree has one root.
4. Give every element one leader.

\`\`\`
diagram orgchart "DSLKit team"
person owner "Product owner"
person pm "Project manager"
person be "Back-end developer"
person fe "Front-end developer"
person nx "Notation expert (involved)"
leads owner -> pm
leads pm -> be
leads pm -> fe
leads pm -> nx
\`\`\`

## Expected result

A tree: the product owner on the top, the project manager below, three
specialists under the manager.

## Typical mistakes

- Two leaders for one element: the warning "several bosses".
- Several roots in one chart: the warning "several tops".
- A loop of subordination (A leads B, B leads A): an error.`,
    },
    {
      id: 'board-tools-guide',
      title: 'How to use the board toolbar',
      body: `## Goal

Build a diagram with the mouse without typing the code by hand.

## Steps

1. Open a new DFD diagram (the "DFD" template) and clear the extra lines,
   leaving the header \`diagram dfd "My process"\`.
2. Press **Element** and drag "Process" onto the canvas, then "Entity".
3. Press **Connect**, choose the link type, press the entity, then the
   process. The mode is highlighted, Esc leaves it.
4. Press a block (it gets selected), then **Rename** or double-click: type
   "Accept order" and Enter.
5. Move a block with the mouse or the keyboard arrows (Shift for a big
   step).
6. Select a spare block and press **Delete**: its links disappear too.
7. Look at the code: every action added or changed lines; the places are
   written as \`pos=XxY\`.

## Expected result

The diagram is built without typing code, and the code is correct with no
errors.

## Typical mistakes

- The message "Not added" or "The link is refused": the change would create
  an error of the notation, read the reason in the status line.
- Rename and Delete are disabled: press a block first.
- A block does not move: the own engine is not chosen.
- In the Connect mode a press picks a block and does not move it; leave the
  mode (Esc).`,
    },
    {
      id: 'move-projects',
      title: 'How to move projects to another computer',
      body: `## Goal

Get your diagrams on another computer or in another browser.

The data lives in the browser, so "moving" is done by saving the code.

## Way 1. Files one by one

1. Open a project in the editor.
2. The menu "⋯" → **Share** copies the code to the clipboard. Paste it into
   a text file with the extension \`.dsl\`.
3. On the other computer create a new diagram and choose
   "Import from a file" (\`.dsl\` files are accepted), or paste the code
   into the editor and press Ctrl+S.

## Way 2. HTML export

The menu "⋯" → **Export HTML** saves a page with the drawing and the source
code: handy for an archive and for sending to colleagues.

## Way 3. Through the browser console (for advanced users)

Run this in the console of the page to get your data as text:

\`\`\`
JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('dslkit.'))))
\`\`\`

Save the result to a file. On the other computer (at the same site address)
run \`localStorage.setItem(key, value)\` for every pair. Passwords move as
hashes and keep working.

## Expected result

The diagrams are available at the new place.

## Typical mistakes

- A different site address (localhost and 127.0.0.1) is a different store.
- Not all keys are moved: projects are in \`dslkit.projects.<account id>\`
  and the account itself in \`dslkit.accounts\`.
- Clearing the site data before the move erases the projects.`,
    },
    {
      id: 'fix-errors',
      title: 'How to fix errors in a diagram (problems panel and assistant)',
      body: `## Goal

Learn to read the editor messages and fix the code fast.

## Steps

1. Paste code with deliberate errors:

\`\`\`
diagram idef0 "Order process"
box A0 "Process order" {
 input: Order
 contro: Rules
 output: Invoice
}
box A1 "Ship goods" {
 input: Invoice
\`\`\`

2. Look at the bottom "Problems" panel: each row is an icon (error or
   warning), the text and a link "order.dsl:4".
3. Press the link: the cursor goes to the line. Line 4 says
   "Unrecognized line" (a typo in \`control\`), and boxes A0 and A1 report
   "has no control" and "has no output".
4. Fix the typo \`contro\` → \`control\`, add \`control: Rules\` and
   \`output: Shipment\` to block A1 and close it with a line \`}\`. The
   errors go, a warning about the number of boxes on a decomposition may
   stay (a third box removes it).
5. Press **Fix** on a problem, or open the assistant tab and press
   "Fix errors": the assistant applies its autofix rules to the code.
6. The "Format" button (menu "⋯") sets the indents, and "Check" runs the
   check and shows the first problem.
7. When there are no errors the Run button is active again.

## Expected result

"No problems" and the diagram is drawn.

## Typical mistakes

- Fixing one error reveals others: the parser reports all it sees, cure
  them in line order.
- Warnings (⚠) do not stop the run, but point to flaws against the rules of
  the notation: read them.
- The assistant works offline by rules and does not understand free
  questions.`,
    },
    {
      id: 'keyboard-only',
      title: 'Hotkeys and the keyboard without a mouse',
      body: `## Goal

Work in the editor with the keyboard only.

## Steps

1. **Ctrl+K** moves to the diagram search, Enter opens the list with the
   query.
2. In the editor put the cursor in the code and type. **Tab** adds an
   indent, **Enter** keeps it.
3. **Ctrl+Enter** draws, **Ctrl+S** saves, **Ctrl+F** opens search and
   replace ("Replace all").
4. **Tab** over the page elements moves the focus to the buttons; activate
   with Enter or Space.
5. The blocks of the diagram are reachable by keyboard: on the canvas Tab
   moves between blocks (each has the role "button" and its id as a label),
   **arrows** move a block by 10, **Shift+arrows** by 50, **Delete**
   removes it.
6. Linking: turn on "Connect", press Enter or Space on the first block,
   move to the second and press Enter again. Esc leaves the mode.
7. File tabs: arrows, Home, End.
8. Esc closes the side panels and the rename field.

## Expected result

The full cycle "write, check, draw, save" with no mouse.

## Typical mistakes

- The focus is in the code field: keys like Delete act on the text, not on
  a block. Move to the canvas with Tab.
- Ctrl+S in a browser opens the page save dialog by default; in the editor
  it is intercepted, but outside the editor field the focus may be on
  another page.`,
    },
    {
      id: 'own-api',
      title: 'How to connect your own rendering API',
      body: `## Goal

Draw diagrams on your own DSLKit server or on your own Kroki instance.

## Option A. The DSLKit server

1. In the root of the repository run \`npm start\` (it is
   \`node tools/serve.js site 5173\`). The site and the API answer at one
   address: http://localhost:5173.
2. In "Settings" → "Diagram rendering engine" choose
   "DSLKit server (own API)".
3. In the editor press Run: the code goes by a POST request to
   \`/api/render\`, the server returns the SVG.
4. Test the API by hand (the body may be plain text or JSON like
   \`{"source": "..."}\`; the file diagram.dsl holds the diagram code):

\`\`\`
curl -X POST http://localhost:5173/api/render -H "Content-Type: text/plain" -H "Accept: image/svg+xml" --data-binary @diagram.dsl -o diagram.svg
\`\`\`

Other endpoints: \`GET /api/notations\`, \`GET /api/grammar\`,
\`GET /api/engines\`, \`POST /api/validate\`, \`POST /api/parse\`,
\`POST /api/generate\`.

## Option B. Your own Kroki

Start the server with an environment variable that points to your Kroki:

\`\`\`
KROKI_URL=http://localhost:8000 npm start
\`\`\`

Then \`POST /api/external/<language>\` (graphviz, mermaid, plantuml, d2 and
others) is proxied to your instance. For the "Kroki ·" engines the browser
itself uses the address from site/js/api/config.js (\`baseUrl\`); change it
and allow the new address in the CSP of the server (tools/server.js,
\`connect-src\`).

## Expected result

The status line of the editor names the chosen engine and the diagram is
drawn.

## Typical mistakes

- The page is opened as static files (no tools/serve.js): \`/api/render\`
  does not exist, a server error follows.
- A source longer than 100,000 characters: the answer 413.
- Code 422: a header with an unknown notation, the body lists the problems.
- The CSP blocks a foreign address unless you add it to \`connect-src\`.`,
    },
    {
      id: 'guide-helpers-overview',
      title: 'How to use: AI assistant, Expert, Decisions',
      body: `The three helpers solve different tasks. If you are not sure where to
start, read this list.

- **AI assistant** (the wizard "Automatic build" and the hints in the
  editor): turns your description, somebody else's code or a picture into
  DSLKit code. Use it when there is no diagram yet.
- **Expert**: advises a notation by "if - then" rules and finds the weak
  places of a finished diagram. It is not a neural network; every
  conclusion has a reason.
- **Decisions**: calculates by formulas which of several options is best by
  your criteria. No diagram is needed.

## AI assistant: from a description to a diagram

1. Open "Templates" and press "Automatic build" (or the "⋯" menu in the
   editor).
2. Choose the source "Description" and write the idea: "First the customer
   places an order, then the manager checks the stock. If the item is in
   stock, send the order, otherwise tell the customer."
3. Press "Build", check the code and the remarks, then
   "Insert into the editor".

What is sent: when the AI is connected, the text, code or picture you enter
goes to the AI provider (a third-party service), so do not enter personal
or secret data. Without the AI a simplified rules mode works, and the
wizard says so. If the request limit is used up, the wizard tells you: wait
or use the rules mode.

## Expert: advice on a finished model

1. Open "Expert" and choose "Diagram review".
2. Paste the DSLKit code of the diagram and press "Check the diagram".
3. Read the advice by importance: "Important", "Medium", "Minor". The
   button "Basis" shows the rules that fired, and the line number leads to
   the place in the code.

To choose a kind of diagram, press "Which notation to choose", describe the
task and answer the questions.

## Decisions: choose among options

Example. We choose among A, B and C by two equally important criteria,
"Quality" (more is better) and "Speed" (more is better). Scores: A: 10 and
2, B: 5 and 8, C: 1 and 5.

1. Open "Decisions", press "Try the example" to see a ready result, then
   choose "Your own task".
2. Enter the criteria, the weights (here 1 and 1) and the options with
   scores.
3. The "Weighted sum" method gives: B 72.2 %, A 50 %, C 25 %. B wins: it is
   strong on both criteria. If two options score the same, the result says
   "tie".

Which method to take: the **Weighted sum** for a simple case; **AHP** if it
is easier to set weights by pairwise comparisons (keep the consistency CR
at 0.1 or less); **TOPSIS** if closeness to the ideal option matters. The
percentages of different methods cannot be compared with each other;
compare the places.`,
    },
    {
      id: 'guide-build-from-description',
      title: 'Build a diagram from a description',
      body: `1. Open "Templates" and press "Automatic build" (or the "⋯" menu of the
   editor, group "Automation").
2. Choose the source "Description" and write the idea. Signal words help:
   "first… then… finally…", "if… then… else…",
   "a customer has many orders", "the user sends… the system checks…".
3. Leave the notation on "Detect automatically" or choose your own and
   press "Build".
4. Look at the code, the check and the review. The "Why this notation"
   section shows which rules fired.
5. Press "Insert into the editor" and adjust the code by hand.

An example of a result by rules:

\`\`\`
diagram erd "Data model"
entity Customer {
  id: int pk
  name: string
}
entity Order {
  id: int pk
}
relationship Customer 1:N Order "has"
\`\`\`

Without the key of the AI the wizard understands only simple phrases: check
the result. With the key Claude handles any text and pictures.`,
    },
    {
      id: 'guide-choose-notation',
      title: 'Choose a notation with the expert system',
      body: `1. Open the "Expert" page, the base "Which notation to choose".
2. If you like, describe the task in words and press
   "Detect from the description": the words found give the first facts.
3. Answer the questions of the expert with the buttons. Every answer
   narrows the choice, and the "Conclusion" list shows the notations with
   their certainty.
4. Open "Basis": it lists the rules that fired and their contribution.
5. For a ready diagram switch to the base "Diagram review", paste the code
   and get recommendations with line numbers.

The result is also in the editor: the "Expert" tab under the code reviews
the diagram on the screen.`,
    },
    {
      id: 'guide-ahp',
      title: 'Make a decision with AHP',
      body: `1. Open the "Decisions" page, choose a template (for example
   "Choice of an export format") and the method
   "Analytic hierarchy process (AHP)".
2. Correct the criteria, the direction ("more" or "less" is better) and the
   scores of the alternatives.
3. In the section of pairwise comparisons say how much more important one
   criterion is than another on the Saaty scale.
4. Check the consistency ratio CR: it must be at most 0.1. Otherwise revise
   the comparisons.
5. Read the ranking and the sensitivity analysis: it shows at which weight
   of a criterion the winner changes.
6. Copy the result as Markdown or open the decision tree in the editor.
   Save the task under your own name.`,
    },
  ],
  code: [
    {
      id: 'architecture',
      title: 'Architecture and folder map',
      body: `DSLKit is a static site with no build step: the browser loads ES modules
directly, and a server is needed only to serve the files and for the
optional API.

\`\`\`
site/            the site (RU in site/app, EN in site/en/app, shared css, js, images)
  js/components  one module per page feature
  js/notations   language, parsing, rules and drawing of the notations
  js/engines     rendering engines (own, Kroki, DSLKit server)
  js/api         the HTTP client and its settings
  js/storage     stores: projects, templates, accounts, starter data
  js/utils       pure functions: palette, import, export, i18n, storage
  js/docs        the texts of this documentation
  sw.js          the service worker (offline)
tools/           the server (server.js, serve.js), the API (render-api.js), report building
labs/            lab works with node:test tests
docs/            the language reference (generated), walkthroughs, project state
testing-course/  e2e scenarios and reports of the testing course
react-app/       a separate React application of lab 7
\`\`\`

## Main principles

- **A module is a function initX({ root, storage, ... })**. A component
  finds its own markup and returns \`null\` if the page has none.
  Everything outside (time, timers, clipboard, navigation, \`fetch\`)
  arrives as a parameter, so tests replace it.
- **The code is the single source of truth**. The diagram, the palette,
  dragging and the assistant change only the code text and then send the
  event \`dslkit:run\`; the drawing is built from the code.
- **Pure logic apart from the DOM**: parsing, palette, formatting and
  import live in notations/ and utils/ and are tested without a browser.
- **Russian is the source language**; English is added with \`{ ru, en }\`
  dictionaries or rules in i18n.js.`,
    },
    {
      id: 'boot',
      title: 'Loading: script.js, boot and the component list',
      body: `Every page loads one module, site/js/script.js. It imports all the
components, collects them into the array \`COMPONENTS\` and starts them.

\`\`\`
export const COMPONENTS = [initTheme, initBurger, initAuthGate, initAuthMenu, initAccordion,
  initNotationFilter, initWaitlistForm, initAuthForm, initDashboard, initQuota, initWelcome,
  initAppSearch, initSettings, initEditor, initEditorProjects, initCodeInput, initEditorActions,
  initEditorTools, initEditorPalette, initExport, initImport, initTour, initCanvasDrag,
  initDiagramRunner];

export const boot = (root, { components = COMPONENTS, logger = console } = {}) => { ... };
\`\`\`

- \`boot(root)\` creates the store \`getStorage(window)\` (localStorage
  with an in-memory fallback) and calls \`init({ root, storage })\` one by
  one.
- If a component returns a truthy value its name goes into the list of
  started ones. An exception of a component is caught and written to
  \`logger.error\`, the others go on.
- **The order matters**: the theme and the menu go first, \`initAuthGate\`
  before components that read data; \`initEditor\` and
  \`initEditorProjects\` put the code in the editor before
  \`initCodeInput\`, \`initEditorActions\` and \`initEditorPalette\`
  subscribe to its changes; \`initDiagramRunner\` is last and draws once
  everything is ready.
- The block \`/* node:coverage disable */\` around the start at the end of
  the file excludes from coverage only the line that runs in a real
  browser.
- After that \`registerServiceWorker\` (pwa.js) is called.

To add a component, create a file in components/, export \`initName\`, add
it to the imports and to \`COMPONENTS\` with the order in mind.`,
    },
    {
      id: 'dsl-parsing',
      title: 'The DSL and parsing: parseDiagram, the model, problems',
      body: `The input of parsing is a code string, the output is a **model**.

\`\`\`
import { parseDiagram, formatProblem } from './notations/index.js';
const model = parseDiagram(source);
// model.notation  'dfd' | 'uml-class' | ... | undefined for bare IDEF0 without a header
// model.title     the title from the header
// model.problems  [{ line, severity: 'error'|'warning', code, params }]
// model.empty     true when nothing can be parsed (no notation)
formatProblem(model.problems[0], 'en');
\`\`\`

## Steps of parseDiagram

1. \`sourceLines\` (common.js) numbers lines from one, dropping empty ones
   and \`//\` comments.
2. \`parseHeader\` parses \`diagram <notation> [kind] ["Title"]\` with a
   regular expression. Without a header the code is read as old IDEF0 with
   the warning \`no-header\`.
3. For \`uml\` the key becomes \`uml-<kind>\`. An unknown notation or kind
   gives an \`empty\` model with the error \`header-unknown\`,
   \`header-kind\` or \`header-kind-unknown\`.
4. \`NOTATIONS[key].parse(lines, header, source)\` builds the model of the
   notation.
5. \`strictProblems\` from strict.js are added, then everything is sorted
   by line (stable).

## A problem

A problem is \`{ line, severity, code, params }\`, created by
\`problem(line, severity, code, params)\`. The text is not stored in it:
\`formatProblem(problem, lang)\` takes the template from \`MESSAGES[code]\`
(messages.js, \`{ ru, en }\` pairs with \`{name}\` substitution). So one
check prints its message in any language, and the API returns both the
\`code\` and the ready \`message\`.

## strict.js

Shared strict rules on top of the rules of a notation: a wrong \`pos=\`,
repeated links, loops in notations where they are not allowed, ids that
differ only in case, equal labels, DFD stores "write only/read only", gaps
in IDEF0 numbering. They do not replace the rules of a notation, they catch
typical mistakes.

## Graph notations

Most notations are defined through
\`defineGraph({ notation, nodes, edges, kinds, edgeKinds, validate })\`
(graph.js): a shared "node and link" parser and renderer, while the
notation supplies the words, shapes and the \`validate\` function. IDEF0,
ER, classes, sequences and timing have parsers of their own.

When you add an error code, put it in \`MESSAGES\` in both languages, or
the dictionary completeness test fails.`,
    },
    {
      id: 'notations',
      title: 'Notations and how to add a new one',
      body: `The registry of notations is the object \`NOTATIONS\` in
notations/index.js. An entry is created by \`entry(short, ru, en, impl)\`.

\`\`\`
mindmap: entry('Mind map', 'Ментальная карта', 'Mind map', fromSpec(mindmap)),
\`\`\`

An implementation gives: \`parse(lines, header, source)\`, \`generators\`
(text formats for Kroki: \`graphviz\`, \`mermaid\`, \`plantuml\`) and
\`render(model)\` that returns an SVG string. \`fromSpec\` takes them from
a \`defineGraph\` description and adds the lists \`nodes\` and \`edges\`
from which the palette of the editor is built.

## Adding a graph notation

1. In specs.js, specs-more.js or specs-uml.js describe a \`defineGraph\`:
   the node words (\`nodes\`), the link words (\`edges\`), for every kind a
   shape (\`shape\` from svg.js), a size (\`sizer\`), code for dot, mermaid
   and plantuml, and a \`validate\` function that returns problems.
2. Register it in \`NOTATIONS\` with a key (\`uml-kind\` for UML) and names
   in two languages.
3. Add a template to templates.js: it must parse with **no errors** (a test
   checks this) and it will appear in "Shared", the starter projects and
   the API.
4. Add the codes of the new problems to messages.js (ru and en) and the
   keywords to \`KEYWORDS\` (highlighting).
5. Add names for the palette in utils/palette.js (\`NAMES\`, and \`OWN\`
   and \`OWN_LINKS\` for special syntax).
6. Run \`npm run dsl:reference\`: the reference docs/DSL-REFERENCE.md
   updates itself.
7. Write tests and bring the coverage to 100%.

## Checking your notation in Node

\`\`\`
node --input-type=module -e "import('./site/js/notations/index.js').then(m => console.log(m.parseDiagram(m.TEMPLATES.mindmap).problems))"
\`\`\`

An empty array means a template with no problems.`,
    },
    {
      id: 'rendering',
      title: 'Rendering: renderNotation, svg.js, local-engine, sanitizeSvg',
      body: `A diagram is drawn in three steps: the model, an SVG string, cleaning and
insertion into the page.

## renderNotation

\`renderNotation(model)\` calls \`NOTATIONS[key].render(model)\`.
\`hasLocalRenderer(model)\` tells whether the model has a notation; bare
IDEF0 without a header is drawn by the old layout in local-engine.js.

## svg.js

Shared parts for graph notations: arrow markers (\`arrow\`, \`triangle\`,
\`diamond\`, ER cardinality marks), the dictionary of shapes \`SHAPES\`
(rect, rounded, circle, diamond, pill, parallelogram, hexagon, cylinder,
document and so on), the functions \`text\`, \`sizer\` and \`fixed\`. The
width of a label is computed from a table of letter widths (\`textWidth\`
in common.js), not from the number of characters; long labels are wrapped
by \`wrap\`. Every node gets the attributes \`data-id\`, \`data-cx\`,
\`data-cy\` and the class \`notation__node\`: dragging, selection and the
palette work through them.

## local-engine.js

\`renderLocal(model)\` is the "own engine": it returns live SVG with no
network. The whole string is built with \`escapeXml\` for any user text.

## sanitizeSvg

A drawing from an outside server cannot be inserted as is.
\`sanitizeSvg(svgText, DOMParser)\` from utils/dataParser.js:

- parses the text as XML and rejects parse errors and a non-SVG root;
- removes the tags
  \`script, foreignObject, iframe, object, embed, style, use,\`
  \`image, feImage, set, animate, animateTransform, animateMotion\`
  and elements of foreign namespaces;
- removes \`on*\` attributes, \`href\` links that do not start with \`#\`
  or \`http(s)://\` (control characters inside the scheme are removed
  before the check), and \`style\` with \`url(\`, \`expression(\`,
  \`javascript:\` or a backslash.

DiagramRunner applies it to the SVG of every engine, the own one included,
and only the cleaned node enters \`.canvas__remote\`.`,
    },
    {
      id: 'engines-api',
      title: 'Engines and API: engines.js, apiService.js, render-api.js',
      body: `## engines.js

\`ENGINES\` is the list of engines: \`graphviz\`, \`mermaid\`, \`plantuml\`
(through Kroki), \`dslkit\` (own server) and \`local\` (in the browser).
Each has an \`id\`, a \`label\`, a \`type\` (the Kroki endpoint,
\`'dslkit'\`, or \`null\` for the browser) and a \`build(model, source)\`
that prepares the input. \`DEFAULT_ENGINE_ID = 'local'\`,
\`findEngine(id)\` returns the default for an unknown id,
\`engineForFormat(format)\` picks an engine when the chosen one cannot
produce the needed language (\`pickFormat\` from notations/index.js).

## apiService.js

\`createApi({ config, fetchImpl, sleep })\` builds the client:
\`fetchData\`, \`postData\`, \`checkHealth\`, \`renderDiagram\`.

- A timeout through \`AbortController\` (\`timeoutMs\` = 10 s) together
  with the outer \`signal\`.
- Retries (\`retries\` = 3) only for network errors, 429 and 5xx, with the
  exponential pause \`retryDelayMs · 2^n\` (capped by \`maxRetryDelayMs\`)
  and the \`Retry-After\` header. A timeout is not retried.
- Equal parallel requests without a \`signal\` share one promise.
- \`ApiError\` has a \`kind\`
  (\`network, timeout, aborted, http, invalid\`) and a \`status\`;
  diagram-runner turns them into human messages.
- For the type \`dslkit\` \`renderDiagram\` sends JSON \`{source}\` to
  \`ownPath\` (\`/api/render\`), for the others a text to \`/<type>/svg\`
  of the Kroki address. An answer without \`<svg\` is rejected.

The settings are in site/js/api/config.js (\`API_CONFIG\`:
\`baseUrl: 'https://kroki.io'\`, \`ownPath\`, \`cacheTtlMs\` 24 h).

## tools/render-api.js

The own API on the same parsers and renderers as the editor.
\`handleApi(req, res, { fetchImpl, krokiUrl })\` is called by
\`staticServer\` for \`/api/*\` paths.

\`\`\`
GET  /api/notations     list of notations (id, short, name, header, formats, nodes, edges), ?lang=ru|en
GET  /api/grammar       grammar of the header and lines
GET  /api/engines       the own engine and the external languages
POST /api/validate      { source, lang } -> { notation, valid, problems }
POST /api/parse         ... -> the same plus model
POST /api/generate      { source, format, lang } -> Graphviz, Mermaid or PlantUML text
POST /api/render        { source, lang } -> JSON with svg, or SVG with Accept: image/svg+xml
POST /api/external/<language>  proxies the source to a Kroki-compatible service (KROKI_URL)
\`\`\`

- Body: JSON \`{source}\` or plain text; the limit \`MAX_SOURCE\` = 100,000
  characters (413), an empty source is 400, invalid JSON is 400, a wrong
  method is 405 with \`Allow\`, an unknown notation at render is 422 with a
  list of problems.
- The address of the external service comes from the environment variable
  \`KROKI_URL\` (default https://kroki.io), timeout 10 s.
- API answers are not cached (\`Cache-Control: no-store\`).`,
    },
    {
      id: 'storage',
      title: 'Stores: localStorage, projects.js, accounts.js, seeds.js',
      body: `## utils/storage.js

\`createStorage(backend, prefix = 'dslkit.')\` gives
\`get(key, fallback)\`, \`set\`, \`remove\`. Values are kept as JSON, any
error (quota, private mode, broken JSON) becomes the fallback value or
\`false\`: exceptions do not leak out. \`getStorage(window)\` substitutes
\`createMemoryBackend()\` when localStorage is unavailable.

## Keys (all with the prefix dslkit.)

\`\`\`
projects[.<id>]     projects (no suffix: guest)
templates[.<id>]    own templates
seeded[.<id>]       flag "starter diagrams already added" (set by older versions only; nothing is seeded now)
accounts            accounts (password hashes)
session             { userId }
settings            settings (engine, autosave, ...)
theme               light | dark | auto
dashboard           filter, search, sort of the list
likes-<id|guest>    list of likes of shared examples
editor-source       editor code (autosave)
editor-tab, editor-view, git-commits, tour-done
diagram_cache, run_history   SVG cache (20 entries, TTL 24 h) and the last 5 runs
\`\`\`

## projects.js

\`createProjectStore({ storage, now, owner })\`:
\`list, listTrash, get, save, rename, trash, restore, remove,\`
\`purgeExpired, seed, createdOn\`.
Every project passes the \`valid\` check (broken records are dropped), the
list is limited to 200 records. The id is made from the time and a counter.
\`trash\` sets \`trashedAt\`, \`purgeExpired\` deletes records older than
\`TRASH_DAYS = 30\`. \`createdOn\` counts new projects of a calendar day
without \`seed\`. \`createTemplateStore\` is the same for templates without
a trash. \`DAILY_LIMIT = 5\`, \`quotaLabel\` and \`showQuota\` print the
label and the bar; the limit is not enforced.

## accounts.js

\`createAccountStore({ storage, crypto, now, userAgent, config })\`:
\`register, login, logout, current, changePassword, deleteAccount,\`
\`sessions, revoke, revokeOthers, beginTotp, enableTotp, disableTotp,\`
\`totpStatus, listAccounts, setRole, audit\`.
The rules live in \`site/js/auth\` (permissions, password-policy, lockout,
sessions, totp, audit), the numbers in \`site/js/config/auth.js\`. The hash
is PBKDF2-SHA-256, \`ITERATIONS = 100000\`, a 16-byte salt; the comparison
takes constant time (\`same\`); for an unknown email the hash is computed
with a fixed salt so the response time does not reveal whether an account
exists. \`currentUser(storage)\` only reads the session. Every method
returns \`{ ok, ... }\` and throws nothing for wrong data.

## seeds.js

\`starterProjects()\` builds the starter set, one project per notation from
\`TEMPLATES\` with an age and a publication flag; \`store.seed(...)\` adds
them once; no page calls it any more, a new account starts with zero
projects and the examples live only in the "Shared" gallery.

## Rule

Any new key has the prefix and goes through \`storage\`, and user data
carries the \`owner\` suffix.`,
    },
    {
      id: 'editor-components',
      title: 'Editor components and events',
      body: `The editor is made of independent components that talk through the DOM and
two events.

## Events

- **\`dslkit:run\`** (on a page element, \`bubbles\`) means
  "redraw and recheck". It is sent by the Run button, Ctrl+Enter,
  templates, undo/redo, the palette, dragging, the assistant and import.
  \`diagram-runner\` listens.
- **\`dslkit:save\`** means "save now". It is sent by the button and
  Ctrl+S, and heard by \`editor-projects\` (the project) and
  \`source-autosave\` (the editor code).
- \`dslkit:close\` means the last file is closed, \`editor-projects\` leads
  to the list.

## Components

- **code-lines.js**: \`readCode(lines)\` and
  \`showCode(root, lines, text)\`. The code is kept as a list of
  \`<li><code>\` lines with highlighting; this is the shared "bridge"
  between components.
- **code-input.js**: a transparent \`textarea\` over the highlighted lines:
  Tab, Enter with an indent, "}" with a back indent, the cursor position,
  moving the focus to a problem line. The run is delayed by
  \`RUN_DELAY_MS = 350\` after typing.
- **editor.js**: file tabs, the close dialog, the autosave switch, the
  "Code/Canvas" views, the Run button, templates and the choice of
  notation.
- **editor-projects.js**: the link to the project list: the address
  \`?p=\`, \`?template=\`, \`?tpl=\`, \`?my=\`, saving and autosaving of
  the project (\`PROJECT_AUTOSAVE_MS = 1000\`), the explorer.
- **editor-actions.js**: undo/redo (up to 100 states through
  \`MutationObserver\`), save, check, format, share, auto layout, theme,
  bottom panel; zoom and fit are in canvas-view.js (\`ZOOM_MIN 0.1\`,
  \`ZOOM_MAX 32\`, \`ZOOM_STEP 1.25\`).
- **editor-tools.js**: search and replace, local Git (commits in
  \`git-commits\`, diff by \`diffLines\`), the offline \`assistant()\` from
  utils/editor-tools.js, the tabs
  "Problems / Assistant / Output / Versions".
- **editor-palette.js**: the board tools: adding (press and drag), Connect,
  Rename, Delete. Every change passes \`gate(before, after)\` from
  utils/palette.js: if a new **error** appears the edit is refused.
- **canvas-drag.js**: dragging blocks by mouse, finger and arrows; the new
  place is written by \`setNodePosition\` as \`pos=XxY\`
  (node-position.js).
- **diagram-runner.js**: the main run: parsing, the problems panel
  (\`showProblems\`), choice of engine, cache, history, statuses, SVG
  cleaning, insertion.
- **problems-panel.js**, **import-menu.js**, **export-menu.js**,
  **tour.js**, **quota.js**, **auth.js**, **auth-gate.js**,
  **dashboard.js**, **settings.js**, **theme.js**, **pwa.js** are the other
  components.

## How to write a component

\`\`\`
export const initThing = ({ root = document, storage, now = () => Date.now() } = {}) => {
  const page = root.querySelector('.app-page--editor');
  if (!page) return null;                    // no markup - do not start
  page.addEventListener('dslkit:run', () => { /* reaction */ });
  return { /* what the tests need */ };
};
\`\`\``,
    },
    {
      id: 'tests',
      title: 'Tests: node:test, jsdom, the 100% threshold',
      body: `Tests use the built-in runner \`node:test\` and \`node:assert/strict\`, and
\`jsdom\` provides the DOM.

## Running

\`\`\`
npm test
\`\`\`

This is the command
\`node --test --experimental-test-coverage\`
\`--test-coverage-lines=100 --test-coverage-branches=100\`
\`--test-coverage-functions=100\`
\`"labs/**/*.test.js" "tools/**/*.test.js"\`.
**The threshold is 100% of lines, branches and functions**: if an uncovered
line exists the command fails. One file:
\`node --test labs/05-javascript-interactivity/theme.test.js\`.

## Where things are

- labs/05-javascript-interactivity: components and stores (dashboard,
  editor-*, projects, accounts, auth, tour, settings...).
- labs/06-async-api-storage: apiService, engines, diagram-runner, import.
- tools/*.test.js: the server, the API, report building.
- Each lab has a report.test.js that checks the report.

## How to write a component test

\`\`\`
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const load = (page) => new JSDOM(readFileSync('site/' + page, 'utf8'), { url: 'http://localhost/' }).window;
const memory = () => createStorage(createMemoryBackend());

test('what the component does', () => {
  const { document } = load('app/editor.html');
  const api = initThing({ root: document, storage: memory() });
  assert.ok(api);
});
\`\`\`

## Rules

- The real pages site/*.html are loaded into jsdom: tests check the markup
  and the code together.
- Pass time, timers, \`fetch\`, the clipboard, \`crypto\` and navigation as
  parameters and replace them.
- Every \`if\` branch needs a test. If a branch is unreachable, remove it
  from the code rather than disable coverage;
  \`/* node:coverage disable */\` is allowed only for the start line that
  runs in a real browser.
- A new notation: a test that its template parses with no problems, and
  tests of every check rule (one per error and per warning).
- Tests that create accounts keep data in memory only.`,
    },
    {
      id: 'style-css',
      title: 'Code style and CSS rules',
      body: `## JavaScript

- ES modules, no build and no outside libraries in the browser (\`lodash\`
  is only a dependency of the build).
- Prettier (.prettierrc): semicolons, single quotes, width 160. Commands
  \`npm run format\` and \`npm run format:check\`. EditorConfig: UTF-8, LF,
  two spaces.
- Arrow functions and \`const\`; functions are small and pure, side effects
  sit at the edge (in \`init...\`).
- Dependencies are passed as default parameters
  (\`now = () => Date.now()\`).
- User errors do not throw: functions return \`{ ok, error }\` or a
  problem.
- A comment explains **why**, not what the code says.
- Any user text goes into the DOM through \`textContent\` or
  \`createElement\`; \`innerHTML\` is allowed only for constant icons.

## CSS

- Files are imported in style.css in this order: variables, base,
  components, header, main, footer, pages, app, auth, editor, adaptive.
- Colours, spacing and fonts come only from the variables of variables.css;
  the light and dark themes override the variables by \`[data-theme]\`.
- BEM names: \`block__element--modifier\` (\`project-card__title\`,
  \`editor-tabs__tab--active\`). No ids in selectors and no \`!important\`.
- Responsive design is mobile first: base styles for a phone, extensions by
  \`@media (min-width)\` in adaptive.css.
- Interactive elements have a visible \`:focus-visible\` and contrast of at
  least AA (check: tools/contrast.js).
- Hidden helper text uses the class \`visually-hidden\`, not
  \`display:none\` (screen readers).

## Accessibility

Icon buttons have \`aria-label\` and \`data-tip\`; states use
\`aria-pressed\`, \`aria-expanded\`, \`aria-disabled\`, \`aria-current\`;
messages use \`role="status"\` with \`aria-live="polite"\`.`,
    },
    {
      id: 'reports-build',
      title: 'Building reports and the reference',
      body: `Lab reports and the language reference are generated from the code, so they
never differ from it.

## Reports

Every lab (labs/NN-...) holds the templates \`report.tpl.md\` (Russian) and
\`report.en.tpl.md\` (English) and the results \`report.md\`,
\`report.en.md\`. Building:

\`\`\`
npm run lab5:report          # node tools/build.js labs/05-javascript-interactivity
npm run lab1:report          # first generates the data, then builds the report
\`\`\`

\`tools/build.js\` reads the template, passes it to
\`build(template, read, variant)\` from build-report.js and writes the
finished file. Templates have insertions from files and from the variant
data (variant.json, tools/variant.js), so edit the template, not the
finished \`report.md\`. The tests \`report.test.js\` and \`lint-report.js\`
check that the report is built and the links are alive.

## The language reference

\`\`\`
npm run dsl:reference        # node tools/dsl-reference-cli.js docs
\`\`\`

The command writes docs/DSL-REFERENCE.md and DSL-REFERENCE.en.md: the
parsing pipeline, the grammar, the API table and a section per notation
(header, elements, links, export formats, an example from \`TEMPLATES\`).
The file is not edited by hand.

## Other

- \`npm run design:generate\` and \`design:build\`: design materials.
- \`npm run lab2:generate\`: the environment checks of lab 2.
- \`npm run tc:reports\`: reports of the testing course.
- tools/make-postman.js and http-to-postman.js build a Postman collection
  from HTTP requests.`,
    },
    {
      id: 'add-page-language',
      title: 'How to add a page or a language',
      body: `## A new application page

1. Copy a similar page from site/app/ (for example settings.html) and its
   English version from site/en/app/. Keep the shared header, the side
   menu, the skip link, \`<script type="module" src="../js/script.js">\`
   (\`../../js/script.js\` in EN) and
   \`<link rel="stylesheet" href="../css/style.css">\`.
2. If the page is for signed-in users only, add the attribute
   \`data-requires-auth\` to \`<body>\`: \`initAuthGate\` will send a guest
   to login.html.
3. If the page has its own interactivity, create a component and add it to
   \`COMPONENTS\` (see "Loading").
4. Add the page to the \`SHELL\` list of site/sw.js and raise the cache
   \`VERSION\`, otherwise the offline copy stays old.
5. If the page is public, add it to site/sitemap.xml; for closed ones set
   \`<meta name="robots" content="noindex">\`.
6. Add a test: load the page in jsdom and check the markup and the
   component. The markup is validated by html-validate.

## A new interface language

There are two languages now: Russian (the source) and English. For a third
one:

1. Create the page tree site/<code>/ on the model of site/en/ and set
   \`lang="<code>"\` on \`<html>\`. Add \`hreflang\` links to the switches.
2. Add the code to \`LANGUAGES\` in utils/lang.js: components choose the
   language with \`pageLanguage(root)\` and every dictionary \`{ ru, en }\`
   needs the new key. The test
   labs/06-async-api-storage/i18n-parity.test.js lists what is missing.
3. Add the translation to \`MESSAGES\` (notations/messages.js), the palette
   (\`NAMES\` in utils/palette.js), the notation names (\`entry\` in
   index.js) and the rules of utils/i18n.js.
4. The texts of this documentation are site/js/docs/content.<code>.js with
   the same section \`id\`s.
5. Add the language to the API (\`LANGS\` in tools/render-api.js).

The dictionary completeness test checks that every key has all the
languages of \`LANGUAGES\`.`,
    },
    {
      id: 'security',
      title: 'Security: CSP, SVG cleaning, password hashing',
      body: `## Content-Security-Policy and headers

tools/server.js sends every answer with the headers \`SECURITY_HEADERS\`.
The main one:

\`\`\`
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:;
font-src 'self'; connect-src 'self' https://kroki.io; manifest-src 'self'; worker-src 'self';
object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
\`\`\`

- Scripts only from your site: the pages have **no inline scripts**, and
  any new \`<script>\` must be a file.
- \`connect-src\` lets the page talk only to the site itself and kroki.io.
  Another API address must be added here explicitly.
- \`style-src 'unsafe-inline'\` is needed because drawings of services
  carry \`style\` attributes; it is safe only thanks to the SVG cleaning.
- Also: \`X-Content-Type-Options: nosniff\`, \`X-Frame-Options: DENY\`,
  \`Referrer-Policy\`, \`Permissions-Policy\` (camera, microphone,
  geolocation off), \`Cross-Origin-Opener-Policy: same-origin\`.
- The static server cannot be led out of the root (\`..\` gives 403),
  allows only GET and HEAD (405), serves error pages and a weak ETag (304).

## SVG cleaning

Any SVG passes \`sanitizeSvg\` before insertion (see "Rendering"): no
scripts, event handlers, \`foreignObject\`, outside loads or unsafe links.
The drawing is inserted as a DOM node, not as an HTML string.

## Passwords and the session

PBKDF2-SHA-256, 100,000 iterations, a random 16-byte salt, constant-time
comparison, the same error for a wrong email and a wrong password, time
equalisation for a nonexistent account. The password is written neither to
storage nor to a log; the lockout after failures, the session token and
times, TOTP and the permission table are described in
"Account and data storage in the browser". As the data lives in the
browser, the hash protects against reading the password directly, but not
against a person with access to the browser profile.

## User input

- Text in SVG is escaped by \`escapeXml\` (control characters included).
- Text in the DOM goes through \`textContent\`.
- Input size is limited: 100,000 characters in the API, 200,000 in import,
  200 records in a list.
- A failure message gives a code and a status, not internals.

For more on the policy see SECURITY.md in the repository root.`,
    },
    {
      id: 'code-automation',
      title: 'Automation, expert and decision support in code',
      body: `Modules without a build step, ES modules in site/js.

## Automatic build

- site/js/automation/describe.js: reading a description (steps, conditions,
  loops, entities, relations, messages).
- site/js/automation/builders.js: the builders of BPMN, GOST, ERD, DFD and
  the sequence diagram.
- site/js/automation/build.js: \`buildFromDescription\`, \`buildFromCode\`,
  \`check\` (a result always passes \`parseDiagram\`).
- tools/ai-api.js: \`POST /api/ai/generate\` (body: mode — idea, code or
  image; text; image and mediaType; notation; lang) \`POST /api/ai/chat\`
  (one turn of the chat: message, lang, code, problems, history; answer: a
  reply with summary, question cards, status, diagram changes, next steps)
  and \`GET /api/ai/status\`. Answers: 200 with the code, 503 no key, 429
  limit, 422 no correct DSL was obtained, 502 failure of the API. The chat
  builds its prompt from the registry of the rules (notation, mode strict
  or standard, rules with their source, two reference examples), passes the
  text and the diagram in separate data blocks, checks the diagram of a
  reply with the parser with one automatic retry, and keeps only confirmed
  clauses of standards (verified: true); the chat body takes optional
  \`mode\` and \`notation\`. The AI needs a sign-in with a confirmed email:
  no sign-in gives 401 \`auth\`, an unconfirmed email gives 403
  \`email-not-confirmed\` (message in ru+en), no tokens are spent. The AI
  answers about diagrams only: a fixed frame in every system prompt, a
  cheap check of the question before the model is called (a refusal costs
  no tokens, \`422 off-topic\` or a refusal card in the chat) and a check
  of the reply (tools/ai-topic.js). The provider is chosen by AI_PROVIDER
  (anthropic by default, or openai: any Chat Completions API, code in
  tools/ai-provider.js); \`GET /api/ai/status\` shows provider and model,
  never the key. The key is read from \`process.env.ANTHROPIC_API_KEY\` (or
  AI_API_KEY and AI_BASE_URL for openai, https only), the model from
  AI_MODEL (claude-sonnet-5-5 by default for anthropic), the daily ceiling
  from AI_DAILY_LIMIT, the size of a picture from AI_MAX_IMAGE_MB.

## Expert system

- site/js/expert/engine.js: \`infer\`, \`combineCf\`, \`nextQuestion\`,
  \`answerQuestion\`, \`explain\`.
- site/js/expert/kb-notation.js and kb-review.js: rules as data with texts
  in Russian and English.
- site/js/expert/review.js: \`reviewDiagram(code, lang)\`.
- site/js/storage/expert.js: changes of rules, writing only for the role
  developer.

## Decision support

- site/js/decision/methods.js: \`weightedSum\`, \`ahp\`, \`ahpPriorities\`,
  \`topsis\`, \`sensitivity\`, \`solve\`.
- site/js/decision/report.js: \`toMarkdown\`, \`toDsl\`; tasks.js:
  templates; store.js: tasks of a user.

An example of a decision result as a DSLKit diagram:

\`\`\`
diagram decision "Export format"
question q "Export format"
outcome a1 "1. SVG (70 %)"
outcome a2 "2. draw.io (60 %)"
answer q -> a1 "1"
answer q -> a2 "2"
\`\`\``,
    },
  ],
};
