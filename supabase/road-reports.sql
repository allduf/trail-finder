-- Trail Finder rider road reports for Adventure moto (ADV), all of Canada (alex 2026-12-07, ADV upgrade 4).
-- Run once in the Supabase SQL Editor (paste, then Run), after moderation.sql. Safe to run again.
--
-- A rider taps a road on the map and reports a locked gate, a washout, snow on the road or trees down there, with an
-- optional short note. Each report is dated, shown as "reported by riders, may be out of date", fades with age and
-- stops showing after a set number of days (road-reports.js; this table only keeps the last 60 days readable).
-- Anyone can read reports (no sign-in needed). Posting needs a signed-in rider, to keep spam out. Riders can delete
-- their own. The rider's email is never shared: a report stores only the user id, the spot and what was seen.
-- Moderation is the same as trail reports (moderation.sql): 3 reports from riders hide a road report for everyone but
-- the rider who posted it, and alex keeps or removes it on usage.html ("Reported posts").

create table if not exists public.road_reports (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('gate', 'washout', 'snow', 'trees')),
  lat double precision not null check (lat between 41 and 84),        -- Canada (with a margin)
  lon double precision not null check (lon between -142 and -52),
  road_name text check (char_length(road_name) <= 120),
  note text check (char_length(note) <= 280),
  created_at timestamptz not null default now()
);
create index if not exists road_reports_recent on public.road_reports (created_at desc);
create index if not exists road_reports_place on public.road_reports (lat, lon);

alter table public.road_reports enable row level security;

-- Reports of reports: a road report is kind 'road' in content_flags.
alter table public.content_flags drop constraint if exists content_flags_kind_check;
alter table public.content_flags add constraint content_flags_kind_check check (kind in ('report', 'photo', 'grade', 'road'));

drop policy if exists "anyone reads road reports" on public.road_reports;
create policy "anyone reads road reports" on public.road_reports for select to anon, authenticated
  using (created_at > now() - interval '60 days' and (public.tf_flags('road', id) < 3 or user_id = auth.uid()));

-- At most 30 road reports a day per rider (far above what one ride needs), so one account can't flood the map.
create or replace function public.tf_road_room() returns boolean
language sql stable security definer set search_path = public as $$
  select count(*) < 30 from road_reports where user_id = auth.uid() and created_at > now() - interval '1 day';
$$;
revoke all on function public.tf_road_room() from public, anon;
grant execute on function public.tf_road_room() to authenticated;

drop policy if exists "riders post own road reports" on public.road_reports;
create policy "riders post own road reports" on public.road_reports for insert to authenticated
  with check (auth.uid() = user_id and created_at > now() - interval '5 minutes' and created_at < now() + interval '5 minutes'
    and public.tf_road_room());

drop policy if exists "riders delete own road reports" on public.road_reports;
create policy "riders delete own road reports" on public.road_reports for delete to authenticated
  using (auth.uid() = user_id);

-- ---------- alex only (usage.html, "Reported posts"): moderation.sql's two functions, now with road reports ----------
create or replace function public.tf_flag_list()
returns table (kind text, target_id bigint, osm_type text, flags int, reasons text, notes text, last_at timestamptz,
  trail_name text, body text, path text, poster uuid, posted_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not tf_is_admin() then raise exception 'not allowed'; end if;
  return query
  with f as (
    select c.kind, c.target_id, max(c.osm_type) as osm_type, count(*)::int as flags,
      string_agg(distinct c.reason, ', ') as reasons,
      string_agg(c.note, ' | ') filter (where c.note is not null and c.note <> '') as notes, max(c.created_at) as last_at
    from content_flags c group by c.kind, c.target_id)
  select f.kind, f.target_id, f.osm_type, f.flags, f.reasons, f.notes, f.last_at,
    coalesce(r.trail_name, p.trail_name, rr.road_name, (select g.trail_name from trail_grades g where g.osm_id = f.target_id limit 1)),
    case when f.kind = 'report' then r.condition || coalesce(': ' || r.note, '')
         when f.kind = 'photo' then p.caption
         when f.kind = 'road' then rr.kind || coalesce(': ' || rr.note, '')
         else (select string_agg(x.grade || ' x' || x.n, ', ') from (select g.grade, count(*) as n from trail_grades g
                where g.osm_id = f.target_id group by g.grade) x) end,
    p.path, coalesce(r.user_id, p.user_id, rr.user_id), coalesce(r.created_at, p.created_at, rr.created_at)
  from f
  left join trail_reports r on f.kind = 'report' and r.id = f.target_id
  left join trail_photos p on f.kind = 'photo' and p.id = f.target_id
  left join road_reports rr on f.kind = 'road' and rr.id = f.target_id
  order by f.flags desc, f.last_at desc;
end $$;

create or replace function public.tf_flag_done(k text, t bigint, remove boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not tf_is_admin() then raise exception 'not allowed'; end if;
  if remove then
    if k = 'report' then delete from trail_reports where id = t;
    elsif k = 'photo' then delete from trail_photos where id = t;
    elsif k = 'grade' then delete from trail_grades where osm_id = t;
    elsif k = 'road' then delete from road_reports where id = t;
    end if;
  end if;
  delete from content_flags where kind = k and target_id = t;
end $$;

revoke all on function public.tf_flag_list() from public;
revoke all on function public.tf_flag_done(text, bigint, boolean) from public;
grant execute on function public.tf_flag_list() to authenticated;
grant execute on function public.tf_flag_done(text, bigint, boolean) to authenticated;
