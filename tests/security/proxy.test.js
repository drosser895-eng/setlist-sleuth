// Behind a proxy we don't know about, all visitors look like one. That must never happen quietly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { startTestServer } from '../helpers.js';

test('the server warns once when a proxy is in front and TRUST_PROXY is 0', async (t) => {
  const { mock } = t.mock.method(console, 'warn', () => {});
  const visit = async (TRUST_PROXY, headers) => {
    const s = await startTestServer({ env: { TRUST_PROXY } });
    try { for (let i = 0; i < 3; i++) assert.equal((await fetch(`${s.base}/api/numbers`, { headers })).status, 200); } finally { await s.stop(); }
  };
  await visit('0', {});
  await visit('1', { 'x-forwarded-for': '203.0.113.7' });
  assert.equal(mock.callCount(), 0);
  await visit('0', { 'x-forwarded-for': '203.0.113.7' });
  assert.equal(mock.callCount(), 1);
  assert.match(mock.calls[0].arguments[0], /TRUST_PROXY is 0.*Set TRUST_PROXY to the number of proxies/);
});

test('the Docker image will not start on an https address with TRUST_PROXY 0', () => {
  const script = fs.readFileSync(new URL('../../scripts/container-start.sh', import.meta.url), 'utf8');       // passed as text: the other user may not be able to open this folder
  const notRoot = process.getuid() === 0 ? ['setpriv', '--reuid=65534', '--clear-groups'] : ['env'];      // as root it would set up the media disk
  const start = (env) => spawnSync(notRoot[0], [...notRoot.slice(1), 'bash', '-c', script, 'container-start', 'echo', 'started'], { cwd: '/', env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
  for (const env of [{ PUBLIC_URL: 'https://a.example' }, { PUBLIC_URL: 'https://a.example', TRUST_PROXY: '0' }, { RENDER_EXTERNAL_URL: 'https://a.example' }]) {
    const r = start(env);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Set TRUST_PROXY to the number of proxies/);
    assert.equal(r.stdout, '');
  }
  for (const env of [{ PUBLIC_URL: 'https://a.example', TRUST_PROXY: '1' }, { PUBLIC_URL: 'http://localhost:8080' }]) assert.equal(start(env).stdout, 'started\n');
});
