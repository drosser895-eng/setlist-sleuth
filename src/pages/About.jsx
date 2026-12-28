import { Link } from 'react-router-dom';
import Prose, { Contact } from '../components/Prose.jsx';
import { useAuth } from '../lib/auth.jsx';

export default function About() {
  const { site } = useAuth();
  return (
    <Prose title="What BlazeTV is" lead="A home for music videos by independent artists, where fans can play the songs and pay the artist directly.">
      <h2>For fans</h2>
      <p>Watch for free. No account needed. If you like a video, press Tip and pay the artist on their own page, like Ko-fi or PayPal. Or share it, which costs nothing and helps a lot.</p>
      <p>In <Link to="/arena">the Arena</Link> you tap along to a song. Sign up and your best score gets a place on the board.</p>
      <h2>For artists</h2>
      <p>Uploading is free. You keep everything you make. Tips never pass through us, so there is no cut and no waiting to be paid out. A person checks your first video before it goes public. After that, yours go straight up.</p>
      <p><Link to="/studio/upload">Upload a video</Link></p>
      <h2>What we don't do</h2>
      <ul>
        <li>We don't take a share of tips, and we can't see how much anyone gives.</li>
        <li>We don't charge to play. No contest costs anything to enter.</li>
        <li>We don't sell coins, tokens or anything like that.</li>
        <li>We don't make our numbers look bigger. <Link to="/numbers">See them all</Link>, with how each one is counted.</li>
      </ul>
      <Contact site={site}>Want to talk to us? Write to</Contact>
    </Prose>
  );
}
