import { api } from '../../api.js';
import { Field, FormError, useSubmit } from '../../components/Form.jsx';

/** On a video's own page: take it down, or put it back. */
export default function AdminVideo({ video, onChange }) {
  const up = ['live', 'review'].includes(video.status), down = ['removed', 'rejected'].includes(video.status);
  const { busy, error, submit } = useSubmit(async (f) => { await api.post(`/admin/videos/${video.id}/${up ? 'remove' : 'restore'}`, { reason: f.reason }); onChange(); });
  if (!up && !down) return null;
  return (
    <details className="admin-video">
      <summary>Admin</summary>
      <form className="stack" onSubmit={submit}>
        {up && <Field label="Why it comes down (the artist reads this)" name="reason" maxLength={500} error={error} />}
        <FormError error={error} fields={['reason']} />
        <button className={`btn btn-small ${up ? 'btn-red' : ''}`} disabled={busy}>{up ? 'Take this video down' : 'Put this video back'}</button>
      </form>
    </details>
  );
}
