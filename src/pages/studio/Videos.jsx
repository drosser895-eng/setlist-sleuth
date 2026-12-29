import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { FormError, useSubmit } from '../../components/Form.jsx';
import { UploadIcon } from '../../components/Icons.jsx';
import ShareButton from '../../components/ShareButton.jsx';
import Sheet from '../../components/Sheet.jsx';
import { Bone, ErrorState } from '../../components/States.jsx';
import { toast } from '../../components/Toast.jsx';
import { Poster } from '../../components/Video.jsx';
import VideoFields, { readVideoFields } from '../../components/VideoFields.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { count } from '../../lib/format.js';
import { statusOf } from '../../lib/status.js';
import { useApi } from '../../lib/useApi.js';
import { useLive } from '../../lib/useLive.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

export default function Videos() {
  usePageTitle('Your videos');
  const { user } = useAuth();
  const { data, error, reload, setData } = useApi('/me/videos');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const videos = data?.videos;
  useLive(reload, 4000, Boolean(videos?.some((v) => v.status === 'processing')));
  const change = (next) => setData((d) => ({ ...d, videos: d.videos.map((v) => (v.id === next.id ? { ...v, ...next } : v)) }));

  return (
    <>
      <div className="head"><h1 className="title">Your videos</h1><Link className="btn" to="/studio/upload"><UploadIcon />Upload a video</Link></div>
      {videos?.some((v) => v.status === 'live') && user.tipLinks.length === 0 && (
        <p className="note">Fans can't tip you yet. <Link to="/studio/tips"><b>Add your tip link</b></Link>. It takes a minute.</p>
      )}
      {error ? <ErrorState error={error} onRetry={reload} what="your videos" /> : !videos ? <div className="stack" aria-busy="true"><Bone h={110} /><Bone h={110} /></div>
        : videos.length === 0 ? (
          <div className="state">
            <h2 className="title">Nothing here yet</h2>
            <p>Got a music video? Put it up free, straight from your phone. Just here to play and watch? That's fine too, <Link to="/arena">the Arena is this way</Link>.</p>
          </div>
        ) : (
          <ul className="mine">
            {videos.map((v) => {
              const { tone, name, text } = statusOf(v);
              return (
                <li key={v.id}>
                  <div className="mine-pic"><Poster video={v} /></div>
                  <div className="mine-words">
                    <h2>{v.title}</h2>
                    <p><span className="tag" data-tone={tone}>{name}</span></p>
                    <p>{text}</p>
                    {v.status === 'live' && <p className="quiet small">{count(v.views, 'view')}</p>}
                    <div className="row">
                      {v.status === 'uploading' && <Link className="btn btn-small" to={`/studio/upload?resume=${v.id}`}>Carry on</Link>}
                      {v.streamUrl && !['rejected', 'removed'].includes(v.status) && <Link className="btn btn-small" to={`/v/${v.id}`}>Watch</Link>}
                      {v.status === 'live' && <ShareButton className="btn-small btn-soft" title={v.title} text={`${v.title} by ${user.displayName}`} path={`/v/${v.id}`} target="video" targetId={v.id} />}
                      {['live', 'review', 'processing'].includes(v.status) && <button type="button" className="link" onClick={() => setEditing(v)}>Edit</button>}
                      <button type="button" className="link" onClick={() => setDeleting(v)}>Delete</button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      <Sheet open={Boolean(editing)} onClose={() => setEditing(null)} title="Edit video">
        {editing && <EditVideo video={editing} onSaved={(v) => { change(v); setEditing(null); toast('Saved.'); }} />}
      </Sheet>
      <Sheet open={Boolean(deleting)} onClose={() => setDeleting(null)} title="Delete this video?">
        {deleting && <DeleteVideo video={deleting} onDone={() => { setData((d) => ({ ...d, videos: d.videos.filter((v) => v.id !== deleting.id) })); setDeleting(null); toast('Deleted.'); }} onKeep={() => setDeleting(null)} />}
      </Sheet>
    </>
  );
}

function EditVideo({ video, onSaved }) {
  const { busy, error, submit } = useSubmit(async (form) => onSaved((await api.patch(`/videos/${video.id}`, readVideoFields(form))).video));
  return (
    <form className="stack" onSubmit={submit}>
      <FormError error={error} fields={['title', 'description', 'genre']} />
      <VideoFields video={video} error={error} />
      <button className="btn btn-wide" disabled={busy}>{busy ? 'Saving' : 'Save'}</button>
    </form>
  );
}

function DeleteVideo({ video, onDone, onKeep }) {
  const { busy, error, submit } = useSubmit(async () => { await api.delete(`/videos/${video.id}`); onDone(); });
  return (
    <div className="stack">
      <p className="lead">"{video.title}" goes away for everyone, with its views and scores. You can't undo this.</p>
      <FormError error={error} />
      <button type="button" className="btn btn-red btn-wide" disabled={busy} onClick={submit}>{busy ? 'Deleting' : 'Delete it for good'}</button>
      <button type="button" className="btn btn-soft btn-wide" onClick={onKeep}>Keep it</button>
    </div>
  );
}
