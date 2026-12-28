import { usePageTitle } from '../lib/usePageTitle.js';

/** A plain reading page. */
export default function Prose({ title, lead, children }) {
  usePageTitle(title);
  return (
    <>
      <header className="band on-yellow prose-head"><h1 className="big">{title}</h1>{lead && <p className="lead">{lead}</p>}</header>
      <div className="band prose-band"><div className="prose">{children}</div></div>
    </>
  );
}
/** How to reach us, or nothing when no address is set up. */
export function Contact({ site, children = 'Questions about this page? Write to' }) {
  return site?.contactEmail ? <p>{children} <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.</p> : null;
}
