-- Limits per account and per connection (security check 2026-12-30). The free database holds 500 MB for everyone: past
-- 400 MB (tf_db_room, abuse-limits.sql) live location, shared trips and the forms stop for all, so no single account or
-- connection may get near that alone. Every number is far above what the busiest rider uses (the largest ride 0.3 MB).
-- Run once in the Supabase SQL editor, after all the other files. Running it again changes nothing.
-- Test: scripts/db-attack-test.mjs (a private copy of the database, attacked as a stranger and as two made-up riders).

-- One IPv6 connection has a huge number of addresses: all of them (its /64) count as one.
create or replace function public.tf_client_ip() returns text
language plpgsql stable security definer set search_path = public as $$
declare h json := nullif(current_setting('request.headers', true), '')::json; ip text;
begin
  ip := coalesce(nullif(trim(h->>'cf-connecting-ip'), ''), nullif(trim(split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1)), ''), 'none');
  if position(':' in ip) > 0 then begin ip := network(set_masklen(ip::inet, 64))::text; exception when others then null; end; end if;
  return ip;
exception when others then return 'none';
end $$;
revoke all on function public.tf_client_ip() from public, anon, authenticated;

-- 1. The feedback and join forms: count by the address Cloudflare saw, not one the sender can write, and stop when the
-- database is nearly full.
create or replace function public.tf_form_ok(k text, per_who int, per_day int) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare h text := encode(digest(k || '|' || tf_client_ip() || '|tf-forms', 'sha256'), 'hex');
begin
  if not tf_db_room() then return false; end if;
  delete from tf_form_hits where at < now() - interval '2 days';
  if (select count(*) from tf_form_hits where kind = k and who = h and at > now() - interval '1 day') >= per_who then return false; end if;
  if (select count(*) from tf_form_hits where kind = k and at > now() - interval '1 day') >= per_day then return false; end if;
  insert into tf_form_hits (kind, who) values (k, h);
  return true;
end $$;
revoke all on function public.tf_form_ok(text, int, int) from public, anon, authenticated;

-- Feedback pictures: 30 a day and 150 kept in all. Past that the words still arrive, without the picture.
create or replace function public.tf_feedback_shot() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.shot is not null and ((select count(*) from tf_feedback where shot is not null and created_at > now() - interval '1 day') >= 30
     or (select count(*) from tf_feedback where shot is not null) >= 150) then
    new.shot := null;
  end if;
  return new;
end $$;
revoke all on function public.tf_feedback_shot() from public, anon, authenticated;
drop trigger if exists tf_feedback_shot on public.tf_feedback;
create trigger tf_feedback_shot before insert on public.tf_feedback for each row execute function public.tf_feedback_shot();

-- 2. Usage counts: 30,000 events a day from one address and 150,000 from everyone (the busiest day so far: 24,000).
create or replace function public.tf_use_room(n int) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare mine int; total int;
begin
  insert into tf_limit_counts as c (kind, who, day, n)
    values ('use-events', encode(digest('use-events|' || tf_client_ip() || '|tf-limit', 'sha256'), 'hex'), current_date, tf_use_room.n)
    on conflict (kind, who, day) do update set n = least(c.n + excluded.n, 1000000) returning c.n into mine;
  if mine > 30000 then return false; end if;
  insert into tf_limit_counts as c (kind, who, day, n) values ('use-events', 'all', current_date, tf_use_room.n)
    on conflict (kind, who, day) do update set n = least(c.n + excluded.n, 1000000) returning c.n into total;
  return total <= 150000;
end $$;
revoke all on function public.tf_use_room(int) from public, anon, authenticated;

create or replace function public.tf_use(device text, os text, screen text, events jsonb) returns void
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not tf_db_room() or not tf_limit('use', 15000) then return; end if;   -- quietly: usage counts are optional
  if jsonb_typeof(tf_use.events) = 'array' and jsonb_array_length(tf_use.events) > 0
     and not tf_use_room(least(jsonb_array_length(tf_use.events), 200)) then
    -- Past the day's room only crashes and errors still count (alex's crash alerts), 300 a day from one connection.
    tf_use.events := (select coalesce(jsonb_agg(e), '[]'::jsonb) from (select e from jsonb_array_elements(tf_use.events) e
      where e->>'k' in ('crash', 'error') order by e->>'k' = 'crash' desc limit 5) x);
    if jsonb_array_length(tf_use.events) = 0 or not tf_limit('use-crash', 300) then return; end if;
  end if;
  insert into tf_use_devices (device, os, screen) values (tf_use.device, left(tf_use.os, 40), left(tf_use.screen, 20))
  on conflict (device) do update set os = excluded.os, screen = excluded.screen, last_seen = now();
  insert into tf_use_events (device, session, at, page, kind, what, ms)
  select tf_use.device, left(e->>'s', 40), least(coalesce((e->>'t')::timestamptz, now()), now()), left(e->>'p', 20),
         e->>'k', left(e->>'w', 120), least(greatest((e->>'ms')::int, 0), 86400000)
  from jsonb_array_elements(case when jsonb_typeof(tf_use.events) = 'array' then tf_use.events else '[]'::jsonb end)
       with ordinality as x(e, i)
  where x.i <= 200 and coalesce(e->>'s', '') <> ''
    and e->>'k' in ('open', 'tap', 'sport', 'error', 'end', 'search', 'result', 'pick', 'view', 'speed', 'crash', 'area');
end $$;

-- 3. What one signed-in rider can store. Rows written by the nightly restore or by alex in the SQL editor aren't checked.
create or replace function public.tf_own_room() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); size bigint; n bigint; used bigint; top_row bigint; top_n bigint; top_all bigint; had boolean;
begin
  if me is null then return new; end if;
  size := octet_length(new.data::text);
  -- Saving again (the app always upserts, which runs this as an insert first) never needs new room.
  if tg_table_name = 'settings' then select true into had from settings where user_id = me;
  else execute format('select true from public.%I where user_id = $1 and id = $2', tg_table_name) into had using me, new.id; end if;
  if tg_table_name = 'rides' then top_row := 5000000; top_n := 10000; top_all := 60000000;
  elsif tg_table_name = 'settings' then top_row := 5000000; top_n := 1; top_all := 5000000;
  else top_row := 100000; top_n := 10000; top_all := 10000000; end if;
  if size > top_row then raise exception 'too big to save'; end if;
  if tg_table_name <> 'settings' then
    execute format('select count(*), coalesce(sum(pg_column_size(data)), 0) from public.%I where user_id = $1 and id <> $2', tg_table_name)
      into n, used using me, new.id;
    if (n >= top_n and had is null) or used + pg_column_size(new.data) > top_all then raise exception 'your account is full'; end if;
  end if;
  if had is null and not tf_db_room() then raise exception 'busy, try later'; end if;
  return new;
end $$;
revoke all on function public.tf_own_room() from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['rides', 'settings', 'ski_points'] loop
    execute format('drop trigger if exists tf_own_room on public.%I', t);
    execute format('create trigger tf_own_room before insert or update on public.%I for each row execute function public.tf_own_room()', t);
  end loop;
end $$;

-- 4. What riders post for everyone: 100 a day each, and never dated in the future (a report dated next year would stay
-- on top, for example a wrong "closed", until then).
create or replace function public.tf_post_room() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n bigint;
begin
  if me is null then return new; end if;
  new.created_at := least(new.created_at, now());
  execute format('select count(*) from public.%I where user_id = $1 and created_at > now() - interval ''1 day''', tg_table_name) into n using me;
  if n >= 100 then raise exception 'busy, try again tomorrow'; end if;
  if not tf_db_room() then raise exception 'busy, try later'; end if;
  return new;
end $$;
revoke all on function public.tf_post_room() from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['trail_reports', 'trail_photos', 'content_flags'] loop
    execute format('drop trigger if exists tf_post_room on public.%I', t);
    execute format('create trigger tf_post_room before insert on public.%I for each row execute function public.tf_post_room()', t);
  end loop;
end $$;

-- Grades: 20,000 pieces of trail for one rider (a long trail is up to 60). Changing one already given always works.
create or replace function public.tf_grade_room() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not exists (select 1 from trail_grades where user_id = auth.uid() and osm_type = new.osm_type and osm_id = new.osm_id)
     and (select count(*) from trail_grades where user_id = auth.uid()) >= 20000 then raise exception 'your account is full'; end if;
  return new;
end $$;
revoke all on function public.tf_grade_room() from public, anon, authenticated;
drop trigger if exists tf_grade_room on public.trail_grades;
create trigger tf_grade_room before insert on public.trail_grades for each row execute function public.tf_grade_room();

-- 5. Photo files: 500 new ones a day, and 2,000 files or 150 MB in all, for one rider.
create or replace function public.tf_photo_room() returns boolean
language sql stable security definer set search_path = public as $$
  select count(*) < 2000 and coalesce(sum(coalesce((metadata->>'size')::bigint, 0)), 0) < 150000000
     and count(*) filter (where created_at > now() - interval '1 day') < 500
  from storage.objects where bucket_id in ('ride-photos', 'point-photos', 'trail-photos') and name like auth.uid()::text || '/%';
$$;
revoke all on function public.tf_photo_room() from public, anon;
grant execute on function public.tf_photo_room() to authenticated;
drop policy if exists "photo files per rider" on storage.objects;
create policy "photo files per rider" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id not in ('ride-photos', 'point-photos', 'trail-photos') or tf_photo_room());

-- 6. A phone's push address must be a real push service's when it changes too, not only when the phone is new.
create or replace function public.tf_push_address() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.sub->>'endpoint' is distinct from old.sub->>'endpoint' or new.sub->>'apns' is distinct from old.sub->>'apns' then
    if coalesce(new.sub->>'endpoint', '') !~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|android\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)/'
       or (new.sub ? 'apns' and coalesce(new.sub->>'apns', '') !~ '^[0-9A-Fa-f]{64,200}$') then
      raise exception 'bad subscription';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.tf_push_address() from public, anon, authenticated;
drop trigger if exists tf_push_address on public.push_subs;
create trigger tf_push_address before update on public.push_subs for each row execute function public.tf_push_address();

-- 7. Supabase gives every visitor the right to empty a whole table (truncate), which the row rules don't cover. The app's
-- address offers no way to use it; taken away all the same, now and for tables made later.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;
