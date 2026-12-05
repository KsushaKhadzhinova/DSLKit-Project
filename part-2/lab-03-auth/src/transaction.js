const { AsyncLocalStorage } = require('node:async_hooks');
const { Sequelize } = require('sequelize');

// Sequelize adds the current transaction to every query inside it when it has a context store ("CLS").
// AsyncLocalStorage is that store, so services need no extra { transaction } argument.
const store = new AsyncLocalStorage();
Sequelize.useCLS({
  get: (key) => store.getStore()?.get(key),
  set: (key, value) => store.getStore()?.set(key, value),
  run: (work) => store.run(new Map(store.getStore()), work),
  bind: (work) => AsyncLocalStorage.bind(work),
});

// Runs the work in one transaction: all its writes, the journal row included, are kept or none is.
// SQLite (the quick mode of the tests) has one writer, so there the transactions wait for each other.
const createAtomic = (sequelize) => {
  let queue = Promise.resolve();
  return (work) => {
    // IMMEDIATE takes the SQLite write lock at once, so two writers cannot deadlock half way through.
    const run = () => sequelize.transaction(sequelize.getDialect() === 'sqlite' ? { type: 'IMMEDIATE' } : {}, () => work());
    if (sequelize.getDialect() !== 'sqlite') return run();
    const result = queue.then(run);
    queue = result.catch(() => {});
    return result;
  };
};

module.exports = { createAtomic };
