const TITLE_MAX = 80;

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
  let sending = false;
  const enqueue = (op, id, extra = {}) => {
    const items = queue();
    const pending = sending ? items.slice(1) : items;
    if (!pending.some((item) => item.op === op && item.id === id)) storage.set(queueKey, [...items, { op, id, ...extra }]);
  };

  const body = (project) => ({ title: project.title.trim().slice(0, TITLE_MAX) || 'Untitled', notation: project.notation, source: project.source });
  const stamp = (text) => Date.parse(text) || now();
  const localShape = (remote, localId, before) => {
    const item = {
      id: localId,
      title: remote.title,
      notation: remote.notation,
      source: remote.source,
      created: stamp(remote.createdAt),
      updated: stamp(remote.updatedAt),
      rev: (before?.rev ?? 0) + 1,
    };
    if (remote.trashedAt) item.trashedAt = stamp(remote.trashedAt);
    if (before?.published) item.published = true;
    return item;
  };

  const failure = (result) => (result.error === 'validation_failed' ? { ok: false, error: 'rejected' } : { ok: false, error: result.error });

  const push = async (localId, { force = false } = {}) => {
    const project = store.raw(localId);
    if (!project || project.seed || project.trashedAt !== undefined) return { ok: true };
    const entry = entries()[localId];
    if (!entry) {
      const created = await api.create({ ...body(project), clientId: localId });
      if (!created.ok) return failure(created);
      remember(localId, { id: created.project.id, rev: created.project.rev });
      return { ok: true };
    }
    let result = await api.update(entry.id, { ...body(project), ...(force ? {} : { baseRev: entry.rev }) });
    if (result.error === 'project_trashed') {
      const restored = await api.restore(entry.id);
      result = restored.ok ? await api.update(entry.id, { ...body(project), ...(force ? {} : { baseRev: restored.project.rev }) }) : restored;
    }
    if (result.ok) {
      remember(localId, { id: entry.id, rev: result.project.rev });
      return { ok: true };
    }
    if (result.error === 'rev_conflict')
      return { ok: false, error: 'conflict', remote: localShape(result.data.current, localId, project), remoteRev: result.data.current.rev };
    if (result.error === 'not_found') {
      storage.set(mapKey, Object.fromEntries(Object.entries(entries()).filter(([key]) => key !== localId)));
      return push(localId);
    }
    return failure(result);
  };

  const step = async (item) => {
    const entry = entries()[item.id];
    if (item.op === 'save') return push(item.id);
    if (item.op === 'remove') {
      const done = item.serverId ? await api.remove(item.serverId) : { ok: true };
      return done.ok ? { ok: true } : failure(done);
    }
    if (!entry) return { ok: true };
    const done = await (item.op === 'trash' ? api.trash(entry.id) : api.restore(entry.id));
    return done.ok ? { ok: true } : failure(done);
  };

  let flushing = null;
  const run = async () => {
    const conflicts = [];
    const rejected = [];
    for (let items = queue(); items.length > 0; items = queue()) {
      sending = true;
      const result = await step(items[0]).finally(() => {
        sending = false;
      });
      if (result.ok || result.error === 'conflict' || result.error === 'rejected') {
        storage.set(queueKey, queue().slice(1));
        if (result.error === 'conflict') conflicts.push({ id: items[0].id, remote: result.remote, remoteRev: result.remoteRev });
        if (result.error === 'rejected') rejected.push(items[0].id);
      } else return { ok: false, error: result.error, conflicts, rejected };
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
    for (const project of store.list()) if (!project.seed && !entries()[project.id] && !waiting.has(project.id)) enqueue('save', project.id);
    return { ok: true, changed };
  };

  return {
    changed: (id) => enqueue('save', id),
    trashed: (id) => enqueue('trash', id),
    restored: (id) => enqueue('restore', id),
    removed: (id) => {
      const entry = entries()[id];
      enqueue('remove', id, entry ? { serverId: entry.id } : {});
      storage.set(mapKey, Object.fromEntries(Object.entries(entries()).filter(([key]) => key !== id)));
    },
    push,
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
      if (!result.ok && result.error !== 'conflict') return { ok: false, error: result.error, sent, left: pending().length };
      storage.set(doneKey, [...done(), project.id]);
      sent += 1;
    }
    return { ok: true, sent, left: 0 };
  };
  return { pending, keep, upload };
};
