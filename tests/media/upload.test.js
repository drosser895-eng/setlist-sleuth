import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { startTestServer } from '../helpers.js';
import { sweep } from '../../server/media/worker.js';
import { CHUNK, FAST, create, details, liveVideo, randomBytes, upload } from './fixtures.js';

const s = await startTestServer(FAST);
test.after(() => s.stop());
const source = (id) => path.join(s.mediaDir, 'videos', id, 'source');

test('an upload arrives byte for byte in pieces, and a wrong offset says where to carry on', async () => {
  const c = await s.user(), bytes = randomBytes(CHUNK + 1000);
  const id = await create(c, bytes.length);
  assert.equal((await c.post(`/api/videos/${id}/complete`)).status, 409, 'nothing sent yet');
  assert.deepEqual((await c.put(`/api/videos/${id}/file?offset=0`, bytes.subarray(0, CHUNK))).body, { receivedBytes: CHUNK });
  const again = await c.put(`/api/videos/${id}/file?offset=0`, bytes.subarray(0, CHUNK));
  assert.equal(again.status, 409);
  assert.equal(again.body.receivedBytes, CHUNK);
  const early = await c.post(`/api/videos/${id}/complete`);
  assert.equal(early.status, 409);
  assert.equal(early.body.receivedBytes, CHUNK);
  assert.equal((await c.put(`/api/videos/${id}/file?offset=${CHUNK}`, bytes.subarray(CHUNK))).body.receivedBytes, bytes.length);
  assert.ok((await fs.readFile(source(id))).equals(bytes));
  const done = await c.post(`/api/videos/${id}/complete`);
  assert.equal(done.status, 202);
  assert.equal(done.body.video.status, 'processing');
  assert.equal((await c.post(`/api/videos/${id}/complete`)).status, 202, 'asking twice is fine');
  assert.equal((await s.db.one(`select count(*) as n from jobs where payload->>'videoId' = $1`, [id])).n, 1, 'but converts once');
  assert.equal((await c.put(`/api/videos/${id}/file?offset=${bytes.length}`, Buffer.from('x'))).status, 409, 'no more bytes after that');
  assert.deepEqual((await fs.readdir(path.dirname(source(id)))), ['source'], 'no leftovers');
});

test('two tabs sending the same pieces at once can never mix their bytes', async () => {
  const c = await s.user(), a = randomBytes(3_000_000), b = randomBytes(3_000_000);
  const id = await create(c, 6_000_000);
  for (const offset of [0, 3_000_000]) {
    const answers = await Promise.all([a, b, a, b].map((x) => c.put(`/api/videos/${id}/file?offset=${offset}`, x)));
    const statuses = answers.map((r) => r.status).sort();
    assert.equal(statuses[0], 200); assert.ok(statuses.slice(1).every((x) => x === 409 || x === 429), String(statuses));
  }
  const got = await fs.readFile(source(id));
  assert.equal(got.length, 6_000_000);
  for (const half of [got.subarray(0, 3_000_000), got.subarray(3_000_000)]) assert.ok(half.equals(a) || half.equals(b));
});

test('pieces that are too big, too long for the file, empty or badly placed are refused', async () => {
  const c = await s.user(), id = await create(c, 1000);
  const put = (offset, bytes) => c.put(`/api/videos/${id}/file?offset=${offset}`, bytes);
  assert.equal((await put(0, randomBytes(1001))).status, 400);
  assert.equal((await put(0, Buffer.alloc(0))).status, 400);
  for (const offset of ['-1', '1.5', 'abc', '', '1e30']) assert.equal((await put(offset, randomBytes(5))).status, 400, offset);
  const big = await create(c, 3 * CHUNK);
  const res = await c.put(`/api/videos/${big}/file?offset=0`, randomBytes(CHUNK + 1)).catch((e) => ({ status: 413, e }));
  assert.equal(res.status, 413);
  // no Content-Length at all, and far more bytes than allowed
  const status = await new Promise((ok) => {
    const req = http.request(`${s.base}/api/videos/${big}/file?offset=0`, { method: 'PUT', headers: { cookie: [...c.cookies].map((x) => x.join('=')).join(';'), 'content-type': 'application/octet-stream' } }, (r) => { ok(r.statusCode); r.resume(); });
    req.on('error', () => ok(413));
    for (let i = 0; i < 20; i++) req.write(randomBytes(1024 * 1024));
    req.end();
  });
  assert.equal(status, 413);
  assert.equal((await s.db.one('select received_bytes from videos where id = $1', [big])).received_bytes, 0);
});

test('a piece cut off by a lost connection leaves nothing behind and the upload carries on', async () => {
  const c = await s.user(), bytes = randomBytes(500_000), id = await create(c, bytes.length);
  await new Promise((ok) => {
    const req = http.request(`${s.base}/api/videos/${id}/file?offset=0`, { method: 'PUT', headers: { cookie: [...c.cookies].map((x) => x.join('=')).join(';'), 'content-type': 'application/octet-stream', 'content-length': bytes.length } });
    req.on('error', ok); req.write(bytes.subarray(0, 200_000)); setTimeout(() => req.destroy(new Error('gone')), 100);
  });
  await new Promise((ok) => setTimeout(ok, 100));
  assert.deepEqual(await fs.readdir(path.dirname(source(id))), []);
  assert.equal((await c.put(`/api/videos/${id}/file?offset=0`, bytes)).body.receivedBytes, bytes.length);
});

test("nobody can touch someone else's upload, and signed-out people can't upload", async () => {
  const owner = await s.user(), other = await s.user(), id = await create(owner, 10);
  assert.equal((await other.put(`/api/videos/${id}/file?offset=0`, randomBytes(10))).status, 404);
  assert.equal((await other.post(`/api/videos/${id}/complete`)).status, 404);
  assert.equal((await other.patch(`/api/videos/${id}`, { title: 'Mine now' })).status, 404);
  assert.equal((await other.delete(`/api/videos/${id}`)).status, 404);
  assert.equal((await other.get(`/api/videos/${id}`)).status, 404);
  assert.equal((await s.client().post('/api/videos', details(10))).status, 401);
  assert.equal((await owner.put('/api/videos/not-an-id/file?offset=0', randomBytes(10))).status, 404);
});

test('the form says what is wrong with each field', async () => {
  const c = await s.user();
  const bad = async (more, field) => {
    const r = await c.post('/api/videos', details(10, more));
    assert.equal(r.status, 400, field); assert.equal(r.body.error.field, field); assert.ok(r.body.error.message.length > 10);
  };
  await bad({ title: '  ' }, 'title'); await bad({ title: 'x'.repeat(121) }, 'title');
  await bad({ genre: 'polka' }, 'genre'); await bad({ rightsConfirmed: false }, 'rightsConfirmed'); await bad({ rightsConfirmed: 'true' }, 'rightsConfirmed');
  await bad({ sizeBytes: 0 }, 'sizeBytes'); await bad({ sizeBytes: '10' }, 'sizeBytes'); await bad({ sizeBytes: 501 * 1024 * 1024 }, 'sizeBytes');
  await bad({ filename: 'song.mp3' }, 'filename'); await bad({ allowArena: 'yes' }, 'allowArena');
});

test('unfinished uploads and disk space per person are capped, even when asked all at once', async () => {
  const c = await s.user();
  const many = await Promise.all(Array.from({ length: 8 }, () => c.post('/api/videos', details(1000))));
  assert.equal(many.filter((r) => r.status === 201).length, 3);
  assert.match(many.find((r) => r.status === 409).body.error.message, /unfinished/);
  const full = await s.user(), id = await liveVideo(s, full);
  await s.db.query('update videos set stored_bytes = $2 where id = $1', [id, 10 * s.config.maxUploadBytes - 500]);
  const r = await full.post('/api/videos', details(1000));
  assert.equal(r.status, 409); assert.match(r.body.error.message, /5 GB/);
  assert.equal((await full.post('/api/videos', details(400))).status, 201);
});

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Starts sending a piece and stops one byte short, like a line that went dead. */
function hold(c, id, bytes = 1_000_000) {
  const cookie = [...c.cookies].map((x) => x.join('=')).join('; ');
  const req = http.request(`${s.base}/api/videos/${id}/file?offset=0`, { method: 'PUT', headers: { cookie, 'content-type': 'application/octet-stream', 'content-length': bytes } });
  req.status = null;
  req.on('response', (r) => { r.resume(); req.status = r.statusCode; }); req.on('error', () => { req.status ??= 'cut off'; });
  req.write(randomBytes(bytes - 1));
  return req;
}
const parts = async (id) => (await fs.readdir(path.dirname(source(id))).catch(() => [])).filter((f) => f.startsWith('part-')).length;

test('one piece at a time per video and three per person, but a dead line never blocks the next try', async (t) => {
  const c = await s.user(), id = await create(c, 20_000_000), held = Array.from({ length: 12 }, () => hold(c, id));
  t.after(() => held.forEach((h) => h.destroy()));
  await wait(500);
  assert.equal(await parts(id), 1, 'twelve at once keep one piece on disk, not twelve');
  assert.deepEqual(held.map((h) => h.status).sort(), [...Array(11).fill(429), null]);
  const busy = await c.put(`/api/videos/${id}/file?offset=0`, randomBytes(1000));
  assert.equal(busy.status, 429); assert.match(busy.body.error.message, /wait/i);
  await wait(5200);
  const bytes = randomBytes(1000);
  assert.equal((await c.put(`/api/videos/${id}/file?offset=0`, bytes)).body.receivedBytes, 1000, 'the silent one gives way');
  await wait(100);
  assert.ok((await fs.readFile(source(id))).equals(bytes)); assert.equal(await parts(id), 0);

  const [two, three] = [await create(c, 5_000_000), await create(c, 5_000_000)];
  await s.db.query('update videos set received_bytes = 0 where id = $1', [id]);
  held.push(hold(c, id), hold(c, two), hold(c, three)); await wait(300);
  assert.equal((await c.delete(`/api/videos/${three}`)).status, 204);
  const four = await create(c, 1000);
  assert.equal((await c.put(`/api/videos/${four}/file?offset=0`, randomBytes(1000))).status, 429, 'deleting and starting again does not get round it');
  held.at(-1).destroy(); await wait(200);
  assert.equal((await c.put(`/api/videos/${four}/file?offset=0`, randomBytes(1000))).status, 200);
});

test('room promised to uploads on their way counts as taken, and a filling disk stops pieces too', async (t) => {
  const GB = 1024 ** 3; let free = 5 * GB;
  mock.method(fs, 'statfs', async () => ({ bavail: free, bsize: 1 })); t.after(() => mock.restoreAll());
  await s.db.query('delete from videos');
  const people = [await s.user(), await s.user()];
  const tries = await Promise.all(people.flatMap((c) => [1, 2, 3].map(() => c.post('/api/videos', details(500 * 1024 * 1024)))));
  assert.equal(tries.filter((r) => r.status === 201).length, 4, 'with 4 GB to use, each needs room for itself and its converted copy');
  const no = tries.filter((r) => r.status === 507);
  assert.equal(no.length, 2); assert.match(no[0].body.error.message, /out of room.*Try again/);
  const { id } = tries.find((r) => r.status === 201).body.video, { user_id: owner } = await s.db.one('select user_id from videos where id = $1', [id]);
  const c = people.find((p) => p.user.id === owner);
  free = GB;
  const r = await c.put(`/api/videos/${id}/file?offset=0`, randomBytes(1000));
  assert.equal(r.status, 507); assert.match(r.body.error.message, /carry on/); assert.equal(await parts(id), 0);
  free = 5 * GB; assert.equal((await c.put(`/api/videos/${id}/file?offset=0`, randomBytes(1000))).status, 200);
});

test('uploads nobody came back to are cleaned up, and folders without a video too', async () => {
  const c = await s.user(), old = await create(c, 10), fresh = await create(c, 10);
  for (const id of [old, fresh]) await c.put(`/api/videos/${id}/file?offset=0`, randomBytes(5));
  await s.db.query(`update videos set touched_at = now() - interval '3 days' where id = $1`, [old]);
  const orphan = path.join(s.mediaDir, 'videos', '11111111-1111-4111-8111-111111111111');
  await fs.mkdir(orphan); await fs.utimes(orphan, new Date(0), new Date(0));
  await sweep(s);
  assert.equal((await c.get(`/api/videos/${old}`)).status, 404);
  await assert.rejects(fs.stat(path.dirname(source(old)))); await assert.rejects(fs.stat(orphan));
  assert.equal((await fs.stat(source(fresh))).size, 5);
  await s.db.query('delete from videos'); await fs.utimes(path.dirname(source(fresh)), new Date(0), new Date(0));
  await sweep(s);
  assert.equal((await fs.stat(source(fresh))).size, 5, 'an empty database never empties the media folder');
});

test('delete removes the files; a video in an open contest has to wait', async () => {
  const c = await s.user(), id = await upload(c, randomBytes(100));
  assert.equal((await c.delete(`/api/videos/${id}`)).status, 204);
  await assert.rejects(fs.stat(path.dirname(source(id))));
  assert.deepEqual((await c.get('/api/me/videos')).body.videos, []);
  const played = await liveVideo(s, c);
  const contest = await s.db.one(`insert into contests (title, video_id, rules, starts_at, ends_at) values ('Cup', $1, 'r', now(), now() + interval '1 day') returning id`, [played]);
  assert.equal((await c.delete(`/api/videos/${played}`)).status, 409);
  await s.db.query(`update contests set starts_at = now() - interval '2 days', ends_at = now() - interval '1 hour' where id = $1`, [contest.id]);
  assert.equal((await c.delete(`/api/videos/${played}`)).status, 204, 'over, even if nobody has closed it yet');
  assert.equal(await s.db.one('select 1 from videos where id = $1', [played]), null, 'really gone');
  assert.equal((await s.db.one('select title from contests where id = $1', [contest.id])).title, 'Cup', 'but the contest and its results stay');
  assert.equal((await c.get(`/api/videos/${played}`)).status, 404);
  assert.deepEqual((await c.get('/api/me/videos')).body.videos, []);
});
