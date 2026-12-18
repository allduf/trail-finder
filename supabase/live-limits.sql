-- Live location: a limit per internet address on NEW shares (security check 2026-12-18). Run once in the Supabase
-- SQL Editor (paste, then Run), after live-share.sql, live-share-2.sql and abuse-limits.sql. Safe to run again.
--
-- Why: live_put let anyone, without an account, start up to 300 shares at once, the limit for everyone together, so
-- one script could fill every place for 2 hours and nobody's live location (or a group ride's) would start. Now one
-- internet address can start 200 new shares a day (tf_limit, abuse-limits.sql: the address is kept only as a one-way
-- code, 2 days), the limit for everyone is 2,000, and nothing new starts when the database is near full (tf_db_room).
-- A new position for a share that is running is never limited. A share silent for over 2 hours is removed as before,
-- so its next position counts as a new share.
-- Everything else in live_put is as in live-share-2.sql.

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
    -- A new rider in a group: at most 20 a group, 200 new shares a day from one internet address (phone carriers put
    -- many phones behind one address, so this stays high), and 2,000 at once in all. Before 2026-12-18 one connection
    -- could take all 300 places for 2 hours and stop everyone's live location. tf_limit is asked last, on its own,
    -- so only a share that passes the other checks is counted (and a refused call is rolled back with its count).
    if (select count(*) from public.live_spots where grp = p_grp) >= 20 or (select count(*) from public.live_spots) >= 2000
       or not tf_db_room() then
      raise exception 'busy, try later';
    end if;
    if not tf_limit('live', 200) then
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

revoke all on function public.live_put(text, text, text, text, text, double precision, double precision, real, real, timestamptz, timestamptz, smallint, jsonb) from public;
grant execute on function public.live_put(text, text, text, text, text, double precision, double precision, real, real, timestamptz, timestamptz, smallint, jsonb) to anon, authenticated;
notify pgrst, 'reload schema';

-- Check (should show: true):
select position('tf_limit(''live'', 200)' in prosrc) > 0 as limit_on from pg_proc where proname = 'live_put';
