import React, { useState, useEffect } from 'react';
import clipPresetService from '../services/clipPresetService';

/**
 * FireStudio Lite - Creator tools for clip creation
 * 
 * MVP Features:
 * - Upload/select track
 * - Trim start/end times
 * - Save as "clip preset" (localStorage)
 * - View/manage saved presets
 * 
 * NOT YET:
 * - Backend persistence
 * - Cloud storage
 * - Publishing to BlazeTV
 * - Monetization analytics
 * - Real HLS streaming
 */

const FireStudioLite = () => {
  // Create Clip State
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [clipName, setClipName] = useState('');
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(60);

  // Presets State
  const [savedPresets, setSavedPresets] = useState([]);
  const [activeTab, setActiveTab] = useState('create'); // 'create' or 'presets'

  // Load presets on mount
  useEffect(() => {
    loadPresets();
  }, []);

  const loadPresets = () => {
    const presets = clipPresetService.getAllClipPresets();
    setSavedPresets(presets);
  };

  // Mock tracks available (in real app: would come from user's library or Spotify)
  const mockTracks = [
    { id: 1, title: 'Acoustic Sunset', artist: 'Luna Studio', duration: 240 },
    { id: 2, title: 'Jazz Improvisation', artist: 'Blue Note', duration: 320 },
    { id: 3, title: 'Electronic Vibes', artist: 'Synth Masters', duration: 180 },
    { id: 4, title: 'Indie Folk Song', artist: 'Fireside Audio', duration: 200 },
  ];

  const handleTrackSelect = (track) => {
    setSelectedTrack(track);
    setEndTime(Math.min(60, track.duration)); // Default 60s or less if track is shorter
    setClipName(`${track.title} - Clip`);
  };

  const handleSaveClip = () => {
    if (!selectedTrack || !clipName.trim()) {
      alert('Please select a track and enter a clip name');
      return;
    }

    if (endTime <= startTime) {
      alert('End time must be after start time');
      return;
    }

    const clipPreset = {
      name: clipName.trim(),
      trackTitle: selectedTrack.title,
      trackArtist: selectedTrack.artist,
      startTime: Math.floor(startTime),
      endTime: Math.floor(endTime),
      thumbnail: `https://via.placeholder.com/160x90?text=${encodeURIComponent(selectedTrack.title)}`,
      tags: ['user-created'],
    };

    try {
      clipPresetService.saveClipPreset(clipPreset);
      alert('✅ Clip saved as preset!');
      loadPresets();
      // Reset form
      setSelectedTrack(null);
      setClipName('');
      setStartTime(0);
      setEndTime(60);
    } catch (error) {
      alert('❌ Failed to save clip: ' + error.message);
    }
  };

  const handleDeletePreset = (id) => {
    if (window.confirm('Delete this preset?')) {
      try {
        clipPresetService.deleteClipPreset(id);
        loadPresets();
        alert('✅ Preset deleted');
      } catch (error) {
        alert('❌ Failed to delete: ' + error.message);
      }
    }
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div
      style={{
        background: 'linear-gradient(135deg, #0a0a0a 0%, #1a0000 50%, #0a0a0a 100%)',
        minHeight: '100vh',
        padding: '40px 20px',
        fontFamily: 'Inter, sans-serif',
        color: '#fff',
      }}
    >
      {/* Header */}
      <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
        <div style={{ marginBottom: '40px', textAlign: 'center' }}>
          <h1 style={{ fontFamily: 'Orbitron', fontSize: '3em', color: '#ff0055', marginBottom: '10px', textShadow: '0 0 30px rgba(255,0,85,0.5)' }}>
            🔥 FIRESTUDIO LITE
          </h1>
          <p style={{ color: '#aaa', fontSize: '1em', letterSpacing: '1px' }}>
            Create & Save Clip Presets • MVP Edition
          </p>
        </div>

        {/* Tab Navigation */}
        <div style={{ display: 'flex', gap: '10px', marginBottom: '30px', justifyContent: 'center' }}>
          <button
            onClick={() => setActiveTab('create')}
            style={{
              padding: '12px 24px',
              background: activeTab === 'create' ? '#ff0055' : '#222',
              color: '#fff',
              border: activeTab === 'create' ? 'none' : '1px solid #ff0055',
              borderRadius: '5px',
              cursor: 'pointer',
              fontWeight: 'bold',
              transition: 'all 0.3s ease',
              fontSize: '1em',
            }}
          >
            ➕ Create Clip
          </button>
          <button
            onClick={() => setActiveTab('presets')}
            style={{
              padding: '12px 24px',
              background: activeTab === 'presets' ? '#ffcc00' : '#222',
              color: activeTab === 'presets' ? '#000' : '#fff',
              border: activeTab === 'presets' ? 'none' : '1px solid #ffcc00',
              borderRadius: '5px',
              cursor: 'pointer',
              fontWeight: 'bold',
              transition: 'all 0.3s ease',
              fontSize: '1em',
            }}
          >
            📋 Saved Presets ({savedPresets.length})
          </button>
        </div>

        {/* CREATE CLIP TAB */}
        {activeTab === 'create' && (
          <div
            style={{
              background: 'rgba(0,0,0,0.6)',
              border: '1px solid #ff0055',
              borderRadius: '10px',
              padding: '40px',
              boxShadow: '0 0 40px rgba(255,0,85,0.2)',
              maxWidth: '800px',
              margin: '0 auto',
            }}
          >
            <h2 style={{ color: '#ffcc00', marginTop: 0 }}>Create New Clip</h2>

            {/* Track Selection */}
            <div style={{ marginBottom: '30px' }}>
              <label style={{ display: 'block', marginBottom: '10px', color: '#ff0055', fontWeight: 'bold' }}>
                1️⃣ Select Track
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                {mockTracks.map((track) => (
                  <button
                    key={track.id}
                    onClick={() => handleTrackSelect(track)}
                    style={{
                      padding: '15px',
                      background: selectedTrack?.id === track.id ? '#ff0055' : '#1a1a1a',
                      border: selectedTrack?.id === track.id ? 'none' : '1px solid #ff0055',
                      color: selectedTrack?.id === track.id ? '#fff' : '#ff0055',
                      borderRadius: '5px',
                      cursor: 'pointer',
                      transition: 'all 0.3s ease',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ fontWeight: 'bold' }}>{track.title}</div>
                    <div style={{ fontSize: '0.85em', opacity: 0.8 }}>{track.artist}</div>
                    <div style={{ fontSize: '0.75em', opacity: 0.6, marginTop: '5px' }}>
                      {formatTime(track.duration)}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {selectedTrack && (
              <>
                {/* Clip Name */}
                <div style={{ marginBottom: '30px' }}>
                  <label style={{ display: 'block', marginBottom: '10px', color: '#ff0055', fontWeight: 'bold' }}>
                    2️⃣ Clip Name
                  </label>
                  <input
                    type="text"
                    value={clipName}
                    onChange={(e) => setClipName(e.target.value)}
                    placeholder="Enter clip name..."
                    style={{
                      width: '100%',
                      padding: '12px',
                      background: '#000',
                      border: '1px solid #ff0055',
                      borderRadius: '5px',
                      color: '#fff',
                      fontSize: '1em',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                {/* Trim Controls */}
                <div style={{ marginBottom: '30px' }}>
                  <label style={{ display: 'block', marginBottom: '10px', color: '#ff0055', fontWeight: 'bold' }}>
                    3️⃣ Trim Clip ({formatTime(endTime - startTime)} duration)
                  </label>

                  <div style={{ background: '#1a1a1a', padding: '20px', borderRadius: '5px', border: '1px solid #333' }}>
                    {/* Start Time */}
                    <div style={{ marginBottom: '20px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                        <label style={{ color: '#aaa' }}>Start Time</label>
                        <span style={{ color: '#ffcc00', fontWeight: 'bold' }}>{formatTime(startTime)}</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max={selectedTrack.duration}
                        value={startTime}
                        onChange={(e) => {
                          const newStart = Number(e.target.value);
                          if (newStart < endTime) setStartTime(newStart);
                        }}
                        style={{ width: '100%' }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '5px', fontSize: '0.8em', color: '#666' }}>
                        <span>0s</span>
                        <span>{formatTime(selectedTrack.duration)}</span>
                      </div>
                    </div>

                    {/* End Time */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                        <label style={{ color: '#aaa' }}>End Time</label>
                        <span style={{ color: '#ffcc00', fontWeight: 'bold' }}>{formatTime(endTime)}</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max={selectedTrack.duration}
                        value={endTime}
                        onChange={(e) => {
                          const newEnd = Number(e.target.value);
                          if (newEnd > startTime) setEndTime(newEnd);
                        }}
                        style={{ width: '100%' }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '5px', fontSize: '0.8em', color: '#666' }}>
                        <span>0s</span>
                        <span>{formatTime(selectedTrack.duration)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Save Button */}
                <button
                  onClick={handleSaveClip}
                  style={{
                    width: '100%',
                    padding: '15px',
                    background: 'linear-gradient(90deg, #ff0055 0%, #ff3366 100%)',
                    border: 'none',
                    borderRadius: '5px',
                    color: '#fff',
                    fontSize: '1.1em',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    transition: 'transform 0.2s ease, boxShadow 0.2s ease',
                    boxShadow: '0 0 20px rgba(255,0,85,0.3)',
                  }}
                  onMouseOver={(e) => {
                    e.target.style.transform = 'scale(1.02)';
                    e.target.style.boxShadow = '0 0 30px rgba(255,0,85,0.6)';
                  }}
                  onMouseOut={(e) => {
                    e.target.style.transform = 'scale(1)';
                    e.target.style.boxShadow = '0 0 20px rgba(255,0,85,0.3)';
                  }}
                >
                  💾 Save Clip Preset
                </button>
              </>
            )}

            {!selectedTrack && (
              <div style={{ padding: '40px', textAlign: 'center', color: '#666' }}>
                👆 Select a track above to start creating your clip
              </div>
            )}
          </div>
        )}

        {/* PRESETS TAB */}
        {activeTab === 'presets' && (
          <div>
            {savedPresets.length === 0 ? (
              <div
                style={{
                  background: 'rgba(0,0,0,0.6)',
                  border: '1px solid #ffcc00',
                  borderRadius: '10px',
                  padding: '60px 40px',
                  textAlign: 'center',
                  color: '#aaa',
                }}
              >
                <div style={{ fontSize: '3em', marginBottom: '10px' }}>📭</div>
                <p style={{ fontSize: '1.1em' }}>No clip presets saved yet</p>
                <p style={{ fontSize: '0.9em', color: '#666' }}>
                  Create your first clip in the "Create Clip" tab to see it here!
                </p>
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
                  gap: '20px',
                }}
              >
                {savedPresets.map((preset) => (
                  <div
                    key={preset.id}
                    style={{
                      background: 'rgba(0,0,0,0.6)',
                      border: '1px solid #ffcc00',
                      borderRadius: '10px',
                      overflow: 'hidden',
                      transition: 'all 0.3s ease',
                      boxShadow: '0 0 20px rgba(255,204,0,0.1)',
                    }}
                    onMouseOver={(e) => {
                      e.currentTarget.style.boxShadow = '0 0 30px rgba(255,204,0,0.3)';
                      e.currentTarget.style.transform = 'translateY(-5px)';
                    }}
                    onMouseOut={(e) => {
                      e.currentTarget.style.boxShadow = '0 0 20px rgba(255,204,0,0.1)';
                      e.currentTarget.style.transform = 'translateY(0)';
                    }}
                  >
                    {/* Thumbnail */}
                    <div
                      style={{
                        width: '100%',
                        height: '120px',
                        background: `url('${preset.thumbnail}') center/cover`,
                        backgroundColor: '#1a1a1a',
                        position: 'relative',
                      }}
                    >
                      <div
                        style={{
                          position: 'absolute',
                          bottom: '10px',
                          right: '10px',
                          background: '#ff0055',
                          color: '#fff',
                          padding: '5px 10px',
                          borderRadius: '3px',
                          fontSize: '0.85em',
                          fontWeight: 'bold',
                        }}
                      >
                        {formatTime(preset.duration)}
                      </div>
                    </div>

                    {/* Info */}
                    <div style={{ padding: '15px' }}>
                      <h4 style={{ margin: '0 0 5px 0', color: '#ffcc00' }}>{preset.name}</h4>
                      <p style={{ margin: '0 0 10px 0', fontSize: '0.9em', color: '#aaa' }}>
                        {preset.trackTitle} • {preset.trackArtist}
                      </p>
                      <p style={{ margin: '0 0 15px 0', fontSize: '0.8em', color: '#666' }}>
                        {formatTime(preset.startTime)} → {formatTime(preset.endTime)}
                      </p>

                      {/* Actions */}
                      <div style={{ display: 'flex', gap: '10px' }}>
                        <button
                          onClick={() => handleDeletePreset(preset.id)}
                          style={{
                            flex: 1,
                            padding: '8px',
                            background: '#330011',
                            border: '1px solid #ff0055',
                            color: '#ff0055',
                            borderRadius: '3px',
                            cursor: 'pointer',
                            fontSize: '0.9em',
                            transition: 'all 0.2s ease',
                          }}
                          onMouseOver={(e) => {
                            e.target.style.background = '#ff0055';
                            e.target.style.color = '#fff';
                          }}
                          onMouseOut={(e) => {
                            e.target.style.background = '#330011';
                            e.target.style.color = '#ff0055';
                          }}
                        >
                          🗑️ Delete
                        </button>
                        <button
                          onClick={() => alert('🚧 Export & publish coming in next phase!')}
                          style={{
                            flex: 1,
                            padding: '8px',
                            background: '#001a33',
                            border: '1px solid #0099ff',
                            color: '#0099ff',
                            borderRadius: '3px',
                            cursor: 'pointer',
                            fontSize: '0.9em',
                            transition: 'all 0.2s ease',
                          }}
                          onMouseOver={(e) => {
                            e.target.style.background = '#0099ff';
                            e.target.style.color = '#000';
                          }}
                          onMouseOut={(e) => {
                            e.target.style.background = '#001a33';
                            e.target.style.color = '#0099ff';
                          }}
                        >
                          📤 Export
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Info Footer */}
        <div style={{ marginTop: '40px', padding: '20px', background: 'rgba(255,0,85,0.1)', border: '1px solid #ff0055', borderRadius: '5px', textAlign: 'center', color: '#aaa' }}>
          <p style={{ fontSize: '0.9em', margin: 0 }}>
            ℹ️ <strong>MVP NOTICE:</strong> This is FireStudio Lite. Presets stored locally on this device. Coming soon: cloud sync, publishing to BlazeTV, analytics dashboard.
          </p>
        </div>
      </div>
    </div>
  );
};

export default FireStudioLite;
