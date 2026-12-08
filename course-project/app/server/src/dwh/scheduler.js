const createScheduler = ({ task, intervalMs, runOnStart = true, onResult = () => {}, onError = () => {} }) => {
  if (typeof task !== 'function') throw new TypeError('task must be a function');
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) throw new RangeError('intervalMs must be a positive number');
  let timer = null;
  let current = null;

  const tick = () => {
    if (current) return current;
    current = Promise.resolve()
      .then(task)
      .then(onResult, onError)
      .finally(() => {
        current = null;
      });
    return current;
  };

  const start = () => {
    if (timer) return;
    timer = setInterval(tick, intervalMs);
    timer.unref();
    if (runOnStart) tick();
  };

  const stop = async () => {
    clearInterval(timer);
    timer = null;
    await current;
  };

  return { start, stop, runNow: tick, isRunning: () => current !== null, isStarted: () => timer !== null };
};

module.exports = { createScheduler };
