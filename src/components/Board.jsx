import { number, percent } from '../lib/format.js';

/** Top scores. me is the player's own best row, shown under the list when it isn't in it. */
export default function Board({ rows, me, empty = 'Nobody is on the board yet. First place is open.' }) {
  if (!rows.length) return <p className="board-empty">{empty}</p>;
  const mine = (r) => me && r.handle === me.handle;
  const line = (r) => (
    <tr key={r.handle ?? `left ${r.rank}`} data-me={mine(r) || undefined}>
      <td className="board-rank">{r.rank}</td>
      <td><b>{r.displayName}</b>{mine(r) && <span className="tag">You</span>}{r.handle && <span className="small quiet">@{r.handle}</span>}</td>
      <td className="board-num">{number(r.score)}<span className="small quiet">{percent(r.accuracy)}</span></td>
    </tr>
  );
  return (
    <table className="board">
      <thead><tr><th scope="col">Place</th><th scope="col">Player</th><th scope="col" className="board-num">Score</th></tr></thead>
      <tbody>{rows.map(line)}{me && !rows.some(mine) && line(me)}</tbody>
    </table>
  );
}
