import { clipTitle } from './projects.js';

// The server does not take an empty title: a project without one is sent under this name and is read back as untitled.
const NO_TITLE = 'Untitled';

const dictionary = (value) => (value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {});

export const createSync = ({ api, store, storage, owner, now = Date.now }) => {
  const mapKey = `server.map.${owner}`;
  const queueKey = `server.queue.${owner}`;
  const entries = () => dictionary(storage.get(mapKey, {}));
  const remember = (localId, entry) => storage.set(mapKey, { ...entries(), [localId]: entry });
  const queue = () => {
    const saved = storage.get(queueKey, []);
    return Array.isArray(saved) ? saved.filter((item) => typeof item?.op === 'string' && typeof item.id === 'string') : [];
  };
  const matches = (item) => (other) => other.op === item.op && other.id === item.id;
  const without = (items, item) => {
    const at = items.findIndex(matches(item));
    return items.filter((_, index) => index !== at);
  };
  let sending = null;
  const enqueue = (op, id, extra = {}) => {
    const items = queue();
    const pending = sending ? without(items, sending) : items;
    if (!pending.some((item) => item.op === op && item.id === id)) storage.set(queueKey, [...items, { op, id, ...extra }]);
  };

  const body = (project) => ({
    title: clipTitle(project.title) || NO_TITLE,
    notation: project.notation,
    mode: project.mode ?? 'strict',
    source: project.source,
    ...(project.textStyle ? { textStyle: project.textStyle } : {}),
  });
  const stamp = (text) => Date.parse(text) || now();
  const localShape = (remote, localId, before) => {
    const item = {
      id: localId,
      title: remote.title === NO_TITLE ? '' : remote.title,
      notation: remote.notation,
      source: remote.source,
      created: stamp(remote.createdAt),
      updated: stamp(remote.updatedAt),
      rev: (before?.rev ?? 0) + 1,
    };
    if (remote.mode === 'free') item.mode = 'free';
    if (remote.textStyle) item.textStyle = remote.textStyle;
    if (remote.trashedAt) item.trashedAt = stamp(remote.trashedAt);
    if (remote.kind === 'board') item.kind = 'board';
    if (before?.published) item.published = true;
    return item;
  };

  // The server will never take these as they are: the user has to be told, and the queue must not wait for them.
  const REFUSED = new Set(['validation_failed', 'payload_too_large', 'project_limit', 'daily_limit', 'storage_quota', 'forbidden']);
  const failure = (result) => ({ ok: false, error: REFUSED.has(result.error) ? 'rejected' : result.error });

  const sameText = (remote, wanted) =>
    remote.title === wanted.title &&
    remote.notation === wanted.notation &&
    remote.source === wanted.source &&
    remote.mode === wanted.mode &&
    remote.textStyle === (wanted.textStyle ?? '');

  const push = async (localId, { force = false } = {}) => {
    const project = store.raw(localId);
    if (!project || project.seed || project.trashedAt !== undefined) return { ok: true };
    let entry = entries()[localId];
    if (!entry) {
      const wanted = body(project);
      // The kind goes only with the creation, the server does not let it change.
      const created = await api.create({ ...wanted, ...(project.kind === 'board' ? { kind: 'board' } : {}), clientId: localId });
      if (!created.ok) return failure(created);
      const { id, rev } = created.project;
      const current = !created.existing || Object.entries(wanted).every(([key, value]) => created.project[key] === value);
      // The answer of an earlier upload was lost. A copy nobody saved since (revision 1) takes the newer text; any other asks the user.
      entry = { id, rev: current || rev === 1 ? rev : 0 };
      remember(localId, entry);
      if (current) return { ok: true };
    }
    let result = await api.update(entry.id, { ...body(project), ...(force ? {} : { baseRev: entry.rev }) });
    // Another device trashed or deleted the project: an ordinary save never undoes that. The user decides (revive).
    if (result.error === 'project_trashed' && !force) return { ok: false, error: 'gone', gone: 'trashed' };
    if (result.error === 'project_trashed') {
      const restored = await api.restore(entry.id);
      result = restored.ok ? await api.update(entry.id, { ...body(project), ...(force ? {} : { baseRev: restored.project.rev }) }) : restored;
    }
    if (result.ok) {
      remember(localId, { id: entry.id, rev: result.project.rev });
      return { ok: true };
    }
    if (result.error === 'rev_conflict') {
      const { current } = result.data;
      // The answer of the earlier save was lost: the server already holds this very text, so there is nothing to choose; only the revision is taken over.
      if (sameText(current, body(project))) {
        remember(localId, { id: entry.id, rev: current.rev });
        return { ok: true };
      }
      return { ok: false, error: 'conflict', remote: localShape(current, localId, project), remoteRev: current.rev };
    }
    if (result.error === 'not_found' && !force) return { ok: false, error: 'gone', gone: 'deleted' };
    if (result.error === 'not_found') {
      forget(localId);
      return push(localId);
    }
    return failure(result);
  };

  const forget = (localId) => storage.set(mapKey, Object.fromEntries(Object.entries(entries()).filter(([key]) => key !== localId)));

  const step = async (item) => {
    const entry = entries()[item.id];
    if (item.op === 'save') return push(item.id);
    if (item.op === 'remove') {
      const done = item.serverId ? await api.remove(item.serverId) : { ok: true };
      return done.ok ? { ok: true } : failure(done);
    }
    if (!entry) return { ok: true };
    const done = await (item.op === 'trash' ? api.trash(entry.id) : api.restore(entry.id));
    // Deleted for good on another device: there is nothing to move to the trash, and a restored project goes up again.
    if (done.error === 'not_found') {
      forget(item.id);
      return item.op === 'restore' ? push(item.id) : { ok: true };
    }
    return done.ok ? { ok: true } : failure(done);
  };

  const release = (id) =>
    storage.set(
      queueKey,
      queue().filter((item) => !(item.op === 'save' && item.id === id)),
    );

  let flushing = null;
  // A save in conflict or refused by the server stays in the queue: the local text is not replaced and is offered again, the rest goes on.
  const run = async () => {
    const conflicts = [];
    const rejected = [];
    const held = new Set();
    const next = () => queue().find((item) => !(item.op === 'save' && held.has(item.id)));
    for (let item = next(); item; item = next()) {
      sending = item;
      const result = await step(item).finally(() => {
        sending = null;
      });
      if (!result.ok && !['conflict', 'rejected', 'gone'].includes(result.error)) return { ok: false, error: result.error, conflicts, rejected };
      if (result.error === 'conflict') conflicts.push({ id: item.id, remote: result.remote, remoteRev: result.remoteRev });
      if (result.error === 'gone') conflicts.push({ id: item.id, gone: result.gone });
      if (result.error === 'rejected') rejected.push(item.id);
      if (!result.ok && item.op === 'save') held.add(item.id);
      else storage.set(queueKey, without(queue(), item));
    }
    return { ok: true, conflicts, rejected };
  };
  const flush = () => {
    flushing ??= run().finally(() => {
      flushing = null;
    });
    return flushing;
  };

  const pull = async () => {
    const live = await api.list();
    if (!live.ok) return live;
    const trashed = await api.list({ trashed: true });
    if (!trashed.ok) return trashed;
    const known = entries();
    const byServer = Object.fromEntries(Object.entries(known).map(([localId, entry]) => [entry.id, localId]));
    const waiting = new Set(queue().map((item) => item.id));
    let changed = 0;
    for (const remote of [...live.items, ...trashed.items]) {
      const localId = byServer[remote.id] ?? remote.clientId ?? remote.id;
      const before = store.raw(localId);
      const same = known[localId]?.rev === remote.rev && Boolean(before?.trashedAt) === Boolean(remote.trashedAt);
      if (same || waiting.has(localId)) continue;
      if (store.adopt(localShape(remote, localId, before))) {
        remember(localId, { id: remote.id, rev: remote.rev });
        changed += 1;
      }
    }
    // Known to this device but on the server neither alive nor in the trash: deleted on another device. The save is queued, the server answers
    // "not found" and the user is asked (revive or leave); the local text is never dropped here.
    const present = new Set([...live.items, ...trashed.items].map((remote) => remote.id));
    let gone = 0;
    for (const [localId, entry] of Object.entries(known)) {
      const project = store.raw(localId);
      if (present.has(entry.id) || waiting.has(localId) || !project || project.seed) continue;
      enqueue('save', localId);
      gone += 1;
    }
    for (const project of store.list()) if (!project.seed && !entries()[project.id] && !waiting.has(project.id)) enqueue('save', project.id);
    return { ok: true, changed, gone };
  };

  return {
    changed: (id) => enqueue('save', id),
    trashed: (id) => enqueue('trash', id),
    restored: (id) => enqueue('restore', id),
    removed: (id) => {
      const entry = entries()[id];
      enqueue('remove', id, entry ? { serverId: entry.id } : {});
      forget(id);
    },
    push,
    // The user chose to keep the local text of a project that is gone from the server: it is restored or uploaded as a new project.
    revive: async (id) => {
      const result = await push(id, { force: true });
      if (result.ok) release(id);
      return result;
    },
    // The user chose to leave it gone: the queued save is dropped, the text stays in the editor and in the draft.
    release: (id) => release(id),
    flush,
    pull,
    pending: () => queue().length,
    rebase: (id, rev) => {
      const entry = entries()[id];
      if (entry) remember(id, { ...entry, rev });
    },
    accept: (id, remote, rev) => {
      const done = store.adopt({ ...remote, rev: (store.raw(id)?.rev ?? 0) + 1 });
      if (done) {
        const entry = entries()[id];
        if (entry) remember(id, { ...entry, rev });
        // The user chose the other text: the local one has nothing left to send.
        storage.set(
          queueKey,
          queue().filter((item) => !(item.op === 'save' && item.id === id)),
        );
      }
      return done;
    },
  };
};

export const createMigration = ({ guest, store, sync, storage, owner }) => {
  const doneKey = `server.migrated.${owner}`;
  const choiceKey = `server.migrate.${owner}`;
  const done = () => (Array.isArray(storage.get(doneKey, [])) ? storage.get(doneKey, []) : []);
  const pending = () => (storage.get(choiceKey, null) === 'keep' ? [] : guest.list().filter((item) => !item.seed && !done().includes(item.id)));
  const keep = () => storage.set(choiceKey, 'keep');
  const upload = async () => {
    let sent = 0;
    for (const project of pending()) {
      if (!store.raw(project.id) && !store.adopt({ ...project })) return { ok: false, error: 'full', sent, left: pending().length };
      const result = await sync.push(project.id);
      if (result.error === 'conflict') sync.changed(project.id);
      if (!result.ok && result.error !== 'conflict') return { ok: false, error: result.error, sent, left: pending().length };
      // The mark is written after the project is stored and sent; when it cannot be written the next run sends the same id again (the server knows it).
      if (!storage.set(doneKey, [...done(), project.id])) return { ok: false, error: 'full', sent, left: pending().length };
      sent += 1;
    }
    return { ok: true, sent, left: 0 };
  };
  return { pending, keep, upload };
};
