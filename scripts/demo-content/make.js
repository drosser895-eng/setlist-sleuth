/**
 * Makes BlazeTV's demo songs and videos from code.
 *   node scripts/demo-content/make.js [--out media/demo-content] [--only sunday-crates,mango-tax] [--force]
 * Needs ffmpeg and Chrome or Chromium on this computer. Finished files are kept, so a second run is quick.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { TRACKS } from './tracks.js';
import { render, wav } from './mix.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const FPS = 30;
const TAIL = 2.2;
const PORTRAIT = new Set(['slow-elevator']);

if (!isMainThread) { await fs.writeFile(workerData.file, wav(render(TRACKS[workerData.slug]()))); parentPort.postMessage('done'); }

const makeSound = (slug, file) => new Promise((ok, no) => {
  const worker = new Worker(new URL(import.meta.url), { workerData: { slug, file } });
  worker.once('message', ok); worker.once('error', no);
});

function findChrome() {
  const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'];
  const places = [process.env.CHROME_PATH, ...(process.env.PATH || '').split(path.delimiter).flatMap((dir) => names.map((n) => path.join(dir, n))),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'];
  const found = places.find((p) => p && existsSync(p));
  if (!found) throw new Error('Chrome or Chromium is needed to draw the videos. Install it, or set CHROME_PATH to where it is.');
  return found;
}

function run(command, args, options = {}) {
  const child = spawn(command, args, { stdio: ['pipe', 'ignore', 'pipe'], ...options });
  let log = ''; child.stderr.on('data', (d) => { log = (log + d).slice(-3000); });
  child.stdin.on('error', () => {});                     // the exit code below tells the story
  const finished = new Promise((ok, no) => {
    child.on('error', no);
    child.on('exit', (code) => (code === 0 ? ok() : no(new Error(`${path.basename(command)} stopped (${code}): ${log}`))));
  });
  return { child, finished };
}

/** Opens the drawing page in a hidden Chrome and passes the finished JPEG frames to write(). */
export async function drawFrames({ slug, times, write }) {
  const [width, height] = PORTRAIT.has(slug) ? [720, 1280] : [1280, 720];
  const job = JSON.stringify({ cues: TRACKS[slug]().cues(), width, height, times });
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'demo-content-'));
  let settle; const finished = new Promise((ok, no) => { settle = { ok, no }; });
  finished.catch(() => {});
  const server = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    const reply = (type, data) => { res.writeHead(200, { 'content-type': type }); res.end(data); };
    if (req.method === 'POST') {
      try { if (req.url === '/frames') await write(body); reply('text/plain', 'ok'); } catch (err) { settle.no(err); res.writeHead(500).end(); }
      if (req.url === '/done') settle.ok();
      if (req.url === '/failed') settle.no(new Error(`${slug}: ${body}`));
    } else if (req.url === '/job') reply('application/json', job);
    else if (/^\/[a-z-]+\.js$/.test(req.url)) reply('text/javascript', await fs.readFile(path.join(here, 'draw', req.url)));
    else reply('text/html', '<script type="module" src="/stage.js"></script>');
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const chrome = run(findChrome(), ['--headless', '--disable-gpu', '--no-first-run', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio', '--hide-scrollbars', '--disable-background-timer-throttling', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, `http://127.0.0.1:${server.address().port}/`]);
  chrome.finished.then(() => settle.no(new Error('Chrome closed before the video was drawn')), settle.no);
  try { await finished; } finally {
    chrome.child.kill(); await chrome.finished.catch(() => {});
    server.closeAllConnections(); server.close();
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}

async function makeVideo(slug, file) {
  const song = TRACKS[slug](), work = `${file}.work`;
  await fs.mkdir(work, { recursive: true });
  const sound = makeSound(slug, path.join(work, 'sound.wav'));
  sound.catch(() => {});
  const frames = Math.floor((song.end + TAIL) * FPS);
  const encode = run('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'fast', '-tune', 'animation', '-b:v', '1050k',
    '-maxrate', '3500k', '-bufsize', '7000k', '-pix_fmt', 'yuv420p', '-g', String(FPS * 2), '-threads', '2', path.join(work, 'picture.mp4')]);
  encode.finished.catch(() => {});
  await drawFrames({ slug, times: Array.from({ length: frames }, (_, i) => i / FPS),
    write: (data) => new Promise((ok, no) => { encode.finished.catch(no); encode.child.stdin.write(data, (err) => (err ? no(err) : ok())); }) });
  encode.child.stdin.end();
  await Promise.all([encode.finished, sound]);
  // Without aac_pns 0, ffmpeg swaps some drum hits for noise, and now and then one comes out as a loud click.
  await run('ffmpeg', ['-y', '-v', 'error', '-i', path.join(work, 'picture.mp4'), '-i', path.join(work, 'sound.wav'), '-c:v', 'copy', '-c:a', 'aac', '-aac_pns', '0', '-b:a', '160k', '-shortest', '-movflags', '+faststart',
    '-metadata', `title=${song.title} (demo)`, path.join(work, 'done.mp4')]).finished;
  await fs.rename(path.join(work, 'done.mp4'), file);
  await fs.rm(work, { recursive: true, force: true });
}

/** Makes whichever files are missing or older than the code. Returns [{ slug, title, file }]. */
export async function makeAll({ out = 'media/demo-content', only = Object.keys(TRACKS), force = false, log = console.log } = {}) {
  await fs.mkdir(out, { recursive: true });
  const shared = ['song.js', 'synth.js', 'mix.js', 'tracks.js', 'make.js', 'draw/kit.js', 'draw/stage.js'];
  const jobs = only.map((slug) => ({ slug, title: TRACKS[slug]().title, file: path.resolve(out, `${slug}.mp4`) }));
  const queue = [...jobs];
  const worker = async () => {
    for (let job; (job = queue.shift());) {
      const newest = Math.max(...await Promise.all([...shared, `draw/${job.slug}.js`].map(async (f) => (await fs.stat(path.join(here, f))).mtimeMs)));
      const made = await fs.stat(job.file).catch(() => null);
      if (!force && made && made.mtimeMs > newest) { log(`${job.title}: already made`); continue; }
      const start = Date.now();
      await makeVideo(job.slug, job.file);
      log(`${job.title}: made in ${Math.round((Date.now() - start) / 1000)} s, ${((await fs.stat(job.file)).size / 1e6).toFixed(1)} MB`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(3, os.availableParallelism() - 1)) }, worker));
  return jobs;
}

if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const option = (name) => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
  const only = option('--only')?.split(',');
  const unknown = only?.find((slug) => !TRACKS[slug]);
  if (unknown) { console.error(`There's no song called "${unknown}". Pick from: ${Object.keys(TRACKS).join(', ')}`); process.exit(1); }
  try { await makeAll({ out: option('--out'), only, force: process.argv.includes('--force') }); } catch (err) { console.error(err.message); process.exit(1); }
}
