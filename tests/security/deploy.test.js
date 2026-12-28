// Runs the real scripts/deploy.sh on a tiny stand-in project, breaking one step at a time.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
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
  for (const file of ['deploy.sh', 'check-page.js']) fs.copyFileSync(new URL(`../../scripts/${file}`, import.meta.url), path.join(root, 'scripts', file));
  put('package.json', JSON.stringify({ name: 'stand-in', version: '1.0.0', type: 'module', scripts: { test: 'node check.js' }, devDependencies: { vite: 'file:fake-vite' } }));
  put('fake-vite/package.json', JSON.stringify({ name: 'vite', version: '1.0.0', bin: { vite: 'vite.cjs' } }));
  put('fake-vite/vite.cjs', `#!/usr/bin/env node
    const show = 'document.getElementById("root").innerHTML = "<header>BlazeTV</header><main>Watch it. Play it.</main>";';
    const app = {
      'crash on load': 'throw new Error("made-up crash");' + show,
      'crash after the first answer': show + 'fetch("/api/videos").then(() => { document.getElementById("root").innerHTML = ""; throw new Error("made-up crash"); });',
      'crash the app hides behind a message': show + 'console.error("caught:", new TypeError("made-up crash"));',
      'blank page': '', 'menu above a blank page': show + 'document.querySelector("main").textContent = "";',
    }[process.env.BREAK] ?? show;
    const fs = require('fs'), out = process.argv[process.argv.indexOf('--outDir') + 1];
    if (process.env.BREAK === 'build') process.exit(1);
    if (process.env.BREAK === 'empty build') process.exit(0);
    fs.mkdirSync(out + '/assets', { recursive: true });
    fs.writeFileSync(out + '/index.html', '<div id="root"></div><script type="module" src="/assets/app-new.js"></script>');
    fs.writeFileSync(out + '/assets/app-new.js', app);`);
  put('check.js', `const { BREAK, COUNT = '# pass 5000' } = process.env; console.log(COUNT); process.exit(BREAK === 'tests' ? 1 : 0);`);
  put('server/migrate.js', "process.exit(process.env.BREAK === 'database' ? 1 : 0)");
  put('server/index.js', `import http from 'node:http'; import fs from 'node:fs';
    const b = process.env.BREAK, dir = process.env.BUILD_DIR || 'build';
    if (b === 'start-up') { console.error('could not start: made-up reason'); process.exit(1); }
    http.createServer((req, res) => {
      if (process.env.PROXY) res.setHeader('server', process.env.PROXY);
      const say = (code, body) => { res.statusCode = code; res.end(body); };
      if (req.url === '/healthz') return b === 'health' ? say(500, 'no') : say(200, '{"ok":true}');
      if (req.url === '/api/videos') return b === 'videos' ? say(500, '{}') : say(200, '{"videos":[],"total":0}');
      if (req.url === '/api/numbers') return b === 'numbers' ? say(200, '{}') : say(200, '{"total":{"views":0}}');
      if (req.url === '/') res.setHeader('content-type', 'text/html');
      if (req.url === '/') return b === 'page' ? say(200, 'Welcome to nginx') : say(200, fs.readFileSync(dir + '/index.html'));
      if (b === 'script') return say(200, fs.readFileSync(dir + '/index.html'));
      if (!fs.existsSync(dir + req.url)) return say(404, '');
      if (req.url.endsWith('.js')) res.setHeader('content-type', 'text/javascript');
      return say(200, fs.readFileSync(dir + req.url));
    }).listen(process.env.PORT);`);
  fs.mkdirSync(path.join(root, 'media'));
  const made = await run('npm', ['install', '--package-lock-only', '--offline']);
  assert.equal(made.code, 0, made.output);

  const port = await freePort();
  settings = {
    // HOME is a temp folder here, and that is where Playwright would look for its browser.
    PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), '.cache/ms-playwright'),
    npm_config_prefix: path.resolve(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), '../..'),
    DATABASE_URL: 'postgres://live', TEST_DATABASE_URL: 'postgres://tests', MEDIA_DIR: path.join(root, 'media'),
    PUBLIC_URL: `http://127.0.0.1:${port}`, HEALTH_WAIT_SECONDS: '3', PAGE_WAIT_SECONDS: '5',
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
test('a deploy to an https address stops at settings while TRUST_PROXY is 0', async () => {
  for (const env of [{}, { TRUST_PROXY: '0' }]) {
    const result = await deploy({ PUBLIC_URL: 'https://blazetv.example', ...env });
    assertStopped(result, 'settings');
    assert.match(result.output, /TRUST_PROXY is 0, but PUBLIC_URL is https.*Set TRUST_PROXY in \.env to the number of proxies/);
  }
  const words = await deploy({ TRUST_PROXY: 'yes' });
  assertStopped(words, 'settings');
  assert.match(words.output, /TRUST_PROXY must be a whole number, not "yes"/);
});
test('a deploy notices a proxy in front of the live site while TRUST_PROXY is 0', async () => {
  const result = await deploy({ PROXY: 'nginx' });
  assertStopped(result, 'live check', { siteTouched: true });
  assert.match(result.output, /server: nginx\s+TRUST_PROXY is 0, but the live site answers through a proxy/i);
  const right = await deploy({ PROXY: 'nginx', TRUST_PROXY: '1' });
  assert.equal(right.code, 0, right.output);
});
test('a deploy never runs the tests on the live database', async () => {
  assertStopped(await deploy({ TEST_DATABASE_URL: settings.DATABASE_URL }), 'settings');
});
for (const [name, env] of Object.entries({
  'Playwright is': { npm_config_prefix: path.join(root, 'nothing-here') }, 'its browser is': { PLAYWRIGHT_BROWSERS_PATH: path.join(root, 'nothing-here') },
})) {
  test(`a deploy stops at settings and says what to install when ${name} missing`, async () => {
    const result = await deploy(env);
    assertStopped(result, 'settings');
    assert.match(result.output, /npm install -g playwright, then: playwright install/);
  });
}
for (const [name, count] of Object.entries({ 'no test files': '# tests 0\n# pass 0', 'only a few tests': 'ℹ tests 5000\nℹ pass 12\nℹ skipped 4988', 'no count at all': 'done' })) {
  test(`a deploy stops at the tests when there is ${name}`, async () => {
    const result = await deploy({ COUNT: count });
    assertStopped(result, 'tests');
    assert.match(result.output, /Only (0|12) tests ran and passed; at least \d+ should/);
  });
}
test('a deploy reads the count in the other way node prints it', async () => {
  const { code, output } = await deploy({ COUNT: '\u001b[34mℹ pass 5000\u001b[39m' });
  assert.equal(code, 0, output);
});
test('a deploy stops when the packages do not match the lock file', async () => {
  const good = read('package.json');
  put('extra/package.json', JSON.stringify({ name: 'extra', version: '1.0.0' }));
  put('package.json', good.replace('"devDependencies":{', '"devDependencies":{"extra":"file:extra",'));
  try { assertStopped(await deploy({}), 'install'); } finally { put('package.json', good); }
});
for (const [broken, step] of Object.entries({
  build: 'build', 'empty build': 'build', tests: 'tests', database: 'database', 'start-up': 'start-up', health: 'health check',
  'crash on load': 'smoke test', 'crash after the first answer': 'smoke test', 'crash the app hides behind a message': 'smoke test',
  'blank page': 'smoke test', 'menu above a blank page': 'smoke test', page: 'smoke test', script: 'smoke test', videos: 'smoke test', numbers: 'smoke test',
})) {
  test(`a deploy stops at "${step}" when this is broken: ${broken}`, async () => {
    const result = await deploy({ BREAK: broken });
    assertStopped(result, step);
    if (broken === 'start-up') assert.match(result.output, /made-up reason/);
    if (broken.startsWith('crash')) assert.match(result.output, /The app crashed in the browser: .*made-up crash/);
    if (broken.endsWith('blank page')) assert.match(result.output, /The page is blank in the browser/);
  });
}
test('a deploy stops when the restart fails', async () => {
  assertStopped(await deploy({ RESTART_COMMAND: 'exit 7' }), 'restart', { siteTouched: true });
});
test('a deploy stops when the live site does not come back', async () => {
  assertStopped(await deploy({ RESTART_COMMAND: 'true' }), 'live check', { siteTouched: true });
});
