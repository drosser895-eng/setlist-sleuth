import { useEffect, useRef, useState } from 'react';
import { Link, useBlocker, useSearchParams } from 'react-router-dom';
import { FormError } from '../../components/Form.jsx';
import { CheckIcon, UploadIcon } from '../../components/Icons.jsx';
import ShareButton from '../../components/ShareButton.jsx';
import Sheet from '../../components/Sheet.jsx';
import VideoFields, { readVideoFields } from '../../components/VideoFields.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { fileSize } from '../../lib/format.js';
import { statusOf } from '../../lib/status.js';
import { uploadVideo } from '../../lib/upload.js';
import { useApi } from '../../lib/useApi.js';
import { useLive } from '../../lib/useLive.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

export default function Upload() {
  usePageTitle('Upload a video');
  const { user, site, refresh } = useAuth();
  const resumeId = useSearchParams()[0].get('resume');
  const mine = useApi(resumeId ? '/me/videos' : null);
  const unfinished = mine.data?.videos.find((v) => v.id === resumeId && v.status === 'uploading');
  const [file, setFile] = useState(null);
  const [sent, setSent] = useState(null);                 // fraction while sending, else null
  const [error, setError] = useState(null);
  const [video, setVideo] = useState(null);
  const started = useRef(null);                            // the video on the server, once it has one
  const stop = useRef(null);
  const [paused, setPaused] = useState(null);              // how far it got before a pause or an error
  const sending = sent !== null;

  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => {
    if (!sending) return;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [sending]);
  const blocker = useBlocker(sending);
  const leaving = blocker.state === 'blocked';
  useEffect(() => { if (leaving && !sending) blocker.proceed(); }, [leaving, sending]);       // it finished while we were asking

  const send = async (event) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const fields = unfinished || started.current ? undefined : { ...readVideoFields(form), rightsConfirmed: form.rights === 'on' };
    stop.current = new AbortController();
    let at = paused ?? 0;
    setError(null); setSent(at);
    try {
      const done = await uploadVideo({
        file, fields, signal: stop.current.signal, resumeId: started.current ?? unfinished?.id,
        onProgress: (p) => { started.current = p.id; at = p.sentBytes / p.totalBytes; setSent(at); },
      });
      setVideo(done); refresh();
    } catch (err) {
      if (err.name !== 'AbortError') setError(err);
    }
    setSent(null); setPaused(at);
  };

  const startOver = () => { setVideo(null); setFile(null); setPaused(null); started.current = null; };

  if (video) return <Sent video={video} user={user} onStartOver={startOver} />;
  const again = Boolean(unfinished || started.current);
  return (
    <form className="stack narrow" onSubmit={send}>
      <h1 className="title">{unfinished ? `Carry on with "${unfinished.title}"` : 'Upload a video'}</h1>
      {unfinished && <p className="lead">Pick the same file. We start where it stopped, so nothing is sent twice.</p>}
      {resumeId && mine.data && !unfinished && <p className="note">That upload is already finished. <Link to="/studio">See your videos</Link>, or start a new one here.</p>}

      <label className="drop" data-has={file ? true : undefined}>
        <input type="file" accept="video/*,.mkv,.mov,.mp4,.webm" required disabled={sending} onChange={(e) => { setFile(e.target.files[0] ?? null); setError(null); }} />
        <UploadIcon size={40} />
        <span className="drop-words"><b>{file ? file.name : 'Pick your video'}</b>
          <span>{file ? `${fileSize(file.size)}. Tap to pick another.` : site?.maxUploadBytes ? `Up to ${fileSize(site.maxUploadBytes)} and ${site.maxVideoMinutes} minutes` : 'From your phone or computer'}</span></span>
      </label>

      <fieldset className="stack" disabled={sending} hidden={again && !error?.field}>
        {!unfinished && <>
          <VideoFields error={error} />
          <label className="check"><input type="checkbox" name="rights" required /><span><b>This is mine to share.</b> I made it, or I have permission for the song and the picture.</span></label>
          {error?.field === 'rightsConfirmed' && <p className="alert" role="alert">{error.message}</p>}
        </>}
      </fieldset>

      <FormError error={error} fields={['title', 'description', 'genre', 'rightsConfirmed']} />
      {sending ? (
        <div className="sending" role="group" aria-label="Upload progress">
          <p className="sending-n"><b>{Math.floor(sent * 100)}%</b> {sent < 1 ? 'sent' : 'sent. Checking it arrived'}</p>
          <progress value={sent} max="1" aria-label="Video sent" />
          <p>Keep this page open. If your connection drops, we carry on by ourselves when it's back.</p>
          <button type="button" className="btn btn-soft" onClick={() => stop.current.abort()}>Pause</button>
        </div>
      ) : (<>
        {paused !== null && again && <p className="note" role="status"><b>Stopped at {Math.floor(paused * 100)}%.</b> What was sent is safe with us.</p>}
        <button className="btn btn-red btn-wide">{again ? 'Carry on uploading' : 'Upload it'}</button>
      </>)}
      <Sheet open={leaving && sending} onClose={() => { if (blocker.state === 'blocked') blocker.reset(); }} title="Leave while it's uploading?">
        <div className="stack">
          <p className="lead">Your video isn't all here yet. If you leave, you can carry on later. It waits under You, in Videos.</p>
          <button type="button" className="btn btn-wide" onClick={() => blocker.reset()}>Stay and finish</button>
          <button type="button" className="btn btn-soft btn-wide" onClick={() => blocker.proceed()}>Leave for now</button>
        </div>
      </Sheet>
    </form>
  );
}

/** After the last byte: follows the video until people can watch it. */
function Sent({ video: first, user, onStartOver }) {
  const { data, reload } = useApi('/me/videos');
  const video = data?.videos.find((v) => v.id === first.id) ?? first;
  useLive(reload, video.status === 'processing' ? 3000 : 10_000, ['processing', 'review'].includes(video.status));
  useEffect(() => { window.scrollTo(0, 0); }, []);          // the button that brought us here is far down the form
  const { text } = statusOf(video);
  const playable = Boolean(video.streamUrl);
  const steps = [['It arrived', true], ['Ready to play', playable], ['Public', video.status === 'live']];
  if (video.status === 'failed') {
    return <div className="stack narrow"><h1 className="title">That didn't work</h1><p className="alert" role="alert">{text}</p><button type="button" className="btn" onClick={onStartOver}>Try another file</button></div>;
  }
  return (
    <div className="stack narrow">
      <h1 className="big">{video.status === 'live' ? "You're live" : 'We have it'}</h1>
      <ol className="sent-steps">{steps.map(([name, done]) => <li key={name} data-done={done || undefined}><span>{done && <CheckIcon size={20} />}</span>{name}{done && <span className="sr"> (done)</span>}</li>)}</ol>
      <p className="lead" role="status">{text}</p>
      <div className="row">
        {playable && <Link className="btn" to={`/v/${video.id}`} state={{ play: true }}>Watch it</Link>}
        {video.status === 'live' && <ShareButton className="btn-red" title={video.title} text={`${video.title} by ${user.displayName}`} path={`/v/${video.id}`} target="video" targetId={video.id} />}
        <Link className="link" to="/studio">Go to your videos</Link>
      </div>
      {user.tipLinks.length === 0 && <p className="note">While you wait: <Link to="/studio/tips"><b>add your tip link</b></Link> so fans can pay you.</p>}
    </div>
  );
}
