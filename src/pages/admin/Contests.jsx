import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Field, FormError, useSubmit } from '../../components/Form.jsx';
import Sheet from '../../components/Sheet.jsx';
import { ErrorState, PageBones } from '../../components/States.jsx';
import { toast } from '../../components/Toast.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { count, dateTime } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

const DAY = 86_400_000;
/** The value a datetime box needs, in the admin's own time. */
const local = (when) => { const d = new Date(when); return new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const STATE = { upcoming: 'not started', open: 'open now', checking: 'being checked', closed: 'winners named', cancelled: 'cancelled' };
const FIELDS = ['title', 'videoId', 'startsAt', 'endsAt', 'sponsor', 'prize', 'rules'];

export default function Contests() {
  usePageTitle('Contests');
  const list = useApi('/admin/contests'), arena = useApi('/arena');
  const [open, setOpen] = useState(null);
  const [ending, setEnding] = useState(null);
  const saved = (message) => { setOpen(null); setEnding(null); toast(message); list.reload(); };
  if (list.error || arena.error) return <ErrorState error={list.error || arena.error} onRetry={() => { list.reload(); arena.reload(); }} what="the contests" />;
  if (!list.data || !arena.data) return <PageBones />;
  const { contests } = list.data, { playable } = arena.data;
  return (
    <>
      <div className="head"><h1 className="title">Contests</h1><button type="button" className="btn" onClick={() => setOpen({})}>New contest</button></div>
      {contests.length === 0 && <p className="lead">No contests yet. Pick a song people can play and make the first one.</p>}
      <ul className="lines">
        {contests.map((c) => (
          <li key={c.id}>
            <h2><Link to={`/arena/c/${c.id}`}>{c.title}</Link></h2>
            <p>{c.video ? c.video.title : 'The song was taken down'} · {dateTime(c.startsAt)} to {dateTime(c.endsAt)} · {STATE[c.state]} · {count(c.players, 'player')}</p>
            {c.note && <p>{c.note}</p>}
            {c.state === 'open' && c.roundsWaiting > 0 && <p>{count(c.roundsWaiting, 'round')} to check in <Link to="/admin">the list</Link>.</p>}
            {c.state === 'checking' && <p>Time is up. Nobody wins until you have checked the top places.</p>}
            {(c.state === 'checking' || c.state === 'closed') && <div className="row"><Link className={`btn btn-small${c.state === 'closed' ? ' btn-soft' : ''}`} to={`/admin/contests/${c.id}`}>{c.state === 'closed' ? 'See the top places' : 'Check the top places'}</Link></div>}
            {(c.state === 'open' || c.state === 'upcoming') && (
              <div className="row">
                <button type="button" className="btn btn-small" onClick={() => setOpen(c)}>Edit</button>
                {c.state === 'open' && <button type="button" className="btn btn-small btn-soft" onClick={() => setEnding({ contest: c, action: 'end' })}>End it now</button>}
                <button type="button" className="link" onClick={() => setEnding({ contest: c, action: 'cancel' })}>Cancel it</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Sheet open={Boolean(open)} onClose={() => setOpen(null)} title={open?.id ? 'Edit contest' : 'New contest'}>
        {open && <ContestForm contest={open} playable={playable} onSaved={() => saved('Saved.')} />}
      </Sheet>
      <Sheet open={Boolean(ending)} onClose={() => setEnding(null)} title={ending?.action === 'end' ? 'End this contest now?' : 'Cancel this contest?'}>
        {ending && <EndContest {...ending} onDone={() => saved(ending.action === 'end' ? 'The contest is over. Now check the top places.' : 'The contest is cancelled.')} />}
      </Sheet>
    </>
  );
}

function ContestForm({ contest: c, playable, onSaved }) {
  const { site } = useAuth();
  const songs = c.video && !playable.some((v) => v.id === c.video.id) ? [c.video, ...playable] : playable;
  const { busy, error, submit } = useSubmit(async (f) => {
    const body = { ...f, startsAt: new Date(f.startsAt).toISOString(), endsAt: new Date(f.endsAt).toISOString() };
    if (c.id) { if (f.startsAt === local(c.startsAt)) delete body.startsAt; await api.patch(`/admin/contests/${c.id}`, body); }
    else await api.post('/admin/contests', body);
    onSaved();
  });
  return (
    <form className="stack" onSubmit={submit}>
      <FormError error={error} fields={FIELDS} />
      <Field label="Name" name="title" defaultValue={c.title} minLength={3} maxLength={120} required error={error} />
      <Field label="Song" name="videoId" as="select" defaultValue={c.video?.id ?? ''} required error={error} hint={songs.length ? undefined : 'No song is ready for the Arena yet.'}>
        <option value="" disabled>Pick a song</option>
        {songs.map((v) => <option key={v.id} value={v.id}>{v.title} by {v.artist.displayName}</option>)}
      </Field>
      <div className="two">
        <Field label="Starts" name="startsAt" type="datetime-local" defaultValue={local(c.startsAt ?? Date.now())} required error={error} />
        <Field label="Ends" name="endsAt" type="datetime-local" defaultValue={local(c.endsAt ?? Date.now() + 7 * DAY)} required error={error} />
      </div>
      {site?.prizes ? (
        <>
          <Field label="Prize" name="prize" defaultValue={c.prize ?? ''} maxLength={200} error={error} hint="Leave empty for bragging rights only." />
          <Field label="Who gives the prize" name="sponsor" defaultValue={c.sponsor ?? ''} maxLength={120} error={error} />
        </>
      ) : <p className="note">Prizes are switched off until a lawyer has said yes to the contest rules.</p>}
      <Field label="Rules" name="rules" as="textarea" rows={8} defaultValue={c.rules} maxLength={10000} error={error} hint="Leave empty to use our standard rules." />
      <button className="btn btn-wide" disabled={busy}>{busy ? 'Saving' : c.id ? 'Save' : 'Create contest'}</button>
    </form>
  );
}

function EndContest({ contest, action, onDone }) {
  const { busy, error, submit } = useSubmit(async () => { await api.post(`/admin/contests/${contest.id}/${action}`); onDone(); });
  return (
    <div className="stack">
      <p className="lead">{action === 'end' ? `"${contest.title}" stops now. Then you check the top places and name the winners.` : `"${contest.title}" stops, nobody wins, and its page says it was cancelled.`} You can't undo this.</p>
      <FormError error={error} />
      <button type="button" className="btn btn-red btn-wide" disabled={busy} onClick={submit}>{action === 'end' ? 'End it now' : 'Cancel the contest'}</button>
    </div>
  );
}
