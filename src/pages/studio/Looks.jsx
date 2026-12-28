import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LOOKS } from '../../../shared/arena/looks.js';
import { CheckIcon } from '../../components/Icons.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { number } from '../../lib/format.js';
import { chooseLook, chosenLook } from '../../lib/look.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

export default function Looks() {
  usePageTitle('Arena looks');
  const { user } = useAuth();
  const [current, setCurrent] = useState(() => chosenLook(user.looks));
  return (
    <div className="stack">
      <h1 className="title">Arena looks</h1>
      <p className="lead">Score high in the Arena to open new colors for the game. They can't be bought or sold. {user.bestScore > 0 ? `Your best score is ${number(user.bestScore)}.` : <Link to="/arena">Play your first ranked round</Link>}</p>
      <ul className="looks">
        {LOOKS.map((look) => {
          const owned = user.looks.includes(look.id);
          return (
            <li key={look.id}>
              <button type="button" disabled={!owned} aria-pressed={current === look.id} onClick={() => { chooseLook(look.id); setCurrent(look.id); }}>
                <LookPicture palette={look.palette} />
                <b>{look.name}</b>
                <span className="small">{!owned ? `Score ${number(look.minScore)} to open` : current === look.id ? <><CheckIcon size={18} />Using this one</> : 'Use this one'}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function LookPicture({ palette: p }) {
  return (
    <svg viewBox="0 0 120 150" aria-hidden="true">
      <path fill={p.top} d="M0 0h120v75H0z" /><path fill={p.bottom} d="M0 75h120v75H0z" />
      <path stroke={p.line} strokeWidth="3" d="M8 122h104" />
      {p.lanes.map((c, i) => <g key={i} fill={c}><circle cx={24 + i * 36} cy={122} r="13" /><circle cx={24 + i * 36} cy={[28, 74, 48][i]} r="9" /></g>)}
    </svg>
  );
}
