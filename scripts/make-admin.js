// Gives an existing account the admin role: npm run make-admin -- <handle or email>
import { createDb } from '../server/db.js';
import { audit } from '../server/lib/audit.js';

const who = (process.argv[2] || '').trim().replace(/^@/, '').toLowerCase();
if (!who) { console.error('Usage: npm run make-admin -- <handle or email>'); process.exit(1); }
if (!process.env.DATABASE_URL) { console.error('DATABASE_URL is not set. See .env.example.'); process.exit(1); }

const db = createDb(process.env.DATABASE_URL, { max: 1 });
try {
  const user = await db.tx(async (tx) => {
    const row = await tx.one("update users set role='admin' where (lower(handle)=$1 or lower(email)=$1) and banned_at is null returning id, handle", [who]);
    if (!row) return null;
    await tx.query('update visitors set is_test=true where user_id=$1', [row.id]);      // staff never count in public numbers
    await audit(tx, null, 'user.make-admin', `user:${row.id}`, { handle: row.handle, from: 'command line' });
    return row;
  });
  if (user) console.log(`@${user.handle} is now an admin.`);
  else { console.error(`No open account matches "${who}". Sign up on the site first, then run this again.`); process.exitCode = 1; }
} catch (err) {
  console.error('That did not work:', err.message);
  process.exitCode = 1;
} finally { await db.close(); }
