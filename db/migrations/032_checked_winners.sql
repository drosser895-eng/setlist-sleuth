-- How far off each note's hit was, in ms, null for a miss: [12, -5, null, ...]. Kept so a person can look at the timing
-- of a round even after its song is gone, and so later rounds can be compared with it.
alter table rounds add column errors jsonb;
create index rounds_best on rounds (user_id, accuracy desc) where status = 'finished';
