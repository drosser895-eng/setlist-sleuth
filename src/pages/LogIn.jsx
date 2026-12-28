import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import AuthPage from '../components/AuthPage.jsx';
import { Field, FormError, PasswordField, useSubmit } from '../components/Form.jsx';
import { safeNext, useAuth, withNext } from '../lib/auth.jsx';
import { usePageTitle } from '../lib/usePageTitle.js';

export default function LogIn() {
  usePageTitle('Log in');
  const { user, signedIn } = useAuth();
  const next = safeNext(useSearchParams()[0].get('next'));
  const { busy, error, submit } = useSubmit(async ({ email, password }) => signedIn((await api.post('/auth/login', { email, password })).user));
  if (user) return <Navigate to={next} replace />;
  return (
    <AuthPage title="Log in">
      <form className="stack" onSubmit={submit}>
        <FormError error={error} fields={['email', 'password']} />
        <Field label="Email" name="email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" required error={error} />
        <PasswordField label="Password" name="password" minLength={1} autoComplete="current-password" error={error} />
        <button className="btn btn-wide" disabled={busy}>{busy ? 'Logging in' : 'Log in'}</button>
        <p><Link className="link" to="/forgot">Forgot your password?</Link></p>
        <p>New here? <Link className="link" to={withNext('/signup', next)}>Sign up free</Link></p>
      </form>
    </AuthPage>
  );
}
