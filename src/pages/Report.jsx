import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { Field, FormError, useSubmit } from '../components/Form.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useApi } from '../lib/useApi.js';
import { usePageTitle } from '../lib/usePageTitle.js';

const REASONS = [
  ['copyright', 'It uses my work without permission'], ['sexual', 'Sexual content'], ['violence', 'Violence or someone in danger'],
  ['hate', 'Hate or bullying'], ['spam', 'Spam or a trick'], ['other', 'Something else'],
];
/** Finds what a pasted BlazeTV link points at. */
function fromLink(link) {
  const m = /\/(v|a)\/([\w-]+)/.exec(link ?? '');
  return m && { target: m[1] === 'v' ? 'video' : 'artist', targetId: m[2] };
}

export default function Report() {
  usePageTitle('Report something');
  const { site } = useAuth();
  const [params] = useSearchParams();
  const videoId = params.get('video'), handle = params.get('artist');
  const video = useApi(videoId ? `/videos/${videoId}` : null).data?.video;
  const artist = useApi(handle ? `/artists/${encodeURIComponent(handle)}` : null).data?.artist;
  const [reason, setReason] = useState('');
  const [done, setDone] = useState(false);
  const { busy, error, submit } = useSubmit(async (f) => {
    const what = videoId ? { target: 'video', targetId: videoId } : handle ? { target: 'artist', targetId: handle } : fromLink(f.link);
    if (!what) throw Object.assign(new Error('Paste the full link of the video or the artist page.'), { field: 'link' });
    const claimant = reason === 'copyright' ? { name: f['claimant.name'], email: f['claimant.email'], work: f['claimant.work'], statement: f['claimant.statement'] === 'on' } : undefined;
    await api.post('/reports', { ...what, reason, detail: f.detail, claimant });
    setDone(true);
    window.scrollTo(0, 0);
  });
  const about = video ? `"${video.title}" by ${video.artist.displayName}` : artist?.displayName;

  if (done) {
    return (
      <section className="band"><div className="narrow stack">
        <h1 className="big">Thank you</h1>
        <p className="lead">A person will look at your report. If it breaks our rules, we take it down.{reason === 'copyright' && ' We may write to the email you gave us if we need to know more.'}</p>
        <Link className="btn" to="/">Back to the videos</Link>
      </div></section>
    );
  }
  return (
    <section className="band">
      <form className="narrow stack" onSubmit={submit}>
        <h1 className="title">Report something</h1>
        <p className="lead">{about ? <>You're reporting <b>{about}</b>. </> : null}The person you report never learns who told us.</p>
        {!videoId && !handle && <Field label="Link to the video or artist page" name="link" inputMode="url" autoCapitalize="none" required error={error} hint="Open it, press Share, and paste the link here." />}
        <fieldset>
          <legend>What's wrong?</legend>
          {REASONS.map(([id, name]) => <label className="check" key={id}><input type="radio" name="reason" value={id} required checked={reason === id} onChange={() => setReason(id)} /><span>{name}</span></label>)}
        </fieldset>
        {reason === 'copyright' && (
          <>
            <p className="note">This is a formal takedown request. We need to know who you are and what is yours.</p>
            <Field label="Your full name" name="claimant.name" autoComplete="name" required error={error} />
            <Field label="Your email" name="claimant.email" type="email" autoComplete="email" required error={error} />
            <Field label="What work is yours, and where can we see it?" name="claimant.work" as="textarea" required maxLength={1000} error={error} />
            <label className="check"><input type="checkbox" name="claimant.statement" required /><span>What I say here is true. I own this work, or I'm allowed to speak for its owner, and I didn't give permission for this use.</span></label>
          </>
        )}
        <Field label={reason === 'copyright' ? 'Anything else (you can skip this)' : 'Tell us more (you can skip this)'} name="detail" as="textarea" maxLength={2000} error={error} hint="For example, the minute and second where it happens." />
        <FormError error={error} fields={['link', 'detail', 'claimant.name', 'claimant.email', 'claimant.work']} />
        <button className="btn btn-red btn-wide" disabled={busy}>{busy ? 'Sending' : 'Send report'}</button>
        {site?.contactEmail && <p>Or write to <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.</p>}
      </form>
    </section>
  );
}
