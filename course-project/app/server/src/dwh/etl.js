const { NOTATIONS } = require('../models/diagram.constants');

const LOCK_KEY = 726002;

const FACTS = [
  {
    table: 'fact_diagrams_daily',
    safeWindow: false,
    sql: `INSERT INTO dwh.fact_diagrams_daily (date_key, notation_key, owner_bucket_key, diagrams_created)
      SELECT to_char(d."createdAt" AT TIME ZONE 'UTC', 'YYYYMMDD')::int, n.notation_key, b.bucket_key, count(*)
      FROM public."Diagrams" d
      JOIN dwh.dim_notation n ON n.notation = d.notation
      JOIN (SELECT "ownerId", count(*) AS total FROM public."Diagrams" GROUP BY "ownerId") o ON o."ownerId" = d."ownerId"
      JOIN dwh.dim_user_bucket b ON o.total BETWEEN b.min_diagrams AND COALESCE(b.max_diagrams, 2147483647)
      WHERE (d."createdAt" AT TIME ZONE 'UTC')::date >= $1::date
      GROUP BY 1, 2, 3
      ON CONFLICT (date_key, notation_key, owner_bucket_key)
      DO UPDATE SET diagrams_created = EXCLUDED.diagrams_created, loaded_at = now()`,
  },
  {
    table: 'fact_comments_daily',
    safeWindow: false,
    sql: `INSERT INTO dwh.fact_comments_daily (date_key, notation_key, comments_created)
      SELECT to_char(c."createdAt" AT TIME ZONE 'UTC', 'YYYYMMDD')::int, n.notation_key, count(*)
      FROM public."Comments" c
      JOIN public."Diagrams" d ON d.id = c."diagramId"
      JOIN dwh.dim_notation n ON n.notation = d.notation
      WHERE (c."createdAt" AT TIME ZONE 'UTC')::date >= $1::date
      GROUP BY 1, 2
      ON CONFLICT (date_key, notation_key)
      DO UPDATE SET comments_created = EXCLUDED.comments_created, loaded_at = now()`,
  },
  {
    table: 'fact_registrations_daily',
    safeWindow: false,
    sql: `INSERT INTO dwh.fact_registrations_daily (date_key, user_bucket_key, users_registered)
      SELECT to_char(u."createdAt" AT TIME ZONE 'UTC', 'YYYYMMDD')::int, b.bucket_key, count(*)
      FROM public."Users" u
      LEFT JOIN (SELECT "ownerId", count(*) AS total FROM public."Diagrams" GROUP BY "ownerId") o ON o."ownerId" = u.id
      JOIN dwh.dim_user_bucket b ON COALESCE(o.total, 0) BETWEEN b.min_diagrams AND COALESCE(b.max_diagrams, 2147483647)
      WHERE (u."createdAt" AT TIME ZONE 'UTC')::date >= $1::date
      GROUP BY 1, 2
      ON CONFLICT (date_key, user_bucket_key)
      DO UPDATE SET users_registered = EXCLUDED.users_registered, loaded_at = now()`,
  },
  {
    table: 'fact_requests_daily',
    safeWindow: true,
    sql: `INSERT INTO dwh.fact_requests_daily (date_key, status_class, requests)
      SELECT to_char(r."createdAt" AT TIME ZONE 'UTC', 'YYYYMMDD')::int,
        CASE WHEN r.status IS NULL THEN 'unknown' WHEN r.status < 300 THEN '2xx' WHEN r.status < 400 THEN '3xx' WHEN r.status < 500 THEN '4xx' ELSE '5xx' END,
        count(*)
      FROM public."RequestLogs" r
      WHERE (r."createdAt" AT TIME ZONE 'UTC')::date >= $1::date
      GROUP BY 1, 2
      ON CONFLICT (date_key, status_class)
      DO UPDATE SET requests = EXCLUDED.requests, loaded_at = now()`,
  },
];

const EARLIEST_SQL = `SELECT to_char(
    (COALESCE(LEAST(
      (SELECT min("createdAt") FROM public."Diagrams"),
      (SELECT min("createdAt") FROM public."Comments"),
      (SELECT min("createdAt") FROM public."Users"),
      (SELECT min("createdAt") FROM public."RequestLogs")
    ), now()) AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS day`;

const DATES_SQL = `INSERT INTO dwh.dim_date
  SELECT to_char(g, 'YYYYMMDD')::int, g::date, extract(year FROM g), extract(quarter FROM g), extract(month FROM g), extract(day FROM g),
    extract(week FROM g), extract(isodow FROM g), extract(isodow FROM g) >= 6
  FROM generate_series($1::date, (now() AT TIME ZONE 'UTC')::date + 1, interval '1 day') AS g
  ON CONFLICT (date_key) DO NOTHING`;

const toKey = (day) => Number(day.replaceAll('-', ''));

const loadFacts = async (client, state, { windowDays, retentionDays }) => {
  const hasHistory = (await client.query("SELECT 1 FROM dwh.etl_runs WHERE status = 'success' LIMIT 1")).rowCount > 0;
  state.mode = windowDays === 0 || !hasHistory ? 'full' : 'window';
  const since =
    state.mode === 'full'
      ? (await client.query(EARLIEST_SQL)).rows[0].day
      : (await client.query("SELECT to_char((now() AT TIME ZONE 'UTC')::date - $1::int, 'YYYY-MM-DD') AS day", [windowDays])).rows[0].day;
  const safeSince = (
    await client.query("SELECT to_char(GREATEST($1::date, (now() AT TIME ZONE 'UTC')::date - $2::int), 'YYYY-MM-DD') AS day", [since, retentionDays - 1])
  ).rows[0].day;
  await client.query(DATES_SQL, [since]);
  await client.query('INSERT INTO dwh.dim_notation (notation) SELECT unnest($1::text[]) ON CONFLICT (notation) DO NOTHING', [NOTATIONS]);
  let rows = 0;
  for (const fact of FACTS) {
    const from = fact.safeWindow ? safeSince : since;
    await client.query(`DELETE FROM dwh.${fact.table} WHERE date_key >= $1`, [toKey(from)]);
    rows += (await client.query(fact.sql, [from])).rowCount;
  }
  await client.query("INSERT INTO dwh.etl_runs (started_at, status, mode, rows_loaded) VALUES ($1, 'success', $2, $3)", [state.startedAt, state.mode, rows]);
  await client.query('COMMIT');
  return rows;
};

const runEtl = async (pool, settings) => {
  const client = await pool.connect();
  const state = { startedAt: new Date(), mode: 'window' };
  let result;
  try {
    await client.query('BEGIN');
    const locked = (await client.query('SELECT pg_try_advisory_xact_lock($1) AS locked', [LOCK_KEY])).rows[0].locked;
    if (locked) {
      const rows = await loadFacts(client, state, settings);
      result = { status: 'success', mode: state.mode, rows };
    } else {
      await client.query('ROLLBACK');
      result = { status: 'skipped', mode: state.mode, rows: 0 };
    }
  } catch (error) {
    await client.query('ROLLBACK');
    const code = String(error.code ?? error.name).slice(0, 40);
    await client.query("INSERT INTO dwh.etl_runs (started_at, status, mode, error_code) VALUES ($1, 'failed', $2, $3)", [state.startedAt, state.mode, code]);
    throw error;
  } finally {
    client.release();
  }
  return result;
};

module.exports = { runEtl, FACTS, LOCK_KEY };
