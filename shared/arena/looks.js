/**
 * Playfield looks. They change colours only and have no cash value.
 * The first is free; the others open with a best ranked score.
 * lanes: one colour each for left, middle and right.
 */
export const LOOKS = [
  { id: 'default', name: 'Night', minScore: 0,
    palette: { top: '#0A0A0A', bottom: '#1C1C1C', lanes: ['#00FFFF', '#FF8C00', '#FF4F8B'], line: '#FFFFFF', text: '#FFFFFF', soft: '#B9C4C4', glow: '#00FFFF', perfect: '#00FFFF' } },
  { id: 'silver', name: 'Silver', minScore: 6000,
    palette: { top: '#1A1A1A', bottom: '#3A3D42', lanes: ['#FFFFFF', '#9FB4CC', '#DADADA'], line: '#FFFFFF', text: '#FFFFFF', soft: '#CCCCCC', glow: '#E6EEF7', perfect: '#FFFFFF' } },
  { id: 'gold', name: 'Gold', minScore: 20000,
    palette: { top: '#241D00', bottom: '#5A4700', lanes: ['#FFEA00', '#FF9F1C', '#FFF3B0'], line: '#FFF8DC', text: '#FFF8DC', soft: '#E8D48A', glow: '#FFD700', perfect: '#FFEF00' } },
];

/** Ids of every look this best score has opened, e.g. ['default','silver']. */
export const looksFor = (bestScore) => LOOKS.filter((l) => (bestScore ?? 0) >= l.minScore).map((l) => l.id);
