/**
 * FireStudio Feature Flag Configuration
 * Controls whether FireStudio Lite is visible and accessible
 * 
 * Usage: import { FIRESTUDIO_CONFIG } from './config/fireStudioConfig';
 *        if (FIRESTUDIO_CONFIG.enabled) { ... show FireStudio ... }
 */

export const FIRESTUDIO_CONFIG = {
  // Main feature flag
  enabled: process.env.REACT_APP_ENABLE_FIRESTUDIO === 'true',

  // Version indicator (for future compatibility)
  version: '1.0-lite',

  // Feature set for this version
  features: {
    createClip: true,        // Can create new clips
    trimClip: true,          // Can trim start/end times
    localStorage: true,      // Persists to browser localStorage
    viewPresets: true,       // Can view saved presets
    deletePreset: true,      // Can delete presets
    export: false,           // Export clips (future)
    publish: false,          // Publish to BlazeTV (future)
    cloudSync: false,        // Cloud backup (future)
    analytics: false,        // Earnings/views (future)
    ai_enhancement: false,   // AI auto-edit (future)
  },

  // Storage limits
  limits: {
    maxPresetsPerUser: 50,        // Local storage quota
    maxClipDuration: 600,         // 10 minutes max
    maxFileSize: 1024 * 1024 * 100, // 100 MB (when backend)
  },

  // UI settings
  ui: {
    showMVPNotice: true,    // Show "This is Lite" notice
    showExportButton: false, // Gray out export option
    showPublishButton: false, // Gray out publish option
  },
};

export default FIRESTUDIO_CONFIG;
