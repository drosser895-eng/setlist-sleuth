import { useEffect, useState } from 'react';
import Sheet from './Sheet.jsx';

let show = () => {};
/** toast('Link copied.') shows a short message. toast({ link }) opens a panel to copy the link by hand. */
export const toast = (what) => { if (what) show({ ...(typeof what === 'string' ? { message: what } : what), at: Date.now() }); };

export function Toasts() {
  const [current, setCurrent] = useState(null);
  useEffect(() => { show = setCurrent; return () => { show = () => {}; }; }, []);
  useEffect(() => {
    if (!current?.message) return;
    const timer = setTimeout(() => setCurrent(null), 5000);
    return () => clearTimeout(timer);
  }, [current]);
  return (
    <>
      <div className="toasts" role="status">{current?.message && <p key={current.at}>{current.message}</p>}</div>
      <Sheet open={Boolean(current?.link)} onClose={() => setCurrent(null)} title="Copy this link">
        <div className="stack">
          <p className="lead">It's selected for you. Copy it, then paste it anywhere to share.</p>
          <input className="input" readOnly aria-label="Link to share" value={current?.link ?? ''} ref={(el) => el?.setAttribute('autofocus', '')} onFocus={(e) => e.target.select()} />
        </div>
      </Sheet>
    </>
  );
}
