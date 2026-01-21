import React, { useState, useEffect } from 'react';
import {
  liveEventMock,
  highlightVideosMock,
  artistSpotlightsMock,
} from '../data/blazetvMock.js';

/**
 * BlazeTV Component
 * Main page for video discovery, live streaming, and artist spotlights
 */
export default function BlazeTV() {
  const [countdownTime, setCountdownTime] = useState('00:25:47');

  // Simulate countdown timer
  useEffect(() => {
    const interval = setInterval(() => {
      setCountdownTime((prev) => {
        const [h, m, s] = prev.split(':').map(Number);
        let seconds = h * 3600 + m * 60 + s - 1;

        if (seconds < 0) {
          seconds = 3600; // Reset to 1 hour
        }

        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = seconds % 60;

        return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(
          2,
          '0'
        )}:${String(secs).padStart(2, '0')}`;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  return (
    <div style={{ background: '#0a0a0a', minHeight: '100vh', color: '#fff', padding: '20px' }}>
      {/* Header */}
      <div style={{ maxWidth: '1400px', margin: '0 auto', paddingBottom: '40px' }}>
        <div style={{ borderBottom: '1px solid #333', paddingBottom: '30px' }}>
          <h1
            style={{
              fontSize: '3.5em',
              fontFamily: 'Cinzel, serif',
              margin: '0 0 10px 0',
              background: 'linear-gradient(135deg, #ff0055, #ffcc00)',
              WebkitBackgroundClip: 'text',
              WebkitFillColor: 'transparent',
              letterSpacing: '2px',
            }}
          >
            🔥 BLAZE TV
          </h1>
          <p style={{ color: '#aaa', fontSize: '1.1em', margin: '0' }}>
            Premium video streaming. Verified creators. Pure audio passion.
          </p>
        </div>
      </div>

      {/* SECTION 1: LIVE NOW */}
      <section style={{ maxWidth: '1400px', margin: '0 auto 60px' }}>
        <h2 style={{ fontSize: '1.8em', fontFamily: 'Orbitron', color: '#fff', marginBottom: '20px' }}>
          🔴 LIVE NOW
        </h2>
        <div
          style={{
            background: 'linear-gradient(135deg, rgba(255,0,85,0.1), rgba(255,204,0,0.05))',
            border: '2px solid #ff0055',
            borderRadius: '8px',
            padding: '30px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '40px',
          }}
        >
          <div style={{ flex: 1 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                marginBottom: '10px',
              }}
            >
              <span
                style={{
                  width: 12,
                  height: 12,
                  background: '#ff0055',
                  borderRadius: '50%',
                  display: 'inline-block',
                  boxShadow: '0 0 15px #ff0055',
                  animation: 'pulse 1s infinite',
                }}
              />
              <span style={{ color: '#ff0055', fontSize: '0.9em', fontWeight: 'bold' }}>STREAMING LIVE</span>
            </div>
            <h3 style={{ fontSize: '1.5em', margin: '10px 0 5px', fontFamily: 'Orbitron' }}>
              {liveEventMock.title}
            </h3>
            <p style={{ color: '#aaa', margin: '0 0 15px' }}>{liveEventMock.description}</p>
            <p style={{ color: '#888', fontSize: '0.9em', margin: '0' }}>
              👥 {liveEventMock.viewers.toLocaleString()} viewers
            </p>
          </div>
          <div style={{ textAlign: 'center', flex: 0 }}>
            <div
              style={{
                fontSize: '2.5em',
                fontFamily: 'Orbitron',
                color: '#ffcc00',
                marginBottom: '20px',
                fontWeight: 'bold',
              }}
            >
              {countdownTime}
            </div>
            <button
              style={{
                background: 'linear-gradient(135deg, #ff0055, #ff6b00)',
                color: '#fff',
                border: 'none',
                padding: '12px 32px',
                fontSize: '1em',
                fontWeight: 'bold',
                borderRadius: '4px',
                cursor: 'pointer',
                textTransform: 'uppercase',
                letterSpacing: '1px',
                transition: 'all 0.3s',
                boxShadow: '0 0 20px rgba(255,0,85,0.3)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'scale(1.05)';
                e.currentTarget.style.boxShadow = '0 0 30px rgba(255,0,85,0.6)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'scale(1)';
                e.currentTarget.style.boxShadow = '0 0 20px rgba(255,0,85,0.3)';
              }}
            >
              Join Now
            </button>
          </div>
        </div>
        <style>{`
          @keyframes pulse {
            0%, 100% { opacity: 1; }
            50% { opacity: 0.5; }
          }
        `}</style>
      </section>

      {/* SECTION 2: HIGHLIGHTS */}
      <section style={{ maxWidth: '1400px', margin: '0 auto 60px' }}>
        <h2 style={{ fontSize: '1.8em', fontFamily: 'Orbitron', color: '#fff', marginBottom: '20px' }}>
          ✨ HIGHLIGHTS
        </h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: '20px',
          }}
        >
          {highlightVideosMock.map((video) => (
            <VideoCardComponent key={video.id} video={video} />
          ))}
        </div>
      </section>

      {/* SECTION 3: ARTIST SPOTLIGHTS */}
      <section style={{ maxWidth: '1400px', margin: '0 auto 60px' }}>
        <h2 style={{ fontSize: '1.8em', fontFamily: 'Orbitron', color: '#fff', marginBottom: '20px' }}>
          ⭐ ARTIST SPOTLIGHTS
        </h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '20px',
          }}
        >
          {artistSpotlightsMock.map((artist) => (
            <ArtistSpotlightComponent key={artist.id} artist={artist} />
          ))}
        </div>
      </section>

      {/* Footer spacing */}
      <div style={{ height: '40px' }} />
    </div>
  );
}

/**
 * Video Card Component
 */
function VideoCardComponent({ video }: { video: VideoCard }) {
  return (
    <div
      style={{
        background: 'rgba(20, 20, 20, 0.6)',
        border: '1px solid #333',
        borderRadius: '8px',
        overflow: 'hidden',
        cursor: 'pointer',
        transition: 'all 0.3s',
        backdropFilter: 'blur(10px)',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = 'translateY(-5px)';
        e.currentTarget.style.borderColor = '#ff0055';
        e.currentTarget.style.boxShadow = '0 15px 30px rgba(255,0,85,0.2)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = 'translateY(0)';
        e.currentTarget.style.borderColor = '#333';
        e.currentTarget.style.boxShadow = 'none';
      }}
    >
      {/* Thumbnail */}
      <div
        style={{
          width: '100%',
          height: '170px',
          background: `url(${video.thumbnail}) center/cover`,
          position: 'relative',
        }}
      >
        {/* Duration badge */}
        <div
          style={{
            position: 'absolute',
            bottom: '8px',
            right: '8px',
            background: 'rgba(0, 0, 0, 0.8)',
            color: '#fff',
            padding: '4px 8px',
            borderRadius: '3px',
            fontSize: '0.8em',
            fontWeight: 'bold',
          }}
        >
          {video.duration}
        </div>
      </div>

      {/* Content */}
      <div style={{ padding: '15px' }}>
        <h3 style={{ margin: '0 0 8px', fontSize: '1em', color: '#fff', lineHeight: '1.3' }}>
          {video.title}
        </h3>
        <p style={{ color: '#aaa', fontSize: '0.85em', margin: '0 0 10px' }}>
          {video.uploadedBy}
          {video.verified && <span style={{ color: '#ffcc00', marginLeft: '5px' }}>✓</span>}
        </p>
        <p style={{ color: '#888', fontSize: '0.8em', margin: '0' }}>
          👁️ {video.views.toLocaleString()} views
        </p>
      </div>
    </div>
  );
}

/**
 * Artist Spotlight Component
 */
function ArtistSpotlightComponent({ artist }: { artist: ArtistSpotlight }) {
  return (
    <div
      style={{
        background: 'rgba(20, 20, 20, 0.6)',
        border: '1px solid #333',
        borderRadius: '8px',
        padding: '20px',
        textAlign: 'center',
        cursor: 'pointer',
        transition: 'all 0.3s',
        backdropFilter: 'blur(10px)',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = 'scale(1.03)';
        e.currentTarget.style.borderColor = '#ffcc00';
        e.currentTarget.style.boxShadow = '0 15px 30px rgba(255,204,0,0.2)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = 'scale(1)';
        e.currentTarget.style.borderColor = '#333';
        e.currentTarget.style.boxShadow = 'none';
      }}
    >
      {/* Avatar */}
      <div
        style={{
          width: '100px',
          height: '100px',
          background: `url(${artist.avatar}) center/cover`,
          borderRadius: '50%',
          margin: '0 auto 15px',
          border: '2px solid #ffcc00',
          boxShadow: '0 0 15px rgba(255,204,0,0.3)',
        }}
      />

      {/* Name */}
      <h3 style={{ margin: '0 0 5px', fontSize: '1.1em', color: '#fff' }}>
        {artist.name}
        {artist.isVerified && <span style={{ color: '#ffcc00', marginLeft: '5px' }}>✓</span>}
      </h3>

      {/* Genre */}
      <p style={{ color: '#aaa', fontSize: '0.9em', margin: '0 0 10px' }}>{artist.genre}</p>

      {/* Top Track */}
      {artist.topTrack && (
        <p style={{ color: '#888', fontSize: '0.85em', margin: '0 0 12px', fontStyle: 'italic' }}>
          Top: {artist.topTrack}
        </p>
      )}

      {/* Followers */}
      <p style={{ color: '#ffcc00', fontSize: '0.9em', margin: '0 0 15px', fontWeight: 'bold' }}>
        👥 {artist.followers.toLocaleString()} followers
      </p>

      {/* Follow Button */}
      <button
        style={{
          background: 'transparent',
          border: '1px solid #ffcc00',
          color: '#ffcc00',
          padding: '8px 20px',
          borderRadius: '3px',
          cursor: 'pointer',
          fontSize: '0.85em',
          fontWeight: 'bold',
          transition: 'all 0.3s',
          textTransform: 'uppercase',
          letterSpacing: '0.5px',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = '#ffcc00';
          e.currentTarget.style.color = '#000';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = 'transparent';
          e.currentTarget.style.color = '#ffcc00';
        }}
      >
        Follow
      </button>
    </div>
  );
}