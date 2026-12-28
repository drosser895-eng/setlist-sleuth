import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers.js';
import { addVideo, fakeBuild } from './fixtures.js';

const meta = (html, name) => [...html.matchAll(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`, 'g'))].map((m) => m[1]);

test('pages', async (t) => {
  const build = await fakeBuild(t);
  const s = await startTestServer({ env: { BUILD_DIR: build, PUBLIC_URL: 'https://blaze.example' } }); t.after(() => s.stop());
  const c = s.client();
  const signup = (handle) => fetch(`${s.base}/api/auth/signup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `${handle}@example.test`, password: 'correct horse battery', handle, over13: true }) }).then((r) => r.json());
  const mia = await signup('mia');
  const nasty = `$& $1 "><script>alert(1)</script> '`;
  await s.db.query('update users set display_name=$2, bio=$2 where id=$1', [mia.user.id, nasty]);
  const video = await addVideo(s.db, mia, { title: nasty, description: `${nasty}\n${'long '.repeat(100)}` });
  const waiting = await addVideo(s.db, mia, { title: 'Secret title', status: 'review' });
  const contest = (await s.db.one(`insert into contests(title,video_id,rules,starts_at,ends_at) values ($2,$1,'r',now(),now()+interval '1 day') returning id`, [video, nasty])).id;

  await t.test('link previews: right words, full addresses, one of each, nothing can break out', async () => {
    for (const at of [`/v/${video}`, '/a/mia', `/arena/c/${contest}`]) {
      const r = await c.get(at);
      assert.equal(r.status, 200, at);
      assert.equal(r.headers.get('cache-control'), 'no-cache');
      assert.ok(!r.body.includes('<script>alert'), at);
      assert.ok(r.body.includes('$&amp; $1 &quot;&gt;&lt;script&gt;'), 'dollar signs are not treated as patterns');
      assert.equal((r.body.match(/<title>/g) || []).length, 1);
      for (const name of ['og:title', 'og:description', 'og:image', 'og:url', 'og:type', 'description', 'twitter:card']) assert.equal(meta(r.body, name).length, 1, `${at} ${name}`);
      assert.equal(meta(r.body, 'og:url')[0], `https://blaze.example${at}`);
      assert.equal(meta(r.body, 'og:image')[0], `https://blaze.example/media/videos/${video}/poster.jpg`);
      assert.ok(meta(r.body, 'description')[0].length < 400);
      assert.ok(r.body.includes('<div id="root">'));
    }
    assert.equal(meta((await c.get('/')).body, 'og:image')[0], 'https://blaze.example/share.png');
  });

  await t.test("things that aren't there: 404, still the app, and no hint of what is hidden", async () => {
    for (const at of [`/v/${waiting}`, '/v/nope', '/a/nobody', '/a/%00', '/arena/c/nope', `/arena/c/${video}`, '/no-such-page', '/go/tip/mia/kofi', '/go/tip/nobody/kofi']) {
      const r = await c.get(at);
      assert.equal(r.status, 404, at); assert.ok(r.body.includes('<div id="root">'), at); assert.ok(!r.body.includes('Secret title'));
      assert.deepEqual(meta(r.body, 'robots'), ['noindex']);
    }
    for (const at of ['/search', '/arena', '/arena/play/x', '/studio/new', '/admin', '/reset?token=x']) assert.equal((await c.get(at)).status, 200, at);
    await s.db.query('update users set banned_at=now()');
    for (const at of [`/v/${video}`, '/a/mia']) assert.equal((await c.get(at)).status, 404);
    assert.ok(!(await c.get('/sitemap.xml')).body.toString().includes(video));
    await s.db.query('update users set banned_at=null');
  });

  await t.test('files: built names are kept for good; dotfiles, source and missing files are never served', async () => {
    const asset = await c.get('/assets/app-abc123.js');
    assert.deepEqual([asset.status, asset.headers.get('cache-control')], [200, 'public, max-age=31536000, immutable']);
    assert.equal((await c.get('/share.png')).status, 200);
    for (const at of ['/.secret', '/.env', '/.git/config', '/assets/gone.js', '/package.json', '/server/index.js', '/..%2fpackage.json', '/%2e%2e/package.json', '/assets/..%2f..%2fpackage.json', '/media/videos/x/../../package.json', '/index.html.bak', '/go/nowhere']) {
      const r = await c.get(at); assert.equal(r.status, 404, at); assert.ok(!String(r.body).includes('nope'));
    }
    assert.equal((await c.post('/')).status, 404);
  });

  await t.test('safety headers', async () => {
    const h = (await c.get('/')).headers;
    assert.match(h.get('content-security-policy'), /script-src 'self';.*media-src 'self' blob:;.*worker-src 'self' blob:;.*frame-ancestors 'none'/);
    assert.ok(!h.get('content-security-policy').includes('unsafe'));
    assert.equal(h.get('x-content-type-options'), 'nosniff');
    assert.match(h.get('strict-transport-security'), /max-age/);
    assert.equal(h.get('x-powered-by'), null);
    assert.ok((await c.get('/api/me')).headers.get('content-security-policy'));
  });

  await t.test('robots.txt and sitemap.xml', async () => {
    assert.match((await c.get('/robots.txt')).body, /Sitemap: https:\/\/blaze\.example\/sitemap\.xml/);
    const map = (await c.get('/sitemap.xml')).body.toString();
    assert.ok(map.includes(`<loc>https://blaze.example/v/${video}</loc>`) && map.includes('/a/mia</loc>'));
    assert.ok(!map.includes(waiting));
  });
});

test('no build yet: says what to run', async (t) => {
  const s = await startTestServer({ env: { BUILD_DIR: '/nonexistent' } }); t.after(() => s.stop());
  const r = await s.client().get('/');
  assert.equal(r.status, 503); assert.match(r.body, /npm run build/);
  assert.equal((await s.client().get('/api/site')).status, 200);
});
