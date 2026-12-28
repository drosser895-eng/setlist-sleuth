import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startTestServer } from '../helpers.js';
import { startWorker } from '../../server/media/worker.js';

const seed = (env, ...args) => new Promise((ok) => execFile(process.execPath, ['scripts/seed.js', ...args], { env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env } },
  (err, stdout, stderr) => ok({ code: err ? err.code : 0, out: stdout + stderr })));

const s = await startTestServer();
const env = { DATABASE_URL: s.config.databaseUrl, BASE_URL: s.base };
const clips = await fs.mkdtemp(path.join(os.tmpdir(), 'demo-clips-'));
test.after(async () => { await s.stop(); await fs.rm(clips, { recursive: true, force: true }); });

test('it says what to do when something is wrong, and changes nothing', async () => {
  for (const [more, args, says] of [
    [{ NODE_ENV: 'production' }, [], /live site.*--yes-demo/],
    [{ DATABASE_URL: '' }, [], /DATABASE_URL is not set/],
    [{ BASE_URL: 'http://127.0.0.1:9' }, [], /Nothing answers at/],
    [{}, ['--only', 'nope'], /no demo song called "nope"/],
    [{}, ['--tip-link', 'https://example.com/me'], /tip link isn't one/],
  ]) { const r = await seed({ ...env, ...more }, ...args); assert.equal(r.code, 1); assert.match(r.out, says); }
  assert.equal((await s.db.one('select count(*) as n from users')).n, 0);
});

test('it puts demo songs and a free contest on the site, once, and leaves no admin behind', async () => {
  // Short stand-ins for the finished videos: the seed uses files that are already made.
  for (const [slug, bpm] of [['doorbell-disco', 124], ['mango-tax', 108]]) {
    const beat = 60 / bpm;
    await new Promise((ok, no) => execFile('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x180:r=15:d=20', '-f', 'lavfi',
      '-i', `aevalsrc='0.8*sin(2*PI*60*mod(t,${beat}))*exp(-mod(t,${beat})*18)+0.4*(random(0)-0.5)*exp(-mod(t+${beat / 2},${beat})*50)':d=20`, '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', '-threads', '2', path.join(clips, `${slug}.mp4`)], (e) => (e ? no(e) : ok())));
  }
  const worker = startWorker({ db: s.db, config: { ...s.config, transcodeThreads: 2 } });
  try {
    const run = () => seed({ ...env, DEMO_CONTENT_DIR: clips, DEMO_TIP_LINK: 'https://ko-fi.com/site_owner' }, '--only', 'doorbell-disco,mango-tax');
    const first = await run();
    assert.equal(first.code, 0, first.out);
    const guest = s.client(), { videos } = (await guest.get('/api/videos')).body;
    assert.deepEqual(videos.map((v) => v.title).sort(), ['Doorbell Disco', 'Mango Tax']);
    const { artist } = (await guest.get('/api/artists/demo_voltage')).body;
    assert.match(artist.displayName, /\(demo\)$/); assert.match(artist.bio, /made by code/); assert.deepEqual(artist.tipProviders, ['kofi']);
    const contests = async () => (await guest.get('/api/arena')).body.contests;
    assert.deepEqual((await contests()).map((c) => [c.title, c.state, c.prize]), [['Demo contest: Doorbell Disco', 'open', null]]);
    assert.equal((await s.db.one(`select count(*) as n from users where role = 'admin' or not is_test`)).n, 0);
    assert.equal((await guest.get('/api/numbers')).body.total.artists, 0, 'demo artists are not counted');

    const again = await run();
    assert.equal(again.code, 0, again.out);
    assert.match(again.out, /already on the site/); assert.match(again.out, /already open/);
    assert.equal((await guest.get('/api/videos')).body.total, 2);
    assert.equal((await contests()).length, 1);
    assert.equal((await s.db.one('select count(*) as n from users')).n, 2);
  } finally { await worker.stop(); }
});
