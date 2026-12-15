-- Road reports, second step (ADV bug hunt T14, 2026-12-15). Run once in the Supabase SQL Editor (paste, then Run), after
-- road-reports.sql and road-reports-ski.sql. Safe to run again.
--
-- 1. The daily limit of 30 reports per rider counted only the reports still there, so deleting and posting again got
--    past it. Each post now leaves a line in road_report_posts (who and when, nothing else), and the limit counts those.
-- 2. Reports older than 60 days were hidden but never deleted. They are now deleted as new ones come in (with their
--    reports of reports), and the post lines after 2 days.

create table if not exists public.road_report_posts (
  user_id uuid not null references auth.users on delete cascade,
  at timestamptz not null default now()
);
create index if not exists road_report_posts_user on public.road_report_posts (user_id, at desc);
alter table public.road_report_posts enable row level security;   -- no policy: nobody reads or writes it from the app
-- The first time: today's reports count already, so the limit doesn't start again from 0 when this is run.
insert into public.road_report_posts (user_id, at)
  select user_id, created_at from public.road_reports
  where created_at > now() - interval '1 day' and not exists (select 1 from public.road_report_posts limit 1);

create or replace function public.tf_road_posted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into road_report_posts (user_id) values (new.user_id);
  delete from road_report_posts where at < now() - interval '2 days';
  delete from road_reports where created_at < now() - interval '60 days';
  -- and their reports of reports, so usage.html's "Reported posts" has no empty lines
  delete from content_flags c where c.kind = 'road' and not exists (select 1 from road_reports r where r.id = c.target_id);
  return new;
end $$;
revoke all on function public.tf_road_posted() from public, anon, authenticated;

drop trigger if exists road_reports_posted on public.road_reports;
create trigger road_reports_posted after insert on public.road_reports for each row execute function public.tf_road_posted();

-- The limit, from the post lines (a deleted report still counts for its day).
create or replace function public.tf_road_room() returns boolean
language sql stable security definer set search_path = public as $$
  select count(*) < 30 from road_report_posts where user_id = auth.uid() and at > now() - interval '1 day';
$$;
revoke all on function public.tf_road_room() from public, anon;
grant execute on function public.tf_road_room() to authenticated;
