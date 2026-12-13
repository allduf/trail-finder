// Plain words for the crash alert on alex's phone (scripts/app-alert.mjs). alex 2026-12-12: the push read "crash, app
// restart · Skiing · native 3D · Ski tab · whole app · iOS 27.2 · iPhone16,2 · version 11597", a list of codes. Now it
// says it as a sentence: "Your iPhone 15 Pro Max: the app closed by itself in Skiing, on the 3D map (Ski tab)."
// The usage page keeps the codes. Test: node scripts/alert-words-test.mjs (the "phone" check runs it).

const SPORTS = { mtb: "MTB", ski: "Skiing", hunt: "Hunting", fish: "Fishing", moto: "Adventure moto", hike: "Hiking" };
// Apple's model codes (the usage page stores the code, never a name). Newer or unknown ones read "iPhone".
const IPHONES = {
  "iPhone12,1": "iPhone 11", "iPhone12,3": "iPhone 11 Pro", "iPhone12,5": "iPhone 11 Pro Max", "iPhone12,8": "iPhone SE",
  "iPhone13,1": "iPhone 12 mini", "iPhone13,2": "iPhone 12", "iPhone13,3": "iPhone 12 Pro", "iPhone13,4": "iPhone 12 Pro Max",
  "iPhone14,2": "iPhone 13 Pro", "iPhone14,3": "iPhone 13 Pro Max", "iPhone14,4": "iPhone 13 mini", "iPhone14,5": "iPhone 13",
  "iPhone14,6": "iPhone SE", "iPhone14,7": "iPhone 14", "iPhone14,8": "iPhone 14 Plus", "iPhone15,2": "iPhone 14 Pro",
  "iPhone15,3": "iPhone 14 Pro Max", "iPhone15,4": "iPhone 15", "iPhone15,5": "iPhone 15 Plus", "iPhone16,1": "iPhone 15 Pro",
  "iPhone16,2": "iPhone 15 Pro Max", "iPhone17,1": "iPhone 16 Pro", "iPhone17,2": "iPhone 16 Pro Max", "iPhone17,3": "iPhone 16",
  "iPhone17,4": "iPhone 16 Plus", "iPhone17,5": "iPhone 16e", "iPhone18,1": "iPhone 17 Pro", "iPhone18,2": "iPhone 17 Pro Max",
  "iPhone18,3": "iPhone 17", "iPhone18,4": "iPhone Air",
};

// The tf_use_devices row ({ os: "iOS 27.2 · iPhone16,2", label }) → { phone: "iPhone 15 Pro Max", system: "iOS 27.2", mine }.
// A device alex labelled "Me" on the usage page is his own.
export function phoneOf(d) {
  if (/^Web\b/.test(String((d && d.os) || ""))) {
    const b = String(d.os).split(" · ")[1] || "a browser";
    return { phone: `website (${b})`, system: "", mine: /^me$/i.test(String(d.label || "").trim()), web: true };
  }
  const parts = String((d && d.os) || "").split(" · ").map((x) => x.trim()).filter(Boolean);
  const system = parts.find((x) => /^(iOS|iPadOS|Android)\b/.test(x)) || "";
  const code = parts.find((x) => /^iP(hone|ad)\d/.test(x));
  const other = parts.find((x) => x !== system && x !== code && !/^Web\b/.test(x));
  const phone = code ? (IPHONES[code] || (/^iPad/.test(code) ? "iPad" : "iPhone")) : /^Android/.test(system) ? (other || "Android phone") : other || "phone";
  return { phone, system, mine: /^me$/i.test(String((d && d.label) || "").trim()) };
}

// One crash line from the app ("app · ski · native 3D · Ski tab · whole app · low memory 3 s before, 120 MB free") or from
// the 3D map itself ("3d · ski · Winter") → what happened, in words.
export function crashWords(what, web) {
  const p = String(what || "").split(" · ").map((x) => x.trim()).filter(Boolean);
  const from3d = p[0] === "3d";
  const rest = p.slice(1);
  const sport = SPORTS[rest[0]] ? SPORTS[rest[0]] : "";
  const has = (re) => rest.find((x) => re.test(x));
  const map = has(/^native 3D$/) ? "on the 3D map" : has(/^3D map$/) ? "on the web 3D map" : has(/^flat map/) ? "on the flat map" : "";
  const tab = has(/ tab$/);
  const page = has(/^page only$/), whole = has(/^whole app$/);
  const later = has(/^reopened /);
  const mem = has(/^low memory \d+ s before/), memCount = has(/^\d+ low memory$/);
  const where = [sport && `in ${sport}`, map, tab && `(${tab})`].filter(Boolean).join(" ");
  const what1 = web ? "the page reloaded by itself" : from3d ? "the 3D map restarted"
    : page ? "the map page reloaded by itself (the app stayed open)"
    : "the app closed by itself";
  let s = `${what1}${where ? " " + where : ""}`;
  if (later) s += `. It was ${later}, when this alert was sent`;
  if (mem) {
    const m = mem.match(/^low memory (\d+) s before(?:, (\d+) MB free)?/);
    s += `. The phone said it was low on memory ${m[1]} s before${m[2] ? ` (${m[2]} MB free)` : ""}`;
  } else if (memCount) s += `. The phone said it was low on memory earlier`;
  else if (!web && (whole || page)) s += ". No low-memory warning from the phone";
  return s;
}

const who = (ph, start) => `${ph.mine ? (start ? "Your" : "your") : ph.web ? (start ? "The" : "the") : start ? "A tester's" : "a tester's"} ${ph.phone}`;
const cap = (s) => (/^iOS|^iPadOS/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1));

// The notification for the crashes of one check: [{ what, ms, device }] and the tf_use_devices rows by id → { title, body }.
export function crashPush(restarts, devs) {
  if (!restarts.length) return { title: "", body: "" };
  const phones = restarts.map((c) => phoneOf(devs.get(c.device)));
  const line = (c, ph) => {
    // A crash told when the app reopens later: the version is the one it reopened on (alex 2026-12-12: "reopened 75 min
    // later · version 11622" read as a new crash on today's site; it happened on 11597).
    const late = /· reopened \d/.test(c.what || "") || /· reopened \d/.test(c.app || "");
    const extra = [ph.system, c.ms > 0 ? `site version ${c.ms}${late ? " when reopened" : ""}` : ""].filter(Boolean).join(", ");
    // The app's own line says what closed and the memory; the 3D map's notice of the same restart only says it restarted.
    const words = c.app && /^3d/.test(c.what || "") ? crashWords(c.app, ph.web) : crashWords(c.what, ph.web);
    return `${who(ph, true)}: ${words}.${extra ? ` ${cap(extra)}.` : ""}`;
  };
  const n = restarts.length;
  const title = n === 1 ? `Trail Finder crashed on ${who(phones[0])}` : `Trail Finder crashed ${n} times`;
  return { title, body: [line(restarts[0], phones[0]), n > 1 ? `And ${n - 1} more.` : ""].filter(Boolean).join("\n") };
}

// A new kind of error ({ e: { what, device }, n, phones }) → "New error on your iPhone 15 Pro Max (2 times): TypeError x".
export function errorWords(g, devs) {
  const ph = phoneOf(devs.get(g.e.device));
  const msg = String(g.e.what || "error").replace(/https?:\/\/[^\s?#]+[?#]\S*/g, (u) => u.replace(/[?#].*/, "")).replace(/[`|<>@#]/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
  const times = g.n > 1 ? `, ${g.n} times` : "";
  const more = g.phones && g.phones.size > 1 ? ` and ${g.phones.size - 1} other phone${g.phones.size > 2 ? "s" : ""}` : "";
  return `New error on ${who(ph)}${more}${times}: ${msg}`;
}

// The phone's own crash records arrive as "Crash details 1/2: ..." error lines (usage.js, 100 characters each): put the
// parts of one record back together, per phone, in order. → [{ device, at, ms, text }]
export function joinDetails(rows) {
  const out = [];
  for (const e of [...rows].sort((a, b) => a.device.localeCompare(b.device) || String(a.at).localeCompare(String(b.at)) || (a.id || 0) - (b.id || 0))) {
    const m = String(e.what || "").match(/^Crash details(?: (\d+)\/(\d+))?: ([\s\S]*)$/);
    if (!m) continue;
    const part = m[1] ? +m[1] : 1, prev = out[out.length - 1];
    if (part > 1 && prev && prev.device === e.device && prev.next === part) { prev.text += m[3]; prev.next = part + 1; continue; }
    if (part > 1) continue;   // a later part whose start came in an earlier run: not shown cut in two
    out.push({ device: e.device, at: e.at, ms: e.ms, text: m[3], next: part + 1 });
  }
  return out.map(({ next, ...d }) => d);
}
// "What crashed on your iPhone 15 Pro Max: EXC_BAD_ACCESS SIGSEGV · MapLibre+0x7a9f0 < App+0x1234"
export function detailWords(d, devs) {
  return `What crashed on ${who(phoneOf(devs.get(d.device)))}: ${String(d.text).replace(/[`|>@#]/g, " ").trim()}`;
}
