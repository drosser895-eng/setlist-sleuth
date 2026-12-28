import { Link } from 'react-router-dom';
import Prose, { Contact } from '../components/Prose.jsx';
import { useAuth } from '../lib/auth.jsx';

// FOR THE LAWYER: plain-English draft, not yet checked. Add once chosen: the hosting and email companies and where
// they keep data, any server logs they make, how long reports are kept, and state or country rights wording.
export default function Privacy() {
  const { site } = useAuth();
  return (
    <Prose title="Privacy" lead="We keep what the site needs to work, and nothing to sell.">
      <h2>What we keep</h2>
      <ul>
        <li><b>If you sign up:</b> your email, your handle, the name and words you put on your page, and your password in a scrambled form we can't read.</li>
        <li><b>If you upload:</b> your videos and what you write about them, and your tip links.</li>
        <li><b>If you play:</b> your taps and your scores. That's how we check them.</li>
        <li><b>If you report something:</b> what you wrote. For a copyright request, also your name and email.</li>
        <li><b>For counting:</b> a random number in a cookie, so one person counts once. With it we note which videos were watched, which tip and share buttons were pressed, and on which day.</li>
      </ul>
      <h2>What other people can see</h2>
      <p>Your handle, your name, your page, your public videos, and your scores on the boards. Never your email.</p>
      <h2>Cookies</h2>
      <p>Two, both ours. One keeps you logged in for 30 days. The other is the random number for counting, and lasts up to 400 days. You can clear both in your browser at any time.</p>
      <h2>What we don't do</h2>
      <p>No ads. No trackers from other companies. We don't sell or rent what we know about you.</p>
      <h2>Tips</h2>
      <p>When you press a tip link you go to another company's site, like Ko-fi or PayPal, and their privacy rules apply there. We only count that the button was pressed. We never see what you paid.</p>
      <h2>Keeping bad actors out</h2>
      <p>To stop password guessing and spam, the server looks at your internet address for a short while and then forgets it.</p>
      <h2>Deleting everything</h2>
      <p>Go to <Link to="/studio/account">your account</Link> and press "Delete my account". Your account, videos, scores and tip links are removed right away. If you placed in a finished contest, your place and score stay there without your name. We keep a short record of what our own team did, such as taking down a video.</p>
      <h2>Children</h2>
      <p>BlazeTV accounts are for people 13 and older. If you think a younger child has one, tell us and we'll remove it.</p>
      <Contact site={site} />
    </Prose>
  );
}
