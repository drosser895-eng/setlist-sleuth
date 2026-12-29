# How BlazeTV is built

One Node server, one Postgres database, one folder of media files. React in the browser. No Firebase, no Spotify, no blockchain.

```
index.html, src/          the web app (React, built by Vite into build/)
shared/arena/score.js     the Arena's scoring rules, used by the phone and the server
server/app.js             puts the routes together: createApp({db, config, clock, mailer})
server/routes/*.js        one file per area; each exports (ctx) => express.Router
server/media/             upload checks, ffmpeg, background worker
server/arena/             beat charts, rounds, contests
db/migrations/*.sql       the schema, applied in order at start-up
tests/                    node --test; tests/helpers.js starts a real server with its own empty database
```

## Rules every part keeps

- Money and prizes: BlazeTV never holds money. Tips go through the artist's own link; we count the click and take nothing. Entry to every contest is free. No prize can be shown while `ARENA_PRIZES_APPROVED` is off. Badges and looks have no cash value.
- The browser is never trusted: identity comes from `req.user`, scores from replaying taps.
- Numbers shown to the public come only from `GET /api/numbers`, computed from the database. Accounts with `is_test` or `role='admin'` are left out. Nothing is estimated or made up.
- Errors are `{ error: { code, message, field? } }` with a message a person can act on. Throw the helpers in `server/lib/errors.js`.
- SQL always uses parameters. Every write checks who owns the row in the same statement.
- Someone else's private thing is "not found", not "forbidden".
- Every admin action writes `audit_log` in the same transaction.

## Shapes

```
Me      { id, email, handle, displayName, bio, role, isArtist, tipLinks:[{provider,url}], bestScore, looks:['default','silver',...] }
Artist  { handle, displayName, bio, videoCount, tipProviders:['kofi',...], joinedAt }
Video   { id, title, description, genre, artist:{handle,displayName}, durationMs, width, height, qualities:[360,480,720],
          posterUrl, streamUrl, views, publishedAt, arena: bool }
MyVideo = Video + { status, statusReason, receivedBytes, sizeBytes, allowArena, createdAt }
Contest { id, title, sponsor, prize (null while prizes are off), rules, startsAt, endsAt, state:'upcoming'|'open'|'checking'|'closed'|'cancelled',
          video:Video|null (null once the song was taken down), players, winners:[Row] (closed only), note (cancelled only: why) }
Row     { rank, handle (null for someone who deleted their account), displayName, score, accuracy, maxCombo, at }
```
`streamUrl` = `/media/videos/:id/master.m3u8`, `posterUrl` = `/media/videos/:id/poster.jpg`, Arena clip = `/media/videos/:id/arena.m4a`.
Genres: hip-hop, r-and-b, pop, electronic, rock, latin, afrobeats, reggae, country, gospel, jazz, other.
Handles: 3–24 of a–z 0–9 _, stored lower case, reserved words refused. Handles and display names that read as BlazeTV or its staff are refused too, whatever letters or signs they are written with (`server/lib/names.js`). Passwords: 10–200 characters, common ones refused.

## API (all under /api, JSON)

Accounts (`routes/auth.js`)
- `POST /auth/signup {email,password,handle,displayName?,over13:true}` → 201 `{user:Me}` and signs in
- `POST /auth/login {email,password}` → `{user}`. Same message for a wrong email or password. Limited per account and per address.
- `POST /auth/logout` → 204; `GET /me` → `{user:Me|null}`
- `PATCH /me {displayName?,bio?}` → `{user}`; `POST /me/password {current,next}` → 204 and signs out other sessions
- `DELETE /me {password}` → 204, removes the account, its videos and media files
- `POST /auth/reset-request {email}` → always 202; `POST /auth/reset {token,password}` → 204. `GET /site` → `{mail:bool, contactEmail, prizes:bool}`

Artists and tips (`routes/artists.js`, `routes/tips.js`)
- `GET /artists?limit&offset` → `{artists,total}`; `GET /artists/:handle` → `{artist, videos:[Video]}`
- `PUT /me/tip-links {links:[{provider,url}]}` → `{user}`. https only, real host per provider, one per provider. No other link ever accepted.
- `GET /go/tip/:handle/:provider` (not under /api) counts the click once per visitor, artist and day, then 302 to the artist's own link
- `POST /shares {target,targetId}` → 204, counted once per visitor and day

Videos (`routes/videos.js`, `routes/media.js`)
- `GET /videos?q&genre&sort=new|top&limit&offset` → `{videos,total}`. q searches title, artist, genre and description and forgives small typos.
- `GET /videos/:id` → `{video, artist:Artist, more:[Video], viewToken}`; live only, except for its owner and admins
- `POST /videos/:id/view {viewToken}` → 204. Counts only if at least 8 real seconds passed since the token was made; once per visitor, video and day.
- `POST /videos {title,description,genre,rightsConfirmed:true,allowArena,sizeBytes,filename}` → 201 `{video:MyVideo, chunkSize}`
- `PUT /videos/:id/file?offset=N` raw bytes → `{receivedBytes}`; 409 with `receivedBytes` when the offset is wrong, so a dropped upload can resume; 429 when another piece of the same video (or three of the person's) is still arriving; 507 when the server is short of disk space
- `POST /videos/:id/complete` → 202 `{video}` and queues the conversion
- `GET /me/videos` → `{videos:[MyVideo]}`; `PATCH /videos/:id {title?,description?,genre?,allowArena?}`; `DELETE /videos/:id` → 204
- Status: uploading → processing → (`review` for an artist's first upload, else `live`). The owner can play it from `playable_at`. Failures say why in plain words.
- `/media/videos/:id/*` serves HLS files with the same access rule, and range requests.

Reports (`routes/reports.js`)
- `POST /reports {target,targetId,reason,detail,claimant?}` → 201 `{id}`. `copyright` needs claimant `{name,email,work,statement:true}`.

Arena (`routes/arena.js`)
- `GET /arena` → `{contests:[Contest], playable:[Video]}`; `GET /arena/contests/:id` → `{contest, board:[Row], me:Row|null, triesLeft}`
- `GET /arena/videos/:id/board` → `{board, me}`
- `POST /arena/rounds {videoId, contestId?}` → 201 `{roundId, audioUrl, durationMs, leadMs, maxLagMs, notes:[[tMs,lane]], revealedMs, noteCount}` (first few seconds only)
- `POST /arena/rounds/:id/start` → `{}`; the server's clock starts. A second start gets 409 `already_started`
- `POST /arena/rounds/:id/beat {seq, upTo, inputs:[[tMs,lane]]}` about every 1.5 s → `{notes:[...new], revealedMs}`
- `POST /arena/rounds/:id/finish {upTo, inputs}` → `{result:{score,accuracy,maxCombo,perfect,great,good,missed,stray}, ranked:bool, rank, best, underReview:bool, newLooks:[...]}`

How a contest ends: no result stands until a person says so. After `endsAt` the state is `checking`, for as long as it takes, and the board is provisional. An admin looks at the top places (`/admin/contests/:id`) and clears or refuses each round; when one is refused, the places move up. Winners can be named only once the first three places (or as many as there are) are cleared by a person, the contest is over, and no round begun before the end can still finish. That closes the contest and saves the board in `contests.results`. A later decision about a round or a person updates the saved board, and if that moves someone nobody has checked into the first three, the contest goes back to `checking`. Someone who deletes their account after a person cleared their place keeps it as "Someone who left"; a place nobody cleared goes with them, and the others move up. All of it is in the audit log. The database refuses to close a contest with an uncleared winner (migration 034). Everything that can change a winner takes its locks in one order: contests, people, videos, rounds (`holdContests` in `server/arena/contests.js`). New code that changes a round, a person or a song must do the same. When mail is set up, every admin gets one email when the wait begins and one more after 3 days (`server/arena/contestmail.js`). `contest_mails` is written before each email goes out, so a restart or a second server never sends it twice. While a contest is upcoming or open, the artist can't delete its song or switch off its Arena play. If the artist deletes their account or is banned, or an admin removes the video, the contest is called off. A contest that is over keeps its page, winners and board after its song is gone, and other people keep their rounds and looks (`rounds.video_id` becomes null).

Why a score can't be faked: lanes are dealt from a secret seed for each round, so an old round's taps don't fit. The server shows notes only a few seconds ahead of its own clock and takes taps only for the moment that is really passing, so nobody can send a finished round at once. A tap is final when sent. The server counts the score itself; a score sent by the browser is ignored.

One tap answers one note. A tap in the wrong lane uses up the note it was nearest to, so pressing all three lanes on every beat earns next to nothing. A finger that lands twice in the same lane after a hit costs nothing.

A bad line: the phone asks again after 2 s without an answer, and the server never counts the same request twice. Taps may arrive up to 20 s late (`MAX_LAG_MS`). Waiting shows nobody more notes. A contest round must start early enough to finish, with those 20 s to spare, before the contest ends.

Timing no human has (`server/arena/machine.js`): part of every human tap is chance, so nobody can guess a person's next error to within a few milliseconds. For each round the server tries to guess each error from the others: from the hits around it, from any number of hits back, from the lane, the time between notes and the time in the song, from a wave or a straight rule, and from other rounds. It also looks for errors packed too close, few values, and one stretch far too exact. Each result is compared with the steadiest person we can imagine (6 ms of spread) on the same screen. A player's best 50 rounds are weighed together (`rounds.steadiness`), best first, so more tries or bad rounds in between never help. Rounds set aside go to a person and stay off the board until cleared. How far off each note was is kept in `rounds.errors`.

What it does, in made-up rounds (nobody has tested it on real players yet): of 102,000 honest rounds by 10,200 players (6 to 60 ms of spread; 30 to 240 Hz; slow drift, tiredness, odd habits), at most 19 were set aside, all from 3 players with 7 ms of spread on a 30 Hz screen and a song in step with it. None is ever refused without a person. Programs with one simple rule and little noise are nearly always caught within five rounds. Of 600 programs made of one to three random rules with noise on top, 45% were caught in one round, 73% within five, and the best of eight rounds was held for 71%. The rest got through.

What is left: a program that copies the chance in human timing can't be told from a person by timing, and neither can many that mix a few rules or run on a slow screen. That is why a person checks the top of every contest, and why a winner should play a live or filmed round before getting a prize.

Public numbers (`routes/numbers.js`)
- `GET /numbers` → `{updatedAt, startedAt, week:{viewers,players,signedInPlayers,guestPlayers,returningPlayers,returnRate,tipClicks}, total:{artists,videos,views,players,signedInPlayers,guestPlayers,rounds,tipClicks,shares}, days:[{day,viewers,players,tipClicks}] (last 90), definitions:{...}}`. Only rounds with points count. What one internet connection can add is capped, see below.

What one connection can add to the public numbers in a day (`server/lib/countcaps.js`). Past a limit everything still works: the video plays, the round is scored, the tip link opens. It just isn't counted (`rounds.uncounted` marks such rounds).

| | One home: an IPv4 address or an IPv6 /64 | The IPv6 /48 around it |
|---|---|---|
| Views | 200, 20 for one video, 15 a minute | 1,000, 100 for one video, 75 a minute |
| New guest players | 20 | 100 |
| Guest rounds | 200 | 1,000 |
| Tip clicks | 100, 20 for one artist | 500, 100 for one artist |

- One home gets 20 because that covers a family, a flat share or a cafe on one evening. The totals are higher, because the same people watch, play and tip more than one thing.
- The /48 is there because one customer can own thousands of /64s and hop between them. It gets five homes' worth, not one, because a phone company can put many real people in one /48. So 60 hops still count as 60 guests, and the count stops at 100. Someone who owns a bigger block, or many blocks, gets more; these limits make cheating dear, not impossible.
- A real crowd past a limit is counted too low: 300 people on one venue's Wi-Fi watching the same video count as 20. We would rather show too few than too many.
- IPv4 has no second limit. Phone companies already put whole crowds behind one IPv4 address, and its neighbours are usually strangers.
- Addresses stay in memory and are never stored, so a restart starts these counts again: each connection can then add one more day's worth. Keeping them in the database would mean storing a form of people's addresses, also in the backups, and we promise not to keep them.

Admin (`routes/admin.js`), everyone else gets 404
- `GET /admin/queue` → `{videos:[MyVideo], reports:[...], rounds:[...], contests:[{id,title,endsAt}] (over, no winners named yet), counts}`
- `POST /admin/videos/:id/{approve|reject|remove|restore} {reason?}`; approving makes the artist trusted, rejecting or removing takes that away, so their next upload is checked first
- `POST /admin/reports/:id/{action|dismiss} {reason?}`; `action` also removes the video
- `POST /admin/rounds/:id/{clear|refuse} {reason?}`; both also work on rounds nobody set aside
- `POST /admin/users/:handle/{ban|unban|mark-test|unmark-test|reset-link}`; `GET /admin/users?q`
- `GET /admin/contests` → `{contests:[Contest + roundsWaiting]}`; `POST /admin/contests`, `PATCH /admin/contests/:id`, `POST /admin/contests/:id/{end|close|cancel}`: `end` stops the playing early, `close` names the winners (409 while the contest is open, a round is still being finished, or a top place isn't cleared); `GET /admin/contests/:id/places` → `{contest, toCheck, playing (rounds that could still finish), canName, places:[Row without maxCombo + {round:{id,review,reason,odd,errors,average,spread}, player:{joinedAt,rounds,here,refused,flagged,alike}}]}` (top 10); `GET /admin/audit`

Pages (`routes/pages.js`): `/v/:id`, `/a/:handle`, `/arena/c/:id` get a title, description and picture for link previews; everything else gets the web app.
