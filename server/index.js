import { loadConfig } from './config.js';
import { createDb } from './db.js';
import { migrate } from './migrate.js';
import { createApp } from './app.js';
import { createMailer } from './lib/mailer.js';
import { startWorker } from './media/worker.js';
import { startContestMail } from './arena/contestmail.js';

const config = loadConfig();
const db = createDb(config.databaseUrl);
await migrate(db);
const mailer = createMailer(config);
const server = createApp({ db, config, mailer }).listen(config.port, (err) => {
  if (err) { console.error(`could not listen on port ${config.port}:`, err.message); process.exit(1); }
  console.log(`BlazeTV is running at ${config.publicUrl} (port ${config.port})`);
});
const worker = config.runWorker ? startWorker({ db, config }) : null;
const contestMail = mailer ? startContestMail({ db, config, mailer }) : null;

let stopping = false;
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => {
  if (stopping) process.exit(1);
  stopping = true;
  server.close();
  await Promise.all([worker?.stop(), contestMail?.stop()]);
  await db.close();
  process.exit(0);
});
