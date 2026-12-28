import { BlazingMic } from './Art.jsx';

export default function AuthPage({ title, lead, children }) {
  return (
    <section className="auth">
      <div className="auth-poster on-yellow"><BlazingMic /></div>
      <div className="auth-form stack">
        <h1 className="big">{title}</h1>
        {lead && <p className="lead">{lead}</p>}
        {children}
      </div>
    </section>
  );
}
