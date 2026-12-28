-- Upload bookkeeping, search that keeps itself up to date, and the key that signs view tokens.
create extension if not exists unaccent;
create extension if not exists fuzzystrmatch;

alter table videos
  add column stored_bytes bigint not null default 0,          -- what the converted video takes on disk
  add column touched_at   timestamptz not null default now(), -- last upload activity; old unfinished uploads are cleaned up
  add column deleted_at   timestamptz,                        -- deleted by its owner but kept as a row because a past contest used it
  add column search_text  text not null default '';           -- title, artist and genre in plain lower case, for typo matching
create index videos_search_text on videos using gin (search_text gin_trgm_ops);
create index videos_unfinished on videos (touched_at) where status = 'uploading';
create index jobs_running on jobs (locked_at) where state = 'running';

-- Lower case without accents, so "beyonce" finds "Beyoncé".
create function plain_text(t text) returns text language sql stable parallel safe as $$ select lower(unaccent(t)) $$;

-- True when some word in t is q with one or two slips: "gohst" for "ghost". Two slips only if the first letter is right.
create function near_word(q text, t text) returns boolean language sql stable parallel safe as $$
  select exists (select 1 from regexp_split_to_table(t, '[^[:alnum:]]+') w
    where length(q) >= 3 and length(w) >= 3
      and levenshtein_less_equal(w, q, 2) <= case when left(w, 1) <> left(q, 1) then (length(q) >= 4)::int when length(q) = 3 then 1 else 2 end) $$;

create function videos_fill_search() returns trigger language plpgsql as $$
declare artist text;
begin
  select display_name || ' ' || handle || ' ' || replace(handle, '_', ' ') into artist from users where id = new.user_id;
  new.search :=
    setweight(to_tsvector('simple', plain_text(new.title)), 'A') ||
    setweight(to_tsvector('simple', plain_text(coalesce(artist, ''))), 'B') ||
    setweight(to_tsvector('simple', plain_text(replace(new.genre, '-', ' ') || ' ' || new.genre)), 'C') ||
    setweight(to_tsvector('simple', plain_text(new.description)), 'D');
  new.search_text := plain_text(new.title || ' ' || coalesce(artist, '') || ' ' || new.genre);
  return new;
end $$;
create trigger videos_search_fill before insert or update of title, description, genre, user_id, search on videos
  for each row execute function videos_fill_search();

create function users_refresh_search() returns trigger language plpgsql as $$
begin
  update videos set search = null where user_id = new.id;      -- the trigger above fills it in again
  return null;
end $$;
create trigger users_search_refresh after update of handle, display_name on users
  for each row when (old.handle is distinct from new.handle or old.display_name is distinct from new.display_name)
  execute function users_refresh_search();

create table server_keys (                                     -- made on the server, never leaves the database
  name  text primary key,
  key   text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into server_keys (name) values ('view_token');
