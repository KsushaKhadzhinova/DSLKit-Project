const { Pool } = require('pg');
const allConfigs = require('./config/config');
const { applyMigrations, dropDwh } = require('./src/dwh/migrate');
const { runEtl } = require('./src/dwh/etl');
const { readDwhConfig } = require('./src/dwh/config');
const { poolOptions } = require('./src/dwh');

const commands = {
  migrate: (pool) => applyMigrations(pool).then((names) => console.log(names.length ? `Applied: ${names.join(', ')}` : 'Nothing to apply')),
  run: (pool) => runEtl(pool, readDwhConfig()).then((result) => console.log(`Load ${result.status}: ${result.mode}, ${result.rows} rows`)),
  reset: (pool) => dropDwh(pool).then(() => console.log('Schema dwh dropped')),
};

const main = async () => {
  const command = commands[process.argv[2]];
  if (!command) throw new Error(`Usage: node dwh-cli.js <${Object.keys(commands).join('|')}>`);
  const pool = new Pool(poolOptions(allConfigs[process.env.NODE_ENV || 'development'], process.env));
  try {
    await command(pool);
  } finally {
    await pool.end();
  }
};

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
