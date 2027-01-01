export const createFakeServer = ({ now = () => Date.now() } = {}) => {
  const users = [];
  const projects = [];
  const refresh = new Map();
  const access = new Map();
  let serial = 0;
  const state = { down: false, calls: [], failWith: null, accessSeconds: 600, confirmRequired: false, links: [], bodies: [], lessons: {} };
  const id = () => `00000000-0000-4000-8000-${String(++serial).padStart(12, '0')}`;
  const json = (status, data) => new Response(data === null ? null : JSON.stringify(data), { status });
  const fail = (status, code, extra = {}) => json(status, { error: { code, message: code, ...extra } });
  const serialize = (p, source = true) => ({
    id: p.id,
    title: p.title,
    notation: p.notation,
    mode: p.mode ?? 'strict',
    textStyle: p.textStyle ?? '',
    ...(source ? { source: p.source } : {}),
    rev: p.rev,
    clientId: p.clientId ?? null,
    trashedAt: p.trashedAt ?? null,
    createdAt: new Date(p.created).toISOString(),
    updatedAt: new Date(p.updated).toISOString(),
  });
  const session = (user) => {
    const accessToken = `a${id()}`;
    const refreshToken = `r${id()}`;
    access.set(accessToken, user.id);
    refresh.set(refreshToken, user.id);
    state.cookie = refreshToken; // the HttpOnly cookie of the browser
    return {
      user: { id: user.id, email: user.email, displayName: user.displayName, role: user.role },
      accessToken,
      expiresIn: state.accessSeconds,
    };
  };

  const handle = async (url, init = {}) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api/, '');
    const query = new URL(url, 'http://x').searchParams;
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body) : {};
    state.calls.push(`${method} ${path}`);
    state.bodies.push(init.body ?? '{}');
    if (state.down) throw new TypeError('network down');
    if (path === '/health') return json(200, { status: 'ok' });
    if (state.failWith) return fail(state.failWith.status, state.failWith.code);
    if (path === '/auth/register') {
      if (users.some((u) => u.email === body.email)) return state.confirmRequired ? json(202, { status: 'confirmation_sent' }) : fail(409, 'email_taken');
      if ((body.password ?? 'x'.repeat(8)).length < 8) return fail(400, 'validation_failed');
      const user = { id: id(), email: body.email, displayName: body.displayName, role: body.role ?? 'user', password: body.password ?? 'Passw0rd-x' };
      users.push(user);
      // The server of the confirmation flow: 202 without a session, the link of the letter is kept in state.links.
      if (state.confirmRequired) {
        user.pending = true;
        state.links.push({ email: user.email, token: `t${id()}`.replace(/[^\w-]/g, '-').padEnd(40, 'x') });
        return json(202, { status: 'confirmation_sent' });
      }
      return json(201, session(user));
    }
    if (path === '/auth/confirm-email') {
      if (typeof body.password !== 'string' || body.password.length < 8) return fail(400, 'validation_failed');
      const link = state.links.find((l) => l.token === body.token && !l.used);
      if (!link) return fail(400, 'invalid_confirm_token');
      link.used = true;
      const user = users.find((u) => u.email === link.email);
      user.pending = false;
      user.password = body.password;
      return json(200, session(user));
    }
    if (path === '/auth/confirm-email/resend') return json(202, { status: 'confirmation_sent' });
    if (path === '/auth/login') {
      const user = users.find((u) => u.email === body.email && u.password === body.password);
      return user ? json(200, session(user)) : fail(401, 'invalid_credentials');
    }
    if (path === '/auth/refresh') {
      const userId = refresh.get(body.refreshToken ?? state.cookie);
      if (!userId) return fail(401, 'invalid_refresh');
      refresh.delete(body.refreshToken ?? state.cookie);
      return json(200, session(users.find((u) => u.id === userId)));
    }
    if (path === '/auth/logout') {
      refresh.delete(body.refreshToken ?? state.cookie);
      return json(204, null);
    }
    const token = (init.headers?.Authorization ?? '').replace('Bearer ', '');
    const owner = access.get(token);
    if (!owner) return fail(401, 'unauthorized');
    if (path === '/lessons/progress') {
      const saved = (state.lessons[owner] ??= {});
      if (method === 'PUT') for (const [lesson, steps] of Object.entries(body.progress)) saved[lesson] = [...new Set([...(saved[lesson] ?? []), ...steps])];
      return json(200, { progress: saved });
    }
    const mine = projects.filter((p) => p.owner === owner);
    if (path === '/me' && method === 'DELETE') {
      const user = users.find((u) => u.id === owner);
      if (user.password !== body.password) return fail(403, 'forbidden');
      users.splice(users.indexOf(user), 1);
      return json(204, null);
    }
    const route = path.split('/');
    const found = mine.find((p) => p.id === route[2]);
    if (path === '/projects' && method === 'GET') {
      const pageNumber = Number(query.get('page'));
      const size = Number(query.get('pageSize'));
      const wanted = mine.filter((p) => (p.trashedAt !== undefined) === (query.get('trashed') === 'true'));
      return json(200, {
        items: wanted.slice((pageNumber - 1) * size, pageNumber * size).map((p) => serialize(p, query.get('full') === 'true')),
        total: wanted.length,
      });
    }
    if (path === '/projects') {
      const known = body.clientId ? mine.find((p) => p.clientId === body.clientId) : null;
      if (known) return json(200, { project: serialize(known), existing: true });
      if (body.source.length > 200000) return fail(400, 'validation_failed');
      const p = { id: id(), owner, ...body, rev: 1, created: now(), updated: now() };
      projects.push(p);
      return json(201, { project: serialize(p) });
    }
    if (!found) return fail(404, 'not_found');
    if (route[3] === 'versions') return route[4] ? json(200, { version: { rev: 1, source: found.source } }) : json(200, { items: [{ rev: found.rev }] });
    if (route[3] === 'trash') found.trashedAt ??= now();
    else if (route[3] === 'restore') delete found.trashedAt;
    else if (method === 'DELETE') {
      projects.splice(projects.indexOf(found), 1);
      return json(204, null);
    } else if (method === 'PATCH') {
      if (found.trashedAt !== undefined) return fail(409, 'project_trashed');
      if (body.baseRev !== undefined && body.baseRev !== found.rev) return fail(409, 'rev_conflict', { current: serialize(found) });
      const { baseRev: _baseRev, ...fields } = body;
      Object.assign(found, fields, { rev: found.rev + 1, updated: now() });
    }
    return json(200, { project: serialize(found) });
  };
  const fetchImpl = (url, init) => handle(url, init);
  return { fetchImpl, state, users, projects, access, refresh, serialize };
};
