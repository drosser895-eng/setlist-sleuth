import { useId } from 'react';

/** The mark: a flame with a play button cut out of it. */
export function Mark({ size = 34, flame = 'var(--red)', play = 'var(--yellow)' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path fill={flame} d="M33 2c3 11 21 17 21 37a22 22 0 0 1-44 1c0-9 5-14 8-21 3 3 4 6 4 10 6-6 11-14 11-27Z" />
      <path fill={play} d="M25 29v23l19-11.5Z" />
    </svg>
  );
}

/** Printed halftone dots: the colour of the band above fading into this one. */
export function Halftone({ color }) {
  const id = useId();
  const radii = [6.2, 5.2, 4.1, 3, 1.9, 1];
  return (
    <svg className="halftone" height="54" width="100%" aria-hidden="true" focusable="false">
      <rect width="100%" height="6" style={{ fill: color }} />
      {radii.map((r, i) => (
        <g key={r}>
          <pattern id={`${id}${i}`} width="12" height="12" patternUnits="userSpaceOnUse" x={i % 2 ? 6 : 0} y={i * 9}><circle cx="6" cy="6" r={r} style={{ fill: color }} /></pattern>
          <rect y={i * 9} width="100%" height="12" fill={`url(#${id}${i})`} />
        </g>
      ))}
    </svg>
  );
}

const rays = Array.from({ length: 18 }, (_, i) => {
  const at = (deg) => `${(330 + 1500 * Math.cos((deg * Math.PI) / 180)).toFixed(1)} ${(330 + 1500 * Math.sin((deg * Math.PI) / 180)).toFixed(1)}`;
  return `M330 330 L${at(i * 20)} L${at(i * 20 + 9)}Z`;
}).join('');

/** The poster picture: a microphone on fire. Light comes from the left. */
export function BlazingMic({ className, withRays = true }) {
  const id = useId();
  return (
    <svg className={className} viewBox="0 0 640 640" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={`${id}h`}><circle cx="330" cy="330" r="118" /></clipPath>
        <clipPath id={`${id}b`}><path d="M392 425 L600 712 L520 760 L318 466Z" /></clipPath>
      </defs>
      {withRays && <path d={rays} style={{ fill: 'var(--amber)' }} />}
      <path style={{ fill: 'var(--red)' }} d="M208 440C120 372 122 268 176 196c10 26 24 40 44 46-22-92 26-168 104-222-2 58 22 88 58 116 14-22 16-44 10-70 72 52 108 118 98 196 18-8 28-22 34-42 36 92 10 172-74 226Q340 520 208 440Z" />
      <path style={{ fill: 'var(--pink)' }} d="M232 420c-54-52-52-120-14-168 8 20 20 30 38 34-10-66 18-116 70-154 2 46 26 74 60 98 12-14 16-30 14-48 44 42 62 92 52 144 12-4 22-12 28-24 14 54-6 98-56 128Q340 480 232 420Z" />
      <g clipPath={`url(#${id}b)`}>
        <path style={{ fill: 'var(--ink)' }} d="M392 425 L600 712 L520 760 L318 466Z" />
        <path style={{ fill: 'var(--blue)' }} d="M318 466 L520 760 L552 740 L346 450Z" />
      </g>
      <path style={{ fill: 'var(--blue)' }} d="M300 452 408 394 428 424 322 484Z" />
      <path style={{ fill: 'var(--yellow)' }} d="m310 466 106-58 6 9-106 58Z" />
      <circle cx="330" cy="330" r="118" style={{ fill: 'var(--ink)' }} />
      <g clipPath={`url(#${id}h)`} style={{ stroke: 'var(--paper)' }} strokeWidth="5" fill="none" opacity="0.9">
        {[-96, -64, -32, 0, 32, 64, 96].map((d) => <path key={d} d={`M${330 + d - 130} ${330 + d * 0.5 + 60}Q${330 + d * 0.9} ${330 + d * 0.9 - 24} ${330 + d + 130} ${330 + d * 0.5 - 60}`} transform={`translate(${-d * 0.4} ${d * 0.4})`} />)}
        {[-96, -64, -32, 0, 32, 64, 96].map((d) => <path key={d} d={`M${330 + d - 60} 200Q${330 + d * 1.2} 330 ${330 + d + 60} 460`} />)}
      </g>
      <path style={{ fill: 'var(--ink)' }} opacity="0.5" clipPath={`url(#${id}h)`} d="M420 230a118 118 0 0 1-150 210c80-10 150-90 150-210Z" />
      <path style={{ stroke: 'var(--yellow)' }} strokeWidth="12" strokeLinecap="round" fill="none" d="M232 330a98 98 0 0 1 58-90" />
    </svg>
  );
}
