// Alberta Parks' and Nova Scotia Parks' advisory pages (scripts/park-advisories.mjs), 2026-12-26: what is kept, and what
// each says is closed. The parks and trails are made up, in the shape of the real pages of that day; every case is one
// the real pages had. Run by scripts/parkclosures/check.mjs, or: node scripts/parkclosures/advisories.test.mjs
import { fileURLToPath } from "node:url";
import { albertaAdvisories, novaScotiaAdvisories } from "../park-advisories.mjs";

let id = 0;
const item = (kind, name, { eff = "October 1, 2026", upd = "", where = "", body = "" } = {}) => `<div class="accordion-item pLocation"><h2 id="heading-1-${++id}"><span class="flex-grow-1 x"><strong>${kind}</strong> &ndash; ${name}</span></h2>
  <p><b>Effective Date:</b> ${eff}</p><p><b>Where:</b> ${where}</p><b>Details:</b><p>${body}</p>${upd ? `<b>Updated:</b> ${upd}` : ""}<i class="fa fa-map"></i></div>`;
const park = (name, ...items) => `<span class="park-name x">${name} (${items.length})</span>${items.join("")}`;
const AB = `{ id: 1, label: "Many Test Trail | Advisory", category: "Advisory", url: "/advisories/many-test/" }` + [
  park("Test River Provincial Park",
    item("Closure", "Many Test Trail", { upd: "November 24, 2026", where: `<a href="/trail-reports/test/area/">Many Test Trail</a>`, body: "Please be advised that the bridge was washed out. Please use caution. Many Test Trail is closed." }),
    item("Construction Closure", "River Test and Wagon Test Trails", { where: "River Test Trail, Wagon Test Trail", body: "Sections of the trails are closed for repairs." }),
    item("Partial Closure", "Trails near the lake", { body: "Pioneer Path trail is closed.<br>The Long Test trail is closed from the dam to the lake." }),
    item("Closure", "Old Test Trail", { eff: "May 1, 2026 to June 30, 2026" }),
    item("Closure", "Shower building at the campground"), item("Advisory", "Mitchell Test Campground closed")),
  park("Sheep Test Provincial Recreation Area", item("Closure", "Seasonal", { body: "Sheep Test Provincial Recreation Area is closed for the 2026 season." })),
  park("Camp Test Provincial Park", item("Notice", "Winter", { body: "Camp Test Provincial Park is closed to regular camping." }), item("Notice", "Pets", { body: "Camp Test Provincial Park is closed to dogs." }), item("Notice", "Hours", { body: "Camp Test Provincial Park is closed from 11 p.m. to 7 a.m." })),
  // its code review, 2026-12-26
  park("Bar Test Provincial Park", item("Closure", "Bar Test Ridge", { where: "Bar Test Ridge Trail", eff: "October 1 to November 30, 2027", body: "The trail is closed for work. The day use area remains open." }),
    item("Notice", "January work", { body: "Bar Test Provincial Park will be closed on January 15 for work." })),
].join("");
const teaser = (title, body) => `<a href="/a-page"><div class="advisory-teaser-wrapper card"><span class="field field--name-title x">${title}</span><div class="field field--name-body x"><p>${body}</p></div></div></a>`;
const NS = teaser("Graves Test Closed for Construction", "Graves Test Provincial Park closed for the season on September 7th.") + teaser("Construction at Test Cove", "Construction of cabins at Test Cove Provincial Park starts September 28.")
  + teaser("Trails closed at Shore Test", "The unpaved trails at Shore Test Provincial Park are closed.") + teaser("Trails closed", "Some trails are closed in many places.")
  + teaser("Shore Test Trail closure lifted", "The trail at Shore Test Provincial Park has reopened.");

export function advisoriesProblems() {
  const bad = [], same = (what, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) bad.push(`${what}: ${g}, not ${w}`); };
  const { seen, list } = albertaAdvisories(AB, "2026-12-26"), by = (t) => list.find((a) => a.title.includes(t)) || {};
  same("Alberta advisories read", seen, 12);
  same("Alberta advisories kept", list.map((a) => a.title), ["Closure – Many Test Trail", "Construction Closure – River Test and Wagon Test Trails", "Partial Closure – Trails near the lake", "Sheep Test Provincial Recreation Area is closed for the 2026 season.",
    "Closure – Bar Test Ridge", "Bar Test Provincial Park will be closed on January 15 for work."]);
  const a = by("Many Test");
  same("a closed trail", [a.park, a.closed, a.tr, a.rep, a.date, a.upd, a.url], ["Test River Provincial Park", true, ["Many Test Trail"], true, "2026-10-01", "2026-11-24", "https://www.albertaparks.ca/advisories/many-test/"]);
  if (/please|caution/i.test(a.desc || "")) bad.push(`advice is kept: "${a.desc}"`);
  same("a closed stretch of two trails", [by("Wagon").part, by("Wagon").tr], [true, ["River Test Trail", "Wagon Test Trail"]]);
  same("the trails a partial closure's text closes whole", [by("Trails near").closed, by("Trails near").shut], [false, ["Pioneer Path"]]);
  same("a whole park closed", [by("Sheep").closed, by("Sheep").whole], [true, true]);
  const ridge = by("Bar Test Ridge");
  same("a closed trail with the day use area open, and dates with one year", [ridge.closed, !!ridge.part, ridge.tr, ridge.date], [true, false, ["Bar Test Ridge Trail"], "2027-10-01"]);
  same("a park that will be closed", [by("January 15").whole, by("January 15").date], [true, "2027-01-15"]);
  same("a list with nothing in it", [novaScotiaAdvisories('<h1 class="title">All Advisories</h1>').empty, novaScotiaAdvisories("<h1>Error</h1>").empty], [true, false]);
  const ns = novaScotiaAdvisories(NS, "2026-12-26");
  same("Nova Scotia advisories", [ns.seen, ns.list.map((x) => [x.park, x.slug, x.closed, !!x.whole])], [5, [["Graves Test Provincial Park", "graves-test", true, true], ["Shore Test Provincial Park", "shore-test", true, false], ["Shore Test Provincial Park", "shore-test", false, false]]]);
  return bad;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const bad = advisoriesProblems();
  if (bad.length) { console.error("Park advisories:\n  " + bad.join("\n  ")); process.exit(1); }
  console.log("Park advisories: Alberta Parks' and Nova Scotia Parks' pages are read as they say.");
}
