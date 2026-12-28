import { Link } from 'react-router-dom';
import Prose, { Contact } from '../components/Prose.jsx';
import { useAuth } from '../lib/auth.jsx';

// FOR THE LAWYER: plain-English draft, not yet checked. Missing on purpose because only the founder knows them:
// the legal name and address of whoever runs BlazeTV, governing law, liability wording, the named copyright (DMCA) agent.
export default function Terms() {
  const { site } = useAuth();
  return (
    <Prose title="Terms" lead="What you can expect from us, and what we ask of you.">
      <h2>Your account</h2>
      <p>You have to be 13 or older. Keep your password to yourself. If you're under 18, ask a parent or guardian before you upload anything.</p>
      <h2>Your videos stay yours</h2>
      <p>You keep all rights in what you upload. You let us store it, make copies in different sizes, and show it on BlazeTV so people can watch it. If you leave the Arena switched on for a video, you also let us use a short piece of its sound in the game. That ends when you delete the video.</p>
      <p>Only upload what's yours, or what you have permission to use. That goes for the song, the beat, the pictures and the people in it.</p>
      <h2>What isn't allowed</h2>
      <ul>
        <li>Other people's work without their permission</li>
        <li>Sexual content, and anything that harms or endangers children</li>
        <li>Real violence, threats, hate or bullying</li>
        <li>Spam, tricks, or pretending to be someone else</li>
        <li>Fake views, fake scores, or programs that play for you</li>
        <li>Trying to break in or slow the site down</li>
      </ul>
      <h2>Tips</h2>
      <p>The Tip button opens the artist's own page on another service. Your payment is between you, the artist and that service. BlazeTV never holds the money, takes nothing from it, and can't refund it.</p>
      <h2>Contests</h2>
      <p>Contests are free and follow the <Link to="/rules">Arena rules</Link> and the rules on the contest's own page. Badges and looks have no cash value.</p>
      <h2>When something breaks these terms</h2>
      <p><Link to="/report">Report it</Link> and a person will look. We can take a video down or close an account, and we tell the artist why their video came down. If someone uses your work without permission, the same page takes your request.</p>
      <h2>If things go wrong</h2>
      <p>We work to keep BlazeTV running, but we can't promise it will always be up or free of mistakes. Keep your own copy of everything you upload.</p>
      <h2>Changes and leaving</h2>
      <p>If we change these terms in a way that matters, we'll say so on the site first. You can <Link to="/studio/account">delete your account</Link> at any time.</p>
      <Contact site={site} />
    </Prose>
  );
}
