import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { FormError } from '../../components/Form.jsx';
import Sheet from '../../components/Sheet.jsx';
import { ErrorState, PageBones } from '../../components/States.jsx';
import { toast } from '../../components/Toast.jsx';
import { count, date } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

export default function Users() {
  usePageTitle('People');
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const { data, error, reload, setData } = useApi(`/admin/users?q=${encodeURIComponent(q)}`);
  const [link, setLink] = useState(null);
  const changed = (user) => setData((d) => ({ ...d, users: d.users.map((u) => (u.id === user.id ? user : u)) }));
  return (
    <>
      <h1 className="title">People</h1>
      <form className="search-box" role="search" onSubmit={(e) => { e.preventDefault(); setParams({ q: new FormData(e.currentTarget).get('q') }); }}>
        <input className="input" type="search" name="q" key={q} defaultValue={q} aria-label="Handle, name or email" placeholder="Handle, name or email" />
      </form>
      {error ? <ErrorState error={error} onRetry={reload} what="the list" /> : !data ? <PageBones /> : (
        <>
          <p className="quiet">{count(data.total, 'person', 'people')}{data.total > data.users.length && `, showing the newest ${data.users.length}`}</p>
          <ul className="lines">{data.users.map((u) => <Person key={u.id} user={u} onChange={changed} onLink={(l) => setLink({ ...l, handle: u.handle })} />)}</ul>
        </>
      )}
      <Sheet open={Boolean(link)} onClose={() => setLink(null)} title="Link for a new password">
        {link && <div className="stack">
          <p>Send this to @{link.handle} only, after you're sure it's really them. It works once, for one hour.</p>
          <p className="code">{link.url}</p>
          <button type="button" className="btn btn-wide" onClick={() => navigator.clipboard.writeText(link.url).then(() => toast('Copied.'), () => toast('Select the link and copy it.'))}>Copy the link</button>
        </div>}
      </Sheet>
    </>
  );
}

function Person({ user: u, onChange, onLink }) {
  const [failed, setFailed] = useState(null);
  const run = async (action) => {
    setFailed(null);
    try { const r = await api.post(`/admin/users/${u.handle}/${action}`); if (r.user) { onChange(r.user); toast('Done.'); } else onLink(r); }
    catch (err) { setFailed(err); }
  };
  return (
    <li>
      <h2>{u.videoCount > 0 ? <Link to={`/a/${u.handle}`}>{u.displayName}</Link> : u.displayName} <span className="quiet">@{u.handle}</span></h2>
      <p>{u.email} · joined {date(u.createdAt)} · {count(u.videoCount, 'video')}</p>
      <p className="row">{u.role === 'admin' && <span className="tag">Admin</span>}{u.isTest && <span className="tag">Test account, not counted</span>}{u.bannedAt && <span className="tag" data-tone="bad">Banned</span>}</p>
      <FormError error={failed} />
      <div className="row">
        {u.role !== 'admin' && <button type="button" className="link" onClick={() => run(u.bannedAt ? 'unban' : 'ban')}>{u.bannedAt ? 'Let back in' : 'Ban'}</button>}
        <button type="button" className="link" onClick={() => run(u.isTest ? 'unmark-test' : 'mark-test')}>{u.isTest ? 'Count this account' : 'Mark as test'}</button>
        {!u.bannedAt && <button type="button" className="link" onClick={() => run('reset-link')}>New password link</button>}
      </div>
    </li>
  );
}
