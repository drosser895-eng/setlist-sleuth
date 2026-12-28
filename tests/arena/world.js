import { startTestServer } from '../helpers.js';
import { rng } from '../../shared/arena/score.js';
import { RoundSession } from '../../src/arena/session.js';

/** A chart with a note about every half second. */
export const beatsFor = (durationMs, gap = 480) => { const out = []; for (let t = 2000, i = 0; t <= durationMs - 1000; t += gap + (i++ % 3) * 37) out.push([t, 50]); return out; };

export async function startWorld(options = {}) {
  const time = { ms: Date.UTC(2027, 0, 15, 12, 0, 0) };
  const t = await startTestServer({ clock: { now: () => time.ms }, ...options });
  return Object.assign(t, {
    time, forward: (ms) => { time.ms += ms; },
    /** A live video with a chart, straight into the database: uploading has its own tests. */
    async song(artist, { durationMs = 20_000, beats = beatsFor(durationMs) } = {}) {
      const { id } = await t.db.one(`insert into videos(user_id,title,status,rights_confirmed_at,size_bytes,duration_ms,arena_ready,published_at,playable_at)
        values ($1,'Night Drive','live',now(),1000,90000,true,now(),now()) returning id`, [artist.user.id]);
      await t.db.query('insert into charts(video_id,version,clip_start_ms,duration_ms,beats) values ($1,1,0,$2,$3)', [id, durationMs, JSON.stringify(beats)]);
      return id;
    },
    async contest(videoId, { from = -3600_000, to = 3600_000, prize = null } = {}) {
      return (await t.db.one(`insert into contests(title,video_id,rules,prize,starts_at,ends_at) values ('Friday Night',$1,'Be kind.',$2,$3,$4) returning id`,
        [videoId, prize, new Date(time.ms + from), new Date(time.ms + to)])).id;
    },
    round: (client, videoId, contestId) => client.post('/api/arena/rounds', { videoId, ...(contestId ? { contestId } : {}) }),
  });
}

/** The web app's api object, talking through a test client. drop(path) returning true loses the answer after the server got it. */
export const apiFor = (client, { drop = () => false } = {}) => ({
  async post(path, body) {
    const r = await client.post(`/api${path}`, body);
    if (drop(path)) throw Object.assign(new Error('offline'), { status: 0 });
    if (r.status >= 400) throw Object.assign(new Error(r.body.error.message), { status: r.status, code: r.body.error.code });
    return r.body;
  },
});

/** What a person would do with these notes. wobble: spread of timing in ms, offset: always early or late, miss: chance to miss. */
export function person({ seed = 1, wobble = 18, offset = 5, miss = 0.03 } = {}) {
  const r = rng(seed), gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  return ([t, lane]) => (r() < miss ? null : [Math.round(t + offset + gauss() * wobble), lane]);
}

/**
 * Plays a round the way the phone does, moving the test clock along with the song.
 * Returns { answer, session }; answer is the server's reply to finish, or null if the round was over.
 */
export async function play(world, client, { videoId, contestId, how = person(), api = apiFor(client), late = 200, onFrame } = {}) {
  const made = await world.round(client, videoId, contestId);
  if (made.status !== 201) throw new Error(JSON.stringify(made.body));
  const messages = [], session = new RoundSession(api, made.body, { onOver: (m) => messages.push(m) });
  await session.start();
  world.forward(late);                                             // the sound starts a moment after the server's clock
  const planned = []; let seen = 0;
  for (let t = 0; t <= made.body.durationMs && !session.over; t += 50) {
    for (; seen < session.notes.length; seen++) { const tap = how(session.notes[seen]); if (tap) planned.push(tap); }
    planned.sort((a, b) => a[0] - b[0]);
    while (planned.length && planned[0][0] <= t) { const [at, lane] = planned.shift(); session.tap(at, lane); }
    session.tick(t);
    if (onFrame) await onFrame(t, session);
    if (session.sending && !onFrame) await session.sending;
    world.forward(50);
  }
  return { answer: await session.finish(), session, messages, roundId: made.body.roundId };
}
