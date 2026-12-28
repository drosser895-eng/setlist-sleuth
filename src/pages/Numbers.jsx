import { useState } from 'react';
import { Link } from 'react-router-dom';
import '../styles/numbers.css';
import DayChart from '../components/DayChart.jsx';
import { ErrorState, PageBones } from '../components/States.jsx';
import { count, date, dateTime, number } from '../lib/format.js';
import { useApi } from '../lib/useApi.js';
import { useLive } from '../lib/useLive.js';
import { usePageTitle } from '../lib/usePageTitle.js';

const CHARTS = [['viewers', 'People watching', 'var(--blue)'], ['players', 'People playing', 'var(--red)'], ['tipClicks', 'Tip links opened', 'var(--ink)']];
const split = (n) => `${number(n.signedInPlayers)} signed in, ${count(n.guestPlayers, 'guest')}.`;
const longDay = (day) => date(`${day}T12:00:00`);

export default function Numbers() {
  usePageTitle('Live numbers');
  const { data, error, reload } = useApi('/numbers');
  const [at, setAt] = useState(null);
  useLive(reload, 60_000);
  if (error) return <div className="band"><ErrorState error={error} onRetry={reload} what="the numbers" /></div>;
  if (!data) return <PageBones />;
  const { week, total, days, definitions: how, startedAt } = data;
  const started = Boolean(startedAt);
  const Figure = ({ n, one, name, note }) => <li>{typeof n === 'number' ? <span className="figure-n">{number(n)}</span> : n}<b>{n === 1 ? one : name}</b><span className="small quiet">{note}</span></li>;

  return (
    <>
      <header className="band on-yellow numbers-head">
        <h1 className="big">Live numbers</h1>
        <p className="lead">Every number here is counted, never guessed. {started ? `Counting started on ${longDay(startedAt)}.` : 'Counting starts when the first person watches a video.'}</p>
        <p className="small">Counted {dateTime(data.updatedAt)}, your time</p>
      </header>

      <section className="band">
        <h2 className="title">This week</h2>
        <p>{how.week}</p>
        <ul className="figures figures-big">
          <Figure n={week.viewers} one="person watched" name="people watched" note={how.viewers} />
          <Figure n={week.players} one="person played" name="people played" note={`${split(week)} ${how.players}`} />
          <Figure n={week.returnRate === null ? <span className="figure-n figure-words">Too soon to say</span> : <span className="figure-n">{Math.round(week.returnRate * 100)}%</span>} name="of last week's players came back" note={week.returnRate === null ? how.returnRate : `${number(week.returningPlayers)} of them. ${how.returnRate}`} />
          <Figure n={week.tipClicks} one="tip link opened" name="tip links opened" note={how.tipClicks} />
        </ul>
      </section>

      <section className="band numbers-days">
        <h2 className="title">Day by day</h2>
        {days.length < 2 ? (
          <div className="state"><p>{started ? `Counting started on ${longDay(startedAt)}. ` : 'Nothing to draw yet. '}The line starts once there are two days to compare, and grows to show the last 90.</p><Link className="btn" to="/">Watch something</Link></div>
        ) : (
          <>
            <div className="charts">{CHARTS.map(([field, label, color]) => <DayChart key={field} {...{ days, field, label, color, at }} onAt={setAt} />)}</div>
            <details className="numbers-table">
              <summary>See it as a table</summary>
              <div className="scroll"><table>
                <thead><tr><th scope="col">Day</th>{CHARTS.map(([f, label]) => <th scope="col" key={f}>{label}</th>)}</tr></thead>
                <tbody>{[...days].reverse().map((d) => <tr key={d.day}><td>{longDay(d.day)}</td>{CHARTS.map(([f]) => <td key={f}>{number(d[f])}</td>)}</tr>)}</tbody>
              </table></div>
            </details>
          </>
        )}
      </section>

      <section className="band on-pink">
        <h2 className="title">Since the start</h2>
        <ul className="figures">
          <Figure n={total.artists} one="artist" name="artists" note={how.artists} />
          <Figure n={total.videos} one="video" name="videos" note={how.videos} />
          <Figure n={total.views} one="view" name="views" note={how.views} />
          <Figure n={total.players} one="player" name="players" note={`${split(total)} ${how.guestPlayers}`} />
          <Figure n={total.rounds} one="round played" name="rounds played" note={how.rounds} />
          <Figure n={total.tipClicks} one="tip link opened" name="tip links opened" note={how.tipClicks} />
          <Figure n={total.shares} one="share" name="shares" note={how.shares} />
        </ul>
      </section>
      <section className="band"><div className="prose"><h2>How we count</h2><p>{how.counting}</p><p>{how.person}</p></div></section>
    </>
  );
}
