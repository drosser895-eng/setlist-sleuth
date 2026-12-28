import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Field, FormError, useSubmit } from '../../components/Form.jsx';
import { toast } from '../../components/Toast.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { PROVIDERS } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

/** Artists may type just their name there, or paste the whole link. */
const fullLink = (provider, typed) => (/\/|\.(com|me|app)\b/i.test(typed) ? typed : PROVIDERS[provider].base + typed.replace(/^[@$]/, ''));

export default function Tips() {
  usePageTitle('Tip links');
  const { user, setUser } = useAuth();
  const [typed, setTyped] = useState(() => Object.fromEntries(user.tipLinks.map((l) => [l.provider, l.url.replace(/^https:\/\/(www\.)?/, '')])));
  const { busy, error, submit } = useSubmit(async () => {
    const links = Object.entries(typed).filter(([, v]) => v.trim()).map(([provider, v]) => ({ provider, url: fullLink(provider, v.trim()) }));
    const { user: next } = await api.put('/me/tip-links', { links });
    setUser(next);
    toast(links.length ? 'Saved. Fans can tip you now.' : 'Saved. The Tip button is off.');
  });
  return (
    <form className="stack narrow" onSubmit={submit}>
      <h1 className="title">Where should tips go?</h1>
      <p className="lead">Add a place you already get paid. Your videos then show a Tip button that sends fans straight there. BlazeTV never sees or keeps any of it.</p>
      <FormError error={error} fields={Object.keys(PROVIDERS)} />
      {Object.entries(PROVIDERS).map(([id, p]) => (
        <div key={id} className="tip-row">
          <Field label={p.name} name={id} value={typed[id] ?? ''} onChange={(e) => setTyped({ ...typed, [id]: e.target.value })} placeholder={p.example}
            autoCapitalize="none" autoCorrect="off" spellCheck="false" inputMode="url" maxLength={200} error={error} />
          {user.tipLinks.some((l) => l.provider === id) && <a className="link small" href={user.tipLinks.find((l) => l.provider === id).url} target="_blank" rel="noopener noreferrer">Check that it opens your page</a>}
        </div>
      ))}
      <button className="btn btn-wide" disabled={busy}>{busy ? 'Saving' : 'Save tip links'}</button>
      <p className="quiet">Leave a box empty if you don't use it. <Link to={`/a/${user.handle}`}>See your page</Link></p>
    </form>
  );
}
