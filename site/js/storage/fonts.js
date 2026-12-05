// Uploaded fonts live in IndexedDB: the files are binary and too large for localStorage. One record: { id, name, format, data }.
const DATABASE = 'dslkit-fonts';
const STORE = 'fonts';

const result = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** @param {{ indexedDB?: IDBFactory }} [options] */
export const createFontStore = ({ indexedDB } = {}) => {
  const open = () => {
    if (!indexedDB) return Promise.reject(new Error('IndexedDB is not available.'));
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    return result(request);
  };

  // One request in its own transaction; the answer is given when the transaction is complete, so a full disk is not missed.
  const run = async (mode, action) => {
    const database = await open();
    try {
      const transaction = database.transaction(STORE, mode);
      const done = new Promise((resolve, reject) => {
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
      });
      const [value] = await Promise.all([result(action(transaction.objectStore(STORE))), done]);
      return value;
    } finally {
      database.close();
    }
  };

  return {
    list: () => run('readonly', (store) => store.getAll()),
    get: (id) => run('readonly', (store) => store.get(id)),
    add: (record) => run('readwrite', (store) => store.put(record)),
    remove: (id) => run('readwrite', (store) => store.delete(id)),
  };
};
