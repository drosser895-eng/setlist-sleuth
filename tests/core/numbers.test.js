import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers.js';
import { addRound, addVideo, addVisitor, movableClock } from './fixtures.js';

const DAY = 86_400_000;
const NOON = Date.parse('2026-06-20T12:00:00Z');

test('public numbers', async (t) => {
  const clock = movableClock(NOON);
  const s = await startTestServer({ clock }); t.after(() => s.stop());
  const day = (back) => new Date(NOON - back * DAY).toISOString().slice(0, 10);
  const numbers = async () => { clock.forward(61_000); return (await s.client().get('/api/numbers')).body; };
  const view = (visitor, video, back) => s.db.query('insert into views(visitor_id,video_id,day,at) values ($1,$2,$3,$4)', [visitor, video, day(back), new Date(NOON - back * DAY)]);
  const tip = (visitor, artist, back) => s.db.query(`insert into tip_clicks(visitor_id,artist_id,provider,day) values ($1,$2,'kofi',$3)`, [visitor, artist.user.id, day(back)]);
  const round = (fields, back) => addRound(s.db, { at: new Date(NOON - back * DAY), ...fields });

  await t.test('a new site shows zeros and claims nothing', async () => {
    const n = await numbers();
    assert.deepEqual([n.startedAt, n.days, n.week, n.total], [null, [], { viewers: 0, players: 0, signedInPlayers: 0, guestPlayers: 0, returningPlayers: 0, returnRate: null, tipClicks: 0 },
      { artists: 0, videos: 0, views: 0, players: 0, signedInPlayers: 0, guestPlayers: 0, rounds: 0, tipClicks: 0, shares: 0 }]);
  });

  const artist = await s.user('artist1'), ann = await s.user('ann'), bob = await s.user('bob'), cat = await s.user('cat');
  const staff = await s.admin('boss'), tester = await s.user('tester1', { is_test: true });
  const video = await addVideo(s.db, artist), staffVideo = await addVideo(s.db, staff), testVideo = await addVideo(s.db, tester);
  const guest = await addVisitor(s.db), annPhone = await addVisitor(s.db, ann), annLaptop = await addVisitor(s.db, ann);
  const staffBrowser = await addVisitor(s.db, staff, true), oldTester = await addVisitor(s.db, tester, false);

  await t.test('people are counted once, and staff and test accounts never', async () => {
    await view(guest, video, 0); await view(annPhone, video, 0); await view(annLaptop, video, 0);
    await view(guest, video, 3); await view(guest, video, 9);
    for (const v of [staffBrowser, oldTester]) { await view(v, video, 1); await tip(v, artist, 1); }
    for (const v of [staffVideo, testVideo]) { await view(guest, v, 12); await round({ user: ann, video: v }, 1); }
    await tip(guest, artist, 0); await tip(annPhone, artist, 0); await tip(annLaptop, artist, 0); await tip(guest, staff, 0);

    await round({ user: ann, video }, 8); await round({ user: ann, video }, 1); await round({ user: ann, video }, 1);   // came back
    await round({ user: bob, video }, 7);                                                                              // did not
    await round({ user: cat, video }, 6);                                                                              // new this week
    await round({ user: cat, video, review: 'refused' }, 10);                                                          // cheated last week: not a player then
    await round({ visitor: guest, video }, 2);                                                                         // a guest is a player, but can't be recognised as returning
    await round({ user: bob, video, status: 'void' }, 0); await round({ user: bob, video, status: 'playing', at: null, created_at: new Date() }, 0);
    await round({ user: ann, video, score: 0 }, 0); await round({ user: bob, video, uncounted: true }, 0);                // no points, or over the cap for one address
    await round({ user: tester, video }, 0); await round({ user: staff, video }, 0);

    const n = await numbers();
    assert.deepEqual(n.week, { viewers: 2, players: 3, signedInPlayers: 2, guestPlayers: 1, returningPlayers: 1, returnRate: 0.5, tipClicks: 2 });
    assert.deepEqual(n.total, { artists: 1, videos: 1, views: 5, players: 4, signedInPlayers: 3, guestPlayers: 1, rounds: 6, tipClicks: 2, shares: 0 });
    assert.equal(n.startedAt, day(9));
    assert.equal(n.days.length, 10);
    assert.deepEqual(n.days[0], { day: day(9), viewers: 1, players: 0, tipClicks: 0 });
    assert.deepEqual(n.days[4], { day: day(5), viewers: 0, players: 0, tipClicks: 0 });
    assert.deepEqual(n.days.at(-1), { day: day(0), viewers: 2, players: 0, tipClicks: 2 });
    for (const k of ['viewers', 'players', 'returningPlayers', 'returnRate', 'tipClicks', 'artists', 'videos', 'views', 'rounds', 'shares']) assert.ok(n.definitions[k], k);
  });

  await t.test('shares leave out staff videos, for scores and contests too', async () => {
    const staffRound = await round({ user: ann, video: staffVideo }, 0), fine = await round({ user: ann, video }, 0);
    for (const [target, id] of [['video', video], ['artist', artist.user.id], ['score', fine], ['score', staffRound], ['video', staffVideo], ['artist', staff.user.id]]) {
      await s.db.query('insert into shares(visitor_id,target,target_id,day) values ($1,$2,$3,$4)', [guest, target, id, day(0)]);
    }
    assert.equal((await numbers()).total.shares, 3);
  });

  await t.test('deleting videos changes neither who played nor what never counted', async () => {
    const before = await numbers(), gone = await addVideo(s.db, artist), staffGone = await addVideo(s.db, staff);
    await round({ user: cat, video: gone }, 0); await round({ user: cat, video: staffGone }, 0);
    for (const id of [gone, staffGone]) await s.db.query(`insert into shares(visitor_id,target,target_id,day) values ($1,'video',$2,$3)`, [guest, id, day(0)]);
    await s.db.query('delete from videos where id = any($1)', [[gone, staffGone]]);
    const after = await numbers();
    assert.deepEqual([after.total.rounds, after.total.players, after.total.shares], [before.total.rounds + 1, before.total.players, before.total.shares + 1]);
  });

  await t.test('a banned artist disappears from the numbers', async () => {
    await staff.post('/api/admin/users/artist1/ban');
    const n = await numbers();
    assert.deepEqual([n.total.artists, n.total.videos, n.total.views], [0, 0, 0]);
    await staff.post('/api/admin/users/artist1/unban');
  });

  await t.test('counted at most once a minute', async () => {
    const before = await numbers();
    await view(await addVisitor(s.db), video, 0);
    assert.equal((await s.client().get('/api/numbers')).body.total.views, before.total.views);
    clock.forward(60_000);
    assert.equal((await s.client().get('/api/numbers')).body.total.views, before.total.views + 1);
  });

  await t.test('never more than 90 days, and the start date stays true', async () => {
    await view(guest, video, 200);
    const n = await numbers();
    assert.deepEqual([n.days.length, n.startedAt, n.days.at(-1).day], [90, day(200), day(0)]);
  });
});

test('two people who take turns on one phone count as two, and coming back is still one', async (t) => {
  const s = await startTestServer(); t.after(() => s.stop());
  const artist = await s.user('artist2', { is_artist: true });
  await s.db.query("insert into tip_links(user_id,provider,url) values ($1,'kofi','https://ko-fi.com/artist2')", [artist.user.id]);
  await addVideo(s.db, artist);
  const phone = await s.user('first');
  const tip = () => phone.get('/go/tip/artist2/kofi', { 'user-agent': 'Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile' });
  const login = (h) => phone.post('/api/auth/login', { email: `${h}@example.test`, password: 'correct horse battery' });
  await s.user('second');
  assert.equal((await tip()).status, 302);
  await phone.post('/api/auth/logout'); await login('second'); await tip(); await tip();
  await phone.post('/api/auth/logout'); await tip();
  const { n } = await s.db.one('select count(*)::int as n from tip_clicks');
  assert.equal(n, 2);
});
