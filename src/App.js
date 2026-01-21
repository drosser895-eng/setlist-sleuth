import React, { useState, useEffect, useRef } from 'react';
import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import { hiveMind } from './services/HiveMind';
import GameModeCards from './components/GameModeCards';
import EntryConfirmationModal from './components/EntryConfirmationModal';
import LearnThisSongPopup from './components/LearnThisSongPopup';
import NFTRewards from './components/NFTRewards';
import NFTMintModal from './components/NFTMintModal';
import BlazeTV from './pages/BlazeTV';
import { BLAZETV_CONFIG } from './data/blazetvMock.js';
import FireStudioLite from './pages/FireStudio';
import { FIRESTUDIO_CONFIG } from './config/fireStudioConfig';
import HiveMindWidget from './components/HiveMindWidget';
import { HIVEMIND_WIDGET_CONFIG } from './config/hiveMindWidgetConfig';
import CatBotPanel from './components/CatBotPanel';
import { CATBOT_CONFIG } from './config/catbotConfig';

// --- CONFIGURATION ---
const CLIENT_ID = "ecc32427a19c4d9fa2927233215967ee";
const REDIRECT_URI = "http://localhost:3000/callback";
const AUTH_ENDPOINT = "https://accounts.spotify.com/authorize";
const RESPONSE_TYPE = "token";

// --- STYLES ---
const getDashboardStyles = () => `
  @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@400;700&family=Orbitron:wght@400;900&family=Inter:wght@300;400;600&display=swap');

  :root {
    --fire-primary: #ff4500;
    --fire-secondary: #ffd700;
    --fire-dark: #8b0000;
    --bg-dark: #050505;
    --glass: rgba(20, 20, 20, 0.85);
  }

  body { margin: 0; background-color: var(--bg-dark); color: #fff; overflow-x: hidden; font-family: 'Inter', sans-serif; }

  .dashboard { 
    min-height: 100vh; 
    position: relative; 
    z-index: 1;
  }

  /* CLASSY FIRE BACKGROUND */
  .fire-bg {
    position: fixed;
    top: 0; left: 0; width: 100%; height: 100%;
    z-index: -1;
    background: radial-gradient(circle at center bottom, #1a0500 0%, #000 70%);
  }
  
  .spark {
    position: absolute;
    bottom: -10px;
    background: white;
    width: 3px; height: 3px;
    border-radius: 50%;
    opacity: 0;
    animation: rise 4s infinite linear;
    box-shadow: 0 0 10px #ff4500, 0 0 20px #ffd700;
  }
  @keyframes rise {
    0% { transform: translateY(0) translateX(0); opacity: 0; }
    10% { opacity: 1; }
    100% { transform: translateY(-100vh) translateX(50px); opacity: 0; }
  }

  .nav-bar { 
    display: flex; align-items: center; padding: 20px 40px; 
    background: linear-gradient(180deg, rgba(0,0,0,0.95), rgba(0,0,0,0)); 
    gap: 30px; border-bottom: 1px solid rgba(255, 69, 0, 0.2); 
    backdrop-filter: blur(10px);
  }

  .brand { 
    font-family: 'Cinzel', serif; 
    font-size: 2em; 
    font-weight: 700; 
    letter-spacing: 2px;
    background: linear-gradient(to top, #ff8c00, #ffd700); 
    -webkit-background-clip: text; 
    -webkit-text-fill-color: transparent; 
    text-shadow: 0 0 20px rgba(255, 69, 0, 0.5);
    display: flex; align-items: center; gap: 15px;
  }

  .nav-btn { 
    background: transparent; 
    border: 1px solid rgba(255, 255, 255, 0.1); 
    color: #ccc; 
    padding: 10px 20px; 
    border-radius: 4px; 
    cursor: pointer; 
    transition: all 0.3s; 
    font-family: 'Orbitron', sans-serif;
    letter-spacing: 1px;
    font-size: 0.8em;
    text-transform: uppercase;
  }
  .nav-btn:hover, .nav-btn.active { 
    border-color: var(--fire-primary); 
    color: var(--fire-secondary); 
    box-shadow: 0 0 15px rgba(255, 69, 0, 0.3);
  }

  /* HERO SECTION */
  .hero-section { padding: 60px 40px; text-align: center; }
  
  .game-card { 
    width: 450px; 
    background: var(--glass);
    border: 1px solid rgba(255, 69, 0, 0.3); 
    border-radius: 4px; 
    padding: 40px; 
    text-align: center; 
    position: relative; 
    overflow: hidden; 
    box-shadow: 0 0 50px rgba(0,0,0,0.5);
    transition: all 0.4s ease;
  }
  .game-card:hover { 
    transform: translateY(-5px) scale(1.02); 
    border-color: var(--fire-secondary); 
    box-shadow: 0 0 60px rgba(255, 69, 0, 0.2);
  }
  .game-card::before {
    content: '';
    position: absolute; top: 0; left: 0; width: 100%; height: 5px;
    background: linear-gradient(90deg, var(--fire-dark), var(--fire-primary), var(--fire-secondary));
    box-shadow: 0 0 20px var(--fire-primary);
  }

  .play-btn { 
    background: linear-gradient(135deg, #d32f2f, #ff6f00); 
    color: white; 
    border: none; 
    padding: 20px 0; 
    width: 100%;
    font-size: 1.4em; 
    font-weight: 900; 
    letter-spacing: 3px;
    text-transform: uppercase;
    cursor: pointer; 
    font-family: 'Orbitron', sans-serif;
    border-radius: 2px;
    position: relative;
    overflow: hidden;
    clip-path: polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px);
    transition: all 0.3s;
  }
  .play-btn:hover { 
    filter: brightness(1.2); 
    box-shadow: 0 0 30px rgba(255, 69, 0, 0.6);
  }

  .hive-status {
    position: fixed; bottom: 20px; right: 20px;
    background: rgba(0,0,0,0.8);
    border: 1px solid #333;
    padding: 10px 20px;
    border-radius: 30px;
    display: flex; align-items: center; gap: 10px;
    font-size: 0.8em;
    color: #888;
    backdrop-filter: blur(5px);
  }
  .hive-dot {
    width: 8px; height: 8px; background: #333; border-radius: 50%;
  }
  .hive-dot.online { background: #00ff00; box-shadow: 0 0 10px #00ff00; }
  .hive-dot.syncing { background: #ffd700; animation: blink 1s infinite; }
  
  @keyframes blink { 50% { opacity: 0.5; } }
  
  /* Game Styles */
  .dj-booth { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 80vh; color:white; }
  .login-container { text-align: center; }
  .game-input-area { margin-top: 20px; }
  .instructions { color: #ccc; margin-bottom: 20px; }
`;

function FireBackground() {
  const sparks = Array.from({ length: 30 }).map((_, i) => ({
    left: Math.random() * 100 + '%',
    duration: 2 + Math.random() * 4 + 's',
    delay: Math.random() * 2 + 's'
  }));

  return (
    <div className="fire-bg">
      {sparks.map((s, i) => (
        <div key={i} className="spark" style={{ left: s.left, animationDuration: s.duration, animationDelay: s.delay }} />
      ))}
    </div>
  );
}

// Reuse the SetlistSleuth Logic for the Money Game Engine
const SetlistSleuth = ({ token, handleLogout }) => {
  const [initialSetlist, setInitialSetlist] = useState([]);
  const [targetSetlist, setTargetSetlist] = useState([]);
  const [nextTrackToGuess, setNextTrackToGuess] = useState(null);
  const [foundTracks, setFoundTracks] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [guessesRemaining, setGuessesRemaining] = useState(3);
  const [gameWon, setGameWon] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const audioRef = useRef(null);

  useEffect(() => {
    // Game initialization logic (Mocked for now or restored from previous version)
    // For simplicity in this demo, we assume the user is just seeing the UI
  }, [token]);

  return (
    <div className="dj-booth">
      <h1 className="brand" style={{ fontSize: '2em' }}>MATCH IN PROGRESS</h1>
      <p style={{ color: '#888' }}>Hive Mind Pattern Analysis Active...</p>
      <div style={{ marginTop: 50, padding: 30, background: 'rgba(255,255,255,0.05)', borderRadius: 10, width: '80%', maxWidth: 600 }}>
        <h3 style={{ fontFamily: 'Orbitron' }}>Current Track</h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, margin: '20px 0' }}>
          <div style={{ width: 60, height: 60, background: '#333', borderRadius: '50%', border: '2px solid #f50' }}></div>
          <div style={{ height: 10, flex: 1, background: '#333', borderRadius: 5, overflow: 'hidden' }}>
            <div style={{ width: '60%', height: '100%', background: 'linear-gradient(90deg, #f50, #ffd700)' }}></div>
          </div>
        </div>
        <input type="text" placeholder="Enter Song Title..." style={{
          width: '100%', padding: 15, background: '#000', border: '1px solid #333', color: '#fff', fontSize: '1.2em', fontFamily: 'Inter'
        }} />
      </div>
      <button onClick={handleLogout} style={{ marginTop: 30, background: 'transparent', border: 'none', color: '#666', cursor: 'pointer' }}>Forfeit Match</button>
    </div>
  );
};

// --- CAT BOT ---
const CatBot = ({ message }) => (
  <div className="catbot-container" style={{
    position: 'fixed', bottom: '80px', right: '30px', zIndex: 100,
    display: 'flex', flexDirection: 'column', alignItems: 'flex-end'
  }}>
    <div className="speech-bubble" style={{
      background: '#fff', color: '#000', padding: '15px 20px', borderRadius: '20px 20px 0 20px',
      marginBottom: '10px', maxWidth: '250px', boxShadow: '0 0 20px #f50',
      fontFamily: 'Inter', fontWeight: 'bold', fontSize: '0.9em', opacity: 0, animation: 'pop-in 0.5s forwards'
    }}>
      {message}
    </div>
    <div className="catbot-avatar" style={{
      fontSize: '4em', filter: 'drop-shadow(0 0 10px #f50)',
      animation: 'float 3s infinite ease-in-out'
    }}>
      🐱‍👤
    </div>
    <style>{`
          @keyframes pop-in { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
          @keyframes float { 0% { transform: translateY(0px) rotate(0deg); } 50% { transform: translateY(-10px) rotate(5deg); } 100% { transform: translateY(0px) rotate(0deg); } }
      `}</style>
  </div>
);

// --- BLAZE LABEL (AI A&R) ---
const BlazeLabel = () => (
  <div className="hero-section">
    <h1 style={{ fontFamily: 'Cinzel', color: '#fff' }}>BLAZE RECORDS <span style={{ fontSize: '0.4em', background: '#f50', padding: '2px 5px', borderRadius: '4px' }}>AI POWERED</span></h1>
    <p style={{ color: '#888' }}>Hive Mind Pattern Recognition: <span style={{ color: '#0f0' }}>SCANNING SPOTIFY API...</span></p>

    <div style={{ marginTop: '40px', display: 'flex', gap: '30px', justifyContent: 'center', flexWrap: 'wrap' }}>
      {/* Artist Card 1 */}
      <div className="game-card" style={{ width: '300px', cursor: 'default' }}>
        <div style={{ width: '100%', height: '200px', background: '#222', marginBottom: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontSize: '3em' }}>🎸</span>
        </div>
        <h3 style={{ marginTop: 0 }}>Neon Drifter</h3>
        <p style={{ fontSize: '0.9em', color: '#ccc' }}>Genre: Synthwave</p>
        <div style={{ background: '#111', padding: '10px', margin: '15px 0', fontSize: '0.8em', color: '#888', textAlign: 'left' }}>
          <p>🔥 <strong>Viral Potential:</strong> 94%</p>
          <p>📉 <strong>Current Label:</strong> None</p>
        </div>
        <button className="play-btn" style={{ fontSize: '1em', padding: '10px' }}>AUTO-SIGN ARTIST</button>
      </div>

      {/* Artist Card 2 */}
      <div className="game-card" style={{ width: '300px', cursor: 'default' }}>
        <div style={{ width: '100%', height: '200px', background: '#222', marginBottom: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontSize: '3em' }}>🎤</span>
        </div>
        <h3 style={{ marginTop: 0 }}>Velvet Echo</h3>
        <p style={{ fontSize: '0.9em', color: '#ccc' }}>Genre: Lo-Fi R&B</p>
        <div style={{ background: '#111', padding: '10px', margin: '15px 0', fontSize: '0.8em', color: '#888', textAlign: 'left' }}>
          <p>🔥 <strong>Viral Potential:</strong> 88%</p>
          <p>📉 <strong>Current Label:</strong> Independent</p>
        </div>
        <button className="play-btn" style={{ fontSize: '1em', padding: '10px' }}>AUTO-SIGN ARTIST</button>
      </div>
    </div>
  </div>
);

// --- INFINITE AI MODE ---
const InfiniteMode = () => (
  <div className="dj-booth">
    <h1 style={{ fontFamily: 'Orbitron', color: '#f50', fontSize: '3em' }}>INFINITE <span style={{ color: '#fff' }}>GENERATOR</span></h1>
    <div style={{ width: '200px', height: '200px', borderRadius: '50%', background: 'conic-gradient(from 0deg, #f50, #000, #f50)', animation: 'spin-in 2s infinite linear', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 50px #f50' }}>
      <div style={{ width: '180px', height: '180px', background: '#000', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontSize: '3em' }}>🤖</span>
      </div>
    </div>
    <p style={{ marginTop: '30px', color: '#ccc', fontSize: '1.2em' }}>Generating Copyright-Free Beat...</p>
    <div style={{ display: 'flex', gap: '20px', marginTop: '20px' }}>
      <button className="nav-btn">Guess Genre</button>
      <button className="nav-btn">Guess BPM</button>
      <button className="nav-btn">Guess Mood</button>
    </div>
    <p style={{ marginTop: '20px', fontSize: '0.8em', color: '#666' }}>*Creator retains 100% ownership of generated tracks.</p>
  </div>
);

// --- GLOBAL PULSE LOBBY ---
const GlobalLobby = ({ onExit }) => (
  <div className="fire-bg" style={{ background: '#000', zIndex: 200 }}>
    <div style={{ textAlign: 'center', paddingTop: '100px' }}>
      <h1 style={{ fontSize: '4em', fontFamily: 'Orbitron', color: '#fff' }}>WAITING FOR PLAYERS</h1>
      <div style={{ fontSize: '8em', fontWeight: 'bold', color: '#f50', textShadow: '0 0 50px #f00' }}>42,089</div>
      <p style={{ color: '#fff', fontSize: '1.5em' }}>ARE BLAZED IN</p>
      <div style={{ marginTop: '50px' }}>
        <p style={{ color: '#888' }}>Event begins in 00:44:12</p>
        <button className="nav-btn" onClick={onExit} style={{ marginTop: '20px' }}>LEAVE LOBBY</button>
      </div>
    </div>
  </div>
);

// --- CREATOR DASHBOARD (Enhanced) ---
const AdminDashboard = () => (
  <div className="hero-section" style={{ textAlign: 'left', padding: '40px' }}>
    <h1 style={{ fontFamily: 'Orbitron', color: '#ffd700' }}>CREATOR CONTROL CENTER</h1>
    <p style={{ color: '#888' }}>Hive Mind Status: <span style={{ color: '#0f0' }}>ACTIVE MONITORING</span></p>

    <div style={{ display: 'flex', gap: '20px', marginTop: '30px', flexWrap: 'wrap' }}>
      <div className="game-card" style={{ flex: 1, minWidth: '300px', cursor: 'default' }}>
        <h3 style={{ color: '#f50', marginTop: 0 }}>🧠 Hive Mind Intelligence</h3>
        <div style={{ background: '#000', padding: '15px', borderRadius: '5px', height: '150px', display: 'flex', alignItems: 'flex-end', gap: '5px' }}>
          {[40, 60, 35, 80, 55, 90, 70].map((h, i) => (
            <div key={i} style={{ flex: 1, background: '#f50', height: `${h}%`, opacity: 0.7, borderRadius: '2px 2px 0 0' }}></div>
          ))}
        </div>
        <p style={{ fontSize: '0.8em', color: '#ccc', marginTop: '10px' }}>
          <strong>Real-time Detection:</strong> 3 Potential Cheaters Flagged.
        </p>
      </div>

      <div className="game-card" style={{ flex: 1, minWidth: '300px', cursor: 'default' }}>
        <h3 style={{ color: '#ffd700', marginTop: 0 }}>🐱‍👤 Cat Bot Reports</h3>
        <ul style={{ listStyle: 'none', padding: 0, color: '#ccc', fontSize: '0.9em' }}>
          <li style={{ padding: '10px', borderBottom: '1px solid #333' }}>
            <strong>Label Signings:</strong> 2 New Artists (+$20k value)
          </li>
          <li style={{ padding: '10px', borderBottom: '1px solid #333' }}>
            <strong>Gen-AI Rights:</strong> 500 Tracks Created
          </li>
          <li style={{ padding: '10px' }}>
            <strong>Total Revenue:</strong> <span style={{ color: '#0f0' }}>$14,500</span> (Today)
          </li>
        </ul>
      </div>
    </div>
  </div>
);

function App() {
  const [view, setView] = useState('dashboard'); // dashboard, money-legal, game, admin, label, infinite, lobby
  const [token, setToken] = useState("");
  const [hiveStatus, setHiveStatus] = useState('offline');
  const [showEntryConfirmation, setShowEntryConfirmation] = useState(false);
  const [showLearnSong, setShowLearnSong] = useState(false);
  const [currentSong, setCurrentSong] = useState(null);
  const [selectedNFT, setSelectedNFT] = useState(null);
  const [showNFTMintModal, setShowNFTMintModal] = useState(false);
  const [showCatBotPanel, setShowCatBotPanel] = useState(false);

  useEffect(() => {
    // Initialize Hive Mind
    hiveMind.initialize();
    setHiveStatus('syncing');

    // Simulate sync
    setTimeout(() => {
      setHiveStatus('online');
    }, 4000);

    let token = window.localStorage.getItem("token");
    const hash = window.location.hash;
    if (!token && hash) {
      const match = hash.match(/access_token=([^&]*)/);
      if (match) {
        token = match[1];
        window.localStorage.setItem("token", token);
        window.location.hash = "";
      }
    }
    setToken(token);
  }, []);

  const handleLogout = () => {
    setToken("");
    window.localStorage.removeItem("token");
    setView('dashboard');
  };

  const verifyForMoneyGame = () => {
    if (!token) {
      window.location.href = `${AUTH_ENDPOINT}?client_id=${CLIENT_ID}&redirect_uri=${REDIRECT_URI}&response_type=${RESPONSE_TYPE}&scope=user-read-private`;
    } else {
      setShowEntryConfirmation(true);
    }
  };

  // Determine Cat Bot's Message
  let catBotMsg = "I'm watching the mainframe... Stay sharp.";
  if (view === 'dashboard') catBotMsg = "Welcome, Player One. The Arena awaits your fire!";
  if (view === 'money-legal') catBotMsg = "Don't skip the fine print. I have to check your ID.";
  if (view === 'game') catBotMsg = "Listen closely... The Hive Mind is feeding you data.";
  if (view === 'admin') catBotMsg = "Reporting for duty. We signed 2 artists today.";
  if (view === 'label') catBotMsg = "I found these patterns in the noise. Gold mine?";
  if (view === 'infinite') catBotMsg = "Generating pure logic beats. No humans allowed.";
  if (hiveStatus === 'syncing') catBotMsg = "Syncing with the Neural Net... Hold tight.";

  return (
    <div className="dashboard">
      <style>{getDashboardStyles()}</style>
      <FireBackground />
      <CatBot message={catBotMsg} />

      {view !== 'lobby' && (
        <nav className="nav-bar">
          <div className="brand">
            <span style={{ fontSize: '1.5em' }}>🔥</span> BLAZE MIX MASTER
          </div>
          <div className="nav-items">
            <button className={`nav-btn ${view === 'dashboard' ? 'active' : ''}`} onClick={() => setView('dashboard')}>Game Library</button>
            {BLAZETV_CONFIG.enabled && (
              <button className={`nav-btn ${view === 'blazetv' ? 'active' : ''}`} onClick={() => setView('blazetv')}>BlazeTV</button>
            )}
            {FIRESTUDIO_CONFIG.enabled && (
              <button className={`nav-btn ${view === 'firestudio' ? 'active' : ''}`} onClick={() => setView('firestudio')}>🔥 FireStudio</button>
            )}
            <button className={`nav-btn ${view === 'label' ? 'active' : ''}`} onClick={() => setView('label')}>Blaze Records</button>
            <button className={`nav-btn ${view === 'infinite' ? 'active' : ''}`} onClick={() => setView('infinite')}>Infinite AI</button>
            <button className={`nav-btn ${view === 'admin' ? 'active' : ''}`} onClick={() => setView('admin')}>Creator Dashboard</button>
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: '10px' }}>
            {token && <button className="nav-btn" onClick={handleLogout}>Logout</button>}
            <button className="nav-btn" style={{ borderColor: '#ffd700', color: '#ffd700' }}>$0.00</button>
          </div>
        </nav>
      )}

      {view === 'dashboard' && (
        <div className="hero-section">
          <h1 style={{ fontSize: '3.5em', fontFamily: 'Cinzel, serif', textShadow: '0 0 30px rgba(0,0,0,0.8)' }}>
            THE ULTIMATE <span style={{ color: '#ff4500' }}>APP</span>
          </h1>
          <p style={{ color: '#aaa', fontSize: '1.1em', letterSpacing: '1px' }}>
            Powered by Artificial Hive Mind Technology
          </p>

          {/* WORLD CHANGING FEATURE: GLOBAL PULSE */}
          <div style={{ margin: '30px auto', maxWidth: '600px', background: 'linear-gradient(90deg, #800, #300)', padding: '2px', borderRadius: '10px', boxShadow: '0 0 40px #f00' }}>
            <div style={{ background: '#000', padding: '20px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ textAlign: 'left' }}>
                <h3 style={{ marginTop: 0, color: '#fff', display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ width: 10, height: 10, background: '#f00', borderRadius: '50%', display: 'inline-block', boxShadow: '0 0 10px #f00' }}></span>
                  GLOBAL LIVE EVENT
                </h3>
                <p style={{ color: '#ccc', fontSize: '0.9em', margin: 0 }}>World Tournament #4229 starts in:</p>
              </div>
              <div style={{ fontSize: '2em', fontFamily: 'Orbitron', color: '#fff' }}>
                00:45:12
              </div>
              <button onClick={() => setView('lobby')} style={{ background: '#fff', color: '#000', border: 'none', padding: '10px 20px', fontWeight: 'bold', borderRadius: '20px', cursor: 'pointer' }}>JOIN QUEUE</button>
            </div>
          </div>

          {/* Game Mode Cards - RESTORED */}
          <GameModeCards 
            onSelectMode={(modeId) => {
              setCurrentSong({
                title: 'Sample Song',
                artist: 'Sample Artist',
                year: 2024,
                description: 'This is a sample track to test the gameplay flow.',
                hint: 'Listen for the distinctive guitar riff in the intro.'
              });
              setShowLearnSong(true);
            }}
            onEnterArena={() => setShowEntryConfirmation(true)}
          />

          {/* NFT Rewards Section - RESTORED */}
          <div style={{ maxWidth: '1200px', margin: '40px auto' }}>
            <NFTRewards 
              onMint={(nft) => {
                setSelectedNFT(nft);
                setShowNFTMintModal(true);
              }}
              onView={(nft) => console.log('Viewing NFT:', nft)}
            />
          </div>
        </div>
      )}

      {view === 'admin' && <AdminDashboard />}
      {view === 'label' && <BlazeLabel />}
      {view === 'infinite' && <InfiniteMode />}
      {view === 'blazetv' && <BlazeTV />}
      {view === 'firestudio' && <FireStudioLite />}
      {view === 'lobby' && <GlobalLobby onExit={() => setView('dashboard')} />}

      {view === 'money-legal' && (
        <div className="dj-booth">
          <div className="login-container" style={{ maxWidth: '600px', margin: '80px auto', background: 'rgba(0,0,0,0.9)', border: '1px solid #f50', boxShadow: '0 0 50px rgba(255,69,0,0.2)' }}>
            <h1 className="game-title" style={{ fontSize: '2em', fontFamily: 'Cinzel, serif', color: '#f50' }}>VERIFICATION REQUIRED</h1>
            <div style={{ textAlign: 'left', color: '#ccc', marginBottom: '30px', padding: '20px', borderRadius: '4px' }}>
              <p style={{ fontStyle: 'italic', color: '#888' }}>Hive Mind Protocol 7.2 Active...</p>
              <h3 style={{ color: '#fff', marginTop: 10 }}>Protocol: Skill-Based Entry</h3>
              <p>Blaze Mix Master is a competition of skill. Results depend on your reaction time and music knowledge.</p>
              <hr style={{ borderColor: '#333', margin: '15px 0' }} />
              <label style={{ display: 'flex', gap: '10px', alignItems: 'center', cursor: 'pointer', padding: '10px', background: 'rgba(255,255,255,0.05)' }}>
                <input type="checkbox" /> I am 18 years of age or older.
              </label>
              <label style={{ display: 'flex', gap: '10px', alignItems: 'center', marginTop: '10px', cursor: 'pointer', padding: '10px', background: 'rgba(255,255,255,0.05)' }}>
                <input type="checkbox" /> I am not located in restricted jurisdictions (AZ, MT, TN).
              </label>
            </div>
            <div style={{ display: 'flex', gap: '20px', justifyContent: 'center' }}>
              <button className="nav-btn" onClick={() => setView('dashboard')}>ABORT</button>
              <button className="play-btn" onClick={() => setView('game')}>INITIATE LAUNCH</button>
            </div>
          </div>
        </div>
      )}

      {view === 'game' && (
        <SetlistSleuth token={token} handleLogout={() => setView('dashboard')} />
      )}

      {/* Entry Confirmation Modal - RESTORED */}
      <EntryConfirmationModal
        isOpen={showEntryConfirmation}
        onConfirm={() => {
          setShowEntryConfirmation(false);
          setView('money-legal');
        }}
        onCancel={() => setShowEntryConfirmation(false)}
      />

      {/* Learn This Song Popup - RESTORED */}
      <LearnThisSongPopup
        isOpen={showLearnSong}
        song={currentSong}
        onClose={() => setShowLearnSong(false)}
        onLearnMore={(song) => {
          console.log('Learning more about:', song);
          // Could open a detailed view here
        }}
      />

      {/* NFT Mint Modal - RESTORED */}
      <NFTMintModal
        isOpen={showNFTMintModal}
        nft={selectedNFT}
        onClose={() => setShowNFTMintModal(false)}
        onMintConfirm={(txHash, nft) => {
          console.log('NFT minted:', nft, 'TX Hash:', txHash);
          // Handle successful mint
        }}
      />

      {/* Hive Mind Widget (NEW) */}
      {HIVEMIND_WIDGET_CONFIG.enabled && (
        <HiveMindWidget status={hiveStatus} />
      )}

      {/* CatBot Panel (NEW) */}
      {CATBOT_CONFIG.enabled && (
        <>
          {/* CatBot Chat Panel */}
          <CatBotPanel
            isOpen={showCatBotPanel}
            onClose={() => setShowCatBotPanel(false)}
            view={view}
          />

          {/* CatBot Button */}
          <button
            onClick={() => setShowCatBotPanel(!showCatBotPanel)}
            style={{
              position: 'fixed',
              bottom: '20px',
              right: '20px',
              width: '60px',
              height: '60px',
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #ff0055 0%, #ff3366 100%)',
              border: '3px solid #ffcc00',
              color: '#fff',
              fontSize: '2em',
              cursor: 'pointer',
              boxShadow: '0 0 30px rgba(255,0,85,0.5)',
              zIndex: 999,
              transition: 'all 0.3s ease',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            onMouseOver={(e) => {
              e.currentTarget.style.boxShadow = '0 0 50px rgba(255,0,85,0.8), 0 0 20px rgba(255,204,0,0.6)';
              e.currentTarget.style.transform = 'scale(1.1)';
            }}
            onMouseOut={(e) => {
              e.currentTarget.style.boxShadow = '0 0 30px rgba(255,0,85,0.5)';
              e.currentTarget.style.transform = 'scale(1)';
            }}
            title="Chat with CatBot"
          >
            🐱
          </button>
        </>
      )}

      {/* Legacy hive-status (kept for CSS compatibility) - can be removed later */}
      <div className="hive-status" style={{ display: 'none' }}>
        <div className={`hive-dot ${hiveStatus}`}></div>
        <span>HIVE MIND: {hiveStatus.toUpperCase()}</span>
      </div>
    </div>
  );
}

export default App;