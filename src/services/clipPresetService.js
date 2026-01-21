/**
 * Clip Preset Service
 * Manages local storage of user-created clip presets
 * No backend yet; data persisted to localStorage only
 * 
 * Easy to replace with API calls later:
 * - POST /api/clips/presets (save)
 * - GET /api/clips/presets (list)
 * - DELETE /api/clips/presets/:id (delete)
 */

const STORAGE_KEY = 'blazemix_clip_presets';

/**
 * Get all saved clip presets
 * @returns {Array} Array of clip preset objects
 */
export const getAllClipPresets = () => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch (error) {
    console.error('Error loading clip presets:', error);
    return [];
  }
};

/**
 * Get a single clip preset by ID
 * @param {string} id - Preset ID
 * @returns {Object|null} Clip preset or null if not found
 */
export const getClipPreset = (id) => {
  const presets = getAllClipPresets();
  return presets.find((p) => p.id === id) || null;
};

/**
 * Save a new clip preset
 * @param {Object} preset - Clip preset object
 * @returns {Object} Saved preset with ID
 */
export const saveClipPreset = (preset) => {
  try {
    const presets = getAllClipPresets();
    
    // Generate ID if not provided
    const newPreset = {
      id: preset.id || `clip-${Date.now()}`,
      name: preset.name || 'Untitled Clip',
      trackTitle: preset.trackTitle || 'Unknown Track',
      trackArtist: preset.trackArtist || 'Unknown Artist',
      startTime: preset.startTime || 0, // in seconds
      endTime: preset.endTime || 60,
      duration: (preset.endTime || 60) - (preset.startTime || 0),
      thumbnail: preset.thumbnail || null,
      createdAt: preset.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      tags: preset.tags || [],
    };
    
    // Check if updating existing
    const existingIndex = presets.findIndex((p) => p.id === newPreset.id);
    if (existingIndex >= 0) {
      presets[existingIndex] = newPreset;
    } else {
      presets.push(newPreset);
    }
    
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
    return newPreset;
  } catch (error) {
    console.error('Error saving clip preset:', error);
    throw error;
  }
};

/**
 * Delete a clip preset by ID
 * @param {string} id - Preset ID
 * @returns {boolean} Success status
 */
export const deleteClipPreset = (id) => {
  try {
    const presets = getAllClipPresets();
    const filtered = presets.filter((p) => p.id !== id);
    
    if (filtered.length === presets.length) {
      console.warn(`Preset ${id} not found`);
      return false;
    }
    
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
    return true;
  } catch (error) {
    console.error('Error deleting clip preset:', error);
    throw error;
  }
};

/**
 * Clear all clip presets
 * @returns {void}
 */
export const clearAllClipPresets = () => {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.error('Error clearing clip presets:', error);
    throw error;
  }
};

/**
 * Get storage stats
 * @returns {Object} Stats about stored presets
 */
export const getClipPresetsStats = () => {
  const presets = getAllClipPresets();
  return {
    totalCount: presets.length,
    totalDuration: presets.reduce((sum, p) => sum + (p.duration || 0), 0),
    oldestPreset: presets.length > 0 ? presets[0].createdAt : null,
    newestPreset: presets.length > 0 ? presets[presets.length - 1].createdAt : null,
  };
};

// Export as default service object
const clipPresetService = {
  getAllClipPresets,
  getClipPreset,
  saveClipPreset,
  deleteClipPreset,
  clearAllClipPresets,
  getClipPresetsStats,
};

export default clipPresetService;
