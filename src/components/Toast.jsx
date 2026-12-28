import { useEffect, useState } from 'react';

let show = () => {};
/** toast('Link copied.') shows a short message near the thumb. */
export const toast = (message) => { if (message) show({ message, at: Date.now() }); };

export function Toasts() {
  const [current, setCurrent] = useState(null);
  useEffect(() => { show = setCurrent; return () => { show = () => {}; }; }, []);
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setCurrent(null), 5000);
    return () => clearTimeout(timer);
  }, [current]);
  return <div className="toasts" role="status">{current && <p key={current.at}>{current.message}</p>}</div>;
}
