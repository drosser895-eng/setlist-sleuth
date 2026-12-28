import { useEffect, useState } from 'react';
import { providerName } from '../lib/format.js';
import { OutIcon, TipIcon } from './Icons.jsx';
import ShareButton from './ShareButton.jsx';
import Sheet from './Sheet.jsx';

/** artist: { handle, displayName, tipProviders }. Shows nothing if they have no links yet. */
export default function TipButton({ artist, className = '', shareProps }) {
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState(false);
  const [back, setBack] = useState(false);

  // The payment page opens beside this one. When the person returns, the sheet says so.
  useEffect(() => {
    if (!left) return;
    const returned = () => { if (document.visibilityState === 'visible') setBack(true); };
    document.addEventListener('visibilitychange', returned);
    window.addEventListener('focus', returned);
    return () => { document.removeEventListener('visibilitychange', returned); window.removeEventListener('focus', returned); };
  }, [left]);
  const close = () => { setOpen(false); setLeft(false); setBack(false); };

  if (!artist.tipProviders?.length) return null;
  return (
    <>
      <button type="button" className={`btn btn-red ${className}`} onClick={() => setOpen(true)}><TipIcon />Tip {artist.displayName}</button>
      <Sheet open={open} onClose={close} title={back ? 'Welcome back' : `Tip ${artist.displayName}`}>
        {back ? (
          <div className="stack">
            <p className="lead">If you sent a tip, it went straight to {artist.displayName}. Want to help some more? Send this to a friend.</p>
            <ShareButton {...shareProps} className="btn-wide" label="Share with a friend" />
            <button type="button" className="btn btn-soft btn-wide" onClick={close}>Keep watching</button>
          </div>
        ) : (
          <div className="stack">
            <p className="lead">Your money goes straight to {artist.displayName}. BlazeTV takes nothing.</p>
            <ul className="tip-list">
              {artist.tipProviders.map((p) => (
                <li key={p}><a className="btn btn-yellow btn-wide" href={`/go/tip/${artist.handle}/${p}`} target="_blank" rel="noopener" onClick={() => setLeft(true)}>{providerName(p)}<OutIcon size={20} /></a></li>
              ))}
            </ul>
            <p className="small quiet">You choose how much on their page. It opens in a new tab, and this one waits for you here.</p>
          </div>
        )}
      </Sheet>
    </>
  );
}
