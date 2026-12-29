import { useState } from 'react';
import { api } from '../../api.js';
import { Field, FormError, useSubmit } from '../../components/Form.jsx';
import { toast } from '../../components/Toast.jsx';

/** One thing to decide: a yes, or a no that asks why. Leave out yes when that was said already. */
export default function Item({ path, yes, no, ask, onDone, children }) {
  const [asking, setAsking] = useState(false);
  const run = async (action, reason) => { await api.post(`${path}/${action}`, { reason }); toast('Done.'); onDone(); };
  const agree = useSubmit(() => run(yes[0]));
  const refuse = useSubmit((f) => run(no[0], f.reason));
  return (
    <li className="queue-item">
      <div className="stack">{children}</div>
      <FormError error={agree.error} />
      {asking ? (
        <form className="stack" onSubmit={refuse.submit}>
          <Field label={ask} name="reason" as="textarea" maxLength={500} autoFocus error={refuse.error} hint="You can leave it empty." />
          <FormError error={refuse.error} fields={['reason']} />
          <div className="row"><button className="btn btn-red" disabled={refuse.busy}>{no[1]}</button><button type="button" className="link" onClick={() => setAsking(false)}>Go back</button></div>
        </form>
      ) : <div className="row">{yes && <button type="button" className="btn" disabled={agree.busy} onClick={agree.submit}>{yes[1]}</button>}<button type="button" className="btn btn-paper" onClick={() => setAsking(true)}>{no[1]}</button></div>}
    </li>
  );
}
