/**
 * CatBot Knowledge Base
 * Canned answers for common questions
 * Static responses - no external AI calls
 * Easy to add new Q&A pairs
 */

export const CATBOT_KNOWLEDGE = {
  // Quick reply buttons (shown in chat panel)
  quickReplies: [
    'How to Play',
    'Why didn\'t my answer count?',
    'How do prizes work?',
    'Where do I find BlazeTV?',
  ],

  // Answers organized by question
  answers: {
    'How to Play': {
      title: '🎮 How to Play',
      body: `
**Welcome to Blaze Mix Master!**

1. **Listen** - You'll hear a music track
2. **Guess** - Try to identify the track from multiple choice options
3. **React** - You have limited time to make your guess
4. **Score** - Correct answers earn points
5. **Level Up** - Higher scores unlock better rewards

**Pro Tips:**
- Listen for distinctive elements (vocals, instruments, tempo)
- The Hive Mind adapts to your skill level
- First guess counts the most
- Streak bonuses for consecutive correct answers
      `,
      context: ['all'], // Show on all screens
    },

    'Why didn\'t my answer count?': {
      title: '❓ Answer Not Counted?',
      body: `
Your answer might not have counted for these reasons:

1. **Time Expired** - You took too long to answer (timer ran out)
2. **Network Issue** - Your response didn't reach our servers
3. **Track Mismatch** - The track changed before we received your answer
4. **Invalid Selection** - You need to select an option, not just listen
5. **Offline Mode** - You were playing offline (score not synced)

**What to do:**
- Check your internet connection
- Make sure you click the answer button before time runs out
- Try the game again - your next answer will count
- Contact support if this keeps happening

**Note:** The Hive Mind tracks all attempts. Missed answers don't harm your score.
      `,
      context: ['game', 'lobby'],
    },

    'How do prizes work?': {
      title: '🏆 Prizes & Rewards',
      body: `
**Prize System:**

1. **Daily Rewards** - Log in daily to earn bonus points
2. **Streak Bonuses** - Get consecutive correct answers for multipliers
3. **Milestone Rewards** - Reach score thresholds to unlock NFTs
4. **Creator Tips** - Support creators directly and earn rewards
5. **Seasonal Events** - Limited-time challenges with exclusive prizes

**Prize Tiers:**
- Bronze: 100-500 points
- Silver: 500-1000 points
- Gold: 1000+ points
- Platinum: Top 1% players

**How to Claim:**
- Prizes auto-deposit to your wallet
- View your prizes in Creator Dashboard
- Mint NFTs as collectibles
- Trade or gift to other players (coming soon)

**Note:** All prizes are earned through gameplay. No pay-to-win.
      `,
      context: ['dashboard', 'admin'],
    },

    'Where do I find BlazeTV?': {
      title: '📺 BlazeTV',
      body: `
**BlazeTV** is our live streaming hub!

**In the Navigation:**
- Click "🔥 BlazeTV" in the top menu bar
- (Only visible if BlazeTV feature is enabled)

**What You'll Find:**
1. **Live Now** - Currently streaming creators with countdown timer
2. **Highlights** - Best clips from recent streams
3. **Artist Spotlights** - Featured creators and their work
4. **Verified Badge** - Official and verified content

**Interact:**
- Watch clips (HLS streaming)
- View creator info and follower counts
- Save clips as presets (coming soon)
- Tip creators directly (coming soon)

**For Creators:**
- Use FireStudio to create and upload clips
- Manage your content in Creator Dashboard
- Track earnings and analytics
- Get verified and boost discoverability
      `,
      context: ['dashboard', 'blazetv'],
    },

    // Additional helpful answers
    'What is Infinite AI?': {
      title: '🤖 Infinite AI Mode',
      body: `
**Infinite AI** generates endless music challenges!

**How it works:**
- AI-composed tracks based on your preferences
- Endless gameplay - play as long as you want
- Adaptive difficulty that matches your skill
- No track library limits

**Unique Features:**
- Soul Mirror - AI learns your music taste
- Recommendation Engine - Personalized track selection
- Pattern Recognition - Hive Mind analyzes your guessing patterns
- Difficulty Scaling - Automatically adjusts challenge level

**Earn Rewards:**
- Every correct answer counts
- Bonus multipliers for streaks
- Leaderboard rankings
- Exclusive Infinite AI NFTs
      `,
      context: ['infinite'],
    },

    'How do I create content?': {
      title: '🎙️ Creator Tools',
      body: `
**Create and share your music!**

**FireStudio** is the creator hub:
1. Go to "🔥 FireStudio" in the menu
2. Select a track from your library
3. Trim start and end points
4. Save as a "clip preset"
5. Publish to BlazeTV (coming soon)

**Your Content:**
- Clips persist locally (will sync to cloud soon)
- Manage multiple presets
- Track clip performance
- Earn from creator tips

**Verification:**
- Submit KYC for creator verification
- Get verified badge on BlazeTV
- Higher visibility for verified creators
- Access to Creator Dashboard analytics

**Need Help?**
- Check Creator Dashboard for guides
- View earnings and performance metrics
      `,
      context: ['admin', 'firestudio'],
    },

    'What is the Hive Mind?': {
      title: '🧠 The Hive Mind',
      body: `
**The Hive Mind** is our AI intelligence layer.

**What it does:**
- **Adaptive Difficulty** - Adjusts challenge to your skill
- **Pattern Analysis** - Learns your music preferences
- **Fair Rotation** - Ensures balanced track selection
- **Real-time Optimization** - Improves your experience continuously

**How it works:**
- Watches your gameplay patterns
- Analyzes your performance
- Predicts optimal challenge level
- Recommends tracks you'll love

**Privacy:**
- Your data stays on-device (no tracking)
- No external API calls
- Opt-out available anytime
- Fully transparent algorithms

**Current Status:**
- System Online (green dot)
- 4 AI Agents monitoring
- 98% analysis accuracy
- All systems nominal
      `,
      context: ['all'],
    },

    'I found a bug!': {
      title: '🐛 Report a Bug',
      body: `
**Thanks for helping us improve!**

**Common Issues:**
1. **Answer not counting** - Check internet, timer ran out?
2. **Audio not playing** - Enable speakers, check volume
3. **UI freezing** - Try refreshing the page
4. **Rewards not appearing** - Wait 5 minutes for sync
5. **Login issues** - Clear cookies, try again

**How to Report:**
- Email: support@blazemixmaster.com
- Include: What happened, when, screenshot
- Attach: Browser type, device, OS version

**We reward bug reporters!**
- First reporter: 100 bonus points
- Critical bugs: Special NFT reward
- Monthly bug bounty: Up to 10,000 points

**Track your report:**
- You'll get a ticket number
- Check status in Support Dashboard
- Get notified when fixed
      `,
      context: ['all'],
    },

    'Can I play offline?': {
      title: '📱 Offline Play',
      body: `
**Limited offline support available!**

**What works offline:**
- Play downloaded tracks
- Practice mode (scores don't count)
- View past results
- Adjust settings

**What requires internet:**
- Scoring and leaderboards
- Multiplayer features
- NFT minting
- Creator rewards
- Real-time HiveMind features

**Sync when back online:**
- All offline scores automatically upload
- Rewards retroactively apply
- No data loss

**Pro Tip:**
- Download tracks ahead of time for offline play
- Better connection = better experience
- We recommend WiFi for best performance
      `,
      context: ['all'],
    },
  },

  // Contextual welcome messages (shown in chat header)
  contextualMessages: {
    dashboard: '👋 Welcome to Blaze Mix Master! Click the menu to explore.',
    game: '🎮 Good luck! Listen carefully for distinctive track elements.',
    lobby: '🌍 Join a global tournament! The competition is fierce.',
    label: '🏷️ Blaze Records: Discover and analyze music patterns.',
    infinite: '♾️ Infinite AI awaits. How high can you climb?',
    admin: '📊 Creator Dashboard: Track your earnings and content.',
    blazetv: '📺 BlazeTV: Discover amazing creators and clips.',
    firestudio: '🎙️ FireStudio: Create and publish your best clips.',
    default: '🐱 Ask me anything! I\'m here to help.',
  },

  // Quick context tips (shown when entering a new view)
  contextTips: {
    dashboard: [
      '💡 Start a game to earn points',
      '🏆 Check the leaderboard for top scores',
      '🎁 Daily login bonus available',
    ],
    game: [
      '⏱️ You have limited time to answer',
      '🔔 Listen for the intro and unique elements',
      '✅ First guess counts most',
    ],
    lobby: [
      '🌐 Players from around the world compete here',
      '📈 Tournament rankings update in real-time',
      '🏅 Top 3 get exclusive rewards',
    ],
    label: [
      '📊 Analyze track patterns and trends',
      '🎵 Filter by genre, era, artist',
      '📈 Your data helps the Hive Mind learn',
    ],
    infinite: [
      '🤖 AI generates unique tracks for you',
      '📈 Difficulty adapts to your skill',
      '♾️ Play forever - scores accumulate',
    ],
    admin: [
      '💰 Track your creator earnings',
      '📈 View analytics and performance',
      '🎙️ Manage your published clips',
    ],
    blazetv: [
      '⭐ Discover verified creators',
      '📺 Watch clips and highlights',
      '💬 Follow your favorite artists',
    ],
    firestudio: [
      '🎬 Create short music clips',
      '💾 Save presets for publishing',
      '📤 Share to BlazeTV (coming soon)',
    ],
  },

  // Frequently asked actions
  frequentActions: {
    'How do I score more points?': 'Try Infinite AI mode for endless challenges and higher multipliers!',
    'How do I get verified?': 'Submit creator verification in the Creator Dashboard to get the verified badge.',
    'Can I play with friends?': 'Multiplayer is coming soon! Competitive tournaments launching Q2 2026.',
    'How do I report abuse?': 'Use the Report button on any user profile or email support@blazemixmaster.com',
    'Is there a mobile app?': 'Mobile app coming Q2 2026! Web version works great on phones now.',
    'How do I withdraw earnings?': 'Earnings auto-deposit to your connected wallet. No withdrawal needed!',
    'Can I delete my account?': 'Go to Settings > Account > Delete Account. All data removed within 30 days.',
    'How often is content updated?': 'New tracks daily! HiveMind curates based on trends and your preferences.',
  },
};

/**
 * Get answer by question title
 * @param {string} question - Question key from CATBOT_KNOWLEDGE.answers
 * @returns {Object|null} Answer object with title and body, or null if not found
 */
export const getAnswer = (question) => {
  return CATBOT_KNOWLEDGE.answers[question] || null;
};

/**
 * Get contextual message for current view
 * @param {string} view - Current route/view name
 * @returns {string} Contextual message
 */
export const getContextualMessage = (view) => {
  return CATBOT_KNOWLEDGE.contextualMessages[view] || CATBOT_KNOWLEDGE.contextualMessages.default;
};

/**
 * Get tips for current view
 * @param {string} view - Current route/view name
 * @returns {Array} Array of tip strings
 */
export const getContextTips = (view) => {
  return CATBOT_KNOWLEDGE.contextTips[view] || [];
};

/**
 * Search for frequent action
 * @param {string} query - Search query
 * @returns {string|null} Answer or suggestion
 */
export const searchFrequentAction = (query) => {
  const keys = Object.keys(CATBOT_KNOWLEDGE.frequentActions);
  const match = keys.find((key) =>
    key.toLowerCase().includes(query.toLowerCase()) ||
    query.toLowerCase().includes(key.toLowerCase())
  );
  return match ? CATBOT_KNOWLEDGE.frequentActions[match] : null;
};

export default CATBOT_KNOWLEDGE;
