import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../../server/db.js';
import { startTestServer } from '../helpers.js';

test('a database connection that drops during a transaction fails that request and nothing else', async (t) => {
  const s = await startTestServer(); t.after(() => s.stop());
  const other = createDb(s.config.databaseUrl, { max: 1 }), c = await s.user('mia');
  const kill = () => other.query('select pg_terminate_backend(pid) from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid()');
  await assert.rejects(s.db.tx(async (tx) => { await tx.query('select 1'); await kill(); await new Promise((ok) => setTimeout(ok, 100)); await tx.query('select 1'); }));

  let release; const held = other.tx(async (tx) => { await tx.query('select 1 from users where id=$1 for update', [c.user.id]); await new Promise((ok) => { release = ok; }); });
  const waiting = c.put('/api/me/tip-links', { links: [] });
  await new Promise((ok) => setTimeout(ok, 200));
  const third = createDb(s.config.databaseUrl, { max: 1 });
  await third.query(`select pg_terminate_backend(pid) from pg_stat_activity where datname=current_database() and wait_event_type='Lock'`);
  assert.equal((await waiting).status, 500);
  release(); await held;
  assert.equal((await c.put('/api/me/tip-links', { links: [] })).status, 200);
  assert.deepEqual((await s.client().get('/healthz')).body, { ok: true });
  await other.close(); await third.close();
});
