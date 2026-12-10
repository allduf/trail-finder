-- Skiing trailhead notes (alex 2026-12-10, Outmap comparison: "Trailhead notes only"). Run once in the Supabase SQL
-- Editor (paste, then Run), after road-reports.sql. Safe to run again.
--
-- Skiers note what they saw at a trailhead parking lot: the lot plowed, the lot full, a skin track from there, and the
-- two road kinds riders already use (a locked gate, snow on the road). They go in the same road_reports table, so
-- reading, the daily limit, deleting your own and moderation stay exactly as for road reports. Only the list of kinds
-- grows. road-reports.js shows each kind only where it belongs (the parking ones in Skiing, never on a moto route).

alter table public.road_reports drop constraint if exists road_reports_kind_check;
alter table public.road_reports add constraint road_reports_kind_check
  check (kind in ('gate', 'washout', 'snow', 'trees', 'lot_plowed', 'lot_full', 'skin_track'));
