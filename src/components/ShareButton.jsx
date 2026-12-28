import { share } from '../lib/share.js';
import { ShareIcon } from './Icons.jsx';
import { toast } from './Toast.jsx';

/** title, text, path: what is shared. target, targetId: what is counted. */
export default function ShareButton({ className = '', label = 'Share', ...what }) {
  return <button type="button" className={`btn ${className}`} onClick={async () => toast(await share(what))}><ShareIcon />{label}</button>;
}
