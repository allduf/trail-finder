// Liability-safe wording check (alex, 2026-11-11: "make the wording the most liability safe", "it apply to everything we
// add in the future"). Fails when text the app shows promises safety, accuracy or conditions. Runs in the phone test
// (.github/workflows/phone-test.yml) and by hand: node scripts/wording-check.mjs
//
// How to word things instead: say what the map, model or source shows ("the terrain map shows...", "from Avalanche
// Canada", "a weather model's guess"), use "usually", "may", "estimate", and say what it can miss. Never call a place,
// route, slope or ice safe, never promise a road, trail or season is open or allowed, no travel advice on routes.
// A line that only says something is NOT safe or NOT a guarantee is fine (the words just before the match are checked).
//
// Since the wording sweep (2026-11-21) it also reads, besides the app's own pages and scripts:
//  - the hand-written data files on main (data/*.json: huts, heli and cat skiing, ski areas, trail info...) and the
//    What's new lines (data/changelog.d), since the app shows their text as is;
//  - the iPhone and Android apps' own texts (Swift, Java, strings.xml, Info.plist);
// and it fails on a colour emoji in the app's text that line-icons.js has no line drawing for (CLAUDE.md: "No emoji in
// the interface: use the line icons"). Add a drawing there, or mark a line that must keep the emoji (map pin kinds,
// a code test) with // emoji-ok. Plain symbols and arrows (★ ✓ ✕ ↗ ©) are text, not emoji.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";

const root = new URL("../", import.meta.url);
const pages = readdirSync(root).filter((f) => (/\.js$/.test(f) && f !== "i18n-fr.js" && f !== "sw.js") || (/\.html$/.test(f) && !/^(terms|privacy)\.html$/.test(f)));   // the legal pages talk about these words
let tracked = [];
try { tracked = execSync("git ls-files", { cwd: new URL(".", root), encoding: "utf8" }).split("\n"); }
catch { console.log("Wording check: git ls-files failed, so the data files and the native apps' texts are not read this time."); }
// Data the app shows as is (the big built lists on the site-data branch aren't in git here, so aren't read).
const data = tracked.filter((f) => /^data\/([^/]+|changelog\.d\/[^/]+|ski-hand\/[^/]+)\.json$/.test(f) && f !== "data/changelog.json" && existsSync(new URL(f, root)));
const native = tracked.filter((f) => /^(ios-app|android-app)\/.*\.(swift|java)$|^android-app\/.*\/res\/values\/strings\.xml$|^ios-app\/.*\/Info\.plist$/.test(f) && !/[Tt]est/.test(f));
// The video maker's shot lists (tools/video/videos): their voice lines and captions are words people hear and read.
// A shot list not in git yet can be named on the command line: node scripts/wording-check.mjs tools/video/videos/x.json
const videos = [...new Set([...tracked.filter((f) => /^tools\/video\/videos\/[^/]+\.json$/.test(f)), ...process.argv.slice(2)])].filter((f) => existsSync(new URL(f, root)));
const files = [...pages, ...data, ...native, ...videos];
// Names that hold a risky word (a ski run called Safe Route): the name is fine, it isn't a promise.
// Only in the data files: the app's own pages and scripts stay held to every word.
const NAMES = [/\bSafe Route\b/g, /"name":"Don't Stop"/g, /"name":"[^"]*\bSlide Paths?\b[^"]*"/gi, /"Emerald Peak\/Slide Path"/g];   // wording-ok (an OpenStreetMap name, Parks Canada's ATES name)
// Web addresses aren't our wording, but a Trailforks address still counts (never mention Trailforks).
const URL_RE = /https?:\/\/[^\s"'<>)]+/g;
const BAD = [
  [/\bsafe (route|way|spot|place|ground|terrain|zone|line|ice|area|slope|path|crossing|pullout|parking|campsite|road|trail|bridge|launch|water)s?\b/i, "calls a place or route safe"],
  [/\bsafe to (eat|drink|cross|ride|ski|swim|camp|park|drive|walk|hike|hunt|fish|travel|go|use)\b/i, "promises something is safe to do"],
  [/\b(is|are|it's|looks|stays?|be) (avalanche-)?safe\b/i, "says something is safe"],
  [/\bsafe(st|r)\b/i, "\"safer\"/\"safest\": say \"less exposed\" and what the map shows"],
  [/\bsafely\b/i, "promises it can be done safely"],
  [/\bguarantee[ds]?\b/i, "promises a guarantee"],
  [/\b(avalanche-free|no avalanche (risk|danger|hazard)|can't slide|won't slide|can't avalanche)\b/i, "promises no avalanche"],
  [/\bclean air\b/i, "promises clean air"],
  [/\b(good to go|all clear|no risk|risk-free|nothing to worry)\b/i, "an all-clear"],
  [/\bstill rideable\b/i, "riding advice on conditions"],
  // Trip cards said "tap a cabin (the brown dots)" after every map point became a pin (deep phone test, 2026-12-25).
  [/\b(brown|purple|orange|blue|green|red|teal|yellow)( and \w+)? dots?\b/i, "calls a map pin a dot"],
  // "Don't go alone" / "never go alone" on ski area and slackcountry cards (Skiing bug hunt 2026-12-17, N9).
  [/\b(one at a time|don't stop|regroup (here|at|point)|spread out|(move|cross|go|ski|travel) (quickly|fast)|avoid stopping|don't linger|(never|don't|do not) go alone)\b/i, "travel advice on a route (no-route-advice rule)"],
  // Hunting's wind card told hunters how to move ("Approach from the NE, into the wind", "stay above the animals"): it
  // states the wind and where the scent drifts, nothing else (2026-12-25).
  [/\b(approach from the (N|NE|E|SE|S|SW|W|NW)\b|approach from the \$\{|into the wind\b|stay (above|below) the animals|approchez par le)/i, "advice on how to approach in Hunting (facts only: the wind and the scent's drift)"],
  // Wording sweep 2027-01-01: a ski card said "Skiers pick it on powder days when the alpine avalanche danger is high" and
  // "a good pick on low-visibility days". A card says what the terrain is, never which day or danger to go there.
  [/\b((skiers|riders|people|locals|hikers) (pick|choose) (it|them|this) (on|when|if)|(good|great|best) (pick|choice|bet|option)s? (on|when|if|in|for) [^.]{0,40}\b((powder|storm|stormy|windy|foggy|sunny) days?|visibility|danger|storms?|whiteouts?|fog))\b/i, "says which days or danger suit a place (travel advice: terrain facts only)"],
  // The app's word is "less exposed": "the least exposed way in" claims that no other way is less exposed (2027-01-01).
  [/\bleast[- ]exposed (way|route|path)s?\b/i, "\"least exposed way\": say \"less exposed\""],
  [/\b(always|definitely|certainly) (open|safe|dry|passable|rideable|allowed|legal)\b/i, "promises access or conditions"],
  [/\b(terrain traps?|run-?out zones?|bad run-?outs?|above you|slopes? above (the|this|your) (route|spot|line|trail))\b/i, "terrain traps, runouts or what is above you (CLAUDE.md: never shown; Avalanche Canada's own wording may be quoted: mark it // wording-ok)"],
  // alex's rule names "what is above you": hand-written cards said "Avalanche paths cross the Singing Pass trail on the way
  // out" and "the trail out does pass under avalanche paths" (Skiing feature review, 2026-12-01).
  [/\b(avalanche (paths?|slopes?) (cross|crosses|above|over)\b|(pass|passes|goes|go|runs?) under (\w+ ){0,2}avalanche (paths?|slopes?)|\b(cross|crosses|crossed|crossing|threaded by) (\w+ ){0,2}avalanche paths?)/i, "avalanche paths over or across a route (what is above you: never shown)"],
  // Skiing bug hunt 2026-12-10 (G5): data text said "The route crosses many slide paths", "slides can reach the track",
  // "chutes that funnel any slide", "a slide in a narrow couloir piles up deep". Terrain facts only (angle, aspect,
  // length, shape, where it starts and ends): never what a slide would do or where it would go. Read in the data files
  // (data/*.json, data/ski-hand) too. Avalanche Canada's own words may be quoted: mark the line // wording-ok.
  // Wording sweep 2026-12-18: Rogers Pass cards said "Skier avalanches here could reach the highway": an avalanche counts
  // like a slide.
  [/\b(slide paths?|(slides?|avalanches?) (here |there )?(can|could|may|might|will|would) (reach|run|hit|bury|carry|sweep)|funnels? (any |a |the )?(slides?|avalanches?|debris|snow)|(slides?|avalanches?|debris) (piles?|piling) up)\b/i, "slide paths, or what a slide would do (terrain facts only: angle, aspect, length, shape)"],
  // alex 2026-12-18 (wording sweep, "weather facts only"): Skiing's weather signs said "New snow: new slabs can form",
  // "Slopes facing NE (and below ridges) can get wind slabs", "Wet avalanches and falling cornices get more likely" and a
  // slope card "Wind slabs may have formed": avalanche problems guessed from weather models. Only the avalanche forecast
  // names problems and aspects. Avalanche Canada's own words may be quoted: mark the line // wording-ok.
  [/\b((new |wind )?slabs? (can|may|might|could|will) (form|be touchy)|can get (wind )?slabs|(wind )?slabs may have formed|(wet (slides?|avalanches?)|cornices?|avalanches?)\b[^.]{0,40}\b(get|become|are) more likely|slabs? (are |is )?(likely|possible|expected|forming)|slabs? ((may|might|could|can) )?have formed|(can|may|might|could) (get|hold) (wind |storm )?slabs|wind[- ]loaded|cornices? (can|may|could) (fall|break)|\((wind|storm) slabs?\)|one from steeper ground|-facing slopes[^.;]{0,40} count \d|sunny slopes count)\b/i, "an avalanche problem guessed from the weather, or what may slide onto a spot (only the avalanche forecast names problems and aspects)", "always"],
  [/\btrailforks\b/i, "never mention Trailforks in the app"],
];
const NEG = /(\bnot\b|n't\b|\bno\b|\bnever\b|\bnor\b|\bwithout\b|\bpromise|\bguess)[^.]{0,40}$/i;   // "not a guarantee", "doesn't mean the slope is safe"
// Colour emoji: anything pictographic that line-icons.js can't draw, but not the plain symbols and arrows.
const TEXT_SYMBOLS = new Set([..."©®™↔↕↖↗↘↙↩↪⬆⬇⬅➡▶◀‼⁉ℹ〰⤴⤵▪▫◻◼"]);
const DRAWN = new Set([...readFileSync(new URL("line-icons.js", root), "utf8").matchAll(/"([^"\w\s]{1,3})":\s*"\w+"/g)].map((m) => m[1]));
const EMOJI = /\p{Extended_Pictographic}/gu;
// Plain text marks that read as text in a sentence (a ✓ Done, a ★ rating), unlike a colour picture.
const MID_OK = new Set([..."✓✔✕✖✗✘✎★☆☰➤⚠"]);
let bad = 0;
for (const f of files) {
  const isPage = pages.includes(f);
  readFileSync(new URL(f, root), "utf8").split("\n").forEach((raw, i) => {
    const t = raw.trim();
    if (isPage && f !== "line-icons.js" && f !== "usage.html" && !/emoji-ok/.test(raw) && !t.startsWith("//") && !t.startsWith("*")) {   // usage.html: alex's own page
      const code = raw.replace(/\s\/\/\s.*$/, "").replace(/\/\*.*?\*\//g, "");
      const miss = [...new Set([...code.matchAll(EMOJI)].map((m) => m[0]).filter((c) => !DRAWN.has(c) && !TEXT_SYMBOLS.has(c)))];
      if (miss.length) { console.log(`${f}:${i + 1}: emoji with no line drawing (${miss.join(" ")}): add one to line-icons.js, or use a line icon`); bad++; }
      // A colour emoji in the middle of a sentence ("tap 🔒 Pocket") stays a colour emoji: line-icons.js only draws the
      // one that starts a button or title (alex 2026-11-25: "keep the app professional"). Name the button in words.
      const mid = /^\/\*|\*\/$/.test(t) ? null : [...code.matchAll(/(\S) (\p{Extended_Pictographic})/gu)].find((m) => !TEXT_SYMBOLS.has(m[2]) && !MID_OK.has(m[2]) && (!/[=(,;{[?:|&+]/.test(m[1]) || (m[1] === ":" && /[A-Za-z]:$/.test(code.slice(0, m.index + 1)))));
      if (mid) { console.log(`${f}:${i + 1}: colour emoji in the middle of a sentence (“${code.slice(Math.max(0, mid.index - 30), mid.index + 12).trim()}”): name the button in words`); bad++; }
    }
    if (/wording-ok/.test(raw)) return;   // a line that has to name the word (a word list, a filter): mark it // wording-ok
    if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*") || t.startsWith("<!--")) return;
    let line = raw.replace(/\s\/\/\s.*$/, "").replace(/\/\*.*?\*\//g, "").replace(/<!--.*?-->/g, "");
    if (data.includes(f)) for (const n of NAMES) line = line.replace(n, "the name");
    line = line.replace(URL_RE, (u) => (/trailforks/i.test(u) ? u : "the address"));
    for (const [re, why, always] of BAD) {
      const m = re.exec(line);
      if (!m) continue;
      if (!always && NEG.test(line.slice(Math.max(0, m.index - 60), m.index))) continue;   // "always": "a guess" doesn't make it fine
      // only text people see: inside quotes, a template or between tags (skips code like plan.safe)
      const before = line.slice(0, m.index);
      if (!/["'`>][^"'`<]*$/.test(before) && !(/\.plist$/.test(f) && /<string>[^<]*$/.test(before))) continue;
      console.log(`${f}:${i + 1}: ${why}: “${line.slice(Math.max(0, m.index - 50), m.index + m[0].length + 50).trim()}”`);
      bad++;
    }
  });
}
// Hidden trail names (CLAUDE.md "This repository is public"): alex's unofficial trails are listed by nh, a hash of the
// lower-case name (ratings.js, scripts/build-mtb.mjs), never by name. Fails when any text file in git holds a name that
// hashes to one of them: a quoted string, or a run of 1 to 6 words. The log names only the file, line, place and hash,
// never the name (the log is public too); open the file there to see the words. A 32-bit hash can match an ordinary
// phrase by chance: if the words at that place aren't a trail name, mark the line hidden-name-ok.
const fnv = (h, s) => { for (let i = 0; i < s.length; i++) { const c = s.codePointAt(i); if (c > 0xffff) i++; h = Math.imul(h ^ c, 0x01000193) >>> 0; } return h; };
const HIDDEN = new Set(["ratings.js", "scripts/build-mtb.mjs"].flatMap((f) => (existsSync(new URL(f, root)) ? [...readFileSync(new URL(f, root), "utf8").matchAll(/\bnh:\s*"([0-9a-z]+)"/g)].map((m) => m[1]) : [])));
const HIDDEN_N = new Set([...HIDDEN].map((h) => parseInt(h, 36)));
const TEXT_FILE = /\.(js|mjs|cjs|json|geojson|html|css|md|txt|yml|yaml|sql|swift|java|kt|xml|plist|py|sh|webmanifest|csv|gpx)$|^_headers$|^CLAUDE\.md$/;
const QUOTED = [/"([^"\n]{2,60})"/g, /'([^'\n]{2,60})'/g, /`([^`\n]{2,60})`/g];
// The hashes found in one piece of text, each with where it starts ("character n").
function hiddenIn(text, at) {
  const found = new Map(), low = text.toLowerCase(), hit = (h, pos) => { if (HIDDEN_N.has(h) && !found.has(h)) found.set(h, at + pos); };
  for (const re of QUOTED) for (const m of low.matchAll(re)) hit(fnv(0x811c9dc5, m[1].trim()), m.index);
  // Words lose the marks before them ('name') and are tried with and without the marks after them (Mr. Name, Name!).
  // FNV-1a goes letter by letter, so each run of words carries on from the hash of the run before it.
  const words = [...low.matchAll(/[\p{L}\p{N}'’.&!?-]+/gu)].map((m) => ({ pos: m.index, w: m[0].replace(/^[.'’&!?-]+/, "") })).filter((x) => x.w);
  for (let a = 0; a < words.length; a++) {
    let h = 0x811c9dc5;
    for (let k = 0; k < 6 && a + k < words.length; k++) {
      const { w } = words[a + k], bare = w.replace(/[.'’&!?-]+$/, "");
      if (k) h = fnv(h, " ");
      const end = fnv(h, bare);
      hit(end, words[a].pos);
      h = bare === w ? end : fnv(h, w);
      if (h !== end) hit(h, words[a].pos);
    }
  }
  return found;
}
// Canadian French (alex 2026-11-29: "Make sure the French is French Canadiens"; full check 2026-12-11): the French side of
// scripts/i18n/fr-*.txt never uses France-only words or the old avalanche words Avalanche Canada doesn't use.
const FRANCE_FR = [[/\bweek-?ends?\b/i, "fin de semaine"], [/\be-?mails?\b/i, "courriel"], [/\bparkings?\b/i, "stationnement"],   // wording-ok
  [/\bcamping-cars?\b/i, "VR"], [/\bsmartphones?\b/i, "téléphone"], [/\bpetit-déjeuner\b/i, "déjeuner"], [/\bsouliers de trail\b/i, "souliers de course en sentier"],   // wording-ok
  [/\blumière légale\b/i, "heures légales de chasse"], [/\bcotes? d.avalanche\b/i, "indice de danger"], [/\blimite des arbres\b/i, "limite forestière"],   // wording-ok
  // Avalanche Canada says « indice de danger »; new texts said « degrés de danger d'avalanche » (wording sweep 2027-01-01).
  [/(?<![\wÀ-ÿ])degrés? (?:de danger|d['’]avalanche)(?![\wÀ-ÿ])/i, "indice de danger"], [/(?<![\wÀ-ÿ])moto aventure(?![\wÀ-ÿ])/i, "moto d'aventure"],   // wording-ok
  [/\b(?:risque|danger) (?:marqué|fort)(?![\wÀ-ÿ])/i, "Considérable / Élevé (Avalanche Canada)"], [/\bse garer\b|\bse garent\b/i, "se stationner"]];   // wording-ok
// The French must not promise more than the English (wording sweep 2026-12-12): until now only the English was read, so a
// French line could call a place "sécuritaire" or a route "le plus sûr" while its English said "less exposed". A French
// line is flagged when it holds one of these words, isn't negated, and its English side holds no risky word of its own
// (an old English line that is no longer in the app keeps its old French; the English check guards the app itself).
const FR_BAD = [
  [/(?<![\wÀ-ÿ])(sécuritaire|sans danger|sans risque|en (toute )?sécurité|à l['’]abri du danger)(?![\wÀ-ÿ])/i, "dit qu’un endroit ou une activité est sans danger"],   // wording-ok
  [/(?<![\wÀ-ÿ])(plus sûr|plus sûre|plus sûrs|plus sûres|moins dangereu(x|se|ses))(?![\wÀ-ÿ])/i, "« plus sûr » : dire « moins exposé » et ce que montre la carte"],   // wording-ok
  [/(?<![\wÀ-ÿ])(chemins?|itinéraires?|trajets?|montée|voies?) (le|la|les) moins exposée?s?(?![\wÀ-ÿ])/i, "« le moins exposé » : dire « moins exposé », comme l’anglais"],   // wording-ok
  [/(?<![\wÀ-ÿ])(est|sont|reste|restent|semble) (sûr|sûre|sûrs|sûres)(?![\wÀ-ÿ])/i, "dit que quelque chose est sûr"],   // wording-ok
  [/(?<![\wÀ-ÿ])garanti(e|s|es|t)?(?![\wÀ-ÿ])/i, "promet une garantie"],   // wording-ok
  [/(?<![\wÀ-ÿ])(aucun (danger|risque)|zéro risque|tout est beau|feu vert)(?![\wÀ-ÿ])/i, "un feu vert"],   // wording-ok
  [/(?<![\wÀ-ÿ])(toujours) (ouverte?s?|praticables?|secs?|sèches?|permise?s?|légale?s?)(?![\wÀ-ÿ])/i, "promet l’accès ou les conditions"],   // wording-ok
  [/(?<![\wÀ-ÿ])(un à la fois|une à la fois|ne pas s['’]arrêter|ne vous arrêtez pas|regroupez-vous|(traversez|passez|skiez|avancez) (vite|rapidement))(?![\wÀ-ÿ])/i, "conseil de déplacement (règle : terrain seulement)"],   // wording-ok
  [/(?<![\wÀ-ÿ])(pièges? de terrain|zones? de dépôt|au-dessus de vous)(?![\wÀ-ÿ])/i, "pièges de terrain, zones de dépôt ou ce qui est au-dessus (jamais montré)"],   // wording-ok
];
const FR_NEG = /(\bpas\b|\bjamais\b|\baucune?\b|\bsans\b|\bni\b|\bn['’]|\bne\b|\bpromesse|\bplus de\b)[^.]{0,50}$/i;
let frBad = 0, frRisk = 0;
for (const f of readdirSync(new URL("scripts/i18n/", root)).filter((f) => /^fr-.*\.txt$/.test(f)))
  readFileSync(new URL("scripts/i18n/" + f, root), "utf8").split("\n").forEach((line, i) => {
    const [en = "", fr = ""] = line.startsWith("#") ? [] : line.split(" ||| ");
    for (const [re, use] of FRANCE_FR) if (re.test(fr)) { console.log(`scripts/i18n/${f}:${i + 1}: France French "${fr.match(re)[0]}": Québec says "${use}"`); frBad++; }
    if (/wording-ok/.test(line) || BAD.some(([re]) => re.test(en))) return;
    for (const [re, why] of FR_BAD) {
      const m = re.exec(fr);
      if (!m || FR_NEG.test(fr.slice(Math.max(0, m.index - 60), m.index))) continue;
      console.log(`scripts/i18n/${f}:${i + 1}: French promises more than the English (${why}): “${fr.slice(Math.max(0, m.index - 50), m.index + m[0].length + 50).trim()}”`);
      frRisk++;
    }
  });
// The French descriptions (data/fr/*.json, scripts/fr-desc.mjs, 2026-12-15): Québec words, and no more promise than the
// English data file they come from (that one is read above).
if (existsSync(new URL("data/fr/", root))) for (const f of readdirSync(new URL("data/fr/", root)).filter((f) => /\.json$/.test(f)))
  Object.entries(JSON.parse(readFileSync(new URL("data/fr/" + f, root), "utf8")).t || {}).forEach(([h, fr]) => {
    for (const [re, use] of FRANCE_FR) if (re.test(fr)) { console.log(`data/fr/${f} ${h}: France French "${fr.match(re)[0]}": Québec says "${use}"`); frBad++; }
    for (const [re, why] of FR_BAD) {
      const m = re.exec(fr);
      if (!m || FR_NEG.test(fr.slice(Math.max(0, m.index - 60), m.index))) continue;
      console.log(`data/fr/${f} ${h}: French promises more than the English (${why}): “${fr.slice(Math.max(0, m.index - 50), m.index + m[0].length + 50).trim()}”`);
      frRisk++;
    }
  });
// Wording sweep 2026-12-18: French outside scripts/i18n/fr-*.txt wasn't read for promises. The French of patterned texts
// (scripts/i18n/rules.js and rules.d, the second string of each R.push), the French spans of the app's pages, and the
// phone apps' own French (Swift, Java, fr.lproj/*.strings: permission prompts, the lock-screen ride card, notifications,
// 2026-12-18) now get the same French check. Avalanche Canada's words in French (« indice de danger ») count there too.
const frStrings = tracked.filter((f) => /^ios-app\/.*\.lproj\/[^/]+\.strings$/.test(f) && existsSync(new URL(f, root)));
const frRules = tracked.filter((f) => /^scripts\/i18n\/rules(\.d\/[^/]+)?\.js$/.test(f) && existsSync(new URL(f, root)));
// A rule's English is its pattern (/^...$/), so the check reads the rest of the line: the French, whether a plain string,
// a function's return or a line of a longer rule. Pages and native code hold keys like email: and parking: in code, so
// they get only the French promise words and the French avalanche words (« cotes d'avalanche », « risque marqué »).
const RULE_EN = /\/\^(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\\n])*\/[a-z]*/g;
const FR_AVY = FRANCE_FR.filter(([re]) => /avalanche|arbres|marqu/.test(re.source));
for (const f of [...frRules, ...frStrings, ...pages, ...native]) {
  const rules = frRules.includes(f), strings = frStrings.includes(f);
  readFileSync(new URL(f, root), "utf8").split("\n").forEach((raw, i) => {
    const t = raw.trim();
    if (/wording-ok/.test(raw) || t.startsWith("//") || t.startsWith("*")) return;
    // (object keys in a rule's lookup table, { "change the email": ..., parking: ... }, are English too)
    const fr = rules ? raw.replace(RULE_EN, " ").replace(/"[^"\n]*"\s*:(?!\s)|"[^"\n]*"\s*:(?=\s*")|\b[A-Za-z_]\w*:(?=\s)/g, " ") : raw;
    for (const [re, use] of rules || strings ? FRANCE_FR : FR_AVY) if (re.test(fr)) { console.log(`${f}:${i + 1}: France French "${fr.match(re)[0]}": Québec says "${use}"`); frBad++; }
    for (const [re, why] of FR_BAD) {
      const m = re.exec(fr);
      if (!m || FR_NEG.test(fr.slice(Math.max(0, m.index - 60), m.index))) continue;
      console.log(`${f}:${i + 1}: French promises more than the English (${why}): “${fr.slice(Math.max(0, m.index - 50), m.index + m[0].length + 50).trim()}”`);
      frRisk++;
    }
  });
}
bad += frRisk;

let hidden = 0;
if (HIDDEN.size) for (const f of tracked.filter((f) => f && TEXT_FILE.test(f) && !f.startsWith("vendor/") && existsSync(new URL(f, root)))) {
  readFileSync(new URL(f, root), "utf8").split("\n").forEach((raw, i) => {
    if (/hidden-name-ok/.test(raw)) return;
    // A whole data file on one line (data/ski.json, 4 MB) is read in pieces, cut between JSON values.
    const pieces = [];
    if (raw.length <= 20000) pieces.push([raw, 0]);
    else for (let at = 0; at < raw.length;) {
      let end = Math.min(raw.length, at + 20000);
      if (end < raw.length) { const cut = raw.lastIndexOf(",", end); if (cut > at + 1000) end = cut + 1; }
      pieces.push([raw.slice(at, end), at]); at = end;
    }
    for (const [text, at] of pieces) for (const [h, pos] of hiddenIn(text, at)) {
      console.log(`${f}:${i + 1}: character ${pos + 1}: holds the name of a hidden trail (nh "${h.toString(36)}") in plain text: take it out, or use its nh`);
      hidden++;
    }
  });
}
if (frBad) console.log(`\n${frBad} French line(s) use France French. All French is Canadian (Québec) French (alex 2026-11-29).`);
if (hidden) { console.log(`\n${hidden} line(s) name a hidden trail in plain text. This repository is public (CLAUDE.md).`); process.exit(1); }

if (frBad && !hidden && !bad) process.exit(1);
if (bad) {
  console.log(`\n${bad} line(s) word things in a way that could promise safety or conditions, or show an emoji. Fix them (see the top of scripts/wording-check.mjs).`);
  process.exit(1);
}
console.log(`Wording check: ${files.length} files (${pages.length} app pages and scripts, ${data.length} data files, ${native.length} native app files), nothing that promises safety or conditions, and no emoji without a line drawing.`);
