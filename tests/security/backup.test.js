// Backs up a site with a real account and a real uploaded file, and puts it back somewhere else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from '../../server/db.js';
import { dropDb, startTestServer } from '../helpers.js';

const script = (name, args, env) => new Promise((ok) => {
  const file = fileURLToPath(new URL(`../../scripts/${name}`, import.meta.url));
  execFile('bash', [file, ...args], { env: { ...process.env, ...env } }, (err, stdout, stderr) => ok({ code: err ? err.code : 0, output: stdout + stderr }));
});
const everyRow = async (db) => {
  const tables = await db.many("select tablename from pg_tables where schemaname='public' order by 1");
  const out = {};
  for (const { tablename } of tables) out[tablename] = (await db.many(`select t::text as row from ${tablename} t order by 1`)).map((r) => r.row);
  return out;
};
const everyFile = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => path.join(f.parentPath, f.name)).map((f) => [path.relative(dir, f), crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')]).sort();

test('a backup put back on an empty site gives the same accounts, videos and files', async (t) => {
  const s = await startTestServer();
  const otherName = `${new URL(s.config.databaseUrl).pathname.slice(1)}_copy`;
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'blaze-backup-'));
  t.after(async () => {
    fs.rmSync(work, { recursive: true, force: true });
    try { await dropDb(s.db, otherName); } finally { await s.stop(); }
  });
  const artist = await s.user('backedup');
  const file = crypto.randomBytes(300_000);
  const made = await artist.post('/api/videos', { title: 'Señal "uno"', description: 'line\nbreak', genre: 'latin', rightsConfirmed: true, allowArena: true, sizeBytes: file.length, filename: 'a.mp4' });
  assert.equal(made.status, 201);
  assert.equal((await artist.put(`/api/videos/${made.body.video.id}/file?offset=0`, file)).status, 200);

  const from = { DATABASE_URL: s.config.databaseUrl, MEDIA_DIR: s.mediaDir };
  const saved = await script('backup.sh', [path.join(work, 'backups')], from);
  assert.equal(saved.code, 0, saved.output);
  const [name] = fs.readdirSync(path.join(work, 'backups'));
  const backup = path.join(work, 'backups', name);

  await s.db.query(`create database ${otherName}`);
  const url = new URL(s.config.databaseUrl); url.pathname = `/${otherName}`;
  const to = { DATABASE_URL: url.href, MEDIA_DIR: path.join(work, 'media') };
  const restored = await script('restore.sh', [backup], to);
  assert.equal(restored.code, 0, restored.output);

  const before = { rows: await everyRow(s.db), files: everyFile(s.mediaDir) };
  const look = async () => { const db = createDb(url.href, { max: 1 }); try { return { rows: await everyRow(db), files: everyFile(to.MEDIA_DIR) }; } finally { await db.close(); } };
  assert.equal(before.rows.users.length, 1);
  assert.equal(before.files.length, 1);
  assert.deepEqual(await look(), before);

  const again = await script('restore.sh', [backup], to);
  assert.notEqual(again.code, 0);
  assert.match(again.output, /already has data in it/);

  const db = createDb(url.href, { max: 1 });
  const busy = await db.one('select 1 as open') && await script('restore.sh', [backup, '--replace'], to);
  assert.match(busy.output, /still using the database/);
  await db.query("update users set handle='changed'");
  await db.close();
  fs.writeFileSync(path.join(to.MEDIA_DIR, 'newer-file'), 'x');

  const dump = path.join(backup, 'database.dump'), good = fs.readFileSync(dump);
  fs.writeFileSync(dump, good.subarray(0, good.length - 10));
  const damaged = await script('restore.sh', [backup, '--replace'], to);
  assert.notEqual(damaged.code, 0);
  assert.equal((await look()).files.length, 2, 'a damaged backup must not touch what is there');
  fs.writeFileSync(dump, good);

  const back = await script('restore.sh', [backup, '--replace'], to);
  assert.equal(back.code, 0, back.output);
  assert.deepEqual(await look(), before);
});

test('a backup that cannot finish says so and leaves nothing behind', async (t) => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'blaze-backup-')); t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const r = await script('backup.sh', [path.join(work, 'backups')], { DATABASE_URL: 'postgres://blaze:blaze@localhost:1/none', MEDIA_DIR: work });
  assert.notEqual(r.code, 0);
  assert.match(r.output, /BACKUP FAILED while copying the database/);
  assert.deepEqual(fs.readdirSync(path.join(work, 'backups')), []);
});
