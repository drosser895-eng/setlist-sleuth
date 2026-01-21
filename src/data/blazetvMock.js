/**
 * BlazeTV Mock Data
 * Easy-to-replace stub data for BlazeTV features
 * Replace these with real API calls when backend is ready
 */

// Live Event Data
export const liveEventMock = {
  id: 'live-001',
  title: 'BlazeTV LIVE NOW',
  description: 'Premium streaming experience with verified creators',
  startsIn: '00:25:47', // Dynamic countdown will update this
  viewers: 12847,
  featured: true,
};

// Highlights Videos
export const highlightVideosMock = [
  {
    id: 'highlight-001',
    title: 'Acoustic Sunset Performance',
    thumbnail: 'https://via.placeholder.com/320x180?text=Acoustic+Set',
    duration: '12:34',
    views: 2847,
    uploadedBy: 'Luna Studio',
    verified: true,
  },
  {
    id: 'highlight-002',
    title: 'Jazz Improvisation Session',
    thumbnail: 'https://via.placeholder.com/320x180?text=Jazz+Session',
    duration: '18:56',
    views: 1956,
    uploadedBy: 'Blue Note Collective',
    verified: true,
  },
  {
    id: 'highlight-003',
    title: 'Electronic Production Breakdown',
    thumbnail: 'https://via.placeholder.com/320x180?text=Production+Guide',
    duration: '25:13',
    views: 5234,
    uploadedBy: 'Synth Masters',
    verified: false,
  },
  {
    id: 'highlight-004',
    title: 'Live Band Studio Session',
    thumbnail: 'https://via.placeholder.com/320x180?text=Band+Session',
    duration: '31:42',
    views: 3456,
    uploadedBy: 'The Echoes',
    verified: true,
  },
  {
    id: 'highlight-005',
    title: 'Indie Folk Storytelling',
    thumbnail: 'https://via.placeholder.com/320x180?text=Folk+Stories',
    duration: '15:08',
    views: 1234,
    uploadedBy: 'Fireside Audio',
    verified: false,
  },
  {
    id: 'highlight-006',
    title: 'Classical Orchestral Arrangement',
    thumbnail: 'https://via.placeholder.com/320x180?text=Orchestra',
    duration: '42:15',
    views: 8901,
    uploadedBy: 'Symphony Arts',
    verified: true,
  },
];

// Artist Spotlights
export const artistSpotlightsMock = [
  {
    id: 'artist-001',
    name: 'Luna Wei',
    avatar: 'https://via.placeholder.com/100x100?text=Luna+Wei',
    genre: 'Ambient Pop',
    followers: 24567,
    isVerified: true,
    topTrack: 'Midnight Dreams',
  },
  {
    id: 'artist-002',
    name: 'Marcus Johnson',
    avatar: 'https://via.placeholder.com/100x100?text=Marcus+J',
    genre: 'Soul & R&B',
    followers: 18934,
    isVerified: true,
    topTrack: 'Velvet Nights',
  },
  {
    id: 'artist-003',
    name: 'Zara Studios',
    avatar: 'https://via.placeholder.com/100x100?text=Zara',
    genre: 'Electronic',
    followers: 12456,
    isVerified: false,
    topTrack: 'Digital Dawn',
  },
  {
    id: 'artist-004',
    name: 'The Acoustic Collective',
    avatar: 'https://via.placeholder.com/100x100?text=Acoustic',
    genre: 'Indie Folk',
    followers: 34521,
    isVerified: true,
    topTrack: 'Wooden Hands',
  },
  {
    id: 'artist-005',
    name: 'Rhythm & Soul Records',
    avatar: 'https://via.placeholder.com/100x100?text=R&S',
    genre: 'Jazz & Funk',
    followers: 8765,
    isVerified: false,
    topTrack: 'Smooth Grooves',
  },
  {
    id: 'artist-006',
    name: 'Ethereal Sounds',
    avatar: 'https://via.placeholder.com/100x100?text=Ethereal',
    genre: 'Experimental',
    followers: 5432,
    isVerified: true,
    topTrack: 'Resonance Wave',
  },
];

// Feature flag
export const BLAZETV_CONFIG = {
  enabled: process.env.REACT_APP_ENABLE_BLAZETV === 'true',
};
