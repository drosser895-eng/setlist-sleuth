import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { closeContest, contestBoard } from '../../server/arena/contests.js';
import { person, play, startWorld } from './world.js';

let w, artist, song;
before(async () => { w = await startWorld(); artist = await w.user('star'); song = await w.song(artist, { durationMs: 15_000 }); });
after(() => w.stop());
const page = async (client, id) => (await client.get(`/api/arena/contests/${id}`)).body;

test('a contest from start to finish: play, rank, freeze, being checked', async () => {
  const id = await w.contest(song, { to: 600_000, prize: 'A guitar' }), a = await w.user('ada'), b = await w.user('ben');
  const first = (await play(w, a, { videoId: song, contestId: id, how: person({ seed: 1, wobble: 40, miss: 0.3 }) })).answer;
  assert.deepEqual([first.ranked, first.rank, first.best], [true, 1, first.result.score]);
  const second = (await play(w, b, { videoId: song, contestId: id, how: person({ seed: 2, wobble: 10, miss: 0 }) })).answer;
  assert.equal(second.rank, 1);
  const open = await page(a, id);
  assert.equal(open.contest.state, 'open'); assert.equal(open.contest.players, 2); assert.equal(open.contest.prize, null, 'no prize while prizes are off'); assert.equal(open.contest.winners, undefined);
  assert.deepEqual(open.board.map((r) => r.handle), ['ben', 'ada']); assert.equal(open.me.rank, 2); assert.equal(open.triesLeft, 9);
  const listed = (await w.client().get('/api/arena')).body; assert.ok(listed.contests.some((c) => c.id === id && c.video.id === song)); assert.ok(listed.playable.some((v) => v.id === song && v.arena));
  assert.equal((await w.client().get(`/api/arena/videos/${song}/board`)).body.board.length, 2, 'contest rounds are on the song board too');

  w.forward(600_000);
  assert.equal((await w.round(a, song, id)).status, 409);
  await w.db.query(`insert into rounds(user_id,video_id,contest_id,seed,chart_version,status,finished_at,score,accuracy,max_combo) values ($1,$2,$3,'00',1,'finished',$4,99999,1,1)`, [a.user.id, song, id, new Date(w.time.ms)]);
  const done = await page(w.client(), id);
  assert.equal(done.contest.state, 'checking'); assert.equal(done.contest.winners, undefined); assert.deepEqual(done.board.map((r) => r.handle), ['ben', 'ada']);
  assert.deepEqual([done.me, done.triesLeft], [null, null]);
});

test('who and when: guests, artists, admins, the wrong song, before, after and called off', async () => {
  const id = await w.contest(song), other = await w.song(artist), c = await w.user('cyd');
  const status = async (client, video, contest) => (await w.round(client, video, contest)).status;
  assert.equal(await status(w.client(), song, id), 401); assert.equal(await status(artist, song, id), 403); assert.equal(await status(await w.admin('chief'), song, id), 403);
  assert.equal(await status(c, other, id), 400); assert.equal(await status(c, song, await w.contest(song, { from: 1000 })), 409);
  assert.equal(await status(c, song, await w.contest(song, { from: -9000, to: 14_000 })), 409, 'too late to finish a round');
  const off = await w.contest(song); await w.db.query(`update contests set status='cancelled' where id=$1`, [off]);
  assert.equal(await status(c, song, off), 409); assert.equal((await page(c, off)).contest.state, 'cancelled');
  assert.ok(!(await c.get('/api/arena')).body.contests.some((x) => x.id === off));
  assert.equal(await status(c, song, 'x'), 404); assert.equal((await c.get('/api/arena/contests/x')).status, 404);
  assert.equal(await status(c, song, id), 201); assert.equal(await status(artist, song), 201, 'artists can still play for fun');
});

test('a contest ended and closed while someone is about to press start', async () => {
  const id = await w.contest(song), c = await w.user('slow'), { body } = await w.round(c, song, id);
  const close = () => w.db.tx((t) => closeContest(t, id, new Date(w.time.ms)));
  assert.deepEqual(await close(), { open: true }, 'nobody wins while it is open');
  await w.db.query('update contests set ends_at=$2 where id=$1', [id, new Date(w.time.ms)]); assert.deepEqual(await close(), { winners: [] });
  assert.equal((await c.post(`/api/arena/rounds/${body.roundId}/start`)).status, 409);
});

test('ten tries a day; lost rounds are free, but only ten of them', async () => {
  const id = await w.contest(song, { to: 5 * 86400_000 }), c = await w.user('keen'), left = async () => (await page(c, id)).triesLeft;
  const lose = async () => { const { body } = await w.round(c, song, id); await c.post(`/api/arena/rounds/${body.roundId}/start`); w.forward(20_100); return c.post(`/api/arena/rounds/${body.roundId}/beat`, { seq: 1, upTo: 19_900, inputs: [] }); };
  assert.equal(await left(), 10);
  const lost = await lose(); assert.match(lost.body.error.message, /10 tries left today/); assert.equal(await left(), 10);
  for (let i = 0; i < 9; i++) await lose();
  assert.equal(await left(), 10); await lose(); assert.equal(await left(), 9);
  await w.round(c, song, id); assert.equal(await left(), 9, 'a round nobody started costs nothing');
  for (let i = 0; i < 9; i++) { assert.ok((await play(w, c, { videoId: song, contestId: id, how: person({ seed: i }) })).answer); }
  const no = await w.round(c, song, id); assert.equal(no.status, 409); assert.match(no.body.error.message, /tomorrow/);
  assert.equal((await w.round(c, song)).status, 201, 'practice is always open');
  w.forward(86400_000); assert.equal(await left(), 10); assert.equal((await w.round(c, song, id)).status, 201);
});

test('closing: once, and only when every round that could win is cleared', async () => {
  const id = await w.contest(song, { to: 0 }), now = new Date(w.time.ms), users = await Promise.all(['w1', 'w2', 'w3', 'w4', 'w5'].map((n) => w.user(`${n}_c`)));
  const add = (u, score, review, secs = 0) => w.db.query(`insert into rounds(user_id,video_id,contest_id,seed,chart_version,status,finished_at,score,accuracy,max_combo,review) values ($1,$2,$3,'00',1,'finished',$4,$5,1,1,$6)`, [u.user.id, song, id, new Date(+now - 9000 + secs * 1000), score, review]);
  await add(users[0], 100, 'none', 2); await add(users[1], 100, 'cleared', 1); await add(users[2], 900, 'flagged'); await add(users[3], 800, 'refused'); await add(users[4], 50, 'none'); await add(artist, 5000, 'none');
  const close = () => w.db.tx((t) => closeContest(t, id, now)), clear = (u) => w.db.query(`update rounds set review='cleared' where contest_id=$1 and user_id=$2`, [id, u.user.id]);
  assert.deepEqual(await close(), { toCheck: 2 });
  await w.db.query(`update rounds set review='refused' where contest_id=$1 and review='flagged'`, [id]);
  await clear(users[0]); assert.deepEqual(await close(), { toCheck: 1 });
  await clear(users[4]); assert.equal((await close()).winners.length, 3);
  assert.equal(await close(), null);
  assert.deepEqual((await contestBoard(w.db, id, { limit: 10 })).map((r) => [r.rank, r.handle]), [[1, 'w2_c'], [2, 'w1_c'], [3, 'w5_c']]);
  assert.deepEqual((await page(w.client(), id)).contest.winners.map((r) => r.handle), ['w2_c', 'w1_c', 'w5_c']);
});
