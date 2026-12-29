-- The last line of defence: a contest can't be closed with a winner whose round no person cleared, whatever the code does.
-- The place of someone who deleted their account stays only if their round was cleared while it was still here.
create function winners_are_cleared() returns trigger language plpgsql as $$
declare place record;
begin
  if new.status = 'cancelled' then return new; end if;   -- it has no winners
  for place in select value as p, n from jsonb_array_elements(coalesce(new.results->'board', '[]')) with ordinality as b(value, n) loop
    continue when place.p->>'userId' is not null and (new.status <> 'closed' or place.n > 3);
    if place.p->>'review' = 'cleared' and exists (select 1 from rounds where id = (place.p->>'roundId')::uuid and contest_id = new.id and status = 'finished' and review = 'cleared') then continue; end if;
    if place.p->>'review' = 'cleared' and place.p->>'userId' is null and not exists (select 1 from rounds where id = (place.p->>'roundId')::uuid)
      and exists (select 1 from jsonb_array_elements(coalesce(old.results->'board', '[]')) as o(was)
        where was->>'roundId' = place.p->>'roundId' and was->>'userId' is null and was->>'review' = 'cleared') then continue; end if;
    raise exception 'place % of contest % was not cleared by a person', place.n, new.id;
  end loop;
  return new;
end $$;
create trigger contests_winners_are_cleared before insert or update of status, results on contests for each row execute function winners_are_cleared();
