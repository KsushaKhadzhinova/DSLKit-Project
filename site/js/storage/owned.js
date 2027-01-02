// The keys that hold personal data of an account: each is kept as "<key>.<account id>", so deleting an account has to remove them one by one.
// A new per-account key must be added here, or its data stays behind after the account is deleted.
export const OWNED_KEYS = [
  'projects',
  'projects.damaged',
  'templates',
  'seeded',
  'drafts',
  'removed-today',
  'dashboard',
  'settings',
  'theme',
  'git-commits',
  'automation-history',
  'decision-tasks',
  'editor-source',
];

// Removes everything the account kept in this browser; returns how many keys held data.
export const forgetOwnedData = (storage, userId) =>
  OWNED_KEYS.filter((key) => {
    const own = `${key}.${userId}`;
    const had = storage.get(own, null) !== null;
    storage.remove(own);
    return had;
  }).length;
