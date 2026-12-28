import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Field, FormError, useSubmit } from '../../components/Form.jsx';
import { toast } from '../../components/Toast.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { usePageTitle } from '../../lib/usePageTitle.js';

export default function Profile() {
  usePageTitle('Your page');
  const { user, setUser } = useAuth();
  const { busy, error, submit } = useSubmit(async ({ displayName, bio }) => { setUser((await api.patch('/me', { displayName, bio })).user); toast('Saved.'); });
  return (
    <form className="stack narrow" onSubmit={submit}>
      <h1 className="title">Your page</h1>
      <p>Your handle is <b>@{user.handle}</b>.{user.isArtist && <> <Link to={`/a/${user.handle}`}>See your page</Link></>}</p>
      <FormError error={error} fields={['displayName', 'bio']} />
      <Field label="Artist or player name" name="displayName" defaultValue={user.displayName} maxLength={50} required error={error} hint="Shown on your videos and next to your scores." />
      <Field label="About you" name="bio" as="textarea" defaultValue={user.bio} maxLength={500} error={error} hint="A line or two is plenty." />
      <button className="btn btn-wide" disabled={busy}>{busy ? 'Saving' : 'Save'}</button>
    </form>
  );
}
