import { Link } from 'react-router-dom';
import { count, dateTime } from '../lib/format.js';
import Countdown from './Countdown.jsx';
import { Poster } from './Video.jsx';

/** Finishes the sentence "The winner gets ...". */
export const prizeLine = (contest) => (contest.prize
  ? `${contest.prize}${contest.sponsor ? `, given by ${contest.sponsor}` : ''}`
  : 'bragging rights and first place on this board for good');

/** One contest as a ticket: what, how long, what you win, and the way in. */
export default function ContestTicket({ contest, level: H = 'h2' }) {
  const open = contest.state === 'open';
  return (
    <article className="ticket">
      <div className="ticket-pic"><Poster video={contest.video} /></div>
      <div className="ticket-words">
        <p className="ticket-kind">{open ? 'Contest open now' : contest.state === 'upcoming' ? `Starts ${dateTime(contest.startsAt)}` : contest.state === 'checking' ? 'Being checked' : contest.state === 'closed' ? 'Contest finished' : 'Contest cancelled'}</p>
        <H className="title"><Link to={`/arena/c/${contest.id}`}>{contest.title}</Link></H>
        <p>{contest.video.title} by {contest.video.artist.displayName}</p>
        <p className="small">Free to enter. {(open || contest.state === 'upcoming') && `The winner gets ${prizeLine(contest)}.`} {contest.state === 'checking' && 'We check the top scores before we name a winner.'} {contest.players > 0 && `${count(contest.players, 'player')}${contest.state === 'open' ? ' so far' : ''}.`}</p>
      </div>
      <div className="ticket-stub">
        {open && <><span className="small">Ends in</span><Countdown to={contest.endsAt} /></>}
        <Link className="btn" to={`/arena/c/${contest.id}`}>{open ? 'Take a shot' : contest.state === 'checking' ? 'See the board' : contest.state === 'closed' ? 'See who won' : 'Look inside'}</Link>
      </div>
    </article>
  );
}
