# Roles and permissions: the role × action matrix (EN)

Source of truth: `src/permissions.js`. This table equals the code; `tests/permissions.test.js` checks it. Russian version: [ROLES.md](ROLES.md).

A guest works only in the browser (local storage) and never calls the server: every server action is "—" for them (a request without a token gets 401). Registration always creates the User role; only an admin raises a role.

| Action                           | Meaning                              | Guest | User | Editor | Admin |
| -------------------------------- | ------------------------------------ | ----- | ---- | ------ | ----- |
| `me.read`                        | Own profile                          | —     | ✓    | ✓      | ✓     |
| `project.create`                 | Create a project                     | —     | ✓    | ✓      | ✓     |
| `project.read.own`               | Read an own project                  | —     | ✓    | ✓      | ✓     |
| `project.update.own`             | Update an own project                | —     | ✓    | ✓      | ✓     |
| `project.delete.own`             | Delete an own project                | —     | ✓    | ✓      | ✓     |
| `project.members.manage.own`     | Manage members of an own project     | —     | ✓    | ✓      | ✓     |
| `project.read.member`            | Read a project where added as member | —     | ✓    | ✓      | ✓     |
| `project.write.member`           | Write to a project with write access | —     | ✓    | ✓      | ✓     |
| `project.read.shared`            | Read a shared project                | —     | ✓    | ✓      | ✓     |
| `project.write.shared`           | Write to a foreign shared project    | —     | —    | ✓      | ✓     |
| `project.delete.shared`          | Delete a foreign shared project      | —     | —    | —      | ✓     |
| `project.read.foreign`           | Read a foreign private project       | —     | —    | —      | ✓     |
| `project.write.foreign`          | Update a foreign private project     | —     | —    | —      | ✓     |
| `project.delete.foreign`         | Delete a foreign private project     | —     | —    | —      | ✓     |
| `project.members.manage.foreign` | Manage members of a foreign project  | —     | —    | —      | ✓     |
| `users.list`                     | List users with emails               | —     | —    | —      | ✓     |
| `users.setRole`                  | Change a user role                   | —     | —    | —      | ✓     |
| `users.unlock`                   | Unlock a locked account              | —     | —    | —      | ✓     |
| `log.read`                       | Read the request log                 | —     | —    | —      | ✓     |
| `waitlist.read`                  | Read contact requests                | —     | —    | —      | ✓     |

## Response rules

- A foreign private project, a missing project and a malformed id all give the same 404 (existence is not revealed).
- A visible but forbidden step (writing a shared project without the right, deleting, managing members) gives 403.
- Only the owner or an admin changes a project's `visibility`.
- An admin cannot change their own role (409).
- Email is visible only to the account owner (`/api/me`) and to an admin (`/api/users`).

## Roles on the client and on the server

The server roles (`user`, `editor`, `admin`) decide what may be done with shared projects. The client roles (`user`, `developer`, `admin`) open local editor features only. An account that comes from the server gets the client role `admin` only from the server (`editor` looks like `user` on the client), and the developer code does not apply to such an account (error `server-account`).

## Roles inside a project

The account roles (the table above) give the general access; inside one project the role of a member counts too. Source of truth: `PROJECT_RIGHTS` in `src/permissions.js`; `tests/members.test.js` walks every pair of role and action.

| Action in a project        | Owner | Editor | Commenter | Viewer |
| -------------------------- | ----- | ------ | --------- | ------ |
| read the diagram, versions | ✓     | ✓      | ✓         | ✓      |
| comment (CW2)              | ✓     | ✓      | ✓         | —      |
| change the diagram         | ✓     | ✓      | —         | —      |
| change the visibility      | ✓     | —      | —         | —      |
| invite, change roles       | ✓     | —      | —         | —      |
| trash, delete the project  | ✓     | —      | —         | —      |
| leave the project          | —     | ✓      | ✓         | ✓      |

An account administrator has every right of the owner. Only a signed-in account with a confirmed email may invite; an invitation is accepted by the account with the same confirmed email.

A project member holds exactly the role the owner gave: an account role of editor does not raise a viewer or commenter to editor in a shared project.
