import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { rng } from '../../shared/arena/score.js';
import { startWorld } from './world.js';

const HOUR = 3600_000, PASSWORD = 'correct horse battery';
let w, boss, n = 0;
before(async () => { w = await startWorld(); boss = await w.admin('boss_1'); });
after(() => w.stop());

const people = (...names) => Promise.all(names.map((name) => w.user(`${name}_${++n}`)));
const act = (round, action, admin = boss) => admin.post(`/api/admin/rounds/${round}/${action}`);
const nameWinners = (id, admin = boss) => admin.post(`/api/admin/contests/${id}/close`);
const leave = (who) => who.delete('/api/me', { password: PASSWORD });
const row = (id) => w.db.one('select * from contests where id=$1', [id]);
const shown = async (id) => (await w.client().get(`/api/arena/contests/${id}`)).body;
const placed = (rows) => rows.map((r) => r.handle ?? r.displayName);
const LEFT = 'Someone who left';

const finished = async (p, song, contest, score, at) => (await w.db.one(`insert into rounds(user_id,video_id,contest_id,seed,chart_version,status,finished_at,score,accuracy,max_combo,review)
  values ($1,$2,$3,'00',1,'finished',$4,$5,5000,3,$6) returning id`, [p.user.id, song, contest, new Date(at), score, score % 5 === 1 ? 'flagged' : 'none'])).id;
/** An ended contest with one finished round for each of `names`, best first. cleared: how many from the top a person cleared. */
async function ended(names, cleared) {
  const [artist, ...players] = await people('art', ...names), song = await w.song(artist), id = await w.contest(song, { from: -2 * HOUR, to: -HOUR }), rounds = [];
  for (const [i, p] of players.entries()) rounds.push(await finished(p, song, id, 900 - i * 100, w.time.ms - 1.5 * HOUR));
  for (const round of rounds.slice(0, cleared)) assert.equal((await act(round, 'clear')).status, 200);
  return { id, song, artist, players, rounds, handles: players.map((p) => p.user.handle) };
}

/** Looks in the admin record, which nobody can change: did a person clear every winner's round, and not take it back? */
async function everyWinnerWasCleared() {
  for (const c of await w.db.many(`select id, results from contests where status = 'closed' and results is not null`)) {
    const { contest } = await shown(c.id), top = c.results.board.slice(0, 3);
    assert.equal(contest.winners.length, top.length);
    for (const place of top) {
      const last = await w.db.one(`select action, admin_id from audit_log where target = $1 and action in ('round.clear','round.refuse') order by id desc limit 1`, [`round:${place.roundId}`]);
      assert.ok(last?.action === 'round.clear' && last.admin_id, `${place.displayName} won contest ${c.id}, but no person cleared that round`);
    }
  }
}

/** Every step of every transaction takes a little longer, by up to `ms`, so things that could overlap do. */
async function slowly(ms, run) {
  const { tx } = w.db, slow = (t) => Object.fromEntries(Object.entries(t).map(([k, ask]) => [k, async (...args) => { const out = await ask(...args); await sleep(Math.random() * ms); return out; }]));
  w.db.tx = (fn) => tx((t) => fn(slow(t)));
  try { return await run(); } finally { w.db.tx = tx; }
}
/** Names the winners, but stops for a while after the places were read. meanwhile() starts then. */
async function nameWithGap(id, meanwhile) {
  const { tx } = w.db; let other;
  w.db.tx = (fn) => tx((t) => fn({ ...t, many: async (sql, args) => {
    const out = await t.many(sql, args);
    if (!other && /'flagged'/.test(sql)) { w.db.tx = tx; other = meanwhile(); await sleep(400); }
    return out;
  } }));
  const named = await nameWinners(id); w.db.tx = tx;
  assert.ok(other, 'the gap was reached');
  return [named, await other];
}

test('named, then the unchecked fourth leaves, then a winner is refused: nobody unchecked moves up', async () => {
  const { id, players, rounds, handles } = await ended(['ann', 'ben', 'cat', 'dan'], 3);
  assert.equal((await nameWinners(id)).status, 200);
  assert.equal((await leave(players[3])).status, 204);
  assert.deepEqual(placed((await shown(id)).board), handles.slice(0, 3), "Dan's round was never cleared, so it left with him");
  await act(rounds[0], 'refuse');
  const { contest } = await shown(id);
  assert.deepEqual([contest.state, placed(contest.winners)], ['closed', [handles[1], handles[2]]]);
  await everyWinnerWasCleared();
});

test('refused first, then the unchecked one leaves, then the winners are named again', async () => {
  const { id, players, rounds, handles } = await ended(['ann', 'ben', 'cat', 'dan', 'eve'], 3);
  await nameWinners(id); await act(rounds[0], 'refuse');
  assert.equal((await shown(id)).contest.state, 'checking');
  await leave(players[3]);
  const { places, toCheck, canName } = (await boss.get(`/api/admin/contests/${id}/places`)).body;
  assert.deepEqual([placed(places), toCheck, canName], [[handles[1], handles[2], handles[4]], 1, false], 'Eve moved up and needs a look');
  assert.equal((await nameWinners(id)).status, 409);
  await act(rounds[4], 'clear'); assert.equal((await nameWinners(id)).status, 200);
  assert.deepEqual(placed((await shown(id)).contest.winners), [handles[1], handles[2], handles[4]]);
  await everyWinnerWasCleared();
});

test('a cleared winner who leaves keeps the place, through later changes too', async () => {
  const { id, players, rounds, handles } = await ended(['ann', 'ben', 'cat', 'dan'], 3);
  await nameWinners(id); await leave(players[1]);
  assert.deepEqual(placed((await shown(id)).contest.winners), [handles[0], LEFT, handles[2]]);
  await act(rounds[0], 'refuse'); await act(rounds[3], 'clear'); assert.equal((await nameWinners(id)).status, 200);
  assert.deepEqual(placed((await shown(id)).contest.winners), [LEFT, handles[2], handles[3]]);
  await everyWinnerWasCleared();
});

test('a winner leaves, is banned or is refused in the middle of naming: it waits, and nobody unchecked wins', async () => {
  const meanwhile = {
    leaves: ({ players }) => leave(players[0]),
    banned: ({ handles }) => boss.post(`/api/admin/users/${handles[0]}/ban`),
    refused: ({ rounds }) => act(rounds[0], 'refuse'),
  };
  for (const [what, change] of Object.entries(meanwhile)) {
    const made = await ended(['ann', 'ben', 'cat', 'dan'], 3), [named, changed] = await nameWithGap(made.id, () => change(made));
    assert.deepEqual([named.status, changed.status < 300], [200, true], what);
    const { contest, board } = await shown(made.id);
    if (what === 'leaves') assert.deepEqual([contest.state, placed(contest.winners)], ['closed', [LEFT, made.handles[1], made.handles[2]]]);
    else assert.deepEqual([contest.state, contest.winners, placed(board)], ['checking', undefined, made.handles.slice(1)], what);
    await everyWinnerWasCleared();
  }
});

/** A round someone is playing in this contest, 12 s long, with taps that score. */
async function begin(client, song, contest) {
  const made = await w.round(client, song, contest); if (made.status !== 201) return made;
  const { roundId, notes, durationMs } = made.body, started = await client.post(`/api/arena/rounds/${roundId}/start`);
  return started.status === 200 ? { finish: () => client.post(`/api/arena/rounds/${roundId}/finish`, { upTo: durationMs, inputs: notes }), roundId } : started;
}

test('nobody is named while the contest is open or a round could still finish; a round that finishes meanwhile never wins', async () => {
  const [artist, ann, ben] = await people('art', 'ann', 'ben'), song = await w.song(artist, { durationMs: 12_000 }), id = await w.contest(song);
  const first = await begin(ann, song, id); w.forward(12_000); assert.equal((await first.finish()).status, 200); await act(first.roundId, 'clear');
  assert.match((await nameWinners(id)).body.error.message, /still open/);
  const late = await begin(ben, song, id); w.forward(5000); await boss.post(`/api/admin/contests/${id}/end`);
  assert.match((await nameWinners(id)).body.error.message, /still finishing/);
  assert.deepEqual((({ playing, canName }) => [playing, canName])((await boss.get(`/api/admin/contests/${id}/places`)).body), [1, false]);
  w.forward(7000); assert.equal((await late.finish()).status, 200);
  const [named] = await nameWithGap(id, () => Promise.resolve()); assert.equal(named.status, 200);
  assert.deepEqual(placed((await shown(id)).board), [ann.user.handle], 'it was finished after the end');
  await everyWinnerWasCleared();
});

test('a round being finished holds the naming back, whatever the clocks say', async () => {
  const [artist, ann, ben] = await people('art', 'ann', 'ben'), song = await w.song(artist, { durationMs: 12_000 }), id = await w.contest(song, { to: 40_000 });
  const good = await begin(ann, song, id); w.forward(12_000); await good.finish(); await act(good.roundId, 'clear');
  await w.db.query('update contests set ends_at = $2 where id = $1', [id, new Date(w.time.ms + 60_000)]);
  const last = await begin(ben, song, id); w.forward(12_000);
  await w.db.query('update contests set ends_at = $2 where id = $1', [id, new Date(w.time.ms + 1)]);
  const { tx } = w.db; let reached; const inside = new Promise((ok) => { reached = ok; });
  w.db.tx = (fn) => tx((t) => fn({ ...t, one: async (sql, args) => { if (/set status = 'finished'/.test(sql)) { reached(); await sleep(400); } return t.one(sql, args); } }));
  const finishing = last.finish(); await inside; w.db.tx = tx;
  w.forward(60_000); const named = await nameWinners(id);              // its last taps came in time, but it isn't saved yet
  assert.equal((await finishing).status, 200); assert.equal(named.status, 409); assert.match(named.body.error.message, /Check the round/);
  assert.equal((await shown(id)).board.length, 2);
  await act(last.roundId, 'clear'); assert.equal((await nameWinners(id)).status, 200); await everyWinnerWasCleared();

  // A server whose clock is behind finishes a round after the winners were named.
  const slow = await begin(await w.user('slow_clock'), song, await w.contest(song)); w.forward(12_000);
  const other = (await w.db.one('select contest_id as id from rounds where id=$1', [slow.roundId])).id;
  await w.db.query(`update contests set ends_at = $2, status = 'closed', closed_at = $2, results = '{"players":0,"board":[]}' where id = $1`, [other, new Date(w.time.ms + 500)]);
  assert.equal((await slow.finish()).status, 200);
  await boss.post('/api/admin/users/slow_clock/mark-test'); await boss.post('/api/admin/users/slow_clock/unmark-test');
  assert.deepEqual((await shown(other)).board, []);
});

test('a round started while the clock was a day ahead never holds a contest up, or counts', async () => {
  const [artist, ann, ben] = await people('art', 'ann', 'ben'), song = await w.song(artist, { durationMs: 12_000 }), id = await w.contest(song, { to: 48 * HOUR });
  const good = await begin(ann, song, id); w.forward(12_000); await good.finish(); await act(good.roundId, 'clear');
  w.forward(24 * HOUR); const odd = await begin(ben, song, id); w.forward(-24 * HOUR);
  assert.equal((await boss.post(`/api/admin/contests/${id}/end`)).status, 200);
  assert.equal((await boss.get(`/api/admin/contests/${id}/places`)).body.playing, 0);
  assert.equal((await nameWinners(id)).status, 200);
  assert.match((await odd.finish()).body.error.message, /lost touch/);
  assert.deepEqual(placed((await shown(id)).board), [ann.user.handle]);
  await everyWinnerWasCleared();
});

test('the database itself refuses a winner nobody cleared', async () => {
  const { id, rounds, players } = await ended(['ann', 'ben'], 1), at = new Date(w.time.ms);
  const place = (i, more) => ({ userId: players[i].user.id, roundId: rounds[i], review: 'cleared', score: 1, at, ...more });
  const save = (...places) => w.db.query(`update contests set status = 'closed', closed_at = now(), results = $2 where id = $1`, [id, { players: 2, board: places }]);
  await assert.rejects(save(place(0), place(1)), /not cleared by a person/, 'it says cleared, but the round is not');
  await assert.rejects(save(place(0, { review: 'none' })), /not cleared/);
  await assert.rejects(save(place(0), place(1, { userId: null })), /not cleared/);
  await assert.rejects(save(place(0), place(0, { userId: null, roundId: id })), /not cleared/, 'nobody ever saw that round');
  await save(place(0)); assert.equal((await row(id)).status, 'closed');
});

test('two admins who change each other, the same person and the same song at once never wait in a circle', async () => {
  const other = await w.admin('boss_3'), { handles, song, players } = await ended(['ann'], 0);
  await slowly(8, async () => {
    for (let i = 0; i < Number(process.env.TURNS ?? 12); i++) {
      const report = (await w.db.one(`insert into reports(reporter_id,target,target_id,reason) values ($1,'video',$2,'spam') returning id`, [players[0].user.id, song])).id;
      const answers = await Promise.all([[boss, 'boss_3'], [other, 'boss_1']].flatMap(([admin, them]) => [
        admin.post(`/api/admin/users/${them}/unmark-test`), admin.post(`/api/admin/users/${handles[0]}/unmark-test`), admin.post(`/api/admin/reports/${report}/dismiss`),
        admin.post(`/api/admin/videos/${song}/remove`), admin.post(`/api/admin/videos/${song}/restore`),
        admin.post('/api/admin/contests', { title: 'Again', videoId: song, endsAt: new Date(w.time.ms + HOUR).toISOString() })]));
      assert.deepEqual(answers.filter((a) => a.status >= 500).map((a) => a.body), []);
    }
  });
});

/** The same question asked while everything is moving. It is one query, so the winners and the record are from one moment. */
const unclearedWinners = () => w.db.many(`select c.id, p.place from contests c, jsonb_array_elements(c.results->'board') with ordinality as p(place, n)
  where c.status = 'closed' and p.n <= 3 and coalesce((select action from audit_log where target = 'round:' || (p.place->>'roundId') and action in ('round.clear','round.refuse') and admin_id is not null
    order by id desc limit 1), '') <> 'round.clear'`);

test('many people doing everything at once: no winner without a person, no deadlock, no crash', async (t) => {
  const seed = Number(process.env.SEED ?? 5), turns = Number(process.env.TURNS ?? 36), r = rng(seed), of = (list) => list[Math.floor(r() * list.length)], take = (list) => list.splice(Math.floor(r() * list.length), 1)[0];
  const admins = [boss, await w.admin('boss_2')], artists = await people('art', 'art', 'art'), players = await people(...Array(14).fill('kim')), banned = [], songs = [], contests = [], rounds = [], playing = [], counts = {}; let played = 0;
  /** A contest that is open for another minute or so, where some people have played already. */
  const fresh = async () => {
    const song = await w.song(of(artists), { durationMs: 12_000 }), id = await w.contest(song, { to: 35_000 + r() * 40_000 }); songs.push(song); contests.push({ song, id });
    for (const p of players.filter(() => r() < 0.5)) rounds.push(await finished(p, song, id, Math.floor(r() * 9000), w.time.ms - 1000));
  };
  const contest = () => of(contests.slice(-6)), ask = (path, body) => of(admins).post(`/api/admin/${path}`, body);
  const topRound = async (fits) => { const { places = [] } = (await of(admins).get(`/api/admin/contests/${contest().id}/places`)).body; return of(places.slice(0, 4).filter((p) => p.round && fits(p.round.review)))?.round.id; };
  const doing = {
    play: async () => { const c = contest(), x = await begin(of(players), c.song, c.id); if (!x.finish) return x; playing.push(x); return { status: 200 }; },
    finish: async () => { const x = take(playing); if (!x) return null; const done = await x.finish(); if (done.status === 200) { rounds.push(x.roundId); played++; } else if (/isn't over yet/.test(done.body.error.message)) playing.push(x); return done; },
    clear: async () => { const id = await topRound((review) => review !== 'cleared'); return id && ask(`rounds/${id}/clear`); },
    refuse: async () => { const id = await topRound((review) => review === 'cleared') ?? of(rounds); return id && ask(`rounds/${id}/refuse`); },
    name: () => ask(`contests/${contest().id}/close`),
    end: () => ask(`contests/${contest().id}/end`),
    ban: () => { if (players.length < 5) return null; const p = take(players); banned.push(p); return ask(`users/${p.user.handle}/ban`); },
    unban: async () => { const p = take(banned); if (!p) return null; const done = await ask(`users/${p.user.handle}/unban`); await p.post('/api/auth/login', { email: `${p.user.handle}@example.test`, password: PASSWORD }); players.push(p); return done; },
    leave: async () => { if (players.length < 5) return null; const gone = await leave(take(players)); players.push(...await people('new')); return gone; },
    artistLeaves: async () => { if (artists.length < 2) return null; const gone = await leave(take(artists)); artists.push(...await people('art')); return gone; },
    dropSong: () => ask(`videos/${of(songs.slice(-6))}/remove`),
  };
  const often = Object.entries({ play: 24, finish: 26, clear: 40, refuse: 8, name: 16, end: 2, ban: 3, unban: 4, leave: 5, artistLeaves: 1, dropSong: 1 }).flatMap(([what, times]) => Array(times).fill(what));
  let busy = true, looks = 0;
  const watching = (async () => { for (; busy; looks++) { assert.deepEqual(await unclearedWinners(), []); await sleep(5); } })();
  watching.catch(() => {});
  try {
    await slowly(4, async () => {
      for (let turn = 0; turn < turns; turn++) {
        if (turn % 2 === 0) await fresh();
        await Promise.all(Array.from({ length: 16 }, async () => {
          const what = of(often), answer = await doing[what]();
          if (!answer) return;
          assert.ok(answer.status < 500, `${what}: ${JSON.stringify(answer.body)}`);
          const [ok, no] = counts[what] ?? [0, 0]; counts[what] = answer.status < 300 ? [ok + 1, no] : [ok, no + 1];
        }));
        await everyWinnerWasCleared();
        w.forward(turn % 2 ? 9000 : 4000);
      }
    });
  } finally { busy = false; }
  await watching;
  const { won, reopened } = await w.db.one(`select (select count(*) from contests c, jsonb_array_elements(c.results->'board') where c.status = 'closed' and c.id = any($1)) as won,
    (select count(*) from audit_log where action = 'contest.reopen' and target = any(select 'contest:' || unnest($1::uuid[]))) as reopened`, [contests.map((c) => c.id)]);
  t.diagnostic(`seed ${seed}, done and refused: ${JSON.stringify(counts)}; places on closed boards: ${won}, sent back to checking: ${reopened}, looks in between: ${looks}`);
  assert.ok(played >= 5 && won >= 3, `only ${played} rounds played and ${won} places, so this proved little`);
});
