import { useId, useState } from 'react';

/** Runs an async submit once at a time and keeps the server's message for the right box. */
export function useSubmit(run) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const submit = async (event) => {
    event?.preventDefault?.();
    if (busy) return;
    const form = event?.currentTarget;
    setBusy(true); setError(null);
    try { await run(form instanceof HTMLFormElement ? Object.fromEntries(new FormData(form)) : undefined); }
    catch (err) {
      setError(err);
      if (err.field) form?.elements?.[err.field]?.focus?.();
    } finally { setBusy(false); }
  };
  return { busy, error, submit, setError };
}

export function Field({ label, name, hint, error, as: Tag = 'input', children, ...props }) {
  const id = useId();
  const wrong = error?.field === name ? error.message : null;
  const described = [hint && `${id}h`, wrong && `${id}e`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <Tag id={id} name={name} className="input" aria-invalid={wrong ? true : undefined} aria-describedby={described} {...props}>{children}</Tag>
      {wrong && <span className="wrong" id={`${id}e`} role="alert">{wrong}</span>}
      {hint && <span className="hint" id={`${id}h`}>{hint}</span>}
    </div>
  );
}
/** The message that belongs to no single box. */
export function FormError({ error, fields = [] }) {
  if (!error || fields.includes(error.field)) return null;
  return <p className="alert" role="alert">{error.message}</p>;
}
export function PasswordField(props) {
  const [shown, setShown] = useState(false);
  return (
    <div className="password">
      <Field type={shown ? 'text' : 'password'} minLength={10} maxLength={200} required autoCapitalize="none" autoCorrect="off" spellCheck="false" {...props} />
      <button type="button" className="password-show" aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}<span className="sr"> password</span></button>
    </div>
  );
}
