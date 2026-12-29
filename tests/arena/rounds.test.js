import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { apiFor, beatsFor, person, play, startWorld } from './world.js';
import { rng } from '../../shared/arena/score.js';
import { RoundSession } from '../../src/arena/session.js';

let w, artist, song;
before(async () => { w = await startWorld(); artist = await w.user('artist'); song = await w.song(artist); });
after(() => w.stop());

const phoneScore = ({ judge }) => { const { score, maxCombo, perfect, great, good, missed, stray } = judge.finish(); return { score, maxCombo, perfect, great, good, missed, stray }; };
const row = (id) => w.db.one('select * from rounds where id=$1', [id]);
const url = (id, step) => `/api/arena/rounds/${id}/${step}`;
/** A started round, `at` ms into the song, and nothing sent yet. */
async function playing(client, videoId = song, at = 0) {
  const { body } = await w.round(client, videoId); assert.equal((await client.post(url(body.roundId, 'start'))).status, 200); w.forward(at); return body;
}

test('honest rounds score exactly what the phone shows', async () => {
  const c = await w.user('honest');
  for (const [seed, style] of [[1, {}], [2, { wobble: 45, offset: 40, miss: 0.2 }], [3, { wobble: 9, offset: -4, miss: 0 }], [4, { wobble: 60, offset: -70, miss: 0.3 }]]) {
    const { answer, session } = await play(w, c, { videoId: song, how: person({ seed, ...style }) });
    const { accuracy, ...seen } = answer.result;
    assert.deepEqual(seen, phoneScore(session)); assert.ok(accuracy >= 0 && accuracy <= 10_000);
    assert.equal(answer.underReview, false);
    assert.equal(seen.perfect + seen.great + seen.good + seen.missed, session.notes.length);
  }
});

test('wild tapping still agrees with the phone, and does not pay', async () => {
  const c = await w.user('masher'); let i = 0;
  const { answer, session } = await play(w, c, { videoId: song, how: () => null, onFrame: async (t, s) => { s.tap(t - 90, i++ % 3); s.tap(t - 20, i++ % 3); await s.sending; } });
  const { accuracy: _, ...seen } = answer.result;
  assert.deepEqual(seen, phoneScore(session));
  assert.ok(seen.score < 500, `drumming scored ${seen.score}`);
});

test('notes are shown only a few seconds ahead, and only to the player', async () => {
  const c = await w.user('peek'), body = await playing(c);
  assert.ok(body.notes.every(([t]) => t <= 8000) && body.revealedMs === 8000 && body.notes.length < body.noteCount);
  assert.ok(!JSON.stringify(body).includes((await row(body.roundId)).seed));
  w.forward(2000);
  const r = await c.post(url(body.roundId, 'beat'), { seq: 1, upTo: 1500, inputs: [] });
  assert.equal(r.body.revealedMs, 10_000);
  assert.ok(r.body.notes.length && r.body.notes.every(([t]) => t > 8000 && t <= 10_000));
  const other = await w.user('nosy');
  for (const step of ['start', 'beat', 'finish']) assert.equal((await other.post(url(body.roundId, step), { seq: 2, upTo: 1600, inputs: [] })).status, 404);
  assert.equal((await w.client().post(url(body.roundId, 'beat'), { seq: 2, upTo: 1600, inputs: [] })).status, 404);
});

test('lanes are different every round, so old taps do not fit', async () => {
  const c = await w.user('replayer'), deals = new Set();
  const { session } = await play(w, c, { videoId: song, how: person({ seed: 9, wobble: 12 }) });
  for (let i = 0; i < 12; i++) deals.add(JSON.stringify((await w.round(c, song)).body.notes.map((n) => n[1])));
  assert.ok(deals.size >= 11);
  const old = [...session.taps], again = await play(w, c, { videoId: song, how: () => null, onFrame: async (t, s) => { while (old.length && old[0][0] <= t) s.tap(...old.shift()); await s.sending; } });
  assert.ok(again.answer.result.accuracy < 6500, `a replay got ${again.answer.result.accuracy}`);
  assert.equal(again.answer.underReview, true, 'and the same taps twice are noticed');
});

test('nothing can be sent early, late, out of order, twice or changed', async () => {
  const c = await w.user('cheat'), { roundId, notes } = await playing(c, song, 1000), beat = (b) => c.post(url(roundId, 'beat'), b);
  const refused = async (b, why) => { const r = await beat(b); assert.ok(r.status >= 400 && r.status < 500, `${why}: ${r.status}`); assert.ok(r.body.error.message); };
  await refused({ seq: 1, upTo: 5000, inputs: notes.map((n) => n) }, 'the future');
  await refused({ seq: 1, upTo: 20_000, inputs: [] }, 'the whole song at once');
  await refused({ seq: 2, upTo: 900, inputs: [] }, 'a skipped number');
  for (const bad of [[[900.5, 1]], [['900', 1]], [[900, 3]], [[900, -1]], [[900, 0.5]], [[900]], [900], [[-5, 0]], [[900, 0], [800, 1]], [[950, 1]], 'x', null, { length: 1 }, [[900, 1, 5]], [[1e20, 0]]]) await refused({ seq: 1, upTo: 920, inputs: bad }, JSON.stringify(bad));
  for (const upTo of [-1, 1.5, '900', null, undefined, NaN, 1e12]) await refused({ seq: 1, upTo, inputs: [] }, `upTo ${upTo}`);
  for (const seq of [0, -1, 1.5, '1', null, undefined]) await refused({ seq, upTo: 900, inputs: [] }, `seq ${seq}`);
  await refused({ seq: 1, upTo: 900, inputs: Array.from({ length: 200 }, (_, i) => [100 + i * 4, i % 3]) }, 'more taps than hands can make');
  const first = await beat({ seq: 1, upTo: 900, inputs: [[500, 1]] });
  assert.equal(first.status, 200);
  const again = await beat({ seq: 1, upTo: 900, inputs: [[500, 1]] });
  assert.deepEqual([again.status, again.body], [200, first.body], 'a lost answer can be asked for again');
  await refused({ seq: 1, upTo: 900, inputs: [[500, 2]] }, 'an edited beat');
  w.forward(500);
  await refused({ seq: 2, upTo: 1400, inputs: [[900, 1]] }, 'a tap in time already sent');
  await refused({ seq: 2, upTo: 800, inputs: [] }, 'going back');
  assert.deepEqual((await row(roundId)).inputs, [[500, 1]]);
  assert.equal((await c.post(url(roundId, 'start'))).status, 409, 'no second start');
  assert.ok((await c.post(url(roundId, 'finish'), { upTo: 20_000, inputs: [], score: 999_999 })).status >= 400, 'no early finish');
  assert.equal((await row(roundId)).status, 'playing');
});

test('a claimed score is ignored', async () => {
  const c = await w.user('liar'), { roundId } = await playing(c);
  for (let seq = 1; seq <= 10; seq++) { w.forward(2000); assert.equal((await c.post(url(roundId, 'beat'), { seq, upTo: seq * 2000 - 100, inputs: [], score: 999999 })).status, 200); }
  const r = await c.post(url(roundId, 'finish'), { upTo: 20_000, inputs: [], score: 999999, result: { score: 999999 } });
  assert.equal(r.body.result.score, 0); assert.equal(r.body.ranked, false);
});

test('a round cannot be finished before the song is over, not even by a millisecond', async () => {
  const c = await w.user('hasty'), { roundId } = await playing(c);
  for (let seq = 1; seq <= 9; seq++) { w.forward(2000); await c.post(url(roundId, 'beat'), { seq, upTo: seq * 2000 - 100, inputs: [] }); }
  w.forward(1999); assert.equal((await c.post(url(roundId, 'finish'), { upTo: 20_000, inputs: [] })).status, 409);
  w.forward(1); assert.equal((await c.post(url(roundId, 'finish'), { upTo: 20_000, inputs: [] })).status, 200);
});

test('requests racing each other count once', async () => {
  const c = await w.user('racer'), { body } = await w.round(c, song), id = body.roundId;
  const starts = await Promise.all(Array.from({ length: 8 }, () => c.post(url(id, 'start'))));
  assert.equal(starts.filter((r) => r.status === 200).length, 1);
  w.forward(1000);
  const same = await Promise.all(Array.from({ length: 8 }, () => c.post(url(id, 'beat'), { seq: 1, upTo: 900, inputs: [[400, 0]] })));
  assert.ok(same.every((r) => r.status === 200)); assert.equal((await row(id)).inputs.length, 1);
  w.forward(1000);
  const mixed = await Promise.all(Array.from({ length: 8 }, (_, i) => c.post(url(id, 'beat'), { seq: 2, upTo: 1900, inputs: [[1000 + i, 0]] })));
  assert.equal(mixed.filter((r) => r.status === 200).length, 1); assert.equal((await row(id)).inputs.length, 2);
  for (let seq = 3; seq <= 10; seq++) { w.forward(2000); assert.equal((await c.post(url(id, 'beat'), { seq, upTo: seq * 2000 - 2100, inputs: [] })).status, 200); }
  w.forward(2000);
  const ends = await Promise.all(Array.from({ length: 8 }, (_, i) => c.post(url(id, 'finish'), { upTo: 20_000, inputs: [[19_950 + i, 0]] })));
  assert.equal(ends.filter((r) => r.status === 200).length, 1);
  const saved = await row(id), i = saved.inputs.at(-1)[0] - 19_950;
  const retry = await c.post(url(id, 'finish'), { upTo: 20_000, inputs: [[19_950 + i, 0]] });
  assert.equal(retry.status, 200, 'a lost result can be asked for again'); assert.equal(retry.body.result.score, saved.score);
  assert.equal((await c.post(url(id, 'beat'), { seq: 11, upTo: 20_000, inputs: [] })).status, 409);
});

test('one round at a time', async () => {
  const c = await w.user('twohands'), a = await playing(c), b = await playing(c);
  w.forward(1000);
  const old = await c.post(url(a.roundId, 'beat'), { seq: 1, upTo: 900, inputs: [] });
  assert.equal(old.status, 409); assert.match(old.body.error.message, /another round/);
  assert.equal((await c.post(url(b.roundId, 'beat'), { seq: 1, upTo: 900, inputs: [] })).status, 200);
  const many = await Promise.all(Array.from({ length: 6 }, () => w.round(c, song)));
  assert.ok(many.every((r) => r.status === 201));
  const { n } = await w.db.one(`select count(*) as n from rounds where user_id=$1 and status in ('ready','playing')`, [c.user.id]);
  assert.equal(n, 1);
});

test('a phone that loses signal for a few seconds carries on, with the same score', async () => {
  const c = await w.user('tunnel');
  const real = apiFor(c); let away = false;
  const api = { async post(path, body) { while (away) await new Promise((ok) => setTimeout(ok, 1)); return real.post(path, body); } };
  const { answer, session, messages } = await play(w, c, { videoId: song, api, how: person({ seed: 5 }),
    onFrame: async (t, s) => { away = t >= 6000 && t < 13_000; if (away) { s.tap(t - 5, (t / 50) % 7 ? 2 : 1); } else await s.sending; } });
  assert.deepEqual(messages, []); assert.ok(answer);
  const { accuracy: _, ...seen } = answer.result; assert.deepEqual(seen, phoneScore(session));
});

test('lost answers are asked for again and counted once', async () => {
  const c = await w.user('lossy'); let n = 0;
  const { answer, session } = await play(w, c, { videoId: await w.song(artist, { durationMs: 15_000 }), api: apiFor(c, { drop: (p) => !p.endsWith('start') && n++ % 3 === 0 }), how: person({ seed: 6 }) });
  const { accuracy: _, ...seen } = answer.result; assert.deepEqual(seen, phoneScore(session));
});

test('away too long ends the round kindly, and it is never ranked', async () => {
  const c = await w.user('gone'), long = await w.song(artist, { durationMs: 40_000 }), { roundId } = await playing(c, long, 20_001);
  const r = await c.post(url(roundId, 'beat'), { seq: 1, upTo: 19_900, inputs: [] });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'round_over'); assert.match(r.body.error.message, /Play again/);
  assert.equal((await row(roundId)).status, 'void');
  assert.equal((await c.post(url(roundId, 'finish'), { upTo: 40_000, inputs: [] })).body.error.code, 'round_over');
  // and rounds nobody comes back to are closed by the clock
  const left = await playing(c); await w.db.query('update rounds set user_id=$2 where id=$1', [left.roundId, artist.user.id]);
  w.forward(20_001); await w.round(c, song);
  assert.equal((await row(left.roundId)).status, 'void');
});

/**
 * Time that passes only when this test says so. Everything waits in one list; the next thing happens once the server has
 * answered everything before it, so a busy machine makes the test slower and never changes what happens in it.
 */
function madeUpTime(world) {
  const begin = world.time.ms, list = []; let now = 0, made = 0, asking = 0;
  const at = (ms, fn) => { const item = { at: now + ms, order: made++, fn }; list.push(item); return item; };
  return {
    now: () => now, at, cancel: (item) => { item.fn = null; },
    wait: (ms) => new Promise((ok) => at(ms, ok)),
    /** Counts a real request, so time stands still until its answer is here. */
    async during(request) { asking++; try { return await request; } finally { asking--; } },
    async run() {
      for (;;) {
        do await new Promise(setImmediate); while (asking);
        if (!list.length) return;
        list.sort((a, b) => a.at - b.at || a.order - b.order);
        const next = list.shift(); if (!next.fn) continue;
        now = next.at; world.time.ms = begin + now; next.fn();
      }
    },
  };
}

test('40 rounds on a very bad line: none is lost, and every score is the phone\'s', async (t) => {
  // Every message takes up to 1.25 s each way, and 4% get lost each way: before or after the server has read them.
  const time = madeUpTime(w), r = rng(77), { setTimeout: set, clearTimeout: clear } = globalThis, SESSION_WAITS = [600, 2000];
  const people = await Promise.all(Array.from({ length: 40 }, (_, i) => w.user(`badline${i}`)));
  const rounds = []; for (const c of people) rounds.push((await w.round(c, song)).body);
  t.after(() => Object.assign(globalThis, { setTimeout: set, clearTimeout: clear }));
  globalThis.setTimeout = (fn, ms, ...rest) => (SESSION_WAITS.includes(ms) ? time.at(ms, fn) : set(fn, ms, ...rest));
  globalThis.clearTimeout = (timer) => (timer?.order === undefined ? clear(timer) : time.cancel(timer));
  let lost = 0, done = 0;
  const one = async (c, i) => {
    const direct = apiFor(c), gone = () => r() < 0.04 && ++lost, never = () => new Promise(() => {});
    const api = { async post(path, body) { await time.wait(r() * 1250); if (gone()) return never(); let out, err; try { out = await time.during(direct.post(path, body)); } catch (e) { err = e; } await time.wait(r() * 1250); if (gone()) return never(); if (err) throw err; return out; } };
    const messages = [], s = new RoundSession(api, rounds[i], { onOver: (m) => messages.push(m) });
    await s.start(); await time.wait(r() * 1500);                  // the sound starts late, too
    const zero = time.now(), how = person({ seed: 100 + i }), planned = []; let seen = 0, at;
    while ((at = time.now() - zero) <= s.durationMs + 150 && !s.over) {
      for (; seen < s.notes.length; seen++) { const tap = how(s.notes[seen]); if (tap) planned.push(tap); }
      planned.sort((a, b) => a[0] - b[0]);
      while (planned.length && planned[0][0] <= at) s.tap(...planned.shift());
      s.tick(at); await time.wait(40);
    }
    const answer = await s.finish();
    assert.deepEqual(messages, []); assert.ok(answer);
    const { accuracy: _, ...score } = answer.result; assert.deepEqual(score, phoneScore(s)); done++;
  };
  const all = Promise.all(people.map(one));
  await Promise.race([all, time.run()]);
  if (done < 40) await Promise.race([all, new Promise((_, no) => setImmediate(no, new Error(`${40 - done} rounds never finished`)))]);
  t.diagnostic(`${lost} messages lost`); assert.ok(lost > 20);
});

test('a song changed in the middle of a round stops it', async () => {
  const id = await w.song(artist), c = await w.user('changed'), { roundId } = await playing(c, id, 1000);
  await w.db.query('update charts set version=2 where video_id=$1', [id]);
  assert.match((await c.post(url(roundId, 'beat'), { seq: 1, upTo: 900, inputs: [] })).body.error.message, /updated/);
});

test('guests can practise, are never ranked, and hear where they would stand', async () => {
  const id = await w.song(artist), g = w.client(), { answer } = await play(w, g, { videoId: id });
  assert.ok(answer.result.score > 0); assert.deepEqual([answer.ranked, answer.rank, answer.best, answer.wouldRank], [false, null, null, 1]);
  assert.deepEqual((await g.get(`/api/arena/videos/${id}/board`)).body, { board: [], me: null });
});

test('songs that are not in the Arena cannot be played', async () => {
  const c = await w.user('early'), post = (videoId) => c.post('/api/arena/rounds', { videoId });
  for (const change of [`status='review'`, `status='removed'`, 'allow_arena=false', 'arena_ready=false']) {
    const id = await w.song(artist); await w.db.query(`update videos set ${change} where id=$1`, [id]);
    assert.equal((await post(id)).status, 404, change);
  }
  assert.equal((await post('nope')).status, 400); assert.equal((await post('7b0e2f34-2222-4222-8222-222222222222')).status, 404);
  const banned = await w.user('bannedartist'), id = await w.song(banned); await w.db.query('update users set banned_at=now() where id=$1', [banned.user.id]);
  assert.equal((await post(id)).status, 404);
});

test('boards keep the best round of each person; ties go to whoever was first; staff, test and banned accounts stay off', async () => {
  const id = await w.song(artist), people = {};
  for (const [name, fields] of [['ann', {}], ['bob', {}], ['cat', {}], ['tester', { is_test: true }], ['boss', { role: 'admin' }], ['bad', {}]]) people[name] = await w.user(`${name}_b`, fields);
  const add = async (name, score, secs, review = 'none') => w.db.query(`insert into rounds(user_id,video_id,seed,chart_version,status,finished_at,score,accuracy,max_combo,review) values ($1,$2,'00',1,'finished',$3,$4,9000,10,$5)`,
    [people[name].user.id, id, new Date(w.time.ms + secs * 1000), score, review]);
  await add('ann', 500, 1); await add('ann', 900, 5); await add('bob', 900, 4); await add('cat', 5000, 2, 'flagged'); await add('cat', 100, 3); await add('cat', 7000, 3, 'refused');
  await add('tester', 9000, 1); await add('boss', 9000, 1); await add('bad', 9000, 1); await w.db.query('update users set banned_at=now() where id=$1', [people.bad.user.id]);
  const seen = (b) => b.map((r) => [r.rank, r.handle, r.score]);
  const open = (await w.client().get(`/api/arena/videos/${id}/board`)).body;
  assert.deepEqual(seen(open.board), [[1, 'bob_b', 900], [2, 'ann_b', 900], [3, 'cat_b', 100]]);
  const me = (await people.ann.get(`/api/arena/videos/${id}/board`)).body.me; assert.deepEqual([me.rank, me.score], [2, 900]);
  const own = (await people.tester.get(`/api/arena/videos/${id}/board`)).body; assert.equal(own.me.rank, 1); assert.equal(own.board.length, 4);
  assert.equal((await people.boss.get(`/api/arena/videos/${id}/board`)).body.me, null);
  assert.deepEqual(Object.keys(open.board[0]).sort(), ['accuracy', 'at', 'displayName', 'handle', 'maxCombo', 'rank', 'score']);
});

test('a machine is set aside, told so, and ranked only once a person clears it', async () => {
  const id = await w.song(artist), c = await w.user('robot'), { answer, roundId } = await play(w, c, { videoId: id, how: ([t, lane]) => [t + 1, lane] });
  assert.equal(answer.underReview, true); assert.equal(answer.ranked, false); assert.equal(answer.rank, null);
  assert.equal((await c.get(`/api/arena/videos/${id}/board`)).body.board.length, 0);
  assert.equal((await c.get('/api/me')).body.user.bestScore, null);
  await w.db.query(`update rounds set review='cleared' where id=$1`, [roundId]);
  assert.equal((await c.get(`/api/arena/videos/${id}/board`)).body.board[0].handle, 'robot');
});

test('a machine too careful to be sure of in one round is found over a few, and its earlier rounds are set aside too', async () => {
  // Always off by the same amount, on a song in step with a 60 Hz screen: once, a very steady person could just about do it.
  const beats = Array.from({ length: 42 }, (_, i) => [2000 + i * 600, 50]), id = await w.song(artist, { durationMs: 28_000, beats }), c = await w.user('careful');
  const rounds = []; for (const late of [3, 9, 15, 21, 27]) rounds.push((await play(w, c, { videoId: id, how: ([t, lane]) => [t + late, lane] })).answer);
  assert.equal(rounds[0].underReview, false); assert.equal(rounds.at(-1).underReview, true);
  assert.equal((await c.get(`/api/arena/videos/${id}/board`)).body.board.length, 0, 'none of them stays on the board');
});

test('a start whose answer is lost still starts the round', async () => {
  const c = await w.user('lateyes'); let starts = 0;
  const { answer, messages } = await play(w, c, { videoId: song, api: apiFor(c, { drop: (p) => p.endsWith('start') && starts++ === 0 }), how: person({ seed: 8 }) });
  assert.equal(starts, 2, 'it asked again'); assert.deepEqual(messages, []); assert.ok(answer.result.score > 0);
});

test('a best score opens looks once', async () => {
  const id = await w.song(artist, { durationMs: 45_000, beats: beatsFor(45_000, 420) }), c = await w.user('looker');
  const first = (await play(w, c, { videoId: id, how: person({ seed: 3, wobble: 12, miss: 0 }) })).answer;
  assert.ok(first.newLooks.includes('silver'), `score ${first.result.score}`); assert.equal(first.rank, 1); assert.equal(first.best, first.result.score);
  assert.ok((await c.get('/api/me')).body.user.looks.includes('silver'));
  assert.ok(!(await play(w, c, { videoId: id, how: person({ seed: 4, wobble: 30 }) })).answer.newLooks.includes('silver'));
});
