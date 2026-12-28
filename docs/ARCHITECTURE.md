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
Contest { id, title, sponsor, prize (null while prizes are off), rules, startsAt, endsAt, state:'upcoming'|'open'|'closed'|'cancelled',
          video:Video|null (null once the song was taken down), players, winners:[Row] and final:bool (closed only), note (cancelled only: why) }
Row     { rank, handle (null for someone who deleted their account), displayName, score, accuracy, maxCombo, at }
```
`streamUrl` = `/media/videos/:id/master.m3u8`, `posterUrl` = `/media/videos/:id/poster.jpg`, Arena clip = `/media/videos/:id/arena.m4a`.
Genres: hip-hop, r-and-b, pop, electronic, rock, latin, afrobeats, reggae, country, gospel, jazz, other.
Handles: 3–24 of a–z 0–9 _, stored lower case, reserved words refused. Passwords: 10–200 characters, common ones refused.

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

How a contest ends: a minute after `endsAt` the server closes it, saves the final board in `contests.results` and sets `final`. If a round still waits for a check, it stays open to change until an admin has decided. An admin's later decision about a round or a person updates the saved board. While a contest is upcoming or open, the artist can't delete its song or switch off its Arena play. If the artist deletes their account or is banned, or an admin removes the video, the contest is called off. A contest that is over keeps its page, winners and board after its song is gone, and other people keep their rounds and looks (`rounds.video_id` becomes null).

Why a score can't be faked: lanes are dealt from a secret seed for each round, so an old round's taps don't fit. The server shows notes only a few seconds ahead of its own clock and takes taps only for the moment that is really passing, so nobody can send a finished round at once. A tap is final when sent. The server counts the score itself; a score sent by the browser is ignored.

One tap answers one note. A tap in the wrong lane uses up the note it was nearest to, so pressing all three lanes on every beat earns next to nothing. A finger that lands twice in the same lane after a hit costs nothing.

A bad line: the phone asks again after 2 s without an answer, and the server never counts the same request twice. Taps may arrive up to 20 s late (`MAX_LAG_MS`). Waiting shows nobody more notes. A contest round must start early enough to finish, with those 20 s to spare, before the contest ends.

Timing no human has (`server/arena/machine.js`): each check compares a round with the steadiest person we can imagine (6 ms of spread) on the same screen, and sets it aside when a person would do that about once in ten thousand rounds or less. It looks for errors packed too close together, errors with only a few values, errors that repeat in order, and the same taps as an earlier round. It works out whether taps fall on the screen's frames, because then a steady person's errors really do land on a few values. A person's last five rounds are also weighed together (`rounds.steadiness`); if only that shows a machine, those earlier rounds are set aside too. Rounds set aside go to a person and stay off the board until cleared.

What is left: a program that plays in real time with human-like mistakes can't be ruled out by any game. Neither can one with 5 ms of random wobble or more, which looks like a very good player. That is why a person checks the top of a contest before a prize is given.

Public numbers (`routes/numbers.js`)
- `GET /numbers` → `{updatedAt, startedAt, week:{viewers,players,signedInPlayers,guestPlayers,returningPlayers,returnRate,tipClicks}, total:{artists,videos,views,players,signedInPlayers,guestPlayers,rounds,tipClicks,shares}, days:[{day,viewers,players,tipClicks}] (last 90), definitions:{...}}`. Only rounds with points count. From one address, at most 20 new guest players and 200 guest rounds a day are counted (`rounds.uncounted` marks the rest; addresses are never stored).

Admin (`routes/admin.js`), everyone else gets 404
- `GET /admin/queue` → `{videos:[MyVideo], reports:[...], rounds:[...], counts}`
- `POST /admin/videos/:id/{approve|reject|remove|restore} {reason?}`; approving makes the artist trusted, rejecting or removing takes that away, so their next upload is checked first
- `POST /admin/reports/:id/{action|dismiss} {reason?}`; `action` also removes the video
- `POST /admin/rounds/:id/{clear|refuse}`
- `POST /admin/users/:handle/{ban|unban|mark-test|unmark-test|reset-link}`; `GET /admin/users?q`
- `GET /admin/contests` → `{contests:[Contest + roundsWaiting]}`; `POST /admin/contests`, `PATCH /admin/contests/:id`, `POST /admin/contests/:id/{close|cancel}`; `GET /admin/audit`

Pages (`routes/pages.js`): `/v/:id`, `/a/:handle`, `/arena/c/:id` get a title, description and picture for link previews; everything else gets the web app.
