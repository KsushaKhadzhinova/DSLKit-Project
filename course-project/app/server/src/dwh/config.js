const DEFAULTS = { intervalMinutes: 60, windowDays: 7, retentionDays: 30 };
const MAX_INTERVAL_MINUTES = 1440;
const MAX_WINDOW_DAYS = 3650;

const integer = (env, name, fallback, min, max) => {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} must be an integer from ${min} to ${max}`);
  return value;
};

const flag = (env, name, fallback) => {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  if (raw !== 'true' && raw !== 'false') throw new Error(`${name} must be true or false`);
  return raw === 'true';
};

const readDwhConfig = (env = process.env) => ({
  enabled: flag(env, 'DWH_ENABLED', false),
  runOnStart: flag(env, 'DWH_RUN_ON_START', true),
  intervalMinutes: integer(env, 'DWH_INTERVAL_MINUTES', DEFAULTS.intervalMinutes, 1, MAX_INTERVAL_MINUTES),
  windowDays: integer(env, 'DWH_WINDOW_DAYS', DEFAULTS.windowDays, 0, MAX_WINDOW_DAYS),
  retentionDays: integer(env, 'DWH_REQUEST_LOG_RETENTION_DAYS', DEFAULTS.retentionDays, 2, MAX_WINDOW_DAYS),
});

module.exports = { readDwhConfig, DEFAULTS };
