// Database attack test (alex 2026-12-30: "can you look for anything like that that we havent tough about?"). Builds a
// private copy of the database from supabase/*.sql on this machine, with made-up riders only, and attacks it as a
// stranger and as one rider against another: reading, changing or deleting what isn't theirs, writing in someone else's
// name, dodging the limits, and filling the storage. The live database is never touched (its own check: security-probe.mjs).
// Run: node scripts/db-attack-test.mjs   (needs Postgres 15 or later installed; GitHub's machines have it)
//   --without account-limits   leaves that file out, to see the attacks it stops get through
import { execFileSync } from "node:child_process";
import { chownSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { userInfo } from "node:os";

const PG = "/usr/lib/postgresql", ver = readdirSync(PG).map(Number).sort((a, b) => b - a)[0], BIN = `${PG}/${ver}/bin`;
const dir = mkdtempSync("/var/tmp/tf-attack-"), root = process.getuid() === 0;
if (root) { const id = (f) => Number(execFileSync("id", [f, "postgres"])); chownSync(dir, id("-u"), id("-g")); }   // Postgres refuses to run as root
const su = (cmd) => (root ? execFileSync("su", ["postgres", "-c", cmd], { stdio: "pipe" }) : execFileSync("sh", ["-c", cmd], { stdio: "pipe" }));
su(`${BIN}/initdb -D ${dir}/d -A trust -U postgres`);
su(`${BIN}/pg_ctl -D ${dir}/d -o "-c listen_addresses= -k ${dir}" -l ${dir}/log -w start`);
process.on("exit", () => { try { su(`${BIN}/pg_ctl -D ${dir}/d -m immediate stop`); } catch { /* already stopped */ } });

const psql = (sql, stop = true) => {
  try {
    const out = execFileSync("psql", ["-h", dir, "-U", "postgres", "-X", "-q", "-A", "-t", "-v", `ON_ERROR_STOP=${stop ? 1 : 0}`],
      { input: sql, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 5e7, env: { ...process.env, PGOPTIONS: "-c client_min_messages=warning -c search_path=public,extensions" } });
    return { out: out.toString().trim(), err: "" };
  } catch (e) { return { out: String(e.stdout || "").trim(), err: String(e.stderr || e.message).trim() }; }
};

// What Supabase itself brings: its roles, who is signed in, and the photo storage tables.
const base = psql(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage; create schema extensions; create extension pgcrypto schema extensions;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz default now(), created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, metadata jsonb, created_at timestamptz default now());
alter table storage.objects enable row level security;
create function storage.foldername(n text) returns text[] language sql immutable as $$ select (string_to_array(n, '/'))[1:array_length(string_to_array(n, '/'), 1) - 1] $$;
grant usage on schema public, auth, storage, extensions to anon, authenticated, service_role;
grant all on storage.objects, storage.buckets to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`);
if (base.err) { console.error(base.err); process.exit(1); }

// The files in the order alex ran them. A new file goes at the end.
const ORDER = `visitors setup trail-reports trail-grades trail-photos trail-matches usage moderation privacy ride-share ski-points strava
  shared-trips push live-share rider-trails road-reports testers friends photo-ai-limits photo-ai-person-limits agreements privacy-2
  visitors-kind usage-more usage-limits usage-scrub friends-names trail-reports-closed ask-limits live-share-2 road-reports-2
  road-reports-hazard road-reports-ski abuse-limits live-limits alert-phones delete-account account-limits photo-wipe`.split(/\s+/);
const left = process.argv.includes("--without") ? process.argv[process.argv.indexOf("--without") + 1] : "";
const files = readdirSync(new URL("../supabase/", import.meta.url)).filter((f) => f.endsWith(".sql")).map((f) => f.slice(0, -4));
let bad = 0;
const check = (name, good, why = "") => { if (!good) bad++; console.log(`${good ? "ok     " : "NOT OK "} ${name}${good || !why ? "" : `: ${why.slice(0, 200)}`}`); };
check("every supabase/*.sql file is in this test's list", files.every((f) => ORDER.includes(f)), files.filter((f) => !ORDER.includes(f)).join(", "));
for (const f of ORDER) if (f !== left) {
  const r = psql(readFileSync(new URL(`../supabase/${f}.sql`, import.meta.url), "utf8"));
  if (r.err) check(`supabase/${f}.sql runs`, false, r.err);
}

if (left !== "account-limits") { const r = psql(readFileSync(new URL("../supabase/account-limits.sql", import.meta.url), "utf8")); check("account-limits.sql can run twice", !r.err, r.err); }

const A = "aaaaaaaa-0000-4000-8000-000000000001", B = "bbbbbbbb-0000-4000-8000-000000000002", C = "cccccccc-0000-4000-8000-000000000003";
const seed = psql(`insert into auth.users (id, email) values ('${A}', 'a@example.com'), ('${B}', 'b@example.com'), ('${C}', 'c@example.com');`);
if (seed.err) { console.error(seed.err); process.exit(1); }
// One request as someone: who = null is a stranger. head = the request headers the database sees.
const as = (who, sql, head = { "cf-connecting-ip": "10.0.0.1" }) => psql(`begin; set local role ${who ? "authenticated" : "anon"};
  set local request.jwt.claim.sub = '${who || ""}'; set local request.headers = '${JSON.stringify(head)}'; ${sql}; commit;`);
const own = (sql) => psql(sql).out;   // what is really there, seen by the database's owner

// Rider A's own things: must work, or the attacks below prove nothing.
const mine = as(A, `insert into rides (user_id, id, data) values ('${A}', 'r1', '{"name":"secret ride"}');
  insert into settings (user_id, data) values ('${A}', '{"home":"secret"}');
  insert into ski_points (user_id, id, data) values ('${A}', 'p1', '{"name":"secret spot"}');
  insert into trail_grades (user_id, osm_type, osm_id, grade) values ('${A}', 'way', 1, 'blue');
  insert into trail_reports (osm_type, osm_id, trail_name, lat, lon, condition) values ('way', 1, 'Made up', 50, -123, 'tacky');
  insert into trail_photos (osm_type, osm_id, lat, lon, path) values ('way', 1, 50, -123, '${A}/1.jpg');
  insert into storage.objects (bucket_id, name, owner, metadata) values ('ride-photos', '${A}/r1/1.jpg', '${A}', '{"size":1000}'), ('trail-photos', '${A}/1.jpg', '${A}', '{"size":1000}')`);
check("a rider saves their own ride, settings, spot, grade, report and photos", !mine.err, mine.err);

// 1. Reading, changing or deleting what isn't yours.
for (const [who, name] of [[null, "a stranger"], [B, "another rider"]]) {
  for (const t of ["rides", "settings", "ski_points", "trail_grades"]) {
    const r = as(who, `select count(*) from ${t}`);
    check(`${name} sees nobody's ${t}`, r.err ? /permission denied/.test(r.err) : r.out === "0", r.err || r.out);
  }
  for (const [t, set] of [["rides", "data='{}'"], ["settings", "data='{}'"], ["ski_points", "data='{}'"], ["trail_grades", "grade='black'"], ["trail_reports", "note='x'"], ["trail_photos", "caption='x'"]]) {
    const before = own(`select md5(string_agg(x::text, '|')) from ${t} x where user_id = '${A}'`);
    as(who, `update ${t} set ${set}`); as(who, `delete from ${t}`); as(who, `truncate ${t} cascade`);
    check(`${name} can't change or delete someone's ${t}`, own(`select md5(string_agg(x::text, '|')) from ${t} x where user_id = '${A}'`) === before);
  }
  as(who, `delete from storage.objects`); as(who, `update storage.objects set name = '${B}/stolen.jpg'`);
  check(`${name} can't touch someone's photo files`, own(`select count(*) from storage.objects where name like '${A}/%'`) === "2");
  const list = as(who, `select count(*) from storage.objects`);
  check(`${name} can't list photo files`, list.err ? true : list.out === "0", list.out);
}
// 2. Writing in someone else's name.
for (const [what, sql] of [
  ["a ride", `insert into rides (user_id, id, data) values ('${A}', 'fake', '{}')`],
  ["a report", `insert into trail_reports (user_id, osm_type, osm_id, lat, lon, condition) values ('${A}', 'way', 2, 50, -123, 'closed')`],
  ["a photo", `insert into trail_photos (user_id, osm_type, osm_id, lat, lon, path) values ('${A}', 'way', 2, 50, -123, '${A}/x.jpg')`],
  ["a photo file", `insert into storage.objects (bucket_id, name) values ('trail-photos', '${A}/x.jpg')`],
  ["a grade", `insert into trail_grades (user_id, osm_type, osm_id, grade) values ('${A}', 'way', 2, 'green')`],
  ["a flag", `insert into content_flags (user_id, kind, target_id, reason) values ('${A}', 'report', 1, 'wrong')`]]) {
  const r = as(B, sql);
  check(`nobody posts ${what} in someone else's name`, /row-level security/.test(r.err), r.err || "it went in");
}
{ // Moving your own row over to someone else.
  as(B, `insert into rides (user_id, id, data) values ('${B}', 'mine', '{}')`);
  const r = as(B, `update rides set user_id = '${A}' where id = 'mine'`);
  check("nobody hands their ride to someone else's account", !!r.err, "it moved");
}
// 3. Making yourself alex, a friend, or reading the private lists.
for (const t of own(`select string_agg(c.relname, ' ') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'
    and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)`).split(" ")) {
  const r = as(B, `select count(*) from ${t}`), w = as(B, `insert into ${t} default values`);
  check(`private list ${t} is closed to riders`, (r.err ? /permission denied/.test(r.err) : r.out === "0") && !!w.err, r.out);
}
check("a rider isn't an admin or a friend", as(B, "select tf_is_admin(), tf_is_friend()").out === "f|f");
// 4. Live location: another phone can't move, stop or read a group without its code.
{
  const put = (id, secret, lat) => as(null, `select live_put('group-code-1234567', '${id}', '${secret}', 'A', 'ski', ${lat}, -123, 5, 1, null, now() + interval '1 hour')`);
  const a = put("11111111-0000-4000-8000-000000000001", "secret-of-rider-a-123456", 50);
  check("a rider shares their live spot", a.out.endsWith("t"), a.err);
  check("someone in the group can't move another rider", /not yours/.test(put("11111111-0000-4000-8000-000000000001", "wrong-secret-1234567890", 10).err));
  as(null, `select live_stop('group-code-1234567', '11111111-0000-4000-8000-000000000001', 'wrong-secret-1234567890')`);
  check("someone in the group can't stop another rider", own("select count(*) from live_spots where not stopped") === "1");
  check("no code, no group", as(null, "select count(*) from live_get('group-code-0000000')").out === "0" && as(null, "select count(*) from live_get('%')").out === "0");
  check("the group never sees a rider's secret", !as(null, "select * from live_get('group-code-1234567')").out.includes("secret-of-rider"));
}
// 5. Dates: a report can't be dated in the future to stay on top.
{
  as(B, `insert into trail_reports (osm_type, osm_id, lat, lon, condition, created_at) values ('way', 3, 50, -123, 'closed', now() + interval '1 year')`);
  check("a report can't be dated in the future", own("select count(*) from trail_reports where created_at > now() + interval '1 minute'") === "0", "a report from next year is on top");
}
// 6. Dodging the limits: the forms with a made-up forwarding header from one connection.
{
  const r = psql(`do $$ declare i int; begin for i in 1..40 loop
      perform set_config('request.headers', json_build_object('cf-connecting-ip', '10.0.0.9', 'x-forwarded-for', '1.2.3.' || i)::text, false);
      perform tf_feedback_add('made up ' || i, 'data:image/jpeg;base64,AAAA', 'mtb', '1', 'test', 'map', 'en', '');
    end loop; end $$;`);
  const n = Number(own("select count(*) from tf_feedback"));
  check("one connection sends at most 20 feedbacks a day, whatever address it claims", !r.err && n === 20, r.err || `${n} went in`);
  psql(`do $$ declare i int; begin for i in 1..60 loop
      perform set_config('request.headers', json_build_object('cf-connecting-ip', '10.1.0.' || i)::text, false);
      perform tf_feedback_add('made up', 'data:image/jpeg;base64,AAAA', 'mtb', '1', 'test', 'map', 'en', '');
    end loop; end $$;`);
  const p = own("select count(*) from tf_feedback where shot is not null");
  check("feedback pictures stop at 30 a day, the words still arrive", p === "30" && own("select count(*) from tf_feedback") === "80", `${p} pictures`);
}
{
  const flood = (ip, calls) => psql(`do $$ declare i int; ev jsonb; begin select jsonb_agg(jsonb_build_object('s', 's', 'k', 'tap', 'w', 'x')) into ev from generate_series(1, 200);
      perform set_config('request.headers', json_build_object('cf-connecting-ip', '${ip}')::text, false);
      for i in 1..${calls} loop perform tf_use('attack-device-1', 'x', 'x', ev); end loop; end $$;`);
  const e = flood("10.0.0.5", 250), n = Number(own("select count(*) from tf_use_events"));
  check("one connection adds at most 30,000 usage rows a day", !e.err && n > 0 && n <= 30000, e.err || `${n} rows`);
  for (let i = 0; i < 6; i++) flood(`10.0.1.${i}`, 160);
  const all = Number(own("select count(*) from tf_use_events"));
  const crash = psql(`select set_config('request.headers', '{"cf-connecting-ip":"10.0.0.5"}', false); select tf_use('attack-device-1', 'x', 'x', '[{"s":"s","k":"tap","w":"after"}]') from generate_series(1, 400); select tf_use('attack-device-1', 'x', 'x', '[${'{"s":"s","k":"error","w":"e"},'.repeat(6)}{"s":"s","k":"crash","w":"real crash"},{"s":"s","k":"tap","w":"after"}]')`);
  check("a crash still counts past the day's room", !crash.err && own("select count(*) from tf_use_events where kind = 'crash'") === "1" && own("select count(*) from tf_use_events where what = 'after'") === "0", crash.err || "it was dropped");
  const v6 = (ip) => psql(`select set_config('request.headers', '{"cf-connecting-ip":"${ip}"}', false); select tf_client_ip()`).out.split("\n").pop();
  check("one IPv6 connection counts as one, another as another", v6("2001:db8:1:2::1") === v6("2001:db8:1:2:aaaa::9") && v6("2001:db8:1:2::1") !== v6("2001:db8:1:3::1"), v6("2001:db8:1:2::1"));
  check("everyone together adds at most 150,000 usage rows a day", all <= 150000, `${all} rows`);
}
// 7. One account filling the database or the photo storage.
{
  const big = as(C, `insert into rides (id, data) values ('big', jsonb_build_object('x', repeat('x', 6000000)))`);
  check("one ride can't be over 5 MB", /too big/.test(big.err), "6 MB went in");
  const real = as(C, `insert into rides (id, data) values ('long', jsonb_build_object('x', repeat('x', 1000000)))`);
  check("a very long ride (1 MB) still saves", !real.err, real.err);
  const many = as(C, `insert into rides (id, data) select 'n' || i, '{}' from generate_series(1, 10050) i`), again = as(C, `insert into settings (data) values ('{"a":1}'); insert into settings (data) values ('{"a":2}') on conflict (user_id) do update set data = excluded.data`);
  check("settings save again and again", !again.err, again.err);
  check("one account keeps at most 10,000 rides", /full/.test(many.err), "10,050 went in");
  const set = as(C, `insert into settings (data) values (jsonb_build_object('x', repeat('x', 6000000)))`);
  check("settings can't be over 5 MB", /too big/.test(set.err), "6 MB went in");
  const point = as(C, `insert into ski_points (id, data) values ('big', jsonb_build_object('x', repeat('x', 200000)))`);
  check("one saved spot can't be over 100 KB", /too big/.test(point.err), "200 KB went in");
  const rep = as(C, `do $$ begin for i in 1..150 loop insert into trail_reports (osm_type, osm_id, lat, lon, condition) values ('way', i, 50, -123, 'tacky'); end loop; end $$`);
  check("one rider posts at most 100 reports a day", /tomorrow/.test(rep.err), "150 went in");
  const gr = as(C, `do $$ begin for i in 1..20100 loop insert into trail_grades (osm_type, osm_id, grade) values ('way', i, 'blue'); end loop; end $$`);
  check("one rider keeps at most 20,000 pieces of trail graded", /full/.test(gr.err), "20,100 went in");
  const files = as(C, `do $$ begin for i in 1..40 loop insert into storage.objects (bucket_id, name, metadata) values ('ride-photos', '${C}/' || i || '.jpg', '{"size":10000000}'); end loop; end $$`);
  check("one rider stores at most 150 MB of photos", /row-level security/.test(files.err), "400 MB went in");
  const few = as(C, `insert into storage.objects (bucket_id, name, metadata) values ('ride-photos', '${C}/1.jpg', '{"size":500000}'), ('point-photos', '${C}/2.jpg', '{"size":500000}')`);
  check("a rider's own photos still upload", !few.err, few.err);
}
// The database nearly full: nothing new goes in, but what's already there can still be changed.
{
  const room = own("select pg_get_functiondef('tf_db_room'::regproc)");
  psql("create or replace function public.tf_db_room() returns boolean language sql stable security definer as $$ select false $$");
  const up = as(A, `insert into settings (data) values ('{"b":1}') on conflict (user_id) do update set data = excluded.data;
    insert into rides (id, data) values ('r1', '{"name":"renamed"}') on conflict (user_id, id) do update set data = excluded.data;
    insert into trail_grades (osm_type, osm_id, grade) values ('way', 1, 'black') on conflict (user_id, osm_type, osm_id) do update set grade = excluded.grade`);
  check("a nearly full database still saves changes to what's there", !up.err, up.err);
  check("and takes no new rides", /busy/.test(as(A, "insert into rides (id, data) values ('new', '{}')").err), "it went in");
  psql(room);
}
// 8. Alerts: a saved phone can't be pointed at any other server.
{
  const id = "dddddddd-0000-4000-8000-000000000004", save = (url) => as(null, `select push_save('${id}', '{"endpoint":"${url}"}', '{}')`);
  const first = save("https://fcm.googleapis.com/fcm/send/abc"), again = save("https://fcm.googleapis.com/fcm/send/def");
  check("a phone saves its alerts, and again with a new address", !first.err && !again.err, first.err || again.err);
  check("a saved phone can't be pointed at another server", /bad subscription/.test(save("https://example.com/hook").err), "it was accepted");
}
// 8b. A deleted photo's file goes too (check of 2026-12-31: Storage deletes only what the person may both see and delete;
// trail photos and photo search pictures had no see rule, so the file could stay). Run --without photo-wipe to see it fail.
{
  const D = "dddddddd-0000-4000-8000-00000000000d";
  psql(`insert into auth.users (id, email) values ('${D}', 'd@example.com');
    insert into storage.objects (bucket_id, name, owner, metadata) values ('trail-photos', '${D}/1.jpg', '${D}', '{"size":1}'), ('trail-match-photos', '2026-12/d.jpg', '${D}', '{"size":1}'), ('trail-match-photos', '2026-12/a.jpg', '${A}', '{"size":1}')`);
  const wipe = (n) => `delete from storage.objects where name = '${n}'`, left = (n) => own(`select count(*) from storage.objects where name = '${n}'`);
  as(B, wipe(`${D}/1.jpg`)); as(B, wipe("2026-12/d.jpg")); as(null, wipe("2026-12/d.jpg"));
  check("nobody deletes another rider's photo files", left(`${D}/1.jpg`) === "1" && left("2026-12/d.jpg") === "1");
  check("nobody lists another rider's photo search pictures", as(B, "select count(*) from storage.objects where bucket_id = 'trail-match-photos'").out === "0" && as(D, "select string_agg(name, ',') from storage.objects where bucket_id = 'trail-match-photos'").out === "2026-12/d.jpg");
  as(D, wipe(`${D}/1.jpg`)); as(D, wipe("2026-12/d.jpg"));
  check("a rider's own trail photo and photo search files can be deleted", left(`${D}/1.jpg`) === "0" && left("2026-12/d.jpg") === "0" && left("2026-12/a.jpg") === "1", "the file stayed");
  psql(`delete from storage.objects where name like '2026-12/%'; delete from auth.users where id = '${D}'`);
}
// 8c. Every table that keeps who wrote a row lets go of it when the account is deleted (a new table too).
{
  const kept = own(`select string_agg(c.table_name, ', ') from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
    where c.table_schema = 'public' and c.column_name = 'user_id' and t.table_type = 'BASE TABLE' and not exists (select 1 from pg_constraint k where k.contype = 'f'
      and k.conrelid = format('public.%I', c.table_name)::regclass and k.confrelid = 'auth.users'::regclass and k.confdeltype in ('c', 'n'))`);
  check("deleting an account reaches every table that keeps a rider's things", !kept, kept);
}
// 9. Deleting an account takes that rider's things only.
{
  as(B, "select delete_my_account()");
  check("deleting one account leaves the others alone", own(`select count(*) from rides where user_id = '${A}'`) === "1" && own(`select count(*) from storage.objects where name like '${A}/%'`) === "2"
    && own(`select count(*) from auth.users where id = '${B}'`) === "0");
}
console.log(bad ? `\n${bad} attack(s) got through.` : "\nEvery attack was stopped.");
process.exit(bad ? 1 : 0);
