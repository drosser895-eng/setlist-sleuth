import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import AuthPage from '../components/AuthPage.jsx';
import { Field, FormError, useSubmit } from '../components/Form.jsx';
import { useAuth } from '../lib/auth.jsx';
import { usePageTitle } from '../lib/usePageTitle.js';

export default function Forgot() {
  usePageTitle('Forgot your password');
  const { site } = useAuth();
  const [sentTo, setSentTo] = useState(null);
  const { busy, error, submit } = useSubmit(async ({ email }) => { await api.post('/auth/reset-request', { email }); setSentTo(email); });

  if (site && !site.mail) {
    return (
      <AuthPage title="Get back in">
        <p className="lead">{site.contactEmail
          ? <>We can't send emails by ourselves yet, so a person will help you. Write to <a href={`mailto:${site.contactEmail}?subject=${encodeURIComponent('I forgot my BlazeTV password')}`}>{site.contactEmail}</a> from the email you signed up with, and we'll reply with a link to pick a new password.</>
          : "We can't send emails yet, so we can't reset passwords from this page. Ask the person who runs this site for a reset link."}</p>
        <p><Link className="link" to="/login">Back to log in</Link></p>
      </AuthPage>
    );
  }
  if (sentTo) {
    return (
      <AuthPage title="Check your email">
        <p className="lead">If {sentTo} has an account, a link to pick a new password is on its way. It can take a few minutes. Look in your spam folder too.</p>
        <button type="button" className="btn btn-soft" onClick={() => setSentTo(null)}>Try another email</button>
      </AuthPage>
    );
  }
  return (
    <AuthPage title="Forgot your password?" lead="It happens. Type your email and we'll send you a link to pick a new one.">
      <form className="stack" onSubmit={submit}>
        <FormError error={error} fields={['email']} />
        <Field label="Email" name="email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" required error={error} />
        <button className="btn btn-wide" disabled={busy}>{busy ? 'Sending' : 'Send me the link'}</button>
        <p><Link className="link" to="/login">Back to log in</Link></p>
      </form>
    </AuthPage>
  );
}
