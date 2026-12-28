-- BlazeTV schema. One Postgres database holds everything except the media files.
create extension if not exists pg_trgm;

create table users (
  id            uuid primary key default gen_random_uuid(),
  email         text not null,
  password_hash text not null,
  handle        text not null,
  display_name  text not null,
  bio           text not null default '',
  role          text not null default 'member' check (role in ('member','admin')),
  is_artist     boolean not null default false,       -- set by their first upload
  trusted       boolean not null default false,       -- first upload approved: later uploads go straight live
  is_test       boolean not null default false,       -- staff, demo and test accounts: never counted in public numbers
  banned_at     timestamptz,
  created_at    timestamptz not null default now()
);
create unique index users_email_key  on users (lower(email));
create unique index users_handle_key on users (lower(handle));

create table sessions (
  token_hash  text primary key,                        -- sha256 of the cookie, never the cookie itself
  user_id     uuid not null references users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index sessions_user on sessions(user_id);

create table password_resets (
  token_hash  text primary key,
  user_id     uuid not null references users(id) on delete cascade,
  expires_at  timestamptz not null,
  used_at     timestamptz
);

create table tip_links (
  user_id   uuid not null references users(id) on delete cascade,
  provider  text not null check (provider in ('paypal','kofi','patreon','cashapp','venmo','buymeacoffee')),
  url       text not null,
  primary key (user_id, provider)
);

create table videos (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references users(id) on delete cascade,
  title           text not null,
  description     text not null default '',
  genre           text not null default 'other',
  -- uploading → processing → review → live ; failed / rejected / removed are the ways out
  status          text not null default 'uploading'
                  check (status in ('uploading','processing','review','live','failed','rejected','removed')),
  status_reason   text,                                -- shown to the artist
  rights_confirmed_at timestamptz not null,            -- the artist ticked "I own this"
  size_bytes      bigint not null,
  received_bytes  bigint not null default 0,
  duration_ms     integer,
  width           integer,
  height          integer,
  qualities       integer[] not null default '{}',     -- short-side pixels, e.g. {360,480,720}
  allow_arena     boolean not null default true,
  arena_ready     boolean not null default false,      -- beat chart made
  created_at      timestamptz not null default now(),
  uploaded_at     timestamptz,                         -- last byte arrived
  playable_at     timestamptz,                         -- owner can play it (measures "upload to playing")
  published_at    timestamptz,
  search          tsvector
);
create index videos_live   on videos (published_at desc) where status = 'live';
create index videos_user   on videos (user_id);
create index videos_status on videos (status);
create index videos_search on videos using gin (search);
create index videos_trgm   on videos using gin (title gin_trgm_ops);

create table jobs (                                    -- background work; survives a restart
  id          bigserial primary key,
  kind        text not null,
  payload     jsonb not null,
  state       text not null default 'queued' check (state in ('queued','running','done','failed')),
  attempts    integer not null default 0,
  error       text,
  run_after   timestamptz not null default now(),
  locked_at   timestamptz,
  created_at  timestamptz not null default now()
);
create index jobs_ready on jobs (run_after) where state = 'queued';

create table visitors (                                -- anonymous cookie id, random, no personal data
  id          uuid primary key,
  user_id     uuid references users(id) on delete set null,
  is_test     boolean not null default false,
  first_seen  timestamptz not null default now()
);

create table views (                                   -- one per visitor, video and day
  visitor_id  uuid not null references visitors(id) on delete cascade,
  video_id    uuid not null references videos(id) on delete cascade,
  day         date not null default (now() at time zone 'utc')::date,
  at          timestamptz not null default now(),
  primary key (video_id, visitor_id, day)
);
create index views_day on views(day);

create table tip_clicks (                              -- one per visitor, artist and day
  visitor_id  uuid not null references visitors(id) on delete cascade,
  artist_id   uuid not null references users(id) on delete cascade,
  provider    text not null,
  day         date not null default (now() at time zone 'utc')::date,
  at          timestamptz not null default now(),
  primary key (artist_id, visitor_id, day)
);
create index tip_clicks_day on tip_clicks(day);

create table shares (
  visitor_id  uuid not null references visitors(id) on delete cascade,
  target      text not null check (target in ('video','artist','contest','score')),
  target_id   text not null,
  day         date not null default (now() at time zone 'utc')::date,
  primary key (target, target_id, visitor_id, day)
);

create table charts (                                  -- beat chart the server made from the artist's audio
  video_id     uuid primary key references videos(id) on delete cascade,
  version      integer not null,
  clip_start_ms integer not null,
  duration_ms  integer not null,
  beats        jsonb not null                           -- [[tMs, strength 0..100], ...] sorted; lanes are dealt per round from the seed
);

create table contests (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  video_id     uuid not null references videos(id),
  sponsor      text,
  prize        text,                                    -- null unless prizes are switched on for the whole site
  rules        text not null,
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  status       text not null default 'scheduled' check (status in ('scheduled','closed','cancelled')),
  closed_at    timestamptz,
  created_by   uuid references users(id) on delete set null,
  created_at   timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table rounds (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references users(id) on delete cascade,  -- null: guest practice, never ranked
  visitor_id   uuid references visitors(id) on delete set null,
  video_id     uuid not null references videos(id) on delete cascade,
  contest_id   uuid references contests(id) on delete cascade,
  seed         text not null,                           -- 128-bit secret, never sent to the browser
  chart_version integer not null,
  status       text not null default 'ready' check (status in ('ready','playing','finished','void')),
  void_reason  text,
  started_at   timestamptz,
  finished_at  timestamptz,
  committed_ms integer not null default 0,              -- inputs are final up to here
  revealed_ms  integer not null default 0,
  beat_seq     integer not null default 0,
  inputs       jsonb not null default '[]',             -- [[tMs, lane], ...]
  score        integer,
  accuracy     integer,                                 -- hundredths of a percent, 0..10000
  max_combo    integer,
  review       text not null default 'none' check (review in ('none','flagged','cleared','refused')),
  review_reason text,
  created_at   timestamptz not null default now()
);
create index rounds_board   on rounds (video_id, score desc) where status='finished' and user_id is not null;
create index rounds_contest on rounds (contest_id, score desc) where status='finished';
create index rounds_user    on rounds (user_id, created_at);

create table reports (
  id           uuid primary key default gen_random_uuid(),
  target       text not null check (target in ('video','artist')),
  target_id    uuid not null,
  reason       text not null check (reason in ('copyright','sexual','violence','hate','spam','other')),
  detail       text not null default '',
  claimant     jsonb,                                   -- copyright only: name, email, work, signed statement
  reporter_id  uuid references users(id) on delete set null,
  status       text not null default 'open' check (status in ('open','actioned','dismissed')),
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz,
  resolved_by  uuid references users(id) on delete set null
);
create index reports_open on reports (created_at) where status='open';

create table audit_log (                               -- every admin action, append only
  id         bigserial primary key,
  admin_id   uuid references users(id) on delete set null,
  action     text not null,
  target     text not null,
  detail     jsonb not null default '{}',
  at         timestamptz not null default now()
);
create function audit_is_append_only() returns trigger language plpgsql as $$
begin raise exception 'audit_log is append only'; end $$;
create trigger audit_no_delete before delete on audit_log for each row execute function audit_is_append_only();
create trigger audit_no_update before update of action, target, detail, at on audit_log for each row execute function audit_is_append_only();
