import { pick } from '../utils/lang.js';

const KEY = 'projects';
export const LIMIT = 200;
const DAMAGED_MAX = 50;
// The longest name of a project or a template, the same as `titleMax` of the server: a name is never longer here than on another device.
export const TITLE_MAX = 80;
// Trims and cuts a name to the limit; a half of a surrogate pair is not left at the end.
export const clipTitle = (title) =>
  title
    .trim()
    .slice(0, TITLE_MAX)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trim();
// The name of a copy: the base is shortened so that the suffix stays.
export const copyTitle = (title, suffix) => `${clipTitle(title.slice(0, TITLE_MAX - suffix.length))}${suffix}`;

const valid = (item) =>
  item !== null &&
  typeof item === 'object' &&
  typeof item.id === 'string' &&
  typeof item.title === 'string' &&
  typeof item.source === 'string' &&
  typeof item.notation === 'string' &&
  Number.isFinite(item.updated) &&
  (item.rev === undefined || Number.isFinite(item.rev)) &&
  (item.trashedAt === undefined || Number.isFinite(item.trashedAt));

// The projects of the user: every saved diagram keeps its title, notation, code and the time of the last change.
// A damaged store gives an empty list, a damaged project is dropped.
// The projects of a signed-in user are kept under a key of their own, the projects of a guest under the plain key.
// A project stays in the trash for 30 days, then it is deleted for good.
export const TRASH_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

// A stored project differs from a saved copy in the title, the notation or the code: a rename in another tab is a change too.
// Whether the stored copy was saved again since the revision the caller started from.
const changedSince = (stored, baseRev) => baseRev !== undefined && (stored.rev ?? 0) !== baseRev;
const differs = (stored, copy) => clipTitle(stored.title) !== copy.title || stored.notation !== copy.notation || stored.source !== copy.source;

export const createProjectStore = ({ storage, now = () => Date.now(), owner = null, unlimited = false }) => {
  const key = owner ? `${KEY}.${owner}` : KEY;
  const seededKey = owner ? `seeded.${owner}` : 'seeded';
  const read = () => {
    const saved = storage.get(key, []);
    return Array.isArray(saved) ? saved.filter(valid) : [];
  };
  // What the reader cannot use (a value that is not a list, an entry of a shape it does not know, for instance from a newer version)
  // is set aside before the list is written over it, so a save never erases it for good. At most 50 are kept, the newest last.
  const damagedKey = `${key}.damaged`;
  const setAside = () => {
    const saved = storage.get(key, []);
    const bad = Array.isArray(saved) ? saved.filter((item) => !valid(item)) : [saved];
    if (bad.length === 0) return;
    const earlier = storage.get(damagedKey, []);
    storage.set(damagedKey, [...(Array.isArray(earlier) ? earlier : []), ...bad].slice(-DAMAGED_MAX));
  };
  // The list is never cut: a write that would not fit is refused, so a new project never pushes an older one out.
  const write = (projects) => {
    if (projects.length > LIMIT) return false;
    setAside();
    return storage.set(key, projects);
  };
  let counter = 0;
  const makeId = () => `p${now().toString(36)}${(counter++).toString(36)}`;

  // Newest first. A project in the trash is not listed and cannot be opened until it is restored.
  const list = () =>
    read()
      .filter((item) => item.trashedAt === undefined)
      .sort((a, b) => b.updated - a.updated);
  const expired = (item) => item.trashedAt !== undefined && now() - item.trashedAt >= TRASH_DAYS * DAY;
  const listTrash = () =>
    read()
      .filter((item) => item.trashedAt !== undefined && !expired(item))
      .sort((a, b) => b.trashedAt - a.trashedAt);
  const get = (id) => list().find((item) => item.id === id) ?? null;

  // A project with a known id is updated, any other gets a new id and the time of its creation.
  // Every save raises the revision of the project; `baseRev` is the revision the caller worked on. When the stored one is already newer
  // (another tab or window saved meanwhile) and its text differs, nothing is written and { conflict: <the stored project> } is returned,
  // the caller decides. `force` writes anyway (the user chose to keep their text). Projects of the older versions have no revision: it is 0.
  // A new project is refused (null) once the daily limit of the beta is used up, unless the user has no limit.
  // 'full': the store holds 200 projects (the trash counts), nothing is dropped to make room.
  // false: the browser refused the write (the storage is full or off). undefined: the id is in the trash.
  // `kind` is set when the project is created and never changes; a diagram has none.
  const save = ({ id, title, notation, source, mode = undefined, kind = undefined, textStyle = undefined, baseRev, force = false }) => {
    let projects = read();
    const at = projects.findIndex((item) => item.id === id && item.trashedAt === undefined);
    if (at < 0 && !unlimited && createdOn() >= DAILY_LIMIT) return null;
    // An id that is in the trash or gone (another tab trashed or deleted the project) is not brought back to life by a save.
    if (at < 0 && id !== undefined && projects.some((item) => item.id === id)) return undefined;
    if (
      at >= 0 &&
      !force &&
      baseRev !== undefined &&
      (projects[at].rev ?? 0) !== baseRev &&
      differs(projects[at], { title: clipTitle(title), notation, source })
    )
      return { conflict: projects[at] };
    if (at < 0 && projects.length >= LIMIT) {
      // What stayed in the trash for 30 days is gone anyway: it makes room before the store says it is full.
      projects = projects.filter((item) => !expired(item));
      if (projects.length >= LIMIT) return 'full';
    }
    const stamp = now();
    const project = {
      id: at >= 0 ? id : makeId(),
      title: clipTitle(title),
      notation,
      source,
      created: at >= 0 ? (projects[at].created ?? stamp) : stamp,
      updated: stamp,
      rev: at >= 0 ? (projects[at].rev ?? 0) + 1 : 1,
    };
    const stored = at >= 0 ? projects[at].kind : kind;
    if (stored === 'board') project.kind = stored;
    if (mode === 'free') project.mode = 'free';
    // The font, the size and the colour of the text; a save that does not name them keeps the stored ones.
    const style = textStyle ?? (at >= 0 ? projects[at].textStyle : undefined);
    if (typeof style === 'string' && style !== '') project.textStyle = style;
    if (at >= 0 && projects[at].published) project.published = true;
    if (at >= 0 && projects[at].seed) project.seed = true;
    if (at >= 0) projects[at] = project;
    else projects.unshift(project);
    return write(projects) ? project : false;
  };
  const rename = (id, title) => {
    const projects = read();
    const project = projects.find((item) => item.id === id && item.trashedAt === undefined);
    if (!project || title.trim() === '') return null;
    project.title = clipTitle(title);
    project.updated = now();
    project.rev = (project.rev ?? 0) + 1;
    return write(projects) ? project : false;
  };
  const change = (id, apply) => {
    const projects = read();
    const project = projects.find((item) => item.id === id);
    if (!project) return false;
    apply(project);
    return write(projects);
  };
  // The trash keeps a deleted project until it is restored or deleted for good.
  const trash = (id) => change(id, (project) => (project.trashedAt = now()));
  const restore = (id) => change(id, (project) => delete project.trashedAt);
  // How many of the diagrams created on a day are deleted for good by now: the daily limit still counts them.
  const removedKey = owner ? `removed-today.${owner}` : 'removed-today';
  const removedOn = (day) => {
    const saved = storage.get(removedKey, null);
    return saved?.day === day && Number.isFinite(saved.count) ? saved.count : 0;
  };
  // The day of the quota is a calendar day in UTC (it renews at 00:00 UTC), the same rule as the server (routes-projects.js).
  const dayOf = (at) => Math.floor(at / DAY);
  const counted = (item, day) => !item.seed && dayOf(item.created ?? item.updated) === day;
  const remove = (id) => {
    const projects = read();
    const rest = projects.filter((item) => item.id !== id);
    if (rest.length === projects.length) return false;
    if (!write(rest)) return false;
    const today = dayOf(now());
    const gone = projects.filter((item) => item.id === id && counted(item, today)).length;
    if (gone > 0) storage.set(removedKey, { day: today, count: removedOn(today) + gone });
    return true;
  };
  // Deletes what stayed in the trash for 30 days; returns how many projects went.
  const purgeExpired = () => {
    const projects = read();
    const kept = projects.filter((item) => !expired(item));
    if (kept.length !== projects.length) write(kept);
    return projects.length - kept.length;
  };
  // The first time the list is empty, ready diagrams are put into it: { title, notation, source, published, age } with the age in milliseconds.
  // It happens once, the flag stays after the projects are deleted, so they do not come back. Seeds do not count into the daily quota.
  const seed = (samples) => {
    if (storage.get(seededKey, false) === true) return false;
    if (read().length > 0) return storage.set(seededKey, true) && false;
    const stamp = now();
    const written = write(
      samples.map((sample, index) => {
        const at = stamp - sample.age;
        const project = {
          id: `s${stamp.toString(36)}${index.toString(36)}`,
          title: sample.title,
          notation: sample.notation,
          source: sample.source,
          created: at,
          updated: at,
          seed: true,
        };
        if (sample.published) project.published = true;
        return project;
      }),
    );
    // The mark is set only after the examples are stored: a refused write leaves the next visit another try.
    return written && storage.set(seededKey, true);
  };
  // How many diagrams were created on the day of `at`; the beta allows 20 a day, a deleted one still counts. Seeds are not counted.
  const createdOn = (at = now()) => read().filter((item) => counted(item, dayOf(at))).length + removedOn(dayOf(at));
  const raw = (id) => read().find((item) => item.id === id) ?? null;
  const adopt = (item) => {
    const projects = read();
    const at = projects.findIndex((entry) => entry.id === item.id);
    if (at < 0 && projects.length >= LIMIT) return false;
    if (at >= 0) projects[at] = item;
    else projects.unshift(item);
    return write(projects);
  };
  return { list, listTrash, get, save, rename, trash, restore, remove, createdOn, seed, purgeExpired, raw, adopt };
};

// The templates of the user: a title, a notation and the code, kept apart from the projects and without a trash or a quota.
// They are created from a project or from the editor, opened as the start of a new diagram, renamed, changed and deleted.
export const createTemplateStore = ({ storage, now = () => Date.now(), owner = null }) => {
  const key = owner ? `templates.${owner}` : 'templates';
  const read = () => {
    const saved = storage.get(key, []);
    return Array.isArray(saved) ? saved.filter(valid) : [];
  };
  const write = (items) => items.length <= LIMIT && storage.set(key, items);
  let counter = 0;
  const list = () => read().sort((a, b) => b.updated - a.updated);
  const get = (id) => read().find((item) => item.id === id) ?? null;
  // A template with a known id is updated, one with no id gets a new id.
  // `baseRev` and `force` work as for a project: a newer text saved by another tab answers { conflict: <the stored template> }.
  // An id that no longer exists (the template was deleted, in this tab or another) is refused instead of
  // silently coming back to life under a new id.
  const save = ({ id, title, notation, source, baseRev, force = false }) => {
    const items = read();
    const at = items.findIndex((item) => item.id === id);
    if (id !== undefined && at < 0) return null;
    if (at >= 0 && !force && changedSince(items[at], baseRev) && differs(items[at], { title: clipTitle(title), notation, source }))
      return { conflict: items[at] };
    const stamp = now();
    const template = {
      id: at >= 0 ? id : `t${stamp.toString(36)}${(counter++).toString(36)}`,
      title: clipTitle(title),
      notation,
      source,
      created: at >= 0 ? items[at].created : stamp,
      updated: stamp,
      rev: at >= 0 ? (items[at].rev ?? 0) + 1 : 1,
    };
    if (at >= 0) items[at] = template;
    else items.unshift(template);
    return write(items) ? template : false;
  };
  const rename = (id, title) => {
    const items = read();
    const template = items.find((item) => item.id === id);
    if (!template || title.trim() === '') return null;
    template.title = clipTitle(title);
    template.updated = now();
    template.rev = (template.rev ?? 0) + 1;
    return write(items) ? template : false;
  };
  const remove = (id) => {
    const items = read();
    const rest = items.filter((item) => item.id !== id);
    if (rest.length === items.length) return false;
    return write(rest);
  };
  return { list, get, save, rename, remove };
};

export const DAILY_LIMIT = 20;

const TEXTS = {
  untitled: { ru: 'Без названия', en: 'Untitled' },
  unlimited: { ru: 'Бета: сегодня создано {used}, без дневного лимита', en: 'Beta: {used} created today, no daily limit' },
  over: { ru: 'Бета: сегодня создано {used}, лимит {limit} в день превышен', en: 'Beta: {used} created today, the limit of {limit} a day is exceeded' },
  full: {
    ru: 'Лимит исчерпан: сегодня создано {used} из {limit}. Новые диаграммы можно создать завтра.',
    en: 'Limit reached: {used} of {limit} created today. New diagrams are available tomorrow.',
  },
  newBlocked: {
    ru: 'Новая диаграмма недоступна: дневной лимит исчерпан, попробуйте завтра.',
    en: 'New diagram is unavailable: the daily limit is reached, try tomorrow.',
  },
  within: { ru: 'Бета: сегодня создано {used} из {limit}', en: 'Beta: {used} of {limit} created today' },
};

// A project or a template without a title is stored with an empty one; the page names it in its own language.
// The title of the older versions, written in Russian, is shown in the language of the page as well, and so is the English one:
// the server does not take an empty title, a project without one comes back from it as "Untitled".
export const titleOf = (item, lang) => (['', TEXTS.untitled.ru, TEXTS.untitled.en].includes(item.title) ? pick(TEXTS.untitled, lang) : item.title);

// The text under the quota bar: the beta allows 20 new diagrams a day to a user, none to a developer and an admin; a twenty-first new project of a user is refused by the store.
export const quotaLabel = (used, lang, unlimited = false) => {
  const text = unlimited ? TEXTS.unlimited : used > DAILY_LIMIT ? TEXTS.over : used === DAILY_LIMIT ? TEXTS.full : TEXTS.within;
  return pick(text, lang, { used, limit: DAILY_LIMIT });
};

// A link that is switched off keeps its place but does nothing; the reason stays in its title and is read by assistive technology.
const blockNewLink = (link, blocked, reason) => {
  if (!link.dataset.quotaGuard) {
    link.dataset.quotaGuard = 'on';
    link.addEventListener('click', (event) => {
      if (link.getAttribute('aria-disabled') === 'true') event.preventDefault();
    });
  }
  if (blocked) {
    link.setAttribute('aria-disabled', 'true');
    link.title = reason;
  } else {
    link.removeAttribute('aria-disabled');
    link.removeAttribute('title');
  }
};

// Writes the quota into a text and a progress bar of a page; a spent quota is marked on the block, and the button of a new diagram is switched off with its reason.
export const showQuota = (text, bar, used, lang, unlimited = false) => {
  const spent = !unlimited && used >= DAILY_LIMIT;
  if (text) text.textContent = quotaLabel(used, lang, unlimited);
  if (bar) {
    bar.max = DAILY_LIMIT;
    bar.value = Math.min(used, DAILY_LIMIT);
    bar.textContent = `${used} / ${DAILY_LIMIT}`;
  }
  const block = (text ?? bar)?.closest('.app-nav__quota');
  if (block) block.dataset.state = spent ? 'full' : 'open';
  const link = (text ?? bar)?.ownerDocument.querySelector('.app-topbar__new');
  if (link) blockNewLink(link, spent, pick(TEXTS.newBlocked, lang));
};

// Guest templates that the account does not hold yet (the server has no store for templates, they live in the browser).
export const guestTemplatesWaiting = ({ storage, owner }) => {
  const list = (key) => (Array.isArray(storage.get(key, [])) ? storage.get(key, []) : []);
  const have = new Set(list(`templates.${owner}`).map((item) => item?.id));
  return list('templates').filter((item) => item !== null && typeof item === 'object' && !have.has(item.id));
};
// Copies them into the account; the guest copies stay. Returns how many were copied (0 when the account has no room).
export const copyGuestTemplates = ({ storage, owner }) => {
  const waiting = guestTemplatesWaiting({ storage, owner });
  const own = Array.isArray(storage.get(`templates.${owner}`, [])) ? storage.get(`templates.${owner}`, []) : [];
  if (waiting.length === 0 || waiting.length + own.length > LIMIT || !storage.set(`templates.${owner}`, [...waiting, ...own])) return 0;
  return waiting.length;
};

// A guest may try the editor and save; when the guest registers, the projects and templates saved as a guest move to the new account,
// so nothing made before the registration is lost. Ready examples that an older version put into the guest store stay behind. Returns how many items moved.
export const adoptGuestWork = ({ storage, owner }) => {
  const stored = (key) => {
    const saved = storage.get(key, []);
    return Array.isArray(saved) ? saved : [];
  };
  const mine = (key) => stored(key).filter((item) => item !== null && typeof item === 'object' && !item.seed);
  const move = (guestKey, ownKey, keep) => {
    const items = mine(guestKey);
    if (items.length === 0) return 0;
    // Nothing is cut to fit: when the account has no room for the guest work, it stays with the guest.
    // A repeated move (the guest copy could not be removed the first time) must not duplicate what the account already holds.
    const own = stored(ownKey);
    const known = new Set(own.map((item) => item?.id));
    const fresh = items.filter((item) => !known.has(item.id));
    const joined = [...fresh, ...own];
    if (joined.length > LIMIT || (fresh.length > 0 && !storage.set(ownKey, joined))) return 0;
    storage.set(guestKey, stored(guestKey).filter(keep));
    return fresh.length;
  };
  return move(KEY, `${KEY}.${owner}`, (item) => item?.seed === true) + move('templates', `templates.${owner}`, () => false);
};
