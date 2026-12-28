import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api.js';
import { FormError, PasswordField, useSubmit } from '../../components/Form.jsx';
import Sheet from '../../components/Sheet.jsx';
import { toast } from '../../components/Toast.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { usePageTitle } from '../../lib/usePageTitle.js';

export default function Account() {
  usePageTitle('Account');
  const { user, signedIn } = useAuth();
  const navigate = useNavigate();
  const [closing, setClosing] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const leave = (message) => { navigate('/', { replace: true }); signedIn(null); toast(message); };

  const out = useSubmit(async () => { await api.post('/auth/logout'); leave('Logged out.'); });
  const change = useSubmit(async ({ current, next }) => {
    await api.post('/me/password', { current, next });
    setFormKey((n) => n + 1);
    toast('New password saved. Other phones and computers are logged out.');
  });
  const close = useSubmit(async ({ password }) => { await api.delete('/me', { password }); setClosing(false); leave('Your account is deleted.'); });

  return (
    <div className="stack narrow" style={{ '--gap': '28px' }}>
      <h1 className="title">Account</h1>
      <div className="stack"><p>Signed in as <b>{user.email}</b></p><FormError error={out.error} /><button type="button" className="btn btn-soft" disabled={out.busy} onClick={out.submit}>Log out</button></div>
      <form key={formKey} className="stack" onSubmit={change.submit}>
        <h2>Change your password</h2>
        <FormError error={change.error} fields={['current', 'next']} />
        <PasswordField label="Password you use now" name="current" minLength={1} autoComplete="current-password" error={change.error} />
        <PasswordField label="New password" name="next" autoComplete="new-password" error={change.error} hint="At least 10 characters. Three random words work well." />
        <button className="btn" disabled={change.busy}>{change.busy ? 'Saving' : 'Save new password'}</button>
      </form>
      <div className="stack"><h2>Delete your account</h2><p>This removes your account, your videos and your scores for good.</p><button type="button" className="btn btn-red" onClick={() => setClosing(true)}>Delete my account</button></div>
      <Sheet open={closing} onClose={() => setClosing(false)} title="Delete your account?">
        <form className="stack" onSubmit={close.submit}>
          <p className="lead">Your videos, scores and tip links go away and can't come back. Type your password if you're sure.</p>
          {user.isArtist && <p>Contests still running on your songs are called off, and finished ones keep their winners and scores.</p>}
          <p>If you placed in a finished contest, your place stays there without your name.</p>
          <FormError error={close.error} fields={['password']} />
          <PasswordField label="Password" name="password" minLength={1} autoComplete="current-password" error={close.error} />
          <button className="btn btn-red btn-wide" disabled={close.busy}>{close.busy ? 'Deleting' : 'Delete everything'}</button>
          <button type="button" className="btn btn-soft btn-wide" onClick={() => setClosing(false)}>Keep my account</button>
        </form>
      </Sheet>
    </div>
  );
}
