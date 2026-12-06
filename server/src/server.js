'use strict';
// Process entry point: reads .env (via --env-file), opens the database and starts listening.
const { loadConfig, ConfigError } = require('./config');
const { createDatabase } = require('./db');
const { createApp } = require('./app');
const { bootstrapAdmin } = require('./bootstrap-admin');
const { purgeOldRecords } = require('./retention');

async function main() {
  const config = loadConfig(process.env);
  const db = await createDatabase(config);
  const boot = await bootstrapAdmin({ db, config, email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });
  if (boot.created) console.log('First administrator created');
  const { app } = createApp({ config, db });
  const purge = () => purgeOldRecords({ db, config, now: Date.now }).catch((err) => console.error(`Purge failed: ${err.message}`));
  await purge();
  setInterval(purge, 3600_000).unref();
  const server = app.listen(config.port, config.host, () => console.log(`DSLKit server listening on ${config.host}:${server.address().port}`));
  const stop = () => server.close(() => db.sequelize.close().then(() => process.exit(0)));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

// Only a name taken from this fixed list is printed, never text built from the environment.
const VARIABLES = ['BCRYPT_ROUNDS', 'CORS_ORIGINS', 'DATABASE_URL', 'DB_DIALECT', 'JWT_SECRET', 'PORT', 'TRUST_PROXY'];

main().catch((err) => {
  const variable = err instanceof ConfigError ? VARIABLES.find((name) => name === err.variable) : undefined;
  console.error(
    variable ? `Startup failed: invalid configuration of ${variable}, see .env.example` : 'Startup failed: invalid configuration or unexpected error',
  );
  process.exit(1);
});
