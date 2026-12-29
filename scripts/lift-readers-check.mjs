// The lift-status function's page readers (supabase/functions/lift-status/index.ts) against short copies of each
// resort page's lift markup, as the resorts wrote it. Skiing bug hunt N6 (2026-12-22): Bromont, Mount St. Louis and
// Mont Sutton changed their pages and their readers found no lifts, so every lift there sat grey with "hasn't posted
// its lift status yet". Run with Node 22 or later (node --experimental-strip-types): .github/workflows/lift-readers.yml.
import { PARSE } from "../supabase/functions/lift-status/index.ts";

const CASES = [
  ["bromont", `<div class="liste remonte grid-4"><span class="nom">#4 Télésiège sextuple et télécabines - L&#039;Express du Village</span>
    <span class="jour "> <i class="ico-jour"></i>Ouvert </span> <span class="soir "> <i class="ico-soir"></i>Ouvert </span> <!--2 -->
    <div class="statut strm_3"><span class="statut_titre_mobile"> En temps réel</span> <i></i> Fermé </div> </div><!-- liste -->
    <div class="liste remonte grid-4"><span class="nom">A Tapis Magique</span> <span class="jour "> <i class="ico-jour"></i>Ouvert </span>
    <span class="soir "> <i class="ico-soir"></i>Fermé </span> </div><!-- liste -->
    <div class="liste remonte grid-4"><span class="nom">#8 Télésiège double de la Côte Ouest</span> <span class="jour "> <i class="ico-jour"></i>Ouvert </span>
    <div class="statut strm_1"><span class="statut_titre_mobile"> En temps réel</span> <i></i> </div> </div><!-- liste -->
    <div class="liste"><span class="nom">Brome</span> <span class="jour txt-vert"> <i class="ico-jour"></i> Ouvert </span></div><!-- liste -->`,
    [["Télésiège sextuple et télécabines - L'Express du Village", "closed"], ["A Tapis Magique", "open"], ["Télésiège double de la Côte Ouest", "open"]]],
  ["msl", `<h4>Mount St. Louis Lifts</h4>
    <table aria-label="Mount St. Louis lifts — day skiing" cellpadding = "0" cellspacing = "0" class = "availability_list table">
    <tr><th scope="col">Lift</th><th scope="col" style = "text-align: center;">Status</th></tr>
    <tr class = "closed"><td role="rowheader" class = "title">Kinder B</td>
    <td style = "text-align: center;" class = "status">Closed</td></tr>
    <tr class = "open"><td role="rowheader" class = "title">Summit Express</td>
    <td style = "text-align: center;" class = "status">Open</td></tr></table>`,
    [["Kinder B", "closed"], ["Summit Express", "open"]]],
  ["sutton", `<section class="flexible_statuts -telesieges paddint"><div class="flexible_statuts_list_group js-pistes-list">
    <div class="flexible_statuts_list_row js-pistes-row" data-name="I"><div class="flexible_statuts_list_cell -name">
    <span class="flexible_statuts_dot -closed" aria-hidden="true"></span><span>I</span></div>
    <div class="flexible_statuts_list_cell -detail">quadruple</div>
    <div class="flexible_statuts_list_cell">Fermé</div></div>
    <div class="flexible_statuts_list_row js-pistes-row" data-name="II"><div class="flexible_statuts_list_cell -name">
    <span class="flexible_statuts_dot -open" aria-hidden="true"></span><span>II</span></div>
    <div class="flexible_statuts_list_cell -detail">quadruple détachable</div>
    <div class="flexible_statuts_list_cell">Ouvert</div></div>
    <div class="flexible_statuts_list_row js-pistes-row" data-name="V"><div class="flexible_statuts_list_cell -name">
    <span class="flexible_statuts_dot -open" aria-hidden="true"></span><span>V</span></div>
    <div class="flexible_statuts_list_cell"></div></div>
    <div class="flexible_statuts_list_row js-pistes-row" data-name="VII"><div class="flexible_statuts_list_cell -name">
    <span class="flexible_statuts_dot -closed" aria-hidden="true"></span><span>VII</span></div>
    <div class="flexible_statuts_list_cell -detail">quadruple</div>
    <div class="flexible_statuts_list_cell">Fermé</div></div></div></section>`,
    [["Télésiège I", "closed"], ["Télésiège II", "open"], ["Télésiège V", "open"], ["Télésiège VII", "closed"]]],
];

let bad = 0;
for (const [id, html, want] of CASES) {
  const got = (PARSE[id](html).lifts || []).map((l) => [l.n, l.s]);
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? "✓" : "✗"} ${id}: ${ok ? `${got.length} lifts read` : `read ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`}`);
}
if (bad) { console.error(`Lift readers: ${bad} of ${CASES.length} resorts read wrong.`); process.exit(1); }
console.log(`Lift readers: all ${CASES.length} resorts read their lifts.`);
