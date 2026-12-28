-- How often each video was watched, kept as a number so lists don't have to count. Test visitors are left out.
alter table videos add column view_count integer not null default 0;
update videos v set view_count = n.views
  from (select vw.video_id, count(*) as views from views vw join visitors p on p.id = vw.visitor_id where not p.is_test group by 1) n
  where n.video_id = v.id;

-- "for share" makes a new view and a change of is_test on the same visitor wait for each other, so neither is missed.
create function views_added() returns trigger language plpgsql as $$
begin
  with people as materialized (select id, is_test from visitors where id in (select visitor_id from added) for share)
  update videos v set view_count = view_count + n.views
    from (select a.video_id, count(*) as views from added a join people p on p.id = a.visitor_id where not p.is_test group by 1) n
    where n.video_id = v.id;
  return null;
end $$;
create trigger views_count_up after insert on views referencing new table as added for each statement execute function views_added();

-- When a whole visitor is deleted their row is already gone here, and visitors_leaving has taken the views off.
create function views_removed() returns trigger language plpgsql as $$
begin
  with people as materialized (select id, is_test from visitors where id in (select visitor_id from gone) for share)
  update videos v set view_count = view_count - n.views
    from (select g.video_id, count(*) as views from gone g join people p on p.id = g.visitor_id where not p.is_test group by 1) n
    where n.video_id = v.id;
  return null;
end $$;
create trigger views_count_down after delete on views referencing old table as gone for each statement execute function views_removed();

create function visitor_views_change() returns trigger language plpgsql as $$
declare
  step int := case when tg_op = 'UPDATE' and not new.is_test then 1 else -1 end;
begin
  update videos v set view_count = view_count + step * n.views
    from (select video_id, count(*) as views from views where visitor_id = old.id group by 1) n where n.video_id = v.id;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger visitors_marked after update of is_test on visitors for each row
  when (old.is_test <> new.is_test) execute function visitor_views_change();
create trigger visitors_leaving before delete on visitors for each row
  when (not old.is_test) execute function visitor_views_change();
create index views_visitor on views (visitor_id);

-- levenshtein refuses words over 255 letters, and one "Ⅷ" becomes four, so a single title could break search for everyone.
create or replace function near_word(q text, t text) returns boolean language sql stable parallel safe as $$
  select exists (select 1 from regexp_split_to_table(t, '[^[:alnum:]]+') w
    where case when length(q) between 3 and 255 and length(w) between 3 and 255
      then levenshtein_less_equal(w, q, 2) <= case when left(w, 1) <> left(q, 1) then (length(q) >= 4)::int when length(q) = 3 then 1 else 2 end
      else false end) $$;

-- Search for words that start with q. Plain text can hold quotes ("ŉ" becomes "'n"), and a search word may be 2 KB at most.
create function starts_with_word(q text) returns tsquery language sql stable parallel safe as $$
  select to_tsquery('simple', '''' || left(translate(plain_text(q), '''\', '  '), 255) || ''':*') $$;
