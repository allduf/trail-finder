// Temporary: why does the Fishing 3D step's page load again by itself? Runs that group many times and writes who asked.
import { readFileSync, writeFileSync } from "node:fs";
const f = "scripts/phone-test.mjs"; let s = readFileSync(f, "utf8");
const put = (a, b) => { if (s.split(a).length !== 2) throw new Error("not once: " + a); s = s.replace(a, () => b); };
put("  const page = await ctx.newPage();\n  const errors = [];", `  await ctx.addInitScript(() => {
    if (window !== top) return;
    const say = (what) => console.log("[nav] " + Math.round(performance.now()) + " ms " + what + " " + (new Error().stack || "").split("\\n").slice(1, 6).join(" < "));
    for (const k of ["back", "forward", "go", "pushState", "replaceState"]) { const was = history[k]; history[k] = function (...a) { say("history." + k + " " + JSON.stringify(a).slice(0, 80)); return was.apply(this, a); }; }
    let r; Object.defineProperty(window, "tfReload", { configurable: true, get: () => r && (() => { say("tfReload"); r(); }), set: (v) => { r = v; } });
    for (const e of ["beforeunload", "pagehide", "load", "submit"]) addEventListener(e, (ev) => console.log("[nav] " + Math.round(performance.now()) + " ms " + e + " " + (ev.target && ev.target.outerHTML ? ev.target.outerHTML.slice(0, 160) : "")), true);
  });
  const page = await ctx.newPage();
  const errors = [], T0 = Date.now(), log = (t) => console.log("      " + (Date.now() - T0) + (desk ? " desk " : " phone ") + t);
  page.on("console", (m) => { if (/^\\[nav\\]/.test(m.text())) log(m.text()); });
  page.on("request", (q) => { if (q.isNavigationRequest() && q.frame() === page.mainFrame()) log("asks for " + q.url() + " " + JSON.stringify(q.headers()).slice(0, 200)); });
  page.on("framenavigated", (fr) => { if (fr === page.mainFrame()) log("now at " + fr.url()); });
  page.on("crash", () => log("CRASH"));`);
put(`    if (mine("other hunts")) {\n`, `    if (mine("other hunts")) {\n    for (let i = 1; i <= 14; i++) { console.log("== round " + i); await huntFishHunt3Check().catch((e) => console.log("!! " + e.message)); }\n    process.exit(0);\n`);
writeFileSync(f, s);
