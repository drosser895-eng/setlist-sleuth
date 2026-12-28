import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from './db.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../db/migrations');

/** Applies every file in db/migrations that hasn't run yet, each in its own transaction. */
export async function migrate(db) {
  await db.query('create table if not exists schema_migrations (name text primary key, at timestamptz not null default now())');
  const done = new Set((await db.many('select name from schema_migrations')).map((r) => r.name));
  const applied = [];
  for (const name of (await fs.readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(name)) continue;
    const sql = await fs.readFile(path.join(dir, name), 'utf8');
    await db.tx(async (t) => {
      await t.query("select pg_advisory_xact_lock(727274)");
      if (await t.one('select 1 from schema_migrations where name=$1', [name])) return;
      await t.query(sql);
      await t.query('insert into schema_migrations(name) values ($1)', [name]);
      applied.push(name);
    });
  }
  return applied;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.env.DATABASE_URL) { console.error('DATABASE_URL is not set'); process.exit(1); }
  const db = createDb(process.env.DATABASE_URL);
  try {
    const applied = await migrate(db);
    console.log(applied.length ? `applied: ${applied.join(', ')}` : 'database is up to date');
  } catch (err) {
    console.error('migration failed:', err.message);
    process.exitCode = 1;
  } finally { await db.close(); }
}
