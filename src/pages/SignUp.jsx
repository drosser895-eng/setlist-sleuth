import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import AuthPage from '../components/AuthPage.jsx';
import { Field, FormError, PasswordField, useSubmit } from '../components/Form.jsx';
import { toast } from '../components/Toast.jsx';
import { safeNext, useAuth, withNext } from '../lib/auth.jsx';
import { usePageTitle } from '../lib/usePageTitle.js';

const why = (next) => (/^\/arena/.test(next) ? 'Get your scores on the board. You go straight back to the game.'
  : next.startsWith('/studio/upload') ? 'Then put your first video up. You go straight there.'
  : 'Save your scores, enter contests and put up your own videos.');

export default function SignUp() {
  usePageTitle('Sign up');
  const { user, signedIn } = useAuth();
  const next = safeNext(useSearchParams()[0].get('next'));
  const [handle, setHandle] = useState('');
  const { busy, error, submit } = useSubmit(async ({ email, password, over13 }) => {
    const r = await api.post('/auth/signup', { email, password, handle, over13: over13 === 'on' });
    signedIn(r.user);
    toast(`You're in, @${r.user.handle}. Welcome.`);
  });
  if (user) return <Navigate to={next} replace />;
  return (
    <AuthPage title="Sign up free" lead={why(next)}>
      <form className="stack" onSubmit={submit}>
        <FormError error={error} fields={['email', 'handle', 'password', 'over13']} />
        <Field label="Email" name="email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" required error={error} hint="Only for getting back in. We never show it." />
        <Field label="Pick a name" name="handle" value={handle} onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, '').slice(0, 24))}
          autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck="false" minLength={3} maxLength={24} required error={error} hint="3 to 24 letters or numbers. People see it next to your scores and videos." />
        <PasswordField label="Password" name="password" autoComplete="new-password" error={error} hint="At least 10 characters. Three random words work well." />
        <div className="field">
          <label className="check"><input type="checkbox" name="over13" required /><span>I'm 13 or older, and I agree to the <Link to="/terms" target="_blank">terms</Link> and <Link to="/privacy" target="_blank">privacy notice</Link>.</span></label>
          {error?.field === 'over13' && <span className="wrong" role="alert">{error.message}</span>}
        </div>
        <button className="btn btn-wide" disabled={busy}>{busy ? 'Signing you up' : 'Sign up'}</button>
        <p>Been here before? <Link className="link" to={withNext('/login', next)}>Log in</Link></p>
      </form>
    </AuthPage>
  );
}
