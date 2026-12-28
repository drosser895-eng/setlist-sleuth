-- The last beat a round received and what we answered, so a lost answer can be asked for again without counting twice.
alter table rounds add column last_beat jsonb;
-- Finds a person's unfinished rounds, and rounds nobody came back to.
create index rounds_open on rounds (started_at, created_at) where status in ('ready','playing');
create index rounds_tries on rounds (contest_id, user_id, started_at) where contest_id is not null;
