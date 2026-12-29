import { Link } from 'react-router-dom';
import Prose, { Contact } from '../components/Prose.jsx';
import { useAuth } from '../lib/auth.jsx';

// FOR THE LAWYER: check before any prize is offered. Who runs the contest, which places may enter, age for
// winning a prize, how winners are told, tax, and odds or "skill contest" wording all depend on the founder's answers.
export default function Rules() {
  const { site } = useAuth();
  return (
    <Prose title="Arena rules" lead="Short version: it's free, play it yourself, and the server keeps score.">
      <h2>Playing is always free</h2>
      <p>You never pay to play or to enter a contest. Paying an artist a tip doesn't help your score or your chances.</p>
      <h2>Who can play</h2>
      <p>Anyone can play for fun. To get on a board or enter a contest you need an account, and you have to be 13 or older.</p>
      <h2>How scoring works</h2>
      <ul>
        <li>Tap the lane when a note reaches the line. The closer you are, the more it's worth.</li>
        <li>Hit notes in a row and each one is worth more, up to four times as much.</li>
        <li>A tap in the wrong lane loses the nearest note. A tap when there's no note costs a few points and breaks your run.</li>
        <li>In a contest you get 10 tries a day. The contest's page shows how many you have left.</li>
        <li>Your best round is the one that counts. If two scores are the same, whoever got there first is ahead.</li>
      </ul>
      <h2>How we check scores</h2>
      <p>Your phone sends us your taps while the song plays, never a score. Our server plays the taps back against the song and works out the score itself. The notes land in different lanes every round, so an old round can't be copied. If the timing doesn't look like a person, someone here looks at the round before it goes on the board.</p>
      <p>No game can be sure to catch every program that plays like a person. That's why no contest has a winner until a person here has checked the top scores. Until then the board is provisional and can still change. Before any prize is given, we may ask you to play a round live or on film.</p>
      <h2>What you can win</h2>
      <p>{site?.prizes ? "If a contest has a prize, its page says what it is and who gives it. If it doesn't say so, there is no prize." : 'Right now, bragging rights: the winner keeps first place on that contest\'s board. There are no money prizes.'} New looks for the game open when you score high enough. They have no cash value.</p>
      <p>An artist can't win a contest on their own song, and people who work on BlazeTV can't win at all.</p>
      <h2>Play fair</h2>
      <p>Play with your own hands. Don't use programs, and don't play on someone else's account. We take unfair rounds off the board and can close the account.</p>
      <p><Link to="/arena">Go to the Arena</Link></p>
      <Contact site={site} />
    </Prose>
  );
}
