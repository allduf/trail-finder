-- Crevasses and avalanches seen by skiers and riders (alex 2026-12-16: "can we report a crevasse from the app?" yes, and
-- "same for avalanches"). Run once in the Supabase SQL Editor (paste, then Run), after road-reports-ski.sql. Safe to run again.
--
-- They go in the same road_reports table as the riders' road reports and the skiers' trailhead notes, so reading, the
-- daily limit, deleting your own, Canada only and moderation stay exactly the same. Only the list of kinds grows.
-- road-reports.js shows these two only on Skiing's This spot card and as crevasse pins with the glacier layer.

alter table public.road_reports drop constraint if exists road_reports_kind_check;
alter table public.road_reports add constraint road_reports_kind_check
  check (kind in ('gate', 'washout', 'snow', 'trees', 'lot_plowed', 'lot_full', 'skin_track', 'crevasse', 'avalanche'));
