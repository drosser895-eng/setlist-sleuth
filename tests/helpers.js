import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createDb } from '../server/db.js';
import { migrate } from '../server/migrate.js';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';

const ADMIN_URL = process.env.TEST_DATABASE_URL || 'postgres://blaze:blaze@localhost:5432/blaze_dev';

/** Postgres's own clean-up process can hold a database for a moment. */
export async function dropDb(db, name) {
  for (let tries = 1; ; tries++) {
    try { return await db.query(`drop database if exists ${name} with (force)`); }
    catch (err) { if (tries === 10) throw err; await new Promise((ok) => setTimeout(ok, 200)); }
  }
}

/** A real server on a random port with its own empty database. Always `await t.stop()`. */
export async function startTestServer({ env = {}, clock, mailer } = {}) {
  const name = `blaze_test_${crypto.randomBytes(6).toString('hex')}`;
  const admin = createDb(ADMIN_URL, { max: 1 });
  await admin.query(`create database ${name}`);
  const url = new URL(ADMIN_URL); url.pathname = `/${name}`;
  const mediaDir = await fs.mkdtemp(path.join(os.tmpdir(), 'blaze-media-'));
  const config = loadConfig({ DATABASE_URL: url.href, MEDIA_DIR: mediaDir, PUBLIC_URL: 'http://localhost', RATE_LIMITS: 'false', ...env });
  const db = createDb(url.href, { max: 10 });
  await migrate(db);
  const app = createApp({ db, config, clock, mailer });
  const server = await new Promise((ok, no) => { const s = app.listen(0, '127.0.0.1', (e) => (e ? no(e) : ok(s))); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const t = {
    db, config, base, mediaDir,
    client: () => new Client(base),
    /** Signs up through the real API and returns a signed-in client. */
    async user(handle = `u${crypto.randomBytes(4).toString('hex')}`, fields = {}) {
      const c = new Client(base);
      const r = await c.post('/api/auth/signup', { email: `${handle}@example.test`, password: 'correct horse battery', handle, over13: true });
      if (r.status !== 201) throw new Error(`signup failed: ${r.status} ${JSON.stringify(r.body)}`);
      c.user = r.body.user;
      for (const [k, v] of Object.entries(fields)) await db.query(`update users set ${k}=$2 where id=$1`, [c.user.id, v]);
      return c;
    },
    admin: (handle) => t.user(handle, { role: 'admin' }),
    async stop() {
      server.closeAllConnections(); await new Promise((ok) => server.close(ok));
      await db.close();
      await dropDb(admin, name);
      await admin.close();
      await fs.rm(mediaDir, { recursive: true, force: true });
    },
  };
  return t;
}

/** fetch with a cookie jar. Returns { status, body, headers }. */
export class Client {
  constructor(base) { this.base = base; this.cookies = new Map(); }
  async request(method, url, body, headers = {}) {
    const raw = Buffer.isBuffer(body);
    const res = await fetch(this.base + url, {
      method, redirect: 'manual',
      headers: { ...(body !== undefined ? { 'content-type': raw ? 'application/octet-stream' : 'application/json' } : {}),
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '), ...headers },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) {
      const [kv] = c.split(';'); const i = kv.indexOf('=');
      if (/expires=Thu, 01 Jan 1970/i.test(c)) this.cookies.delete(kv.slice(0, i)); else this.cookies.set(kv.slice(0, i), kv.slice(i + 1));
    }
    const type = res.headers.get('content-type') || '';
    return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : type.startsWith('text') || type.includes('mpegurl') ? await res.text() : Buffer.from(await res.arrayBuffer()) };
  }
  get(u, h) { return this.request('GET', u, undefined, h); }
  post(u, b = {}, h) { return this.request('POST', u, b, h); }
  put(u, b, h) { return this.request('PUT', u, b, h); }
  patch(u, b, h) { return this.request('PATCH', u, b, h); }
  delete(u, b, h) { return this.request('DELETE', u, b, h); }
}
