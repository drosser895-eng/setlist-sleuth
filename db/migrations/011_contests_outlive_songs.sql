-- Contests and other people's rounds stay when a song is deleted.
alter table contests
  alter column video_id drop not null,
  drop constraint contests_video_id_fkey,
  add constraint contests_video_id_fkey foreign key (video_id) references videos(id) on delete set null,
  add column results jsonb,                             -- {players, board:[Row + userId]}, saved when the contest closes
  add column note    text;                              -- shown on the page of a contest that was called off
alter table rounds
  alter column video_id drop not null,
  drop constraint rounds_video_id_fkey,
  add constraint rounds_video_id_fkey foreign key (video_id) references videos(id) on delete set null,
  add column uncounted boolean not null default false;  -- left out of the public numbers for good
create index rounds_latest on rounds (video_id, finished_at desc) where status = 'finished';
create index rounds_guest  on rounds (visitor_id) where user_id is null;

-- What happened on a staff or test account's video never counts. That has to stay true once the video is gone.
create function keep_uncounted() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from users where id = old.user_id and not is_test and role <> 'admin' and banned_at is null) then
    update rounds set uncounted = true where video_id = old.id;
    delete from shares where (target = 'video' and target_id = old.id)
      or (target = 'contest' and target_id in (select id from contests where video_id = old.id));
  end if;
  return old;
end $$;
create trigger videos_keep_uncounted before delete on videos for each row execute function keep_uncounted();
create function forget_uncounted_shares() returns trigger language plpgsql as $$
begin delete from shares where target = 'artist' and target_id = old.id; return old; end $$;
create trigger users_forget_uncounted_shares before delete on users for each row
  when (old.is_test or old.role = 'admin' or old.banned_at is not null) execute function forget_uncounted_shares();
