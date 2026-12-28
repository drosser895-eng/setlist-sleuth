# BlazeTV

A home for music videos by independent artists. People watch for free, tap along to the song in the Arena, and tip the artist on the artist's own page. BlazeTV takes nothing from tips, charges nothing to enter a contest, and shows its real numbers in public.

It is one Node server, one Postgres database and one folder of video files. How it fits together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Run it

With [Docker](https://docs.docker.com/get-docker/):

```
git clone https://github.com/drosser895-eng/setlist-sleuth.git blazetv
cd blazetv
docker compose up --build
```

Then open http://localhost:8080.

Without Docker you need Node 22, Postgres 16 and ffmpeg:

```
npm ci
createdb blaze_dev
DATABASE_URL=postgres://localhost/blaze_dev npm run dev
```

Then open http://localhost:5173. The pages reload as you change the code.

## Settings

Copy `.env.example` to `.env`. It says what each setting does. Only `DATABASE_URL` is needed on your own computer. A live site also needs `PUBLIC_URL`, a `MEDIA_DIR` on a disk that is kept, and `TRUST_PROXY`. Never put `.env` in git.

Converting video uses the most processor time. `TRANSCODE_JOBS` is how many videos are converted at once: keep it at 1. `TRANSCODE_THREADS` is how many processors each one uses, and is normally all of them. In a container that is only allowed part of the machine, set it by hand to the number of processors you pay for, because the server sees the whole machine. A 3-minute 1080p video can be played about 60 seconds after the upload on 1 processor, and 43 seconds on 2.

`npm start` reads settings from the environment, not from `.env`. To use the file: `node --env-file=.env server/index.js`.

## Make the first admin

Sign up on the site like anyone else, then run this with your handle:

```
docker compose exec web node scripts/make-admin.js yourhandle
```

Without Docker: `DATABASE_URL=... npm run make-admin -- yourhandle`. On Render, open the server's Shell and run `node scripts/make-admin.js yourhandle`.

Admins see a queue of first videos to check, reports, and rounds that look unfair. Admins and test accounts are never counted in the public numbers.

## Put it online

**On Render:** [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/drosser895-eng/setlist-sleuth)

The button reads `render.yaml` from the main branch, so merge this code first. It makes the server, the disk and the database. It was written from Render's public documentation and has not been run on Render yet.

**On your own server with Docker:** put `PUBLIC_URL`, `DB_PASSWORD` and `TRUST_PROXY` in `.env`, run `docker compose up --build --detach`, and put a web server with https, such as Caddy, in front of port 8080.

**On your own server without Docker:** fill in `.env`, including `TEST_DATABASE_URL` and `RESTART_COMMAND`, install what the tests need (see [Check it](#check-it)), then run:

```
scripts/deploy.sh
```

It checks the settings, installs, builds, runs every test, updates the database, starts the new version on a spare port, opens it in a real browser, and only then restarts the live site and checks that too. It also stops if too few tests ran, or if the page is blank or crashes. If anything fails it stops, names the step and exits with an error, and the site that was running stays up. If it fails at "restart" or "live check", the new version is already in place: go back to the last good version in git and run it again.

Run one copy of the server only. The limits on sign-in tries are kept in its memory, and the videos are on its disk.

To keep the server running, and to give `RESTART_COMMAND` something to restart, save this as `/etc/systemd/system/blazetv.service`, change the three paths and the user, and run `sudo systemctl enable --now blazetv`:

```
[Unit]
After=network-online.target postgresql.service

[Service]
User=blazetv
WorkingDirectory=/srv/blazetv
EnvironmentFile=/srv/blazetv/.env
Environment=NODE_ENV=production
ExecStart=/usr/bin/node server/index.js
Restart=always

[Install]
WantedBy=multi-user.target
```

### Behind a proxy

`TRUST_PROXY` is how many proxies sit between visitors and the server. Get it right, because views are limited per address: 15 a minute, 200 a day, and 20 a day for one video. **If it is too low, every visitor seems to have the same address, so the whole site barely counts any views** and everyone shares one limit on sign-in tries. If it is too high, people can fake their address and dodge the limits.

Use 1 for a single nginx or Caddy, or 2 if Cloudflare is in front of that as well. BlazeTV itself only speaks http, so an `https` address always means at least one proxy: `scripts/deploy.sh` and the Docker image refuse to go on if `TRUST_PROXY` is 0 then. The server also writes one warning in its log when it is 0 and a proxy is sending visitors.

Nothing can spot a number that is above 0 but still too low, so check it by hand after the first deploy: enter a wrong password over and over on your phone until the site says to wait, then try to sign in from a different network. If that is blocked too, raise `TRUST_PROXY` by one.

## Back up and restore

```
docker compose run --rm tools scripts/backup.sh /backups
```

This saves the database and every video into a new folder inside `backups/`. The site can stay up. Copy that folder to another machine: it holds people's email addresses, so keep it private. Do this every day once real artists are on the site.

To put a backup back, stop the site first:

```
docker compose stop web
docker compose run --rm tools scripts/restore.sh /backups/blazetv-20270101T000000Z --replace
docker compose start web
```

`--replace` deletes what is there now. Without it, the script only fills an empty database and an empty folder.

Without Docker: `DATABASE_URL=... MEDIA_DIR=... scripts/backup.sh`, and the same for `restore.sh`.

## Check it

```
npm test               # every test, on a real server and a real database
npm run check:pitch    # every sentence of the pitch still has its proof
```

The tests need Postgres, ffmpeg and a browser for the phone and laptop tests: `npm install -g playwright` and then `playwright install --with-deps chromium`. They make their own empty databases and delete them again. Set `TEST_DATABASE_URL` if yours is not at `postgres://blaze:blaze@localhost:5432/blaze_dev`. The rules of the old Firebase database have their own test in `tests/security/firestore`.

## Where things live

| Folder | What is in it |
|---|---|
| `src/`, `index.html`, `public/` | The web app |
| `server/` | The server: routes, video conversion, the Arena, admin |
| `shared/arena/` | Scoring rules used by both the phone and the server |
| `db/migrations/` | The database, one file per change, applied at start-up |
| `scripts/` | Deploy, back up, restore, make an admin, check the pitch |
| `tests/` | The tests |
| `docs/pitch/` | The one-pager, the crowdfund page, the artist invitation, and the proof for each sentence |
| `docs/FOUNDER_TODO.md` | What only the founder can do |
| `docs/withdrawn/` | Old documents that were not true. Do not send them to anyone. |
| `firestore.rules`, `firebase.json` | Locks for the old Firebase database. BlazeTV does not use Firebase. |
