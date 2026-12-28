// Runs the server and Vite together for local work: npm run dev, then open http://localhost:5173
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
if (fs.existsSync(path.join(root, '.env'))) process.loadEnvFile(path.join(root, '.env'));

const env = {
  DATABASE_URL: 'postgres://blaze:blaze@localhost:5432/blaze_dev',
  PUBLIC_URL: 'http://localhost:5173',                 // Vite sends /api, /media and /go on to the server
  ...process.env,
  PORT: '8080',
};
const children = [['--watch', 'server/index.js'], ['node_modules/vite/bin/vite.js']]
  .map((args) => spawn(process.execPath, args, { cwd: root, env, stdio: 'inherit' }));

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill('SIGTERM');
}
for (const child of children) child.on('exit', (code) => stop(code ?? 1));      // one without the other is no use
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => stop(0));
