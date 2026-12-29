-- Set when a contest goes back to being checked because someone nobody had checked moved up to a winning place.
alter table contests add column reopened_at timestamptz;

-- Which admin was told that a contest waits for them, so each email goes out once, whatever restarts or runs twice.
-- done is false only when we know for certain that a try did not get through.
create table contest_mails (
  contest_id uuid not null references contests(id) on delete cascade,
  user_id    uuid not null references users(id) on delete cascade,
  since      timestamptz not null,                      -- when this wait began
  kind       text not null check (kind in ('first','reminder')),
  tries      integer not null default 1,
  tried_at   timestamptz not null,
  done       boolean not null default true,
  primary key (contest_id, user_id, since, kind)
);
