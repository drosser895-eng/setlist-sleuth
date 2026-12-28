import { GENRES } from '../lib/format.js';
import { Field } from './Form.jsx';

/** The words and settings of a video, for a new one and for edits. */
export default function VideoFields({ video = {}, error }) {
  return (
    <>
      <Field label="Song title" name="title" defaultValue={video.title} maxLength={120} required error={error} />
      <Field label="Kind of music" name="genre" as="select" defaultValue={video.genre ?? ''} required error={error}>
        <option value="" disabled>Pick one</option>
        {GENRES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </Field>
      <Field label="About it (you can skip this)" name="description" as="textarea" defaultValue={video.description} maxLength={2000} error={error} hint="Who made it, where you shot it, what it's about." />
      <label className="check"><input type="checkbox" name="allowArena" defaultChecked={video.allowArena ?? true} /><span><b>Let people play this song in the Arena.</b> We use a short piece of it for the game.</span></label>
    </>
  );
}
export const readVideoFields = (form) => ({ title: form.title.trim(), description: form.description.trim(), genre: form.genre, allowArena: form.allowArena === 'on' });
