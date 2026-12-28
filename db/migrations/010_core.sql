alter table shares alter column target_id type uuid using target_id::uuid;   -- always the id of a real row

create index contests_video   on contests (video_id);
create index visitors_user    on visitors (user_id);
create index resets_user      on password_resets (user_id);
create index reports_target   on reports (target_id);
create index rounds_finished  on rounds (finished_at) where status = 'finished';
create index rounds_to_check  on rounds (created_at) where review = 'flagged';
