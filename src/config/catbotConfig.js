/**
 * CatBot Feature Flag Configuration
 * Controls whether CatBot chat panel is available
 * 
 * Usage: import { CATBOT_CONFIG } from './config/catbotConfig';
 *        if (CATBOT_CONFIG.enabled) { ... show CatBot button ... }
 */

export const CATBOT_CONFIG = {
  // Main feature flag (default: true)
  enabled: process.env.REACT_APP_ENABLE_CATBOT !== 'false',

  // Show on specific screens
  screens: {
    dashboard: true,    // Show on main dashboard
    game: true,        // Show during gameplay
    label: true,       // Show on Blaze Records
    infinite: true,    // Show on Infinite AI
    lobby: true,       // Show on global lobby
    admin: true,       // Show on Creator Dashboard
    blazetv: true,     // Show on BlazeTV
    firestudio: true,  // Show on FireStudio
    all: true,         // Show everywhere (override above)
  },

  // Default settings
  defaults: {
    startClosed: true,          // Panel starts closed
    showContextTips: true,      // Show tips for current view
    enableSearch: true,         // Allow searching Q&A
    animationDuration: 400,     // Animation speed in ms
  },

  // Quick reply settings
  quickReplies: {
    maxVisible: 4,              // Show 4 main quick replies
    showMoreOnSearch: true,     // Show more results when searching
  },
};

export default CATBOT_CONFIG;
