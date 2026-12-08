const { Pool } = require('pg');
const { readDwhConfig } = require('./config');
const { applyMigrations } = require('./migrate');
const { runEtl } = require('./etl');
const { createScheduler } = require('./scheduler');

const MINUTE_MS = 60 * 1000;

const poolOptions = (config, env) => {
  if (config.dialect !== 'postgres') throw new Error('The analytics layer needs PostgreSQL');
  return { connectionString: env[config.use_env_variable], ssl: config.dialectOptions?.ssl, max: 2 };
};

const startDwh = async ({ env = process.env, config, logger = console, createPool = (options) => new Pool(options) }) => {
  const settings = readDwhConfig(env);
  if (!settings.enabled) return null;
  const pool = createPool(poolOptions(config, env));
  await applyMigrations(pool);
  const scheduler = createScheduler({
    task: () => runEtl(pool, settings),
    intervalMs: settings.intervalMinutes * MINUTE_MS,
    runOnStart: settings.runOnStart,
    onResult: (result) => logger.log(`Analytics load ${result.status}: ${result.mode}, ${result.rows} rows`),
    onError: (error) => logger.error('Analytics load failed:', error.message),
  });
  scheduler.start();
  return {
    scheduler,
    settings,
    stop: async () => {
      await scheduler.stop();
      await pool.end();
    },
  };
};

module.exports = { startDwh, poolOptions };
