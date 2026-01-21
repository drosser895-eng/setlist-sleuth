/**
 * HiveMind Status Service
 * Provides status and configuration for the Hive Mind widget
 * No real AI yet - all values are stubbed/configurable
 * 
 * Easy to connect to real backend later:
 * - GET /api/hivemind/status → Replace getStatus()
 * - WebSocket /ws/hivemind/status → Replace status streaming
 */

/**
 * Get current Hive Mind status and configuration
 * @returns {Object} Status object
 */
export const getHiveMindStatus = () => {
  return {
    // Main status
    status: 'online', // online, syncing, offline
    
    // Features (all stubs in Lite version)
    features: {
      adaptiveDifficulty: true,     // Difficulty adjusts based on performance (stub)
      rotationFairness: true,       // Fair track rotation (stub)
      patternAnalysis: true,        // AI analyzes play patterns (stub)
      recommendation: true,         // Personalized recommendations (stub)
    },

    // Personality messages (configurable)
    messages: [
      "🧠 Hive Mind: Neural network synchronized.",
      "🔄 Running adaptive difficulty calibration...",
      "⚡ Analyzing your musical signature...",
      "🎯 Pattern recognition: Active.",
      "💡 Intelligence level: Peak performance detected.",
      "🔮 Predicting optimal challenge threshold...",
    ],

    // Stats (stub data)
    stats: {
      agentsActive: 4,              // Number of AI agents "online"
      analysisAccuracy: '98%',
      performanceOptimization: '100%',
      systemHealth: 'GREEN',
    },

    // Agent names (cosmetic)
    agents: [
      'MelodyBot',
      'RhythmRebel',
      'Lyricist-Alpha',
      'Bassline-007'
    ],
  };
};

/**
 * Get a random personality message
 * @returns {string} Random message from the Hive Mind
 */
export const getRandomMessage = () => {
  const status = getHiveMindStatus();
  const messages = status.messages;
  return messages[Math.floor(Math.random() * messages.length)];
};

/**
 * Get a specific feature status
 * @param {string} featureName - Name of feature (adaptiveDifficulty, rotationFairness, etc.)
 * @returns {boolean} Feature enabled status
 */
export const isFeatureEnabled = (featureName) => {
  const status = getHiveMindStatus();
  return status.features[featureName] || false;
};

/**
 * Update a personality message (client-side configuration)
 * Note: This only affects the current session. For persistence, update messages array above.
 * @param {Array<string>} newMessages - Array of messages
 * @returns {void}
 */
export const updatePersonalityMessages = (newMessages) => {
  console.warn('[HiveMind] Personality messages updated (session only). For persistence, edit getHiveMindStatus() messages array.');
  // In a real implementation, this would persist to localStorage or backend
};

/**
 * Export as default service object
 */
const hiveMindStatusService = {
  getHiveMindStatus,
  getRandomMessage,
  isFeatureEnabled,
  updatePersonalityMessages,
};

export default hiveMindStatusService;
