import { useEffect } from 'react';

/** Calls refresh every `ms` while on, and only while the person is looking. */
export function useLive(refresh, ms, on = true) {
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, ms);
    return () => clearInterval(timer);
  }, [refresh, ms, on]);
}
