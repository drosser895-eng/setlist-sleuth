import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers.js';
import { liveVideo } from './fixtures.js';

let now = Date.parse('2026-03-01T12:00:00Z');
const s = await startTestServer({ clock: { now: () => now } });
test.after(() => s.stop());
const names = (r) => r.body.videos.map((v) => v.title);

test('search ranks title over artist over description, forgives typos and accents, and follows a rename', async () => {
  const mia = await s.user('mia_waves'), dj = await s.user('dj_blaze');
  await liveVideo(s, mia, { title: 'Harbour Lights', description: 'A song about midnight on the water', genre: 'pop' });
  await liveVideo(s, mia, { title: 'Midnight Cruise', genre: 'hip-hop' });
  await liveVideo(s, dj, { title: 'Corazón', genre: 'latin' });
  await liveVideo(s, dj, { title: 'Hidden Midnight', status: 'review' });
  const c = s.client(), find = async (q, more = '') => names(await c.get(`/api/videos?q=${encodeURIComponent(q)}${more}`));
  assert.deepEqual(await find('midnight'), ['Midnight Cruise', 'Harbour Lights']);
  assert.deepEqual(await find('midnigt'), ['Midnight Cruise']);
  assert.deepEqual(await find('Midnihgt Criuse'), ['Midnight Cruise']);
  assert.deepEqual(await find('harbuor'), ['Harbour Lights']);
  assert.deepEqual(await find('corazon'), ['Corazón']);
  assert.deepEqual(await find('hip hop'), ['Midnight Cruise']);
  assert.deepEqual(await find('cruise mia'), ['Midnight Cruise'], 'title and artist together');
  assert.deepEqual(await find('@dj_blaze'), ['Corazón']);
  assert.deepEqual(await find('midn'), ['Midnight Cruise', 'Harbour Lights'], 'while still typing');
  assert.deepEqual(await find('zzzzqqq'), []);
  assert.deepEqual(await find('!!!'), []);
  assert.deepEqual(await find(`'); drop table videos; -- & | ! :* <->`), []);
  assert.deepEqual(await find('mia', '&genre=pop'), ['Harbour Lights']);
  await s.db.query(`update users set display_name = 'Nova Skye' where handle = 'mia_waves'`);
  assert.equal((await find('nova')).length, 2);
  assert.equal((await c.get('/api/videos?q=nova&limit=1')).body.total, 2);
  await s.db.query(`update videos set title = 'Sunrise Cruise' where title = 'Midnight Cruise'`);
  assert.deepEqual(await find('sunrise'), ['Sunrise Cruise']);
});

test('lists show only live videos, newest or most watched first', async () => {
  const c = await s.user(), viewer = s.client();
  const genre = 'jazz';
  const a = await liveVideo(s, c, { title: 'Old', genre, publishedAt: '2026-01-01' });
  await liveVideo(s, c, { title: 'New', genre, publishedAt: '2026-02-01' });
  for (const status of ['processing', 'review', 'failed', 'rejected', 'removed']) await liveVideo(s, c, { title: status, genre, status });
  assert.deepEqual(names(await viewer.get('/api/videos?genre=jazz')), ['New', 'Old']);
  const { viewToken } = (await viewer.get(`/api/videos/${a}`)).body; now += 9000;
  await viewer.post(`/api/videos/${a}/view`, { viewToken });
  assert.deepEqual(names(await viewer.get('/api/videos?genre=jazz&sort=top')), ['Old', 'New']);
  assert.deepEqual(names(await viewer.get('/api/videos?genre=jazz&limit=1&offset=1')), ['Old']);
  assert.equal((await viewer.get('/api/videos?genre=polka')).status, 400);
  const detail = (await viewer.get(`/api/videos/${a}`)).body;
  assert.equal(detail.artist.handle, c.user.handle);
  assert.equal(detail.more[0].title, 'New');
  assert.equal(detail.video.status, undefined, 'no private fields for strangers');
  await s.db.query('update users set banned_at = now() where id = $1', [c.user.id]);
  assert.equal((await viewer.get(`/api/videos/${a}`)).status, 404);
  assert.deepEqual(names(await viewer.get('/api/videos?genre=jazz')), []);
});

test('a video that is not public is visible only to its owner and admins', async () => {
  const owner = await s.user(), admin = await s.admin(), other = await s.user();
  for (const status of ['processing', 'review', 'rejected', 'removed']) {
    const id = await liveVideo(s, owner, { status });
    const seen = (await owner.get(`/api/videos/${id}`)).body;
    assert.equal(seen.video.status, status); assert.equal(seen.viewToken, null);
    assert.equal((await admin.get(`/api/videos/${id}`)).status, 200);
    for (const c of [other, s.client()]) assert.equal((await c.get(`/api/videos/${id}`)).status, 404);
  }
});

test('a view needs 8 real seconds and counts once per visitor, video and day', async () => {
  const owner = await s.user(), id = await liveVideo(s, owner), second = await liveVideo(s, owner);
  const views = async () => (await s.db.one('select count(*) as n from views where video_id = $1', [id])).n;
  const a = s.client(), b = s.client();
  const token = async (c, v = id) => (await c.get(`/api/videos/${v}`)).body.viewToken;
  const send = (c, viewToken, v = id) => c.post(`/api/videos/${v}/view`, { viewToken });
  const t1 = await token(a); now += 7999;
  assert.equal((await send(a, t1)).status, 204); assert.equal(await views(), 0, 'too soon');
  now += 1;
  await Promise.all([send(a, t1), send(a, t1), send(a, t1)]); assert.equal(await views(), 1);
  await send(a, await token(a)); now += 9000; await send(a, await token(a)); assert.equal(await views(), 1);
  assert.equal((await send(b, t1)).status, 400, "someone else's token");
  assert.equal((await send(a, t1, second)).status, 400, "another video's token");
  const [at, sig] = t1.split('.');
  assert.equal((await send(a, `${at - 60_000}.${sig}`)).status, 400, 'an older time');
  for (const junk of [undefined, '', '.', 'x.y', {}, '9'.repeat(500)]) assert.equal((await send(a, junk)).status, 400);
  const t2 = await token(b); now += 8000; await send(b, t2); assert.equal(await views(), 2);
  now += 86400_000; const t3 = await token(a); now += 8000; await send(a, t3); assert.equal(await views(), 3, 'a new day');
  assert.equal((await a.get(`/api/videos/${id}`)).body.video.views, 3);
});

test('the owner can edit, with the same checks as a new upload', async () => {
  const c = await s.user(), id = await liveVideo(s, c);
  const r = await c.patch(`/api/videos/${id}`, { title: ' New name ', genre: 'rock', allowArena: false });
  assert.equal(r.body.video.title, 'New name'); assert.equal(r.body.video.allowArena, false);
  for (const bad of [{ title: '' }, { genre: 'x' }, { allowArena: 1 }, {}]) assert.equal((await c.patch(`/api/videos/${id}`, bad)).status, 400);
  await c.patch(`/api/videos/${id}`, { description: 'hi', status: 'live', user_id: 'x' });
  assert.equal((await c.get('/api/me/videos')).body.videos[0].description, 'hi');
});
