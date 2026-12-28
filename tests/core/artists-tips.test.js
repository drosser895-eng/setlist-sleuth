import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers.js';
import { canonicalTipLink } from '../../server/lib/tiplinks.js';
import { addRound, addVideo, errorOf, movableClock } from './fixtures.js';

test('tip links: friendly input becomes one address', () => {
  const good = {
    paypal: { 'https://paypal.me/Mia': 'https://paypal.me/Mia', 'www.paypal.com/paypalme/mia/': 'https://paypal.me/mia', 'PayPal.Me/mia?locale.x=en_US': 'https://paypal.me/mia' },
    kofi: { 'ko-fi.com/mia': 'https://ko-fi.com/mia', 'https://www.ko-fi.com/mia_1?utm_source=x&y=1#top': 'https://ko-fi.com/mia_1' },
    patreon: { 'patreon.com/mia': 'https://www.patreon.com/mia', ' https://www.patreon.com/mia-music ': 'https://www.patreon.com/mia-music' },
    cashapp: { $Mia: 'https://cash.app/$Mia', 'cash.app/$mia': 'https://cash.app/$mia', 'https://cash.app/%24mia?qr=1': 'https://cash.app/$mia' },
    venmo: { '@mia-j': 'https://venmo.com/u/mia-j', 'venmo.com/mia-j': 'https://venmo.com/u/mia-j', 'https://www.venmo.com/u/mia-j': 'https://venmo.com/u/mia-j' },
    buymeacoffee: { 'https://buymeacoffee.com/mia.j': 'https://buymeacoffee.com/mia.j', 'www.buymeacoffee.com/mia': 'https://buymeacoffee.com/mia' },
  };
  for (const [provider, cases] of Object.entries(good)) for (const [typed, stored] of Object.entries(cases)) {
    assert.equal(canonicalTipLink(provider, typed), stored);
    assert.equal(canonicalTipLink(provider, stored), stored, 'what we store is accepted again');
  }
});

test('tip links: everything else is refused', () => {
  const bad = [
    'http://ko-fi.com/mia', '//ko-fi.com/mia', 'javascript:alert(1)//ko-fi.com/mia', 'https://evil.example/mia', 'https://ko-fi.com.evil.example/mia', 'https://evilko-fi.com/mia',
    'https://ko-fi.com@evil.example/mia', 'https://mia:pw@ko-fi.com/mia', 'https://ko-fi.com:443/mia', 'https://ko-fi.com:8443/mia', 'https:\\\\ko-fi.com\\mia', 'https://ko-fi.com\\@evil.example/mia', 'https://ko-fi.com/\\evil.example',
    'https://kо-fi.com/mia', 'https://ko‐fi.com/mia', 'https://ko-fi.com/mіa', 'https://ko-fi。com/mia', 'https://ko-fi.com/', 'https://ko-fi.com', 'https://ko-fi.com//evil.example', 'https://ko-fi.com/../mia', 'https://ko-fi.com/%2e%2e/x', 'https://ko-fi.com/a/b',
    'https://ko-fi.com/redirect?to=https://evil.example', 'https://ko-fi.com/login', 'https://ko-fi.com/mia\nhttps://evil.example', 'https://ko-fi.com/mia evil', 'data:text/html,x', '', ' ', 'mia', '@mia', '$mia', 'https://ko-fi.com./mia', 'https://m.ko-fi.com/mia', 'x'.repeat(5000), `https://ko-fi.com/${'a'.repeat(51)}`,
    null, undefined, 5, {}, ['https://ko-fi.com/mia'], { toString: () => 'https://ko-fi.com/mia' },
  ];
  for (const v of bad) assert.throws(() => canonicalTipLink('kofi', v), { status: 400, field: 'kofi' }, String(v).slice(0, 60));
  for (const [p, v] of [['paypal', 'https://www.paypal.com/donate?x=1'], ['paypal', 'https://www.paypal.com/signin?returnUri=https://evil.example'], ['cashapp', 'https://cash.app/mia'], ['cashapp', '$123'], ['cashapp', '$'], ['venmo', '@'], ['venmo', 'https://venmo.com/u'], ['buymeacoffee', 'https://buymeacoffee.com/..'], ['paypal', '$mia'], ['kofi', 'https://paypal.me/mia']]) {
    assert.throws(() => canonicalTipLink(p, v), { status: 400 }, `${p} ${v}`);
  }
  for (const p of ['bitcoin', '__proto__', 'constructor', 'toString', null, undefined, ['kofi'], {}]) assert.throws(() => canonicalTipLink(p, 'https://ko-fi.com/mia'), { status: 400, field: 'links' });
});

test('artists, tips and shares', async (t) => {
  const clock = movableClock();
  const s = await startTestServer({ clock }); t.after(() => s.stop());
  const mia = await s.user('mia'), fan = await s.user('fan');
  const video = await addVideo(s.db, mia);
  const clicks = async () => (await s.db.one('select count(*) as n from tip_clicks')).n;

  await t.test('saving tip links replaces the list and touches only your own', async () => {
    const r = await mia.put('/api/me/tip-links', { links: [{ provider: 'kofi', url: 'ko-fi.com/mia' }, { provider: 'cashapp', url: '$mia' }], userId: fan.user.id });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.user.tipLinks, [{ provider: 'cashapp', url: 'https://cash.app/$mia' }, { provider: 'kofi', url: 'https://ko-fi.com/mia' }]);
    assert.deepEqual((await fan.get('/api/me')).body.user.tipLinks, []);
    for (const links of [undefined, null, 'x', {}, [null], [5], [[]], [{ provider: 'kofi' }], [{ provider: 'kofi', url: 'ko-fi.com/a' }, { provider: 'kofi', url: 'ko-fi.com/b' }], Array(7).fill({ provider: 'kofi', url: 'ko-fi.com/a' })]) {
      assert.equal((await mia.put('/api/me/tip-links', { links })).status, 400, JSON.stringify(links));
    }
    assert.equal((await mia.get('/api/me')).body.user.tipLinks.length, 2, 'a refused list changes nothing');
    assert.equal((await s.client().put('/api/me/tip-links', { links: [] })).status, 401);
  });

  await t.test('artist pages', async () => {
    const r = await s.client().get('/api/artists/MIA');
    assert.deepEqual({ ...r.body.artist, joinedAt: 0 }, { handle: 'mia', displayName: 'mia', bio: '', videoCount: 1, tipProviders: ['cashapp', 'kofi'], joinedAt: 0 });
    assert.equal(r.body.videos[0].id, video);
    assert.ok(!JSON.stringify(r.body).includes('example.test'), 'no email');
    assert.ok(!JSON.stringify(r.body).includes(mia.user.id));
    const list = (await s.client().get('/api/artists?limit=abc&offset=-5&limit=2')).body;
    assert.deepEqual([list.total, list.artists.map((a) => a.handle)], [1, ['mia']]);
    for (const h of ['nobody', 'fan', '%00', '%25', 'a%27--', '__proto__', 'x'.repeat(300)]) assert.equal((await s.client().get(`/api/artists/${h}`)).status, 404, h);
    await addVideo(s.db, fan, { status: 'review' });
    assert.deepEqual((await s.client().get('/api/artists/fan')).body.videos, [], 'a video waiting for a check stays private');
    assert.equal((await s.client().get('/api/artists')).body.total, 1);
  });

  await t.test('a tip click counts once per person, artist and day, then goes to the stored link', async () => {
    const c = s.client();
    const r = await c.get('/go/tip/Mia/kofi?url=https://evil.example&next=//evil.example');
    assert.deepEqual([r.status, r.headers.get('location'), r.headers.get('referrer-policy'), r.headers.get('cache-control')], [302, 'https://ko-fi.com/mia', 'no-referrer', 'no-store']);
    assert.equal(await clicks(), 1);
    await c.get('/go/tip/mia/kofi'); await c.get('/go/tip/mia/cashapp');
    assert.equal(await clicks(), 1);
    clock.forward(86400_000); await c.get('/go/tip/mia/kofi');
    assert.equal(await clicks(), 2);
  });

  await t.test('previews, bots and the artist themselves are sent on but not counted', async () => {
    const before = await clicks();
    const c = s.client();
    for (const h of [{ 'sec-purpose': 'prefetch;prerender' }, { purpose: 'prefetch' }, { 'user-agent': 'Mozilla/5.0 (compatible; Discordbot/2.0)' }, { 'user-agent': 'facebookexternalhit/1.1' }, { 'user-agent': 'WhatsApp/2.23.20.0' }, { 'user-agent': 'TelegramBot (like TwitterBot)' }]) {
      const r = await c.get('/go/tip/mia/kofi', h);
      assert.deepEqual([r.status, r.headers.get('set-cookie')], [302, null], JSON.stringify(h));
    }
    assert.equal((await c.request('HEAD', '/go/tip/mia/kofi')).status, 302);
    await mia.get('/go/tip/mia/kofi');
    assert.equal(await clicks(), before);
    await s.client().get('/go/tip/mia/kofi', { 'user-agent': 'Mozilla/5.0 (Linux; Android 11; CUBOT X50) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36' });
    assert.equal(await clicks(), before + 1, 'a real phone counts');
  });

  await t.test('no link, no artist or a banned artist: 404 and no redirect', async () => {
    for (const u of ['/go/tip/mia/venmo', '/go/tip/mia/constructor', '/go/tip/nobody/kofi', '/go/tip/mia/https:%2F%2Fevil.example', '/go/tip/%2F%2Fevil.example/kofi']) {
      const r = await s.client().get(u); assert.deepEqual([r.status, r.headers.get('location')], [404, null], u);
    }
    await s.db.query('update users set banned_at=now() where id=$1', [mia.user.id]);
    for (const u of ['/go/tip/mia/kofi', '/api/artists/mia']) assert.equal((await s.client().get(u)).status, 404);
    assert.equal((await s.client().get('/api/artists')).body.total, 0);
    await s.db.query('update users set banned_at=null where id=$1', [mia.user.id]);
  });

  await t.test('shares: real public things only, once a day', async () => {
    const c = s.client(), n = async () => (await s.db.one('select count(*) as n from shares')).n;
    const round = await addRound(s.db, { user: fan, video, at: new Date() });
    for (const body of [{ target: 'video', targetId: video }, { target: 'video', targetId: video.toUpperCase() }, { target: 'artist', targetId: 'mia' }, { target: 'artist', targetId: mia.user.id }, { target: 'score', targetId: round }]) assert.equal((await c.post('/api/shares', body)).status, 204);
    assert.equal(await n(), 3, 'an artist by handle and by id is one share');
    const hidden = await addVideo(s.db, fan, { status: 'review' });
    for (const targetId of [hidden, 'nope', null, {}, [video], fan.user.id]) assert.equal((await c.post('/api/shares', { target: 'video', targetId })).status, 404);
    for (const target of ['site', '__proto__', ['video'], null, 5]) assert.equal((await c.post('/api/shares', { target, targetId: video })).status, 400);
    assert.equal(await n(), 3);
  });

  await t.test('reports', async () => {
    const claimant = { name: 'Lee Song', email: 'lee@example.test', work: 'My song Night Drive', statement: true, role: 'admin' };
    const ok = await fan.post('/api/reports', { target: 'video', targetId: video, reason: 'copyright', detail: 'Mine', claimant, status: 'actioned' });
    assert.equal(ok.status, 201);
    const row = await s.db.one('select * from reports where id=$1', [ok.body.id]);
    assert.deepEqual([row.status, row.reporter_id, row.claimant], ['open', fan.user.id, { name: 'Lee Song', email: 'lee@example.test', work: 'My song Night Drive', statement: true }]);
    const byHandle = await s.client().post('/api/reports', { target: 'artist', targetId: 'mia', reason: 'spam' });
    assert.equal((await s.db.one('select target_id from reports where id=$1', [byHandle.body.id])).target_id, mia.user.id);
    for (const over of [{ claimant: undefined }, { claimant: 'x' }, { claimant: [] }, { claimant: { ...claimant, statement: 'true' } }, { claimant: { ...claimant, email: 'x' } }, { claimant: { ...claimant, name: ['Lee'] } }, { reason: 'dislike' }, { reason: ['copyright'] }, { target: 'user' }, { detail: {} }, { detail: 'x'.repeat(2001) }]) {
      const r = await fan.post('/api/reports', { target: 'video', targetId: video, reason: 'copyright', detail: '', claimant, ...over });
      assert.equal(r.status, 400, JSON.stringify(over)); assert.ok(errorOf(r).field);
    }
    const hidden = await addVideo(s.db, mia, { status: 'review' });
    for (const targetId of [hidden, 'x', null, {}]) assert.equal((await fan.post('/api/reports', { target: 'video', targetId, reason: 'spam' })).status, 404);
  });
});
