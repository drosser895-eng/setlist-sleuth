// Runs the real scripts/deploy.sh on a tiny stand-in project, breaking one step at a time.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blaze-deploy-'));
const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text); };
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

function run(command, args, env = {}) {
  return new Promise((ok) => {
    const child = spawn(command, args, { cwd: root, env: { PATH: process.env.PATH, HOME: root, ...env } });
    let output = '';
    for (const pipe of [child.stdout, child.stderr]) pipe.on('data', (d) => { output += d; });
    child.on('exit', (code) => ok({ code, output }));
  });
}

let settings;
before(async () => {
  fs.mkdirSync(path.join(root, 'scripts'));
  fs.copyFileSync(new URL('../../scripts/deploy.sh', import.meta.url), path.join(root, 'scripts/deploy.sh'));
  put('package.json', JSON.stringify({ name: 'stand-in', version: '1.0.0', type: 'module', scripts: { test: 'node check.js' }, devDependencies: { vite: 'file:fake-vite' } }));
  put('fake-vite/package.json', JSON.stringify({ name: 'vite', version: '1.0.0', bin: { vite: 'vite.cjs' } }));
  put('fake-vite/vite.cjs', `#!/usr/bin/env node
    const fs = require('fs'), out = process.argv[process.argv.indexOf('--outDir') + 1];
    if (process.env.BREAK === 'build') process.exit(1);
    if (process.env.BREAK === 'empty build') process.exit(0);
    fs.mkdirSync(out + '/assets', { recursive: true });
    fs.writeFileSync(out + '/index.html', '<div id="root"></div><script type="module" src="/assets/app-new.js"></script>');
    fs.writeFileSync(out + '/assets/app-new.js', 'new version');`);
  put('check.js', "process.exit(process.env.BREAK === 'tests' ? 1 : 0)");
  put('server/migrate.js', "process.exit(process.env.BREAK === 'database' ? 1 : 0)");
  put('server/index.js', `import http from 'node:http'; import fs from 'node:fs';
    const b = process.env.BREAK, dir = process.env.BUILD_DIR || 'build';
    if (b === 'start-up') { console.error('could not start: made-up reason'); process.exit(1); }
    http.createServer((req, res) => {
      const say = (code, body) => { res.statusCode = code; res.end(body); };
      if (req.url === '/healthz') return b === 'health' ? say(500, 'no') : say(200, '{"ok":true}');
      if (req.url === '/api/videos') return b === 'videos' ? say(500, '{}') : say(200, '{"videos":[],"total":0}');
      if (req.url === '/api/numbers') return b === 'numbers' ? say(200, '{}') : say(200, '{"total":{"views":0}}');
      if (req.url === '/') return b === 'page' ? say(200, 'Welcome to nginx') : say(200, fs.readFileSync(dir + '/index.html'));
      if (b === 'script') return say(200, fs.readFileSync(dir + '/index.html'));
      return say(200, fs.readFileSync(dir + req.url));
    }).listen(process.env.PORT);`);
  fs.mkdirSync(path.join(root, 'media'));
  const made = await run('npm', ['install', '--package-lock-only', '--offline']);
  assert.equal(made.code, 0, made.output);

  const port = await freePort();
  settings = {
    DATABASE_URL: 'postgres://live', TEST_DATABASE_URL: 'postgres://tests', MEDIA_DIR: path.join(root, 'media'),
    PUBLIC_URL: `http://127.0.0.1:${port}`, HEALTH_WAIT_SECONDS: '3',
    RESTART_COMMAND: `PORT=${port} node server/index.js > live.log 2>&1 & echo $! > live.pid`,
  };
});
const stopLive = () => {
  if (!fs.existsSync(path.join(root, 'live.pid'))) return;
  try { process.kill(Number(read('live.pid'))); } catch { /* it already stopped */ }
  fs.rmSync(path.join(root, 'live.pid'));
};
after(() => { stopLive(); fs.rmSync(root, { recursive: true, force: true }); });

async function deploy(env) {
  stopLive();
  put('build/index.html', 'the old version');
  return run('bash', ['scripts/deploy.sh'], { ...settings, ...env });
}
function assertStopped({ code, output }, step, { siteTouched = false } = {}) {
  assert.notEqual(code, 0, output);
  assert.match(output, new RegExp(`DEPLOY FAILED at step: ${step}\\n$`));
  assert.doesNotMatch(output, /DEPLOYED/);
  if (!siteTouched) {
    assert.equal(read('build/index.html'), 'the old version');
    assert.ok(!fs.existsSync(path.join(root, 'live.pid')), 'the live site must not be restarted');
  }
}

test('a deploy where everything works says so and serves the new version', async () => {
  const { code, output } = await deploy({});
  assert.equal(code, 0, output);
  assert.match(output, /DEPLOYED\. http:\/\/127\.0\.0\.1:\d+ is running this version\.\n$/);
  assert.match(await (await fetch(settings.PUBLIC_URL)).text(), /app-new/);
});

for (const name of ['DATABASE_URL', 'TEST_DATABASE_URL', 'PUBLIC_URL', 'MEDIA_DIR', 'RESTART_COMMAND']) {
  test(`a deploy without ${name} stops at settings and names it`, async () => {
    const result = await deploy({ [name]: '' });
    assertStopped(result, 'settings');
    assert.match(result.output, new RegExp(`Missing settings: ${name}\\.`));
  });
}
test('a deploy never runs the tests on the live database', async () => {
  assertStopped(await deploy({ TEST_DATABASE_URL: settings.DATABASE_URL }), 'settings');
});
test('a deploy stops when the packages do not match the lock file', async () => {
  const good = read('package.json');
  put('extra/package.json', JSON.stringify({ name: 'extra', version: '1.0.0' }));
  put('package.json', good.replace('"devDependencies":{', '"devDependencies":{"extra":"file:extra",'));
  try { assertStopped(await deploy({}), 'install'); } finally { put('package.json', good); }
});
for (const [broken, step] of Object.entries({
  build: 'build', 'empty build': 'build', tests: 'tests', database: 'database', 'start-up': 'start-up', health: 'health check',
  page: 'smoke test', script: 'smoke test', videos: 'smoke test', numbers: 'smoke test',
})) {
  test(`a deploy stops at "${step}" when this is broken: ${broken}`, async () => {
    const result = await deploy({ BREAK: broken });
    assertStopped(result, step);
    if (broken === 'start-up') assert.match(result.output, /made-up reason/);
  });
}
test('a deploy stops when the restart fails', async () => {
  assertStopped(await deploy({ RESTART_COMMAND: 'exit 7' }), 'restart', { siteTouched: true });
});
test('a deploy stops when the live site does not come back', async () => {
  assertStopped(await deploy({ RESTART_COMMAND: 'true' }), 'live check', { siteTouched: true });
});
