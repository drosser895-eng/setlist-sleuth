const REMIND_MS = 3 * 86_400_000, AGAIN_MS = 3_600_000, LOOK_EVERY_MS = 60_000, MAX_TRIES = 5, STOP_WAIT_MS = 3000;

/** Contests waiting for a person at $1, next to every admin. After three days it's time for the reminder. */
const WAITING_SQL = `select c.id as contest_id, u.id as user_id, date_trunc('milliseconds', coalesce(c.reopened_at, c.ends_at)) as since,
    case when coalesce(c.reopened_at, c.ends_at) <= $1::timestamptz - $2 * interval '1 millisecond' then 'reminder' else 'first' end as kind
  from contests c cross join users u
  where c.status = 'scheduled' and c.ends_at <= $1 and u.role = 'admin' and u.banned_at is null`;
/** An email that surely didn't get through is tried again after an hour. */
const TRY_AGAIN_SQL = `not m.done and m.tries < $3 and m.tried_at <= $1::timestamptz - $4 * interval '1 millisecond'`;

const WORDS = {
  first: (c) => [`Check the top places: ${c.title}`, `The contest "${c.title}" is over. Nobody wins until a person has checked the top places. That person can be you.`],
  reminder: (c) => [`Still waiting for you: ${c.title}`, `The contest "${c.title}" has been waiting for 3 days or more. The players still don't know who won, because nobody has checked the top places and named the winners.`],
};

/**
 * Tells every admin about the contests that wait for them: once when the wait begins, and once more after three days.
 * Each email is written down before it goes out, so two servers or a restart can't send it twice. If we can't tell
 * whether one got through, we don't send it again: the reminder and the admin list are still there.
 */
export async function mailAdmins({ db, config, mailer, clock = Date }, { stopped = () => false } = {}) {
  const now = new Date(clock.now());
  const due = await db.many(`select w.contest_id, w.user_id from (${WAITING_SQL}) w left join contest_mails m using (contest_id, user_id, since, kind)
    where m.done is null or (${TRY_AGAIN_SQL})`, [now, REMIND_MS, MAX_TRIES, AGAIN_MS]);
  for (const { contest_id: contestId, user_id: userId } of due) {
    if (stopped()) return;
    const mail = await db.one(`insert into contest_mails as m (contest_id, user_id, since, kind, tried_at) select w.*, $1::timestamptz from (${WAITING_SQL}) w where w.contest_id = $5 and w.user_id = $6
      on conflict (contest_id, user_id, since, kind) do update set done = true, tries = m.tries + 1, tried_at = $1 where ${TRY_AGAIN_SQL} returning m.*`,
      [now, REMIND_MS, MAX_TRIES, AGAIN_MS, contestId, userId]);
    if (!mail) continue;                                             // another server took it, or the winners were just named
    const { title, email, display_name: name } = await db.one('select c.title, u.email, u.display_name from contests c, users u where c.id = $1 and u.id = $2', [contestId, userId]);
    const [subject, what] = WORDS[mail.kind]({ title });
    try {
      await mailer.sendMail({ to: email, subject, text: `Hi ${name},\n\n${what}\n\nLook at them here:\n\n${config.publicUrl}/admin/contests/${contestId}\n\nYou get this email because you are an admin of BlazeTV.\n` });
    } catch (err) {
      console.error(`could not email an admin about contest ${contestId}:`, err.message);
      if (neverSent(err)) await db.query('update contest_mails set done = false where contest_id = $1 and user_id = $2 and since = $3 and kind = $4', [contestId, userId, mail.since, mail.kind]);
    }
  }
}

/** The mail server said no, or we never reached it. After any other trouble the email may have got through. */
const neverSent = (err) => Boolean(err.responseCode) || err.syscall === 'connect' || err.code === 'EDNS';

/** Looks once a minute. Trouble with mail is only written to the log. */
export function startContestMail(ctx) {
  let running = null, stopping = false;
  const look = () => { running ??= mailAdmins(ctx, { stopped: () => stopping }).catch((err) => console.error('could not look for contests to email about:', err.message)).finally(() => { running = null; }); };
  const timer = setInterval(look, LOOK_EVERY_MS);
  look();
  return { async stop() { stopping = true; clearInterval(timer); await Promise.race([running, new Promise((ok) => setTimeout(ok, STOP_WAIT_MS))]); } };
}
