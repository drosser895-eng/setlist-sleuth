import { useEffect, useState } from 'react';

const two = (n) => String(n).padStart(2, '0');
/** Time left until `to`, in big blocks. Calls onEnd once when it reaches zero. */
export default function Countdown({ to, onEnd }) {
  const [now, setNow] = useState(Date.now());
  const left = Math.max(0, new Date(to) - now);
  const over = left === 0;
  useEffect(() => {
    if (over) { onEnd?.(); return; }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [over]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = Math.floor(left / 1000);
  const parts = [[Math.floor(s / 86400), 'days'], [Math.floor(s / 3600) % 24, 'hours'], [Math.floor(s / 60) % 60, 'min'], [s % 60, 'sec']];
  return (
    <span className="countdown" role="timer">
      {parts.map(([n, name], i) => (i === 0 && n === 0 ? null : <span key={name}><b>{i ? two(n) : n}</b><small>{name}</small></span>))}
    </span>
  );
}
