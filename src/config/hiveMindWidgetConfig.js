/**
 * HiveMind Widget Feature Flag Configuration
 * Controls whether the HiveMind widget is visible
 * 
 * Usage: import { HIVEMIND_WIDGET_CONFIG } from './config/hiveMindWidgetConfig';
 *        if (HIVEMIND_WIDGET_CONFIG.enabled) { ... show HiveMindWidget ... }
 */

export const HIVEMIND_WIDGET_CONFIG = {
  // Main feature flag (default: true)
  enabled: process.env.REACT_APP_ENABLE_HIVEMIND_WIDGET !== 'false',

  // Show on specific screens
  screens: {
    dashboard: true,        // Show on main dashboard
    game: true,            // Show during game/arena
    label: true,           // Show on Blaze Records
    infinite: true,        // Show on Infinite AI
    lobby: true,           // Show on global lobby
    all: true,             // Show everywhere (override above)
  },

  // Default settings
  defaults: {
    initiallyExpanded: false,  // Start collapsed
    showMessages: true,        // Show personality messages
    updateInterval: 15000,     // Update message every 15s
  },
};

export default HIVEMIND_WIDGET_CONFIG;
