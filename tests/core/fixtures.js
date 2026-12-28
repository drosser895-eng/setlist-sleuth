import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/** Puts a finished video straight into the database: these tests are about what happens after the upload. */
export async function addVideo(db, client, fields = {}) {
  const row = { user_id: client.user.id, title: 'Night Drive', status: 'live', rights_confirmed_at: new Date(), size_bytes: 10, received_bytes: 10,
    duration_ms: 60_000, width: 1280, height: 720, qualities: [360, 720], arena_ready: true, playable_at: new Date(), published_at: new Date(), ...fields };
  const keys = Object.keys(row);
  await db.query('update users set is_artist=true where id=$1', [client.user.id]);
  return (await db.one(`insert into videos(${keys.join(',')}) values (${keys.map((_, i) => `$${i + 1}`).join(',')}) returning id`, Object.values(row))).id;
}
export async function addRound(db, { user, visitor, video, at, ...fields }) {
  const row = { user_id: user?.user.id ?? null, visitor_id: visitor ?? null, video_id: video, seed: 'x', chart_version: 1, status: 'finished', finished_at: at, created_at: at, score: 1000, accuracy: 9000, max_combo: 10, ...fields };
  const keys = Object.keys(row);
  return (await db.one(`insert into rounds(${keys.join(',')}) values (${keys.map((_, i) => `$${i + 1}`).join(',')}) returning id`, Object.values(row))).id;
}
export async function addVisitor(db, client = null, isTest = false) {
  const id = crypto.randomUUID();
  await db.query('insert into visitors(id,user_id,is_test) values ($1,$2,$3)', [id, client?.user.id ?? null, isTest]);
  return id;
}
/** A stand-in for build/, with the same head as our index.html. */
export async function fakeBuild(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'blaze-build-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.mkdir(path.join(dir, 'assets'));
  await fs.copyFile(new URL('../../index.html', import.meta.url), path.join(dir, 'index.html'));
  await fs.writeFile(path.join(dir, 'assets/app-abc123.js'), 'console.log(1)');
  await fs.writeFile(path.join(dir, '.secret'), 'nope');
  await fs.writeFile(path.join(dir, 'share.png'), 'png');
  return dir;
}
export function movableClock(start = Date.now()) {
  let now = start;
  return { now: () => now, forward: (ms) => { now += ms; }, set: (ms) => { now = ms; } };
}
export const errorOf = (r) => r.body?.error ?? {};
