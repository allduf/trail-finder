-- Trail Finder group ride extras for live location (live.js, alex 2026-12-07): run once in the Supabase SQL Editor
-- (paste, then Run), after live-share.sql. Safe to run again.
-- Adds two things a rider can send with their position:
--   battery: their phone's battery level (0-100), when the app could read it, and when it was read;
--   meet: a meeting spot they shared with their group ({ lat, lon, at }), until they clear it or stop sharing.
-- live_put keeps working for app builds that don't send them (both are optional), and keeps the last battery level
-- when a position comes without one (the iPhone app sends from the phone's own GPS while it is locked).

alter table public.live_spots add column if not exists battery smallint check (battery between 0 and 100);
alter table public.live_spots add column if not exists battery_at timestamptz;
alter table public.live_spots add column if not exists meet jsonb;

drop function if exists public.live_put(text, text, text, text, text, double precision, double precision, real, real, timestamptz, timestamptz);
create or replace function public.live_put(p_grp text, p_id text, p_secret text, p_name text, p_sport text,
  p_lat double precision, p_lon double precision, p_acc real, p_speed real, p_due timestamptz, p_until timestamptz,
  p_battery smallint default null, p_meet jsonb default null)
returns boolean
language plpgsql security definer set search_path = public as $$
declare r public.live_spots; m jsonb;
begin
  -- p_meet: null keeps the spot as it is, {} clears it, { lat, lon } shares a new one (time from the server).
  if p_meet is not null and p_meet <> '{}'::jsonb then
    if not coalesce((p_meet->>'lat')::double precision between -90 and 90 and (p_meet->>'lon')::double precision between -180 and 180, false) then
      raise exception 'bad meeting spot';
    end if;
    m := jsonb_build_object('lat', round((p_meet->>'lat')::numeric, 5), 'lon', round((p_meet->>'lon')::numeric, 5),
      'at', (extract(epoch from now()) * 1000)::bigint);
  end if;
  delete from public.live_spots where updated_at < now() - interval '2 hours' or until < now() - interval '10 minutes';
  select * into r from public.live_spots where grp = p_grp and id = p_id;
  if found then
    if r.secret <> p_secret then raise exception 'not yours'; end if;
    if r.updated_at > now() - interval '5 seconds' and p_meet is null then return false; end if;
    update public.live_spots set
      name = left(coalesce(p_name, ''), 40), sport = left(coalesce(p_sport, ''), 8),
      lat = p_lat, lon = p_lon, acc = p_acc, speed = p_speed, due = p_due,
      until = least(coalesce(p_until, now() + interval '12 hours'), now() + interval '24 hours'),
      battery = coalesce(p_battery, r.battery),
      battery_at = case when p_battery is null then r.battery_at else now() end,
      meet = case when p_meet is null then r.meet when p_meet = '{}'::jsonb then null else m end,
      stopped = false, updated_at = now(),
      -- the last hour of the track, a point at most every 20 s, 240 points at most
      track = (select coalesce(jsonb_agg(p order by (p->>2)::bigint), '[]'::jsonb) from (
                 select p from jsonb_array_elements(r.track) p where (p->>2)::bigint > extract(epoch from now())::bigint - 3600
                 order by (p->>2)::bigint desc limit 239) t)
               || case when jsonb_array_length(r.track) = 0
                        or (r.track->-1->>2)::bigint < extract(epoch from now())::bigint - 20
                   then jsonb_build_array(jsonb_build_array(round(p_lat::numeric, 5), round(p_lon::numeric, 5), extract(epoch from now())::bigint))
                   else '[]'::jsonb end
    where grp = p_grp and id = p_id;
  else
    if (select count(*) from public.live_spots where grp = p_grp) >= 20 or (select count(*) from public.live_spots) >= 300 then
      raise exception 'busy, try later';
    end if;
    insert into public.live_spots (grp, id, secret, name, sport, lat, lon, acc, speed, due, until, track, battery, battery_at, meet)
    values (p_grp, p_id, p_secret, left(coalesce(p_name, ''), 40), left(coalesce(p_sport, ''), 8), p_lat, p_lon, p_acc, p_speed, p_due,
      least(coalesce(p_until, now() + interval '12 hours'), now() + interval '24 hours'),
      jsonb_build_array(jsonb_build_array(round(p_lat::numeric, 5), round(p_lon::numeric, 5), extract(epoch from now())::bigint)),
      p_battery, case when p_battery is null then null else now() end, m);
  end if;
  return true;
end
$$;

-- Everyone in a group (no secrets), now with battery and meeting spot.
drop function if exists public.live_get(text);
create or replace function public.live_get(p_grp text) returns table (
  id text, name text, sport text, lat double precision, lon double precision, acc real, speed real,
  due timestamptz, until timestamptz, track jsonb, updated_at timestamptz, battery smallint, battery_at timestamptz, meet jsonb)
language sql stable security definer set search_path = public as $$
  select id, name, sport, lat, lon, acc, speed, due, until, track, updated_at, battery, battery_at, meet from public.live_spots
  where grp = p_grp and until > now() - interval '10 minutes' and updated_at > now() - interval '2 hours'
  order by name
$$;

revoke all on function public.live_put(text, text, text, text, text, double precision, double precision, real, real, timestamptz, timestamptz, smallint, jsonb) from public;
revoke all on function public.live_get(text) from public;
grant execute on function public.live_put(text, text, text, text, text, double precision, double precision, real, real, timestamptz, timestamptz, smallint, jsonb) to anon, authenticated;
grant execute on function public.live_get(text) to anon, authenticated;
notify pgrst, 'reload schema';
