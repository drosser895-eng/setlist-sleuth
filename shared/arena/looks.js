/**
 * Playfield looks. They change colours only and have no cash value.
 * The first is free; the others open with a best ranked score.
 * lanes: one colour each for left, middle and right. glow: what lights up as the combo grows.
 */
export const LOOKS = [
  { id: 'default', name: 'Night', minScore: 0,
    palette: { top: '#17120F', bottom: '#2B201A', lanes: ['#2BE3EE', '#FF8C00', '#FFB3C1'], line: '#FFFDF4', text: '#FFFDF4', soft: '#D9CFC0', glow: '#FFD21F' } },
  { id: 'silver', name: 'Silver', minScore: 6000,
    palette: { top: '#1A1A1A', bottom: '#3A3D42', lanes: ['#FFFFFF', '#8FB2DB', '#C9C9C9'], line: '#FFFFFF', text: '#FFFFFF', soft: '#CCCCCC', glow: '#DCEBFF' } },
  { id: 'gold', name: 'Gold', minScore: 20000,
    palette: { top: '#241D00', bottom: '#5A4700', lanes: ['#FFE100', '#FF9A1F', '#FFF6C9'], line: '#FFF8DC', text: '#FFF8DC', soft: '#EBD9A0', glow: '#FFD700' } },
];

/** Ids of every look this best score has opened, e.g. ['default','silver']. */
export const looksFor = (bestScore) => LOOKS.filter((l) => (bestScore ?? 0) >= l.minScore).map((l) => l.id);
