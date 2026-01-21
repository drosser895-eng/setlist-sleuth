# 🐱 CatBot - Quick Reference

## Launch CatBot

**Floating button**: Bottom-right corner of screen
- 🐱 cat emoji
- Red with yellow border
- Click to open/close

## What It Shows

**When Opened**:
1. Welcome message (context-aware)
2. Tips for current screen
3. Search box
4. 4 quick reply buttons (or search results)

**When You Click a Button**:
- Full answer displayed
- Formatted text with descriptions
- "Back" button to return

## Current Answers

**Quick Replies (4 buttons)**:
1. How to Play
2. Why didn't my answer count?
3. How do prizes work?
4. Where do I find BlazeTV?

**Searchable (all 13 questions)**:
- What is Infinite AI?
- How do I create content?
- What is the Hive Mind?
- I found a bug!
- Can I play offline?
- Plus 8 frequent actions...

## Enable/Disable

```bash
# Disable
REACT_APP_ENABLE_CATBOT=false npm run dev

# Enable (default)
npm run dev
```

## Add New Answer

**Edit**: `src/data/CatBotKnowledge.js`

Add to `answers` object:
```javascript
answers: {
  'Your Question': {
    title: '📝 Your Title',
    body: `Your answer text here.`,
    context: ['dashboard', 'game'],  // optional
  },
}
```

Rebuild:
```bash
npm run build
```

## Add Quick Reply Button

**Edit**: `src/data/CatBotKnowledge.js`

Add to `quickReplies` array:
```javascript
quickReplies: [
  'How to Play',
  'Your Question',  // ← New button
  // ... rest
],
```

## Change Button Position

**Edit**: `src/App.js` (around line 565)

```javascript
bottom: '20px',  // Distance from bottom
right: '20px',   // Distance from right
```

## Context Tips

Each view shows different tips:
- `dashboard` - Game suggestions
- `game` - Gameplay hints
- `lobby` - Tournament info
- `label` - Blaze Records help
- `infinite` - Infinite AI mode
- `admin` - Creator Dashboard
- `blazetv` - BlazeTV guide
- `firestudio` - FireStudio help

Edit in `src/data/CatBotKnowledge.js`:
```javascript
contextTips: {
  myView: [
    '💡 Tip 1',
    '💡 Tip 2',
    '💡 Tip 3',
  ],
}
```

## Contextual Messages

Welcome message changes based on view:
- `dashboard` - "Welcome to Blaze Mix Master..."
- `game` - "Good luck! Listen carefully..."
- etc.

Edit in `src/data/CatBotKnowledge.js`:
```javascript
contextualMessages: {
  myView: '👋 Custom message',
}
```

## Safety

✅ No network calls  
✅ No scoring changes  
✅ Fully local (no tracking)  
✅ Feature-flagged  
✅ Cosmetic only  

## Files

| File | Purpose |
|------|---------|
| `src/data/CatBotKnowledge.js` | Q&A database |
| `src/components/CatBotPanel.jsx` | Chat UI |
| `src/config/catbotConfig.js` | Feature flag |
| `src/App.js` | Button + integration |

## API

```javascript
import { 
  getAnswer,
  getContextualMessage,
  getContextTips,
  searchFrequentAction
} from '../data/CatBotKnowledge';

// Get an answer
getAnswer('How to Play')
// → { title: '🎮 How to Play', body: '...' }

// Get view message
getContextualMessage('game')
// → "🎮 Good luck! Listen carefully..."

// Get view tips
getContextTips('dashboard')
// → ['💡 Start a game...', '💡 Check leaderboard...', ...]

// Search frequent actions
searchFrequentAction('score')
// → "Try Infinite AI mode..."
```

## Design

**Colors**:
- Button: Red gradient + yellow border
- Panel: Dark with red border
- Answers: Cyan accent color

**Position**:
- Fixed bottom-right
- Above HiveMind widget
- Z-index: 999

**Size**:
- Button: 60x60px
- Panel: 350px wide, max 600px tall

## Build Impact

- **Size**: +5 kB gzipped
- **Performance**: No impact
- **Dependencies**: None (pure React)

## Testing

1. Click 🐱 button
2. Panel opens
3. Click a quick reply
4. Answer displays
5. Click "Back"
6. Search for keywords
7. Navigate to different views
8. See different tips/messages

## Troubleshooting

**Button not visible?**
- Check `REACT_APP_ENABLE_CATBOT` not set to false
- Clear cache, rebuild

**Panel not opening?**
- Check browser console for errors
- Try refreshing page

**Answer not showing?**
- Check spelling of question key
- Ensure answer object has `title` and `body`
- Rebuild with `npm run build`

## What's Next

🚧 Planned features (future):
- Real-time chat (optional)
- Support ticket integration
- Question analytics
- Multi-language
- AI suggestions
