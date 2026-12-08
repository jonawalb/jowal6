// End-of-game debrief for "Retry from the allied side": who the crisis was (blind play), the opponent's hidden type
// and what its moves said about it, the choice that moved the model's odds most, and where the player's ending sits
// among 1,000 futures. Everything here reads numbers the page already computes; nothing is new history.
import { BRANCH } from '../data/branch-options.js';
import { TYPES, posterior, monteCarlo, policyFn, BEST } from './branch.js';
import { OUTCOMES, pct, params } from './model.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const OUT = Object.fromEntries(OUTCOMES.map(o => [o.k, o]));
const SHORT = { bd: 'backs down', hold: 'holds', match: 'matches', esc: 'escalates' };
const ANSWER = { h: 'hold firm', e: 'call it by escalating one step', d: 'reassure it by de-escalating' };
const peakRung = rounds => Math.max(0, ...rounds.map(r => r.rung));

/** The player's choice that moved the war-or-worse share most (model bars, not dice). */
function swing(me, dists) {
  let best = null;
  me.mrounds.forEach((r, i) => {
    if (!r.you) return;
    const a = dists[i][2] + dists[i][3], b = dists[i + 1][2] + dists[i + 1][3];
    if (!best || Math.abs(b - a) > Math.abs(best.b - best.a)) best = { r, a, b };
  });
  if (!best) return '';
  const d = best.b - best.a, pts = Math.abs(Math.round(d * 100));
  return `<p><b>The choice that moved the odds most:</b> ${esc(best.r.label)}. It ${d >= 0 ? 'raised' : 'lowered'} the model's war-or-worse share by ${pts} point${pts === 1 ? '' : 's'}, from ${pct(best.a)} to ${pct(best.b)}.</p>`;
}

/** Type reveal and the reading of it, round by round. */
function typeHTML(c, me, seed) {
  const br = me.br, type = br.type, T = params.br.types[type], opp = BRANCH[c.id].opp;
  const rows = [];
  br.rounds.forEach((r, i) => {
    if (!r.resp) return;
    const p = posterior(br.rounds.slice(0, i + 1));
    rows.push(`<tr><td class="num">${r.t}</td><td>${SHORT[r.resp]}</td>${p.map((x, k) => `<td class="num${TYPES[k] === type ? ' cf-true' : ''}">${pct(x)}</td>`).join('')}</tr>`);
  });
  const fin = posterior(br.rounds), lead = TYPES[fin.indexOf(Math.max(...fin))];
  const read = lead === type ? `By the end its moves pointed to the right type (${pct(Math.max(...fin))}).` : `Its moves pointed to ${params.br.types[lead].name}, not ${T.name}: in this model a few rounds can mislead.`;
  return `<div class="cf-type">
    <p><b>${esc(opp)} was a <span class="cf-tname">${T.name}</span> opponent</b> <span class="notional">notional</span>, drawn from dice seed ${seed}. ${read}
      In this model the best answer to it is to ${ANSWER[BEST[type]]}.</p>
    <div class="tablewrap"><table class="cf-cmp cf-post"><thead><tr><th>Round</th><th>It</th>${TYPES.map(t => `<th>${params.br.types[t].name}</th>`).join('')}</tr></thead>
      <tbody>${rows.join('')}</tbody></table></div>
    <p class="fine">How likely each type looks given its responses so far (Bayes from even odds, using the model's notional response tables). The true type is highlighted.</p>
  </div>`;
}

/** Where the ending sits among 1,000 futures from the same departure: your moves, and a player who reads the opponent. */
function futuresHTML(me, seed) {
  const br = me.br, mine = br.rounds.slice(1).map(r => r.mv), first = br.rounds[0];
  const a = monteCarlo(me.dep.start, first.pr, policyFn('mine', mine, first.mv), seed);
  const b = monteCarlo(me.dep.start, first.pr, policyFn('read', mine, first.mv), seed);
  const share = (o, k) => pct(o[k] / o.n);
  return `<p><b>Where your ending sits:</b> repeating your moves from the same departure (and your last move after them), ${share(a, br.end)} of 1,000 futures also ended in ${OUT[br.end].name.toLowerCase()}
    (settlement ${share(a, 'S')}, nuclear use ${share(a, 'N')}). A player who reads each opponent and answers in kind: settlement ${share(b, 'S')}, nuclear use ${share(b, 'N')}.
    <span class="notional">notional</span></p>`;
}

/**
 * Debrief block. o: { c, cf, me, dists, hist, seed, blind, decisionsHTML }.
 * decisionsHTML (blind play only) lists every decision with its options, notes and sources, unmasked.
 */
export function debriefHTML(o) {
  const { c, cf, me, dists, hist, seed, blind } = o;
  const who = blind ? `<p class="cf-unmask">The crisis was: <b>${esc(c.name)}</b>, ${esc(c.years)}. You played ${esc(cf.player)}.</p>` : '';
  const pk = `<p>Highest rung: yours <b>${peakRung(me.rounds)}</b>, history's <b>${peakRung(hist.rounds)}</b>. The ladder and the path chart show your path in blue and the historical path in orange.</p>`;
  return `<section class="cf-debrief" aria-labelledby="deb-h">
    <h3 id="deb-h">Debrief</h3>
    ${who}${pk}${swing(me, dists)}
    ${me.br ? typeHTML(c, me, seed) + futuresHTML(me, seed) : ''}
    ${blind && o.decisionsHTML ? `<p class="cf-oh">Your decisions, with names, dates and sources</p>${o.decisionsHTML}` : ''}
  </section>`;
}
