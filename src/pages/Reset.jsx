import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import AuthPage from '../components/AuthPage.jsx';
import { FormError, PasswordField, useSubmit } from '../components/Form.jsx';
import { toast } from '../components/Toast.jsx';
import { useAuth } from '../lib/auth.jsx';
import { usePageTitle } from '../lib/usePageTitle.js';

export default function Reset() {
  usePageTitle('Pick a new password');
  const { signedIn } = useAuth();
  const navigate = useNavigate();
  const [token] = useState(() => new URLSearchParams(window.location.search).get('token') ?? new URLSearchParams(window.location.hash.slice(1)).get('token'));
  // The secret link shouldn't stay in the address bar or the history.
  useEffect(() => { window.history.replaceState(window.history.state, '', '/reset'); }, []);
  const { busy, error, submit } = useSubmit(async ({ password }) => {
    await api.post('/auth/reset', { token, password });
    signedIn(null);
    toast('New password saved. Log in with it now.');
    navigate('/login', { replace: true });
  });
  if (!token) return <AuthPage title="This link is broken" lead="Open the whole link from your email, or ask for a new one."><Link className="btn" to="/forgot">Get a new link</Link></AuthPage>;
  return (
    <AuthPage title="Pick a new password">
      <form className="stack" onSubmit={submit}>
        <FormError error={error} fields={['password']} />
        <PasswordField label="New password" name="password" autoComplete="new-password" error={error} hint="At least 10 characters. Three random words work well." />
        <button className="btn btn-wide" disabled={busy}>{busy ? 'Saving' : 'Save new password'}</button>
        {error && error.field !== 'password' && <p><Link className="link" to="/forgot">Get a new link</Link></p>}
      </form>
    </AuthPage>
  );
}
