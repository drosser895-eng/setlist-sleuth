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

test('no title or search words can break search for everyone', async () => {
  const c = await s.user(), viewer = s.client();
  for (const title of ['Ⅷ'.repeat(120), '㎉'.repeat(120), 'ŉ'.repeat(120), 'x'.repeat(120)]) await liveVideo(s, c, { title, description: '㋿'.repeat(2000), genre: 'gospel' });
  await liveVideo(s, c, { title: 'Quiet Lanterns', genre: 'gospel' });
  const find = async (q) => { const r = await viewer.get(`/api/videos?genre=gospel&q=${encodeURIComponent(q)}`); assert.equal(r.status, 200, q.slice(0, 20)); return names(r); };
  assert.deepEqual(await find('lantrens'), ['Quiet Lanterns']);
  for (const q of ['ŉ', 'ʼ', 'aʼb', 'Ⅷ'.repeat(200), '㎉'.repeat(200), 'z'.repeat(200), 'ﷺ'.repeat(200), '⑴⒜½', '㋿'.repeat(200)]) await find(q);
  assert.equal((await find('x'.repeat(120))).length, 1, 'a very long word is still found');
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

test('opening a video page leaves no record of the visitor; only a counted view does', async () => {
  const owner = await s.user(), id = await liveVideo(s, owner), rows = async () => (await s.db.one('select count(*) as n from visitors')).n;
  const before = await rows(), c = s.client();
  for (let i = 0; i < 5; i++) assert.equal((await s.client().get(`/api/videos/${id}`)).status, 200);
  const { viewToken } = (await c.get(`/api/videos/${id}`)).body;
  assert.equal((await c.post(`/api/videos/${id}/view`, { viewToken })).status, 204, 'too soon to count');
  assert.equal((await s.client().post(`/api/videos/${id}/view`, { viewToken: '1.made-up' })).status, 400);
  assert.equal(await rows(), before);
  now += 9000; assert.equal((await c.post(`/api/videos/${id}/view`, { viewToken })).status, 204);
  assert.equal(await rows(), before + 1);
  assert.equal((await c.get(`/api/videos/${id}`)).body.video.views, 1);
});

test('the stored number of views always matches the views themselves', async () => {
  const owner = await s.user(), [a, b] = [await liveVideo(s, owner), await liveVideo(s, owner)], people = [s.client(), s.client(), await s.user()];
  const same = async (want, why) => {
    const rows = await s.db.many(`select v.view_count, (select count(*) from views w join visitors p on p.id = w.visitor_id where w.video_id = v.id and not p.is_test) as real
      from videos v where v.id = any($1) order by v.id = $2 desc`, [[a, b], a]);
    assert.deepEqual(rows.map((r) => r.view_count), want, why); assert.deepEqual(rows.map((r) => r.real), want, why);
    assert.equal((await people[1].get(`/api/videos/${a}`)).body.video.views, want[0], why);
  };
  for (const c of people) for (const id of [a, b, a]) { const { viewToken } = (await c.get(`/api/videos/${id}`)).body; now += 9000; await c.post(`/api/videos/${id}/view`, { viewToken }); }
  await same([3, 3], 'a second view the same day adds nothing');
  const mark = (on) => s.db.query('update visitors set is_test = $2 where user_id = $1', [people[2].user.id, on]);
  await mark(true); await same([2, 2], 'marked as a test account');
  await mark(true); await same([2, 2], 'marked twice');
  await s.db.query('delete from views where video_id = $1 and visitor_id in (select id from visitors where is_test)', [b]); await same([2, 2], 'a test view removed');
  await mark(false); await same([3, 2], 'and back');
  await s.db.query('delete from visitors where id = $1', [people[0].cookies.get('btv_visitor')]); await same([2, 1], 'a visitor removed');
  await s.db.query('delete from views where video_id = $1', [b]); await same([2, 0]);
  assert.equal((await owner.delete(`/api/videos/${a}`)).status, 204);
});

test('one address cannot stuff the count, but a full cafe still counts', async (t) => {
  const real = await startTestServer({ env: { RATE_LIMITS: 'true', TRUST_PROXY: '1' }, clock: { now: () => now } }); t.after(() => real.stop());
  const owner = await real.user(), id = await liveVideo(real, owner), others = await Promise.all(Array.from({ length: 12 }, () => liveVideo(real, owner)));
  const from = (ip) => ({ 'x-forwarded-for': ip });
  const views = async (v) => (await real.db.one('select count(*) as n from views where $1::uuid is null or video_id = $1', [v ?? null])).n;
  /** n new visitors, each with their own cookie, all at one address. */
  const crowd = async (n, video, ip) => {
    const people = await Promise.all(Array.from({ length: n }, async () => { const c = real.client(); return { c, token: (await c.get(`/api/videos/${video}`, from(ip))).body.viewToken }; }));
    now += 9000;
    return Promise.all(people.map(({ c, token }) => c.post(`/api/videos/${video}/view`, { viewToken: token }, from(ip))));
  };
  assert.ok((await crowd(12, id, '10.0.0.1')).every((r) => r.status === 204));
  assert.equal(await views(id), 12, 'twelve people in a cafe');
  now += 3600_000; await crowd(100, id, '10.0.0.2');
  assert.equal(await views(id), 12 + 15, 'a hundred at once from one address');
  for (let i = 0; i < 4; i++) { now += 11 * 60_000; await crowd(30, id, '10.0.0.2'); }
  assert.equal(await views(id), 12 + 20, 'and no more than 20 a day on one video');
  assert.ok((await crowd(1, id, '10.0.0.3'))[0].status === 204); assert.equal(await views(id), 33, 'someone else is not held back');
  for (let round = 0; round < 24; round++) { now += 11 * 60_000; await crowd(15, others[round % 12], '10.0.0.4'); }
  assert.equal(await views(), 33 + 200, 'nor more than 200 a day over all videos');
  // One person coming back does not use up the room for the others.
  const c = real.client(), token = async () => (await c.get(`/api/videos/${id}`, from('10.0.0.5'))).body.viewToken;
  now += 11 * 60_000;
  for (let i = 0; i < 30; i++) { const viewToken = await token(); now += 9000; await c.post(`/api/videos/${id}/view`, { viewToken }, from('10.0.0.5')); }
  await crowd(5, id, '10.0.0.5'); assert.equal(await views(id), 33 + 1 + 5);
  // One IPv6 customer can hop between many homes' worth of addresses.
  for (let i = 0; i < 130; i++) { if (i % 50 === 0) now += 11 * 60_000; await crowd(1, id, `2001:db8:7:${i.toString(16)}::1`); }
  assert.equal(await views(id), 39 + 100, 'one IPv6 block stops at five homes');
});

test('the wrong kind of value anywhere is a clear 400, never a crash', async () => {
  const c = await s.user(), id = await liveVideo(s, c);
  const odd = [null, 5, true, [], ['a'], {}, { toString: 1 }, { toString: null, valueOf: null }, [[{ toString: 1 }]], '\u0000', '\ud800'];
  const answer = async (r, what) => {
    assert.ok(r.status < 500, `${what}: ${r.status}`);
    if (r.status >= 400) assert.ok(r.body.error.message.length > 10, what);
    return r.status;
  };
  for (const viewToken of odd) assert.equal(await answer(await c.post(`/api/videos/${id}/view`, { viewToken }), `view ${JSON.stringify(viewToken)}`), 400);
  const fine = { title: 'A', description: '', genre: 'pop', rightsConfirmed: true, allowArena: true, sizeBytes: 5, filename: 'a.mp4' };
  for (const value of odd) {
    for (const field of Object.keys(fine)) {
      await answer(await c.post('/api/videos', { ...fine, [field]: value }), `create ${field} ${JSON.stringify(value)}`);
      await answer(await c.patch(`/api/videos/${id}`, { [field]: value }), `edit ${field} ${JSON.stringify(value)}`);
    }
    for (const [method, url] of [['POST', `/videos/${id}/view`], ['POST', '/videos'], ['PATCH', `/videos/${id}`], ['POST', `/videos/${id}/complete`], ['PUT', `/videos/${id}/file?offset=0`]]) {
      await answer(await c.request(method, `/api${url}`, value), `${method} ${url} ${JSON.stringify(value)}`);
    }
  }
  for (const q of ['q=a&q=b', 'q[]=a', 'q=%00', 'q=%ff', 'q=%27%5C', 'genre=pop&genre=rock', 'limit=x&offset=-9', 'limit=1&limit=2', 'sort=a&sort=b', `q=${'a%20'.repeat(500)}`, `q=${'a'.repeat(2000)}`]) {
    await answer(await c.get(`/api/videos?${q}`), q);
  }
  for (const u of [`/api/videos/${id}/file?offset=0&offset=1`, `/api/videos/${id}/file?offset[a]=1`]) await answer(await c.put(u, Buffer.from('x')), u);
  for (const u of ['/media/videos/%ff/x', `/media/videos/${id}/%ff`, `/media/videos/${id}/%00`]) await answer(await c.get(u), u);
});

test('an artist cannot stop a contest on their song by turning the Arena off or deleting it', async () => {
  const c = await s.user(), id = await liveVideo(s, c);
  const contest = async (from, to) => (await s.db.one(`insert into contests (title, video_id, rules, starts_at, ends_at)
    values ('Cup', $1, 'r', to_timestamp($2 / 1000.0), to_timestamp($3 / 1000.0)) returning id`, [id, from, to])).id;
  const off = () => c.patch(`/api/videos/${id}`, { allowArena: false, title: 'New' });
  const ends = new Date(now + 3600_000), when = new RegExp(`contest.*${ends.getUTCDate()}.*UTC.*after`);
  await contest(now + 60_000, +ends);
  const r = await off();
  assert.equal(r.status, 409, 'upcoming'); assert.match(r.body.error.message, when);
  assert.equal((await c.get(`/api/videos/${id}`)).body.video.title, 'Night Drive', 'nothing is half saved');
  assert.equal((await c.patch(`/api/videos/${id}`, { title: 'Still fine', allowArena: true })).status, 200);
  now += 120_000;
  assert.equal((await off()).status, 409, 'open');
  const gone = await c.delete(`/api/videos/${id}`);
  assert.equal(gone.status, 409); assert.match(gone.body.error.message, when);
  now += 3600_000;
  assert.equal((await off()).status, 200, 'over');
  const next = await contest(now, now + 60_000);
  assert.equal((await off()).status, 200, 'it was off already, so nothing changes');
  await c.patch(`/api/videos/${id}`, { allowArena: true });
  await s.db.query(`update contests set status = 'cancelled' where id = $1`, [next]);
  assert.equal((await off()).status, 200, 'cancelled'); assert.equal((await c.delete(`/api/videos/${id}`)).status, 204);
});

test('the owner can edit, with the same checks as a new upload', async () => {
  const c = await s.user(), id = await liveVideo(s, c);
  const r = await c.patch(`/api/videos/${id}`, { title: ' New name ', genre: 'rock', allowArena: false });
  assert.equal(r.body.video.title, 'New name'); assert.equal(r.body.video.allowArena, false);
  for (const bad of [{ title: '' }, { genre: 'x' }, { allowArena: 1 }, {}]) assert.equal((await c.patch(`/api/videos/${id}`, bad)).status, 400);
  await c.patch(`/api/videos/${id}`, { description: 'hi', status: 'live', user_id: 'x' });
  assert.equal((await c.get('/api/me/videos')).body.videos[0].description, 'hi');
});
