import { useEffect, useRef, useState } from 'react';
import { number } from '../lib/format.js';

const H = 150, TOP = 12, BASE = H - 24, LEFT = 40, RIGHT = 10;
const dayName = (day) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
/** A round top for the scale that splits into two whole-number steps. */
function niceTop(max) {
  for (let step = 1; ; step *= 10) for (const m of [2, 4, 6, 10]) if (m * step >= max) return m * step;
}

/** One line for one count, day by day. `at` is the day being pointed at, shared by all charts on the page. */
export default function DayChart({ days, field, label, color, at, onAt }) {
  const box = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const last = days.length - 1;
  const top = niceTop(Math.max(1, ...days.map((d) => d[field])));
  const x = (i) => LEFT + (i / last) * (width - LEFT - RIGHT);
  const y = (n) => BASE - (n / top) * (BASE - TOP);
  const line = days.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d[field]).toFixed(1)}`).join('');
  const point = at ?? last;
  const pick = (e) => {
    const r = box.current.getBoundingClientRect();
    onAt(Math.max(0, Math.min(last, Math.round(((e.clientX - r.left - LEFT) / (width - LEFT - RIGHT)) * last))));
  };
  const key = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -last, End: last }[e.key];
    if (step) { e.preventDefault(); onAt(Math.max(0, Math.min(last, point + step))); }
  };
  return (
    <figure className="chart">
      <figcaption><b>{label}</b><span aria-live="polite">{point === last ? 'Today so far' : dayName(days[point].day)}: <b>{number(days[point][field])}</b></span></figcaption>
      <div ref={box} className="chart-box" tabIndex={0} role="group" aria-label={`${label}, day by day. Use the arrow keys to read each day.`}
        onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => onAt(null)} onKeyDown={key} onBlur={() => onAt(null)}>
        {width > 0 && (
          <svg width={width} height={H} aria-hidden="true">
            {[0, top / 2, top].map((n) => <g key={n}><path d={`M${LEFT} ${y(n) + 0.5}H${width - RIGHT}`} className="chart-grid" /><text x={LEFT - 8} y={y(n) + 4} textAnchor="end">{number(n)}</text></g>)}
            <path d={`${line}L${x(last)} ${BASE}L${LEFT} ${BASE}Z`} style={{ fill: color }} opacity="0.12" />
            <path d={line} fill="none" style={{ stroke: color }} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {at !== null && <path d={`M${x(at)} ${TOP}V${BASE}`} className="chart-cross" />}
            <circle cx={x(point)} cy={y(days[point][field])} r="5" style={{ fill: color, stroke: 'var(--paper)' }} strokeWidth="2" />
            <text x={LEFT} y={H - 4}>{dayName(days[0].day)}</text>
            <text x={width - RIGHT} y={H - 4} textAnchor="end">Today</text>
          </svg>
        )}
      </div>
    </figure>
  );
}
