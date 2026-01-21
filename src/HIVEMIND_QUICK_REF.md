# 🧠 HiveMind Widget - Quick Reference

## Widget Location
**Bottom-right corner** (fixed position, always visible)

## Enable/Disable
```bash
# Enable (default)
npm run dev

# Disable
REACT_APP_ENABLE_HIVEMIND_WIDGET=false npm run dev
```

## What It Shows

**Collapsed**
```
[●] HIVE MIND: ONLINE ▶
```
- Dot color: Green (online), Yellow (syncing), Red (offline)
- Status label
- Click to expand

**Expanded**
- Features: Adaptive Difficulty, Rotation Fairness, Pattern Analysis, Recommendations
- Stats: Agents active, accuracy, optimization, system health
- Agent list: MelodyBot, RhythmRebel, Lyricist-Alpha, Bassline-007

**Floating Messages** (when online/syncing)
```
🧠 Hive Mind: Neural network synchronized.
```
- Changes every 15 seconds
- Only shows when not expanded
- From randomized message array

## Change Personality Messages

**File**: `src/services/hiveMindStatusService.js`

Find this section (line 27-33):
```javascript
messages: [
  "🧠 Hive Mind: Neural network synchronized.",
  "🔄 Running adaptive difficulty calibration...",
  "⚡ Analyzing your musical signature...",
  "🎯 Pattern recognition: Active.",
  "💡 Intelligence level: Peak performance detected.",
  "🔮 Predicting optimal challenge threshold...",
],
```

Add your messages to the array, then rebuild:
```bash
npm run build
```

## Change Update Interval

**File**: `src/components/HiveMindWidget.jsx` (line 21)

```javascript
// Default: 15000 ms (15 seconds)
const messageInterval = setInterval(() => {
  setCurrentMessage(getRandomMessage());
}, 15000); // ← Change this number
```

Options:
- `5000` = 5 seconds
- `10000` = 10 seconds
- `30000` = 30 seconds

## Connect to Backend Later

**Current Code** (mock service):
```javascript
// src/services/hiveMindStatusService.js
export const getHiveMindStatus = () => {
  return {
    status: 'online',
    features: { ... },
    messages: [ ... ],
    stats: { ... },
  };
};
```

**Replace With** (API call):
```javascript
export const getHiveMindStatus = async () => {
  const response = await fetch('/api/hivemind/status');
  return response.json();
};
```

**Widget automatically uses new data** (no changes needed).

## Feature Flags

All features are stubs in this version:
- ✓ Adaptive Difficulty (stub - difficulty doesn't change)
- ✓ Rotation Fairness (stub - rotation is still random)
- ✓ Pattern Analysis (stub - no actual analysis)
- ✓ Recommendation (stub - no personalized recommendations)

To enable actual features, see Phase 2 documentation.

## Service API

```javascript
import hiveMindStatusService from '../services/hiveMindStatusService';

// Get full status
const status = hiveMindStatusService.getHiveMindStatus();

// Get random message
const msg = hiveMindStatusService.getRandomMessage();

// Check if feature enabled
const isDifficultyAdaptive = hiveMindStatusService.isFeatureEnabled('adaptiveDifficulty');

// Update messages (session only - not persistent)
hiveMindStatusService.updatePersonalityMessages([
  "Custom message 1",
  "Custom message 2",
]);
```

## Status Indicator Colors

| Dot | Status | Meaning |
|-----|--------|---------|
| 🟢 Green | ONLINE | Running normally |
| 🟡 Yellow (pulsing) | SYNCING | Starting up / syncing agents |
| 🔴 Red | OFFLINE | Not running |

## Files Reference

| File | Purpose |
|------|---------|
| `src/services/hiveMindStatusService.js` | Status & messages (mock data) |
| `src/components/HiveMindWidget.jsx` | UI component (195 lines) |
| `src/config/hiveMindWidgetConfig.js` | Feature flag (25 lines) |
| `src/App.js` | Integration (imports + render) |

## Test It

```bash
# 1. Start dev server
npm run dev

# 2. Open app
# Should see widget in bottom-right

# 3. Click widget
# Expands to show features/stats

# 4. Watch messages change
# Every 15 seconds (or custom interval)

# 5. Play a game
# Widget is cosmetic only - doesn't affect gameplay

# 6. During startup (first 4 seconds)
# Should see SYNCING status with pulsing yellow dot
```

## Status Sequence on Startup

1. App loads → `hiveStatus = 'offline'` (red dot)
2. `hiveMind.initialize()` called → `hiveStatus = 'syncing'` (yellow dot, pulsing)
3. After 4 seconds → `hiveStatus = 'online'` (green dot)

## Known Limitations

- Messages don't track player performance (yet)
- Features don't affect game mechanics (yet)
- No backend integration (yet)
- Single global status (not per-player)

## Cosmetic-Only

The HiveMind widget is purely cosmetic in this version:
- ✅ Shows status
- ✅ Displays configurable messages
- ✅ Lists features & stats
- ❌ Does NOT affect game difficulty
- ❌ Does NOT change track rotation
- ❌ Does NOT analyze your play
- ❌ Does NOT make recommendations

All game logic is independent of widget.
