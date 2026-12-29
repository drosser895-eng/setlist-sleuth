import { ErrorState, PageBones } from '../../components/States.jsx';
import { dateTime } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

export default function Audit() {
  usePageTitle('History');
  const { data, error, reload } = useApi('/admin/audit?limit=200');
  if (error) return <ErrorState error={error} onRetry={reload} what="the history" />;
  if (!data) return <PageBones />;
  return (
    <>
      <h1 className="title">History</h1>
      <p>Everything admins did, and every contest that changed because someone left, newest first. Nothing here can be changed or deleted.</p>
      {data.entries.length === 0 && <p className="lead">Nothing yet.</p>}
      <ul className="lines">
        {data.entries.map((e) => (
          <li key={e.id}>
            <b>{e.action.replace('.', ' ')}</b> by {e.admin ? `@${e.admin}` : 'the site itself, or an account that is gone'} <span className="quiet">{dateTime(e.at)}</span>
            <details><summary>Details</summary><pre className="code small">{e.target}{'\n'}{JSON.stringify(e.detail, null, 2).replaceAll('\\n', '\n')}</pre></details>
          </li>
        ))}
      </ul>
    </>
  );
}
