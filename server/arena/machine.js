/**
 * Looks for timing that no person has. It only flags what people can't do, so honest players are never
 * stopped; tests/arena/machine.test.js holds it to that over tens of thousands of simulated rounds.
 * It can't catch a program that plays in real time and copies human wobble. Nothing that sees only taps can.
 */
const MIN_HITS = 25;                 // with fewer hits, luck could look like a machine, and the score is low anyway
const HUMAN_SPREAD_MS = 3.5;         // the steadiest people in the world wobble by 5 ms or more; most by 15 to 40
const SAME_MS = 1;

const middle = (sorted) => sorted[sorted.length >> 1];

/** How much of this round's tapping sits at the very same moments as an earlier round's, 0..1. */
export function sameTaps(inputs, earlier) {
  let k = 0, same = 0;
  for (const [t] of inputs) {
    while (k < earlier.length && earlier[k][0] < t - SAME_MS) k++;
    if (k < earlier.length && earlier[k][0] <= t + SAME_MS) { same++; k++; }
  }
  return same / Math.max(inputs.length, earlier.length, 1);
}

/**
 * errors: how many ms early or late each hit was. inputs: this round's taps.
 * earlier: taps of other finished rounds on the same song, by anyone.
 * Returns why it looks like a machine, for the person who checks it, or null.
 */
export function machineReason({ errors, inputs, earlier = [] }) {
  if (inputs.length >= MIN_HITS) for (const taps of earlier) {
    const same = sameTaps(inputs, taps);
    if (same >= 0.9) return `${Math.round(same * 100)}% of the taps are at the same millisecond as in an earlier round.`;
  }
  if (errors.length < MIN_HITS) return null;
  const mean = errors.reduce((s, e) => s + e, 0) / errors.length;
  const spread = Math.sqrt(errors.reduce((s, e) => s + (e - mean) ** 2, 0) / errors.length);
  if (spread < HUMAN_SPREAD_MS) return `Timing varies by only ${spread.toFixed(1)} ms over ${errors.length} hits. People vary by 5 ms or more.`;

  // A few wild taps mixed in don't hide a machine: most hits still sit on one exact offset.
  const centre = middle([...errors].sort((a, b) => a - b));
  const exact = errors.filter((e) => Math.abs(e - centre) <= 1).length;
  if (exact / errors.length >= 0.6) return `${exact} of ${errors.length} hits are exactly ${centre} ms off, give or take 1 ms.`;
  return null;
}
