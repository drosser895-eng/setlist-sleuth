import { Link, useParams } from 'react-router-dom';
import Board from '../components/Board.jsx';
import { prizeLine } from '../components/ContestTicket.jsx';
import Countdown from '../components/Countdown.jsx';
import ShareButton from '../components/ShareButton.jsx';
import { ErrorState, Missing, PageBones } from '../components/States.jsx';
import { Poster } from '../components/Video.jsx';
import { useAuth, withNext } from '../lib/auth.jsx';
import { count, dateTime, number } from '../lib/format.js';
import { useApi } from '../lib/useApi.js';
import { useLive } from '../lib/useLive.js';
import { usePageTitle } from '../lib/usePageTitle.js';

export default function Contest() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data, error, reload } = useApi(`/arena/contests/${id}`);
  usePageTitle(data?.contest.title);
  useLive(reload, 15_000, data?.contest.state === 'open');
  if (error?.status === 404) return <Missing title="No contest here">The link may be old. Look in the Arena for contests that are open.</Missing>;
  if (error) return <div className="band"><ErrorState error={error} onRetry={reload} what="this contest" /></div>;
  if (!data) return <PageBones />;
  const { contest, board, me, triesLeft } = data;
  const { video, state } = contest;
  const practice = video && `/arena/play/${video.id}`;
  const [winner, second, third] = contest.winners ?? [];

  return (
    <>
      <header className="band on-red contest-head">
        {video && <div className="contest-pic"><Poster video={video} eager /></div>}
        <div className="stack">
          <h1 className="big">{contest.title}</h1>
          {!video && state !== 'cancelled' && <p className="lead">The song this contest was played on was taken down. The results stay.</p>}
          {video && <p className="lead">Play <Link to={`/v/${video.id}`}>{video.title}</Link> by <Link to={`/a/${video.artist.handle}`}>{video.artist.displayName}</Link>. The highest score wins.</p>}
          {state === 'open' && <p className="contest-clock"><span>Ends in</span><Countdown to={contest.endsAt} onEnd={reload} /></p>}
          {state === 'upcoming' && <p className="contest-clock"><span>Starts in</span><Countdown to={contest.startsAt} onEnd={reload} /></p>}
          {state === 'closed' && <p className="lead"><b>{winner ? `${winner.displayName} won with ${number(winner.score)}.` : 'This contest is over. Nobody got on the board.'}</b>{second && ` ${second.displayName} came second${third ? ` and ${third.displayName} came third` : ''}.`}</p>}
          {state === 'checking' && <p className="lead"><b>Being checked.</b> Time is up, and nobody has won yet.</p>}
          {state === 'cancelled' && <p className="alert">{contest.note ?? 'This contest was called off.'}{video && ' You can still play the song for fun.'}</p>}
          <div className="row">
            {video && state === 'open' && (triesLeft === 0
              ? <><p className="alert">You've used today's tries. Your best score stays on the board, and you get new tries tomorrow.</p><Link className="btn btn-wide-phone" to={practice}>Practice this song</Link></>
              : <Link className="btn btn-wide-phone" to={`${practice}?contest=${contest.id}`}>{me ? 'Play again' : 'Play now, free'}</Link>)}
            {video && state !== 'open' && <Link className="btn btn-wide-phone" to={practice}>{state === 'upcoming' ? 'Practice this song' : 'Play it for fun'}</Link>}
            <ShareButton className="btn-paper" title={contest.title} text={`Beat my score in ${contest.title} on BlazeTV`} path={`/arena/c/${contest.id}`} target="contest" targetId={contest.id} />
          </div>
          {state === 'open' && user && triesLeft > 0 && <p>You have {count(triesLeft, 'try', 'tries')} left today. Your best one counts.</p>}
          {state === 'open' && user === null && <p>You can try it without signing up. <Link to={withNext('/signup', `/arena/c/${contest.id}`)}>Sign up free</Link> to get on the board.</p>}
        </div>
      </header>
      <div className="band contest-body">
        <section>
          <h2 className="title">{state === 'closed' ? 'Final board' : state === 'checking' ? 'Board' : state === 'cancelled' ? 'Board when it stopped' : 'Live board'}</h2>
          {state === 'checking' && <p className="note">Provisional: we check the top scores before we name a winner.</p>}
          <Board rows={board} me={me} empty={['checking', 'closed', 'cancelled'].includes(state) ? 'Nobody is on the board.' : undefined} />
        </section>
        <section className="stack">
          <h2 className="title">Good to know</h2>
          <dl className="facts">
            <dt>Cost</dt><dd>Free. There is nothing to buy, and paying can't help you win.</dd>
            {state !== 'cancelled' && <><dt>The winner gets</dt><dd>{prizeLine(contest)[0].toUpperCase() + prizeLine(contest).slice(1)}.</dd></>}
            <dt>How scores are checked</dt><dd>Your phone sends your taps, never a score. Our server plays them back against the song and works out the score itself. A person checks the top scores before anyone is named a winner.</dd>
            <dt>Open</dt><dd>{dateTime(contest.startsAt)} to {dateTime(contest.endsAt)}, your time</dd>
          </dl>
          <h3>Rules</h3>
          <p className="pre">{contest.rules}</p>
          <p><Link to="/rules">Rules for every contest</Link></p>
        </section>
      </div>
    </>
  );
}
