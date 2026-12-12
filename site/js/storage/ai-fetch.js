import { apiUrl, createServerApi, resolveBase } from './server-api.js';
import { getStorage } from '../utils/storage.js';

// The requests of the AI panels. A published server spends its provider key only for a signed-in account, so a request that
// asks the model carries the access token of the server session when there is one.
export const aiFetch = (view, storage = getStorage(view)) => {
  const send = (...args) => view.fetch(...args);
  const api = createServerApi({ storage, fetchImpl: send, base: resolveBase(view) });
  return async (...args) => {
    const [path, init] = args;
    const url = apiUrl(path, view);
    const token = init?.method === 'POST' ? await api.accessToken() : null;
    return token ? send(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } }) : send(url, init);
  };
};
