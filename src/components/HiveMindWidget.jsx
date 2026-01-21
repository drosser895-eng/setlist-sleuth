import React, { useState, useEffect } from 'react';
import { getHiveMindStatus, getRandomMessage } from '../services/hiveMindStatusService';

/**
 * HiveMindWidget
 * Displays Hive Mind status, features, and personality messages
 * 
 * Props:
 *   - status: string ('online', 'syncing', 'offline')
 *   - showDetails: boolean (expand to show features and stats)
 * 
 * Features:
 *   - Status indicator (dot color changes with status)
 *   - Main label "HIVE MIND: <STATUS>"
 *   - Optional personality message bubble
 *   - Expandable details (features, stats, agents)
 *   - Feature flag compatible
 */

const HiveMindWidget = ({ status = 'online', showDetails = false }) => {
  const [isExpanded, setIsExpanded] = useState(showDetails);
  const [currentMessage, setCurrentMessage] = useState('');
  const [hiveData, setHiveData] = useState(null);

  useEffect(() => {
    // Load Hive Mind status
    const data = getHiveMindStatus();
    setHiveData(data);

    // Set initial message
    setCurrentMessage(getRandomMessage());

    // Update message every 15 seconds
    const messageInterval = setInterval(() => {
      setCurrentMessage(getRandomMessage());
    }, 15000);

    return () => clearInterval(messageInterval);
  }, []);

  if (!hiveData) return null;

  // Dot color based on status
  const statusColors = {
    online: '#0f0',      // Green
    syncing: '#ff0',     // Yellow
    offline: '#f00',     // Red
  };

  const dotColor = statusColors[status] || statusColors.offline;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '20px',
        right: '20px',
        fontFamily: 'Inter, sans-serif',
        zIndex: 999,
      }}
    >
      {/* Personality Message Bubble (only show when online or syncing) */}
      {(status === 'online' || status === 'syncing') && currentMessage && !isExpanded && (
        <div
          style={{
            background: 'rgba(0, 255, 0, 0.1)',
            border: '1px solid #0f0',
            borderRadius: '10px',
            padding: '10px 15px',
            marginBottom: '10px',
            fontSize: '0.85em',
            color: '#0f0',
            maxWidth: '200px',
            textAlign: 'center',
            fontWeight: '500',
            animation: 'fadeIn 0.5s ease-in',
            textShadow: '0 0 5px rgba(0,255,0,0.3)',
          }}
        >
          {currentMessage}
        </div>
      )}

      {/* Main Widget */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        style={{
          background: 'rgba(0, 0, 0, 0.85)',
          border: `2px solid ${dotColor}`,
          borderRadius: '8px',
          padding: '12px 15px',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          color: '#fff',
          fontSize: '0.95em',
          fontWeight: 'bold',
          transition: 'all 0.3s ease',
          boxShadow: `0 0 15px ${dotColor}80, inset 0 0 10px ${dotColor}20`,
          fontFamily: 'Orbitron, sans-serif',
          width: '100%',
        }}
        onMouseOver={(e) => {
          e.currentTarget.style.boxShadow = `0 0 25px ${dotColor}, inset 0 0 15px ${dotColor}40`;
          e.currentTarget.style.transform = 'scale(1.05)';
        }}
        onMouseOut={(e) => {
          e.currentTarget.style.boxShadow = `0 0 15px ${dotColor}80, inset 0 0 10px ${dotColor}20`;
          e.currentTarget.style.transform = 'scale(1)';
        }}
      >
        {/* Status Dot */}
        <div
          style={{
            width: '12px',
            height: '12px',
            borderRadius: '50%',
            background: dotColor,
            boxShadow: `0 0 8px ${dotColor}`,
            animation: status === 'syncing' ? 'pulse 1.5s ease-in-out infinite' : 'none',
          }}
        />

        {/* Label */}
        <span>
          HIVE MIND: <span style={{ color: dotColor }}>{status.toUpperCase()}</span>
        </span>

        {/* Expand Icon */}
        <span style={{ marginLeft: 'auto', fontSize: '0.8em' }}>
          {isExpanded ? '▼' : '▶'}
        </span>
      </button>

      {/* Expanded Details */}
      {isExpanded && (
        <div
          style={{
            marginTop: '10px',
            background: 'rgba(0, 0, 0, 0.9)',
            border: `1px solid ${dotColor}`,
            borderRadius: '8px',
            padding: '15px',
            color: '#aaa',
            fontSize: '0.85em',
            fontFamily: 'Courier New, monospace',
            maxWidth: '280px',
            animation: 'slideDown 0.3s ease-out',
          }}
        >
          {/* Features */}
          <div style={{ marginBottom: '12px' }}>
            <div style={{ color: '#fff', fontWeight: 'bold', marginBottom: '5px' }}>⚙️ Features</div>
            {Object.entries(hiveData.features).map(([key, value]) => (
              <div key={key} style={{ fontSize: '0.8em', color: value ? '#0f0' : '#666' }}>
                <span style={{ display: 'inline-block', width: '200px' }}>
                  {key.replace(/([A-Z])/g, ' $1').trim()}:
                </span>
                <span>{value ? '✓ ON' : '✗ OFF'}</span>
              </div>
            ))}
          </div>

          {/* Stats */}
          <div style={{ marginBottom: '12px', borderTop: '1px solid #333', paddingTop: '10px' }}>
            <div style={{ color: '#fff', fontWeight: 'bold', marginBottom: '5px' }}>📊 Status</div>
            <div style={{ fontSize: '0.8em' }}>
              <div>Agents: {hiveData.stats.agentsActive}/{hiveData.agents.length}</div>
              <div>Accuracy: {hiveData.stats.analysisAccuracy}</div>
              <div>Optimization: {hiveData.stats.performanceOptimization}</div>
              <div style={{ color: '#0f0', marginTop: '5px' }}>
                System: {hiveData.stats.systemHealth}
              </div>
            </div>
          </div>

          {/* Agent List */}
          <div style={{ borderTop: '1px solid #333', paddingTop: '10px' }}>
            <div style={{ color: '#fff', fontWeight: 'bold', marginBottom: '5px' }}>🤖 Agents</div>
            <div style={{ fontSize: '0.75em', color: '#666' }}>
              {hiveData.agents.map((agent) => (
                <div key={agent} style={{ marginBottom: '3px' }}>
                  • {agent}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* CSS Animations */}
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
        @keyframes slideDown {
          from {
            opacity: 0;
            transform: translateY(-10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
      `}</style>
    </div>
  );
};

export default HiveMindWidget;
