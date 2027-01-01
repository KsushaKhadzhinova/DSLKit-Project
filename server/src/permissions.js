'use strict';

// Single source of the role x action matrix. ROLES.md / ROLES.en.md mirror it and a test keeps them equal.
// "Guest" is not a server role: a guest works in the browser without the server.
const ROLES = ['user', 'editor', 'admin'];
const ALL = ['user', 'editor', 'admin'];

const ACTIONS = {
  'me.read': ALL,
  'project.create': ALL,
  'project.read.own': ALL,
  'project.update.own': ALL,
  'project.delete.own': ALL,
  'project.members.manage.own': ALL,
  'project.read.member': ALL,
  'project.write.member': ALL,
  'project.read.shared': ALL,
  'project.write.shared': ['editor', 'admin'],
  'project.delete.shared': ['admin'],
  'project.read.foreign': ['admin'],
  'project.write.foreign': ['admin'],
  'project.delete.foreign': ['admin'],
  'project.members.manage.foreign': ['admin'],
  'users.list': ['admin'],
  'users.setRole': ['admin'],
  'users.unlock': ['admin'],
  'log.read': ['admin'],
  'waitlist.read': ['admin'],
};

// Roles a project member can hold; the owner is the project's ownerId and is not a member row.
// What each project role may do inside one project (the rows of the table in ROLES.md, second table).
const MEMBER_ROLES = ['editor', 'commenter', 'viewer'];
const PROJECT_RIGHTS = {
  owner: { read: true, comment: true, write: true, delete: true, manage: true },
  editor: { read: true, comment: true, write: true, delete: false, manage: false },
  commenter: { read: true, comment: true, write: false, delete: false, manage: false },
  viewer: { read: true, comment: false, write: false, delete: false, manage: false },
};
// The older read/write form of a role, still stored next to it.
const legacyAccess = (role) => (role === 'editor' ? 'write' : 'read');

const can = (role, action) => Object.hasOwn(ACTIONS, action) && ACTIONS[action].includes(role);

// What `user` may do with `project`; `member` is their project_members row or null.
// Level: owner, admin, editor, commenter or viewer (null when the project is not visible to them).
function projectAccess(user, project, member) {
  const owner = project.ownerId === user.id;
  const admin = user.role === 'admin';
  const shared = project.visibility === 'shared';
  const sharedEditor = shared && can(user.role, 'project.write.shared');
  let level = null;
  if (owner) level = 'owner';
  else if (admin) level = 'admin';
  // The owner's choice for a member caps the account role: a reader stays a reader on a shared project.
  else if (member) level = member.role;
  else if (sharedEditor) level = 'editor';
  else if (shared) level = 'viewer';
  if (level === null) return { read: false, comment: false, write: false, delete: false, manage: false, level };
  // The administrator holds every right of the owner.
  const rights = PROJECT_RIGHTS[level === 'admin' ? 'owner' : level];
  return { ...rights, level };
}

module.exports = { ROLES, ACTIONS, MEMBER_ROLES, PROJECT_RIGHTS, legacyAccess, can, projectAccess };
