# 🔥 FireStudio Lite - Quick Reference

## Enable FireStudio
```bash
REACT_APP_ENABLE_FIRESTUDIO=true npm run dev
```

## What You Get (MVP)
- ✅ Select from 4 mock tracks
- ✅ Trim clips with range sliders
- ✅ Save as "presets" (localStorage)
- ✅ View/delete saved presets
- ✅ Fire-themed UI matching app brand

## What's NOT Included Yet
- ❌ Backend persistence
- ❌ Cloud storage
- ❌ HLS streaming
- ❌ Publish to BlazeTV
- ❌ Analytics/earnings
- ❌ Export/download

## Files Reference

| File | Purpose |
|------|---------|
| `src/pages/FireStudio.jsx` | Main component (486 lines) |
| `src/services/clipPresetService.js` | localStorage service (128 lines) |
| `src/config/fireStudioConfig.js` | Feature flag config (30 lines) |
| `src/App.js` | Integration (imports, nav, routing) |

## Service API

```javascript
import clipPresetService from '../services/clipPresetService';

// Get all presets
const presets = clipPresetService.getAllClipPresets();

// Save a preset
const newPreset = clipPresetService.saveClipPreset({
  name: 'My Clip',
  trackTitle: 'Song Title',
  trackArtist: 'Artist',
  startTime: 15,
  endTime: 75,
  thumbnail: 'url...'
});

// Delete a preset
clipPresetService.deleteClipPreset(presetId);

// Get stats
const stats = clipPresetService.getClipPresetsStats();
// { totalCount, totalDuration, oldestPreset, newestPreset }
```

## Feature Flag Usage

```javascript
import { FIRESTUDIO_CONFIG } from './config/fireStudioConfig';

if (FIRESTUDIO_CONFIG.enabled) {
  // FireStudio is visible
}

// Check specific features
if (FIRESTUDIO_CONFIG.features.createClip) {
  // Can create clips
}

// Check limits
const maxDuration = FIRESTUDIO_CONFIG.limits.maxClipDuration; // 600s
```

## Preset Data Structure

```javascript
{
  id: 'clip-1674052566000',        // Auto-generated or provided
  name: 'Sunset Acoustic Snippet',  // User-entered
  trackTitle: 'Acoustic Sunset',    // From track selection
  trackArtist: 'Luna Studio',       // From track selection
  startTime: 15,                    // Seconds
  endTime: 75,                      // Seconds
  duration: 60,                     // Calculated (endTime - startTime)
  thumbnail: 'https://...',         // Placeholder URL
  createdAt: '2026-01-21T13:16:...' // ISO string
  updatedAt: '2026-01-21T13:16:...' // ISO string
  tags: ['user-created']            // Array of tags
}
```

## Replace localStorage with API

When backend is ready, update `clipPresetService.js`:

```javascript
// OLD (localStorage)
export const saveClipPreset = (preset) => {
  const presets = getAllClipPresets();
  presets.push(newPreset);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
  return newPreset;
};

// NEW (API)
export const saveClipPreset = async (preset) => {
  const response = await fetch('/api/clips/presets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(preset)
  });
  return response.json();
};
```

Same interface = no changes needed in FireStudio component!

## Build Status
✅ PASSED (78.26 kB main bundle)

## Test It Out
1. Set env: `REACT_APP_ENABLE_FIRESTUDIO=true`
2. Start: `npm run dev`
3. Click "🔥 FireStudio" in nav
4. Create a clip → save → see it in Presets tab
5. Refresh page → preset persists (localStorage)
6. Delete preset → gone

## Notes
- No core gameplay impact
- Safe feature flag
- Ready for backend integration
- localStorage ≈ 5-10 presets before quota
