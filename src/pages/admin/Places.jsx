import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { FormError, useSubmit } from '../../components/Form.jsx';
import Sheet from '../../components/Sheet.jsx';
import { ErrorState, Missing, PageBones } from '../../components/States.jsx';
import { toast } from '../../components/Toast.jsx';
import { count, date, dateTime, number, percent } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import Item from './Item.jsx';

const ms = (n) => `${n.toFixed(1)} ms`;
const EDGE = 100;                       // ms drawn above and below the beat
const DECIDED = { none: ['Not checked yet'], flagged: ['We set this one aside', 'bad'], cleared: ['Cleared by a person', 'good'] };
const ODD = { no: 'Nothing odd', 'a little': 'A little odd, not enough to set it aside', very: 'Very odd' };

/** One contest: its top 10 places with what a person needs to judge them, and the button that names the winners. */
export default function Places() {
  const { id } = useParams();
  const { data, error, reload } = useApi(`/admin/contests/${id}/places`);
  const [naming, setNaming] = useState(false);
  usePageTitle(data ? `Check ${data.contest.title}` : 'Check the top places');
  if (error?.status === 404) return <Missing title="No contest here"><Link to="/admin/contests">See all contests</Link></Missing>;
  if (error) return <ErrorState error={error} onRetry={reload} what="the top places" />;
  if (!data) return <PageBones />;
  const { contest, places, toCheck, playing, canName } = data, { state } = contest;
  return (
    <>
      <p><Link to="/admin/contests">All contests</Link></p>
      <h1 className="title">{contest.title}</h1>
      <p className="lead">{state === 'closed' ? 'The winners are named.'
        : state !== 'checking' ? `This contest is ${state === 'open' ? `still open until ${dateTime(contest.endsAt)}` : state === 'upcoming' ? 'not open yet' : 'cancelled'}, so there are no winners to name.`
          : toCheck > 0 ? `Nobody wins until a person has cleared the first three places. ${count(toCheck, 'place')} still ${toCheck === 1 ? 'needs' : 'need'} your answer.`
            : playing > 0 ? 'Someone is still finishing a round. Wait a minute, then load this page again.'
              : places.length ? 'The first three places are cleared. You can name the winners.' : 'Nobody got on the board. You can finish the contest without a winner.'} <Link to={`/arena/c/${contest.id}`}>See the public page</Link></p>
      {state === 'checking' && <button type="button" className="btn places-name" disabled={!canName} onClick={() => setNaming(true)}>Name the winners</button>}
      <Guide />
      <ol className="places">{places.map((p) => <Place key={p.round?.id ?? `left ${p.rank}`} place={p} onDone={reload} />)}</ol>
      <Sheet open={naming} onClose={() => setNaming(false)} title="Name the winners?">
        {naming && <Name contest={contest} places={places} onDone={() => { setNaming(false); toast('The winners are named.'); reload(); }} />}
      </Sheet>
    </>
  );
}

function Guide() {
  return (
    <details className="note guide" open>
      <summary>How to tell a person from a program</summary>
      <dl className="facts">
        <dt>The picture</dt>
        <dd>Each dot is one hit, from the start of the song on the left to its end on the right. The line is the beat. Higher is earlier, lower is later, up to {EDGE} ms each way. Red marks at the bottom are missed notes.</dd>
        <dt>A person</dt>
        <dd>Hits are spread by about 12 to 50 ms. (That range is our estimate until we have measured real players.) The dots make an uneven cloud, with a few misses. The cloud may drift slowly up or down as they get tired. Their rounds are not much alike: usually less than half.</dd>
        <dt>A program</dt>
        <dd>A spread under 10 ms is rare even for drummers. Under 6 ms is steadier than we believe any person can be. Look for dots in rows, waves, steps or a straight line. Look for rounds that are more than 70% alike, or a brand new account that is near the top from its first round.</dd>
        <dt>What the numbers can't tell you</dt>
        <dd><b>A program that copies a person looks just like a person here.</b> Timing alone can't show the difference. Before you give anyone a prize, ask them to play a round live with you, or to film their hands while they play.</dd>
      </dl>
    </details>
  );
}

function Place({ place: p, onDone }) {
  const { round, player } = p;
  if (!round) return <li className="queue-item"><div className="stack"><h2>{p.rank}. Someone who left</h2><p>They scored {number(p.score)} and deleted their account later. There is nothing to check.</p></div></li>;
  const [label, tone] = DECIDED[round.review];
  return (
    <Item onDone={onDone} path={`/admin/rounds/${round.id}`} yes={round.review !== 'cleared' && ['clear', 'Clear']} no={['refuse', 'Refuse']} ask="Why? Only admins see this.">
      <h2>{p.rank}. {p.displayName}</h2>
      <p><Link to={`/admin/users?q=${p.handle}`}>@{p.handle}</Link> <span className="tag" data-tone={tone}>{label}</span></p>
      {round.reason && <p className="alert">{round.reason}</p>}
      <Timing errors={round.errors} />
      <dl className="place-facts">
        <dt>Score</dt><dd>{number(p.score)}</dd>
        <dt>Accuracy</dt><dd>{percent(p.accuracy)}</dd>
        {round.spread !== null && <><dt>Spread of the hits</dt><dd>{ms(round.spread)}</dd><dt>On average</dt><dd>{ms(Math.abs(round.average))} {round.average < 0 ? 'early' : 'late'}</dd></>}
        <dt>Our timing check</dt><dd>{round.odd === 'a little' && round.review === 'flagged' ? 'A little odd' : ODD[round.odd]}</dd>
        <dt>Rounds in this contest</dt><dd>{number(player.here)}</dd>
        <dt>Most alike to this one</dt><dd>{player.alike === null ? 'No other round to compare' : `${Math.round(player.alike * 100)}%`}</dd>
        <dt>All their rounds</dt><dd>{number(player.rounds)}{player.refused > 0 && `, ${number(player.refused)} refused`}{player.flagged > 0 && `, ${number(player.flagged)} waiting for a check`}</dd>
        <dt>Account made</dt><dd>{date(player.joinedAt)}, {accountAge(player.joinedAt, p.at)}</dd>
        <dt>Played</dt><dd>{dateTime(p.at)}</dd>
      </dl>
    </Item>
  );
}

function accountAge(joined, played) {
  const days = Math.floor((new Date(played) - new Date(joined)) / 86_400_000);
  return days < 1 ? 'the same day' : `${count(days, 'day')} before`;
}

/** Every hit as a dot: left to right through the song, up is early and down is late. A small line at the bottom is a missed note. */
function Timing({ errors }) {
  if (!errors) return <p className="quiet">This round was played before we saved the timing, so there is no picture.</p>;
  const x = (i) => 4 + (i + 0.5) * 312 / errors.length;
  return (
    <svg className="timing" viewBox="0 0 320 120" role="img" aria-label="How early or late each hit was, from the start of the song to the end">
      <path d="M0 55h320" className="timing-beat" />
      {errors.map((e, i) => (e === null ? <path key={i} d={`M${x(i)} 113v7`} className="timing-miss" /> : <circle key={i} cx={x(i)} cy={55 + Math.max(-EDGE, Math.min(EDGE, e)) / 2} r="2.4" />))}
    </svg>
  );
}

function Name({ contest, places, onDone }) {
  const { busy, error, submit } = useSubmit(async () => { await api.post(`/admin/contests/${contest.id}/close`); onDone(); });
  return (
    <div className="stack">
      {places.length ? <ol className="winners">{places.slice(0, 3).map((p) => <li key={p.rank}><b>{p.rank}. {p.displayName ?? 'Someone who left'}</b> with {number(p.score)}</li>)}</ol> : <p className="lead">Nobody got on the board, so nobody wins.</p>}
      <p>Everyone can see this straight away. If you refuse one of these rounds later, the contest goes back to being checked when someone you haven't checked moves up.</p>
      <FormError error={error} />
      <button type="button" className="btn btn-wide" disabled={busy} onClick={submit}>{places.length ? 'Name the winners' : 'Finish without a winner'}</button>
    </div>
  );
}
