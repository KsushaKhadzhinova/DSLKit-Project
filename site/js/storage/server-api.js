const SESSION = 'server.session';
const SESSION_LOCK = 'dslkit.server-session';
const SKEW_MS = 15_000;

export const DEFAULT_BASE = '/api';
// The published site is static, its API runs on its own address. A page opened anywhere else keeps the same-origin default.
export const PUBLIC_API_BASE = 'https://api.dslkit.app/api';
const PUBLIC_HOSTS = new Set(['dslkit.app', 'www.dslkit.app']);
const configuredBase = (win) => win.DSLKIT_API_BASE ?? win.document?.querySelector('meta[name="dslkit-api-base"]')?.getAttribute('content');
export const resolveBase = (win = globalThis) => {
  const configured = configuredBase(win);
  const raw = typeof configured === 'string' && configured !== '' ? configured : PUBLIC_HOSTS.has(win.location?.hostname) ? PUBLIC_API_BASE : configured;
  if (typeof raw !== 'string' || raw === '') return DEFAULT_BASE;
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw.replace(/\/+$/, '') || DEFAULT_BASE;
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? `${url.origin}${url.pathname.replace(/\/+$/, '')}` : DEFAULT_BASE;
  } catch {
    return DEFAULT_BASE;
  }
};

// The origin of an absolute API base ('' for a same-origin one) and a '/api/...' path moved onto that base.
export const apiOrigin = (win = globalThis) => (resolveBase(win).startsWith('http') ? new URL(resolveBase(win)).origin : '');
export const apiUrl = (path, win = globalThis) => (typeof path === 'string' && path.startsWith('/api/') ? `${apiOrigin(win)}${path}` : path);

const offline = { ok: false, error: 'offline', status: 0 };

export const createServerApi = ({
  storage,
  fetchImpl = globalThis.fetch?.bind(globalThis),
  base = DEFAULT_BASE,
  now = () => Date.now(),
  // Long enough for a slow network or a server that wakes up; the project list and saving carry more and wait longer.
  timeoutMs = 15_000,
  projectTimeoutMs = 60_000,
  locks = globalThis.navigator?.locks,
  expectedUserId = null,
}) => {
  let access = null;
  let accessUntil = 0;
  let refreshing = null;
  let probe = null;

  const saved = () => {
    const value = storage.get(SESSION, null);
    // The refresh token is an HttpOnly cookie now; only an older saved session still holds one here (used once, then dropped).
    if (typeof value?.user?.id !== 'string') return null;
    return expectedUserId === null || value.user?.id === expectedUserId ? value : null;
  };
  const forget = () => {
    access = null;
    storage.remove(SESSION);
  };

  const call = async (path, { method = 'GET', body = undefined, token = undefined, keepalive = false } = {}) => {
    if (typeof fetchImpl !== 'function') return offline;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), path.startsWith('/projects') ? projectTimeoutMs : timeoutMs);
    try {
      const headers = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (token) headers.Authorization = `Bearer ${token}`;
      // The cookie travels only to the auth endpoints; the header is the CSRF guard of the server.
      const withCookie = path.startsWith('/auth/');
      if (withCookie) headers['X-Requested-With'] = 'dslkit';
      const response = await fetchImpl(`${base}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
        keepalive,
        ...(withCookie ? { credentials: 'include' } : {}),
      });
      const text = await response.text();
      clearTimeout(timer);
      // A proxy in front of the server may answer 413 with a page of its own.
      if (response.status === 413) return { ok: false, status: 413, error: 'payload_too_large', data: null };
      let data = null;
      try {
        data = text === '' ? null : JSON.parse(text);
      } catch {
        return offline;
      }
      if (response.ok) return { ok: true, status: response.status, data };
      return { ok: false, status: response.status, error: data?.error?.code ?? 'http', data: data?.error ?? null };
    } catch {
      clearTimeout(timer);
      return offline;
    }
  };

  const validSession = (data) => typeof data?.accessToken === 'string' && Number.isFinite(data.expiresIn) && typeof data.user?.id === 'string';

  const legacyBody = (value) => (typeof value.refreshToken === 'string' ? { refreshToken: value.refreshToken } : {});

  const rotate = async () => {
    const session = saved();
    if (!session) return { ok: false, error: 'unauthorized', status: 401 };
    const result = await call('/auth/refresh', { method: 'POST', body: legacyBody(session) });
    if (saved() === null || saved().user.id !== session.user.id) return { ok: false, error: 'unauthorized', status: 401 };
    if (result.ok) {
      if (!validSession(result.data)) return offline;
      take(result.data);
    } else if (result.status === 401) {
      forget();
    }
    return result;
  };

  const refresh = () => {
    if (!refreshing) {
      const rotation = locks ? locks.request(SESSION_LOCK, rotate) : rotate();
      refreshing = rotation.finally(() => {
        refreshing = null;
      });
    }
    return refreshing;
  };

  const take = (data) => {
    access = data.accessToken;
    accessUntil = now() + data.expiresIn * 1000 - SKEW_MS;
    storage.set(SESSION, { user: data.user });
  };

  const endsSession = (result) => result.status === 401;

  const authed = async (path, options) => {
    if (!saved()) return { ok: false, error: 'unauthorized', status: 401 };
    if (access === null || now() >= accessUntil) {
      const result = await refresh();
      // Only a refusal of the session ends it; a server error or a timeout of the refresh stays what it is, so the user is not told to sign in again.
      if (!result.ok) return endsSession(result) ? { ok: false, error: 'unauthorized', status: 401 } : result;
    }
    let result = await call(path, { ...options, token: access });
    if (result.status === 401) {
      const again = await refresh();
      if (again.ok) result = await call(path, { ...options, token: access });
      else if (!endsSession(again)) return again;
    }
    return result.status === 401 ? { ok: false, error: 'unauthorized', status: 401 } : result;
  };

  const session = async (path, body) => {
    const result = await call(path, { method: 'POST', body });
    if (!result.ok) return result;
    if (!validSession(result.data)) return offline;
    take(result.data);
    return { ok: true, user: result.data.user };
  };

  let probedAt = 0;
  const available = () => {
    if (probe === null || (probe.settled && !probe.ok && now() - probedAt > 30_000)) {
      probedAt = now();
      const entry = { settled: false, ok: false, promise: null };
      entry.promise = call('/health').then((result) => {
        entry.ok = result.ok && result.data?.status === 'ok';
        entry.settled = true;
        return entry.ok;
      });
      probe = entry;
    }
    return probe.promise;
  };

  const page = (path, params) => authed(`${path}?${new URLSearchParams(params)}`);
  const listAll = async (params) => {
    const items = [];
    let total = Infinity;
    let number = 0;
    while (items.length < total) {
      number += 1;
      const result = await page('/projects', { ...params, page: String(number), pageSize: '50' });
      if (!result.ok) return result;
      items.push(...result.data.items);
      total = result.data.total;
      if (result.data.items.length === 0) break;
    }
    return { ok: true, items };
  };
  const project = (id) => `/projects/${encodeURIComponent(id)}`;
  const one = async (promise) => {
    const result = await promise;
    return result.ok ? { ok: true, project: result.data.project, existing: result.data.existing === true } : result;
  };

  return {
    available,
    signedIn: () => saved() !== null,
    user: () => saved()?.user ?? null,
    // The server answers 202 and no session, and takes no password: both come with the link of the letter.
    register: async ({ email, displayName, language }) => {
      const result = await call('/auth/register', { method: 'POST', body: { email, displayName, language } });
      if (!result.ok) return result;
      if (result.data?.status === 'confirmation_sent') return { ok: true, pending: true };
      // A server that signs in at once, as the server did before the confirmation of the address.
      if (!validSession(result.data)) return offline;
      take(result.data);
      return { ok: true, user: result.data.user };
    },
    confirmEmail: ({ token, password }) => session('/auth/confirm-email', { token, password }),
    resendConfirmation: ({ email, language }) => call('/auth/confirm-email/resend', { method: 'POST', body: { email, language } }),
    login: ({ email, password }) => session('/auth/login', { email, password }),
    // Done steps of the lessons: { lessonId: [stepId] } of the account; saving adds steps and answers with the whole progress.
    lessonProgress: async () => {
      const result = await authed('/lessons/progress');
      return result.ok ? { ok: true, progress: result.data.progress } : result;
    },
    saveLessonProgress: async (progress) => {
      const result = await authed('/lessons/progress', { method: 'PUT', body: { progress } });
      return result.ok ? { ok: true, progress: result.data.progress } : result;
    },
    adminList: (key, number) => page('/' + key, { page: String(number) }),
    submitWaitlist: (body) => call('/waitlist', { method: 'POST', body }),
    // Open to guests; a token, when there is one, ties the report to the account.
    sendFeedback: (body, token) => call('/feedback', { method: 'POST', body, token: token ?? undefined }),
    requestPasswordReset: ({ email, language }) => call('/auth/password-reset/request', { method: 'POST', body: { email, language } }),
    resetPassword: async ({ token, password }) => {
      const result = await call('/auth/password-reset/confirm', { method: 'POST', body: { token, password } });
      if (result.ok) forget();
      return result;
    },
    logout: async () => {
      const current = saved();
      forget();
      if (current) await call('/auth/logout', { method: 'POST', body: legacyBody(current), keepalive: true });
    },
    forget,
    // For requests this client does not make itself (the AI proxy): a fresh access token, or null.
    accessToken: async () => {
      if (!saved()) return null;
      if (access === null || now() >= accessUntil) await refresh();
      return access;
    },
    deleteAccount: async ({ password }) => {
      const result = await authed('/me', { method: 'DELETE', body: { password } });
      if (result.ok) forget();
      return result;
    },
    list: ({ trashed = false } = {}) => listAll({ mine: 'true', full: 'true', trashed: String(trashed) }),
    create: (body) => one(authed('/projects', { method: 'POST', body })),
    update: (id, body) => one(authed(project(id), { method: 'PATCH', body })),
    trash: (id) => one(authed(`${project(id)}/trash`, { method: 'POST' })),
    restore: (id) => one(authed(`${project(id)}/restore`, { method: 'POST' })),
    remove: async (id) => {
      const result = await authed(project(id), { method: 'DELETE' });
      return result.ok || result.status === 404 ? { ok: true } : result;
    },
    // Participants: members with a role and invitations by email (the owner manages, a member may only leave).
    members: async (id) => {
      const result = await authed(`${project(id)}/members`);
      return result.ok ? { ok: true, items: result.data.items } : result;
    },
    invitations: async (id) => {
      const result = await authed(`${project(id)}/invitations`);
      return result.ok ? { ok: true, items: result.data.items } : result;
    },
    invite: async (id, { email, role, language }) => {
      const result = await authed(`${project(id)}/invitations`, { method: 'POST', body: { email, role, language } });
      return result.ok ? { ok: true, invitation: result.data.invitation } : result;
    },
    revokeInvitation: (id, invitationId) => authed(`${project(id)}/invitations/${encodeURIComponent(invitationId)}`, { method: 'DELETE' }),
    setMemberRole: (id, userId, role) => authed(`${project(id)}/members/${encodeURIComponent(userId)}`, { method: 'PUT', body: { role } }),
    removeMember: (id, userId) => authed(`${project(id)}/members/${encodeURIComponent(userId)}`, { method: 'DELETE' }),
    myInvitations: async () => {
      const result = await authed('/invitations');
      return result.ok ? { ok: true, items: result.data.items } : result;
    },
    acceptInvitation: (id) => authed(`/invitations/${encodeURIComponent(id)}/accept`, { method: 'POST' }),
    declineInvitation: (id) => authed(`/invitations/${encodeURIComponent(id)}/decline`, { method: 'POST' }),
    // Comments on the canvas: a list with what the caller may do, a new comment or reply, resolving, editing and deleting.
    comments: async (id) => {
      const result = await authed(`${project(id)}/comments`);
      return result.ok ? { ok: true, items: result.data.items, canComment: result.data.canComment, canManage: result.data.canManage } : result;
    },
    addComment: async (id, { body, elementId, parentId, language }) => {
      const result = await authed(`${project(id)}/comments`, { method: 'POST', body: { body, elementId, parentId, language } });
      return result.ok ? { ok: true, comment: result.data.comment } : result;
    },
    updateComment: async (id, commentId, fields) => {
      const result = await authed(`${project(id)}/comments/${encodeURIComponent(commentId)}`, { method: 'PATCH', body: fields });
      return result.ok ? { ok: true, comment: result.data.comment } : result;
    },
    deleteComment: (id, commentId) => authed(`${project(id)}/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' }),
    versions: async (id) => {
      const result = await authed(`${project(id)}/versions`);
      return result.ok ? { ok: true, items: result.data.items } : result;
    },
    version: async (id, rev) => {
      const result = await authed(`${project(id)}/versions/${encodeURIComponent(rev)}`);
      return result.ok ? { ok: true, version: result.data.version } : result;
    },
  };
};
