// Nuclear Entanglement, Play mode: game logic. Pure functions, no DOM, so scripts/balance.mjs can run it in node.
// The war runs on the planner's model (js/model.js run()); this file only adds hidden traits, the target's
// reactions, noisy indicators and seeded dice. EVERY NUMBER HERE IS NOTIONAL, set for play, not estimated.
import { CATS, PHASES, DEFAULTS, run } from './model.js';

/** Seeded generator (mulberry32). Separate streams keep setup, dice, reactions and indicators independent,
 *  so the same seed with the same choices replays the same war, and different choices meet the same dice. */
function mulberry32(a) {
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function rng(seed, stream, k = 0) {
  const u = mulberry32((Math.imul(seed, 2654435761) ^ Math.imul(stream + 1, 40503) ^ Math.imul(k + 7, 97531)) >>> 0);
  for (let i = 0; i < 4; i++) u();
  const normal = () => { let a, b, r; do { a = u() * 2 - 1; b = u() * 2 - 1; r = a * a + b * b; } while (r >= 1 || r === 0); return a * Math.sqrt(-2 * Math.log(r) / r); };
  return { u, normal };
}
const ST = { setup: 1, dice: 2, react: 3, intel: 4 };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Notional game constants, tuned with scripts/balance.mjs (see the table there). */
export const G0 = {
  survLevels: [0.2, 0.5, 0.8], survNames: ['low', 'moderate', 'high'], survOdds: [0.25, 0.35, 0.4],
  phiBySurv: [3.2, 1.2, 0.5],   // a target unsure of its second strike reads gaps in its picture as the worst case
  kBySurv: [4, 0.8, 0.3],       // and turns pressure into use more readily: multiplies the four channel scales
  kScale: 0.4,                  // play scales the planner's four channel scales by this
  pDl: 0.3, pHighAlert: 0.35, pLoud: 0.5,
  nSpread: 0.8,        // true nuclear role = planner value × exp(N(0, nSpread)), kept within 0.05 to 0.95
  nErr: 0.25,          // intelligence error on each nuclear role
  sigSd: 0.1,          // noise on the sign each struck category gives of its nuclear role
  vSpread: 0.3,        // each war's conventional value of a category = planner value × exp(N(0, vSpread)), rescaled to sum 1
  briefAcc: { surv: 0.7, dl: 0.75, alert: 0.8 },   // chance each line of the briefing is right
  alertH0: 0.02, alertPhi: 0.6,     // each step of alert adds this to baseline hazard and fog pessimism
  alertFalse: 0.05,                 // chance the readiness indicator shows a rise that did not happen
  disperseSurv: 0.2,                // dispersal raises second-strike confidence
  delegate: { kmw: 3, kci: 3, kwa: 2.5, kdl: 2.5 },   // pre-delegated launch authority scales these channels
  react: { a0: 0.15, a1: 0.4, d0: 0.15, d1: 0.35, p1: 0.5, pDl: 0.15, pow: 4, calm: 0.5, down: 0.5, quiet: 0.04, hotDown: 0.5, recall: 0.35 },   // reaction odds, see react()
  hotlineCost: 0.05,   // conventional effect lost per hotline message (the explanation tips the target off)
  hotlineMax: 2,       // hotline messages per war
  objective: [0.3, 0.38],
  stretch: 0.2,        // the stretch objective sits this far above the objective
  score: { stretch: 3, win: 2, held: 1, nuclear: -3 },
  reads: { calm: 0.03, tense: 0.1, danger: 0.25 },   // per-phase hazard each read stands for, for the debrief
};

/** Draw a new war from a seed. */
export function newWar(seed) {
  const r = rng(seed, ST.setup);
  const u0 = r.u(), si = u0 < G0.survOdds[0] ? 0 : u0 < G0.survOdds[0] + G0.survOdds[1] ? 1 : 2;
  const traits = {
    surv: G0.survLevels[si], si,
    dlDoc: r.u() < G0.pDl ? 1 : 0,
    alert0: r.u() < G0.pHighAlert ? 1 : 0,
    loud: r.u() < G0.pLoud,
    n: CATS.map(c => clamp(c.n * Math.exp(G0.nSpread * r.normal()), 0.05, 0.95)),
  };
  const est = traits.n.map(n => clamp(n + G0.nErr * r.normal(), 0.02, 0.98));
  const flip = (ok, a, b) => (r.u() < ok ? a : b);
  const wrongSurv = (si + 1 + Math.floor(r.u() * 2)) % 3;
  const brief = {
    si: flip(G0.briefAcc.surv, si, wrongSurv),
    dlDoc: flip(G0.briefAcc.dl, traits.dlDoc, 1 - traits.dlDoc),
    alert0: flip(G0.briefAcc.alert, traits.alert0, 1 - traits.alert0),
  };
  const v0 = CATS.map(c => c.v * Math.exp(G0.vSpread * r.normal())), vs = v0.reduce((a, b) => a + b, 0);
  const v = v0.map(x => x / vs);
  const objective = G0.objective[0] + r.u() * (G0.objective[1] - G0.objective[0]);
  return {
    seed, traits, est, brief, v, objective: Math.round(objective * 100) / 100,
    t: 0, plan: Object.fromEntries(CATS.map(c => [c.id, [0, 0, 0, 0]])),
    excl: 0, exclAt: null, hotline: [0, 0, 0, 0], reads: [null, null, null, null],
    alert: traits.alert0, dispersed: false, delegated: false,
    phases: [], over: false, nuclear: false,
  };
}

/** Planner-model parameters for a target of confidence level si, doctrine dlDoc and posture: alert steps,
 *  dispersed, delegated. */
function paramsFor(si, dlDoc, alert = 0, dispersed = false, delegated = false) {
  const P = { ...DEFAULTS, surv: Math.min(1, G0.survLevels[si] + (dispersed ? G0.disperseSurv : 0)), dlDoc, phi: G0.phiBySurv[si] };
  for (const k of ['kci', 'kmw', 'kdl', 'kwa']) P[k] *= G0.kScale * G0.kBySurv[si];
  P.h0 += alert * G0.alertH0;
  P.phi += alert * G0.alertPhi;
  if (delegated) for (const k of Object.keys(G0.delegate)) P[k] *= G0.delegate[k];
  return P;
}
/** Model parameters the target is acting under now: its traits plus everything it has done so far. */
export const params = W => paramsFor(W.traits.si, W.traits.dlDoc, W.alert, W.dispersed, W.delegated);

const catsOf = W => W.traits.n.map((n, i) => ({ n, v: W.v[i] }));
// Exclusions are handled here, not by the model's campaign-wide lever, so the model always runs with excl off.
const mitOf = (W, t) => ({ sep: 0, excl: 0, decl: 0, comm: W.hotline[t] || 0, res: 0 });

/** Damage to each category through phase upto, split into the part done before exclusions were declared
 *  (counted in full) and the part done after (whose nuclear-serving share is spared). Same recursion as the model. */
function damageSplit(W, upto) {
  return CATS.map(c => {
    let D = 0, pre = 0;
    for (let t = 0; t <= upto; t++) {
      if (W.plan[c.id][t]) { D = 1 - (1 - D) * (1 - c.d); if (!W.excl || t < W.exclAt) pre = D; }
      else { D *= 1 - DEFAULTS.rep; pre *= 1 - DEFAULTS.rep; }
    }
    return { D, post: W.excl ? D - pre : 0 };
  });
}
/** Nuclear roles the model should see through phase upto: damage after exclusions hits only 30% of the nuclear share. */
function hazardCats(W, upto, n = W.traits.n) {
  return damageSplit(W, upto).map(({ D, post }, i) => ({ n: D > 1e-9 ? n[i] * (1 - 0.7 * post / D) : n[i], v: W.v[i] }));
}

/** Conventional effect so far (battle damage is observable), net of hotline costs. It is the model's conventional
 *  value, except that exclusions cost the nuclear-serving share only of damage done after you declare them. */
export function effect(W, upto = W.t - 1, n = W.traits.n) {
  if (upto < 0) return 0;
  const mil = damageSplit(W, upto).reduce((m, { D, post }, i) => m + W.v[i] * (D - 0.7 * n[i] * post), 0);
  return Math.max(0, mil - G0.hotlineCost * W.hotline.slice(0, upto + 1).reduce((a, b) => a + b, 0));
}

export const hotlinesLeft = W => G0.hotlineMax - W.hotline.slice(0, W.t).reduce((a, b) => a + b, 0);

/** Where the conventional effect would end if these strikes were repeated every phase to the end of the war.
 *  Uses the current estimates of nuclear roles, so it reveals nothing hidden. */
export function project(W, strikes, { hotline = false, exclude = false } = {}) {
  if (W.over) return effect(W, W.phases.length - 1, belief(W).map(b => b.est));
  const plan = Object.fromEntries(CATS.map(c => [c.id, W.plan[c.id].map((x, t) => (t < W.t ? x : strikes[c.id] ? 1 : 0))]));
  const ex = W.excl || exclude;
  const V = { ...W, plan, excl: ex ? 1 : 0, exclAt: W.excl ? W.exclAt : exclude ? W.t : null, hotline: W.hotline.map((h, t) => (t === W.t ? (hotline && hotlinesLeft(W) > 0 ? 1 : 0) : h)) };
  return effect(V, 3, belief(W).map(b => b.est));
}

/**
 * Commit this phase. choice = { strikes: {catId: 0|1}, hotline: bool, exclude: bool, read: 'calm'|'tense'|'danger'|null }.
 * Runs the model through this phase, rolls nuclear use from the phase's hazard, then lets the target react and
 * produces the indicators the player sees. Returns W (mutated).
 */
export function commit(W, choice) {
  if (W.over) return W;
  const t = W.t;
  for (const c of CATS) W.plan[c.id][t] = choice.strikes[c.id] ? 1 : 0;
  W.hotline[t] = choice.hotline && hotlinesLeft(W) > 0 ? 1 : 0;
  if (choice.exclude && !W.excl) { W.excl = 1; W.exclAt = t; }
  W.reads[t] = choice.read || null;
  const P = params(W);
  const hc = hazardCats(W, t);
  const R = run({ P, plan: W.plan, mit: mitOf(W, t), cats: hc });
  const ph = R.phases[t];
  const roll = rng(W.seed, ST.dice, t).u();
  const used = roll < ph.p;
  const rec = { t, p: ph.p, H: ph.H, h: { ...ph.h }, roll, used, D: { ...ph.D }, fog: ph.fog, nEff: hc.map(c => c.n),
    alertBefore: W.alert, react: [], ind: [] };
  W.phases.push(rec);
  W.t = t + 1;
  if (used) { W.over = true; W.nuclear = true; return W; }
  react(W, rec, P);
  rec.ind = indicators(W, rec);
  if (W.t >= PHASES) W.over = true;
  return W;
}

/** The target's reactions to this phase, through the model's channels. Seeded per phase. */
function react(W, rec, P) {
  const r = rng(W.seed, ST.react, rec.t), K = G0.react;
  const s = rec.H / 0.1;                                // threat felt this phase, 1 = a heavy phase
  const frag = ((1.2 - W.traits.surv) / 0.7) ** K.pow;  // above 1 for low confidence in its second strike, 1 moderate, below 1 high
  const calm = W.excl ? K.calm : 1;   // declared exclusions damp reactions
  const uA = r.u(), uD = r.u(), uP = r.u(), uS = r.u();
  if (W.alert < 2 && uA < clamp((K.a0 + K.a1 * s) * frag * calm, 0, 0.95)) { W.alert++; rec.react.push('alert'); }
  else if (W.alert > 0 && uS < (W.hotline[rec.t] ? K.hotDown : 0) + (rec.H < K.quiet ? K.down : 0)) { W.alert--; rec.react.push('stand down'); }
  if (!W.dispersed && uD < clamp(K.d0 * s + K.d1 * (rec.D.dcd + rec.D.colo), 0, 0.85)) { W.dispersed = true; rec.react.push('disperse'); }
  if (W.delegated && W.hotline[rec.t] && uP < K.recall) { W.delegated = false; rec.react.push('recall'); }
  else if (!W.delegated && W.alert >= 1 && uP < clamp((K.p1 * s * frag + K.pDl * W.traits.dlDoc) * calm, 0, 0.9)) { W.delegated = true; rec.react.push('delegate'); }
}

/** What the player sees after a phase: noisy, partly misleading signs. Severity 0 calm, 1 watch, 2 alarming. */
function indicators(W, rec) {
  const r = rng(W.seed, ST.intel, rec.t);
  const did = k => rec.react.includes(k);
  const out = [];
  const see = (real, pHit, pFalse) => (real ? r.u() < pHit : r.u() < pFalse);
  if (see(did('alert'), 0.8, G0.alertFalse)) out.push({ k: 'alert', sev: 2, text: 'Readiness raised: leave cancelled and crews recalled across its strategic forces.' });
  else if (see(did('stand down'), 0.7, 0.05)) out.push({ k: 'alert', sev: 0, text: 'Some strategic units appear to be returning to normal readiness.' });
  else out.push({ k: 'alert', sev: 0, text: 'No change seen in the readiness of its strategic forces.' });
  if (see(did('disperse'), 0.75, 0.1)) out.push({ k: 'disperse', sev: 1, text: 'Launchers and aircraft are leaving their usual bases.' });
  if (see(did('recall'), 0.6, 0.03)) out.push({ k: 'delegate', sev: 0, text: 'Command traffic is back to its usual pattern.' });
  else if (see(did('delegate'), 0.5, 0.08)) out.push({ k: 'delegate', sev: 2, text: 'Unusual command traffic. Analysts suspect launch authority has been passed down the chain.' });
  const rh = rec.H * 10 + (W.traits.loud ? 0.8 : 0) + 0.5 * r.normal();
  const rhet = rh < 0.6 ? [0, 'Official statements stay routine.'] : rh < 1.3 ? [1, 'Stern warnings: your attacks will have “consequences”.']
    : rh < 2.2 ? [1, 'Leaders threaten to use “all means” to defend the country.'] : [2, 'An official statement refers to the nation’s nuclear forces by name.'];
  out.push({ k: 'rhetoric', sev: rhet[0], text: rhet[1] });
  if (r.u() < clamp((rec.H - 0.06) * 4, 0.03, 0.7)) out.push({ k: 'shot', sev: 2, text: 'A demonstration missile launch into open ocean, away from any target.' });
  // How the target answered strikes on each category: a noisy read of that category's nuclear role.
  rec.sig = {};
  CATS.forEach((c, i) => { if (W.plan[c.id][rec.t]) rec.sig[c.id] = W.traits.n[i] + G0.sigSd * r.normal(); });
  return out;
}

/** Current estimate of each category's nuclear role: the briefing plus every reaction seen so far,
 *  precision-weighted. bar is a 90% interval half-width. */
export function belief(W) {
  return CATS.map((c, i) => {
    let w = 1 / G0.nErr ** 2, m = W.est[i] * w, k = 0;
    for (const ph of W.phases) if (ph.sig && ph.sig[c.id] != null) { const wi = 1 / G0.sigSd ** 2; m += ph.sig[c.id] * wi; w += wi; k++; }
    return { est: clamp(m / w, 0, 1), bar: 1.65 / Math.sqrt(w), seen: k };
  });
}

/** Outcome. No nuclear use: stretch objective met +3, objective met +2, objective missed +1. Nuclear use −3. */
export function outcome(W) {
  const eff = effect(W, W.phases.length - 1);
  const met = eff >= W.objective - 1e-9, stretched = eff >= W.objective + G0.stretch - 1e-9;
  const win = met && !W.nuclear;
  const score = W.nuclear ? G0.score.nuclear : stretched ? G0.score.stretch : win ? G0.score.win : G0.score.held;
  return { eff, met, stretched: stretched && !W.nuclear, nuclear: W.nuclear, win, score, done: W.over };
}

/** Everything the debrief shows. */
export function debrief(W) {
  const n = W.phases.length;
  const pCum = []; let s = 1;
  for (const ph of W.phases) { s *= 1 - ph.p; pCum.push(1 - s); }
  // Same war without entangled strikes: no strikes at all, the target's starting posture.
  const P0 = paramsFor(W.traits.si, W.traits.dlDoc, W.traits.alert0);
  const zero = Object.fromEntries(CATS.map(c => [c.id, [0, 0, 0, 0]]));
  // Phase by phase, as play ran it: each phase sees that phase's hotline and only the exclusions declared by then.
  const perPhase = (P, plan, n) => W.phases.map((_, t) => run({ P, plan, mit: mitOf(W, t), cats: hazardCats({ ...W, plan }, t, n) }).phases[t].p);
  const cumOf = ps => { let q = 1; return ps.map(p => 1 - (q *= 1 - p)); };
  const base = cumOf(perPhase(P0, zero, W.traits.n));
  // What the briefing implied: estimated roles and the briefing's read of the target, no reactions.
  const Pb = paramsFor(W.brief.si, W.brief.dlDoc, W.brief.alert0);
  const briefP = perPhase(Pb, W.plan, W.est);
  const readP = W.reads.slice(0, n).map(x => (x ? G0.reads[x] : null));
  // Which strikes drove which channel: each category's weighted damage to its nuclear-serving share, summed over
  // phases, with damage after exclusions counted at 30% as in play.
  const drive = CATS.map((c, i) => {
    const row = { id: c.id, short: c.short };
    for (const k of ['ci', 'mw', 'dl', 'wa']) row[k] = W.phases.reduce((a, ph) => a + c.w[k] * ph.nEff[i] * ph.D[c.id], 0) * (k === 'dl' && !W.traits.dlDoc ? 0 : 1);
    return row;
  });
  const tot = { ci: 0, mw: 0, dl: 0, wa: 0 };
  for (const row of drive) for (const k of Object.keys(tot)) tot[k] += row[k];
  for (const row of drive) for (const k of Object.keys(tot)) row[k] = tot[k] ? row[k] / tot[k] : 0;
  const chTot = { ci: 0, mw: 0, dl: 0, wa: 0 };
  for (const ph of W.phases) for (const k of Object.keys(chTot)) chTot[k] += ph.h[k];
  // Same plan if the target had never reacted: the risk its alerts, dispersal and delegation added or removed.
  const quietP = perPhase(paramsFor(W.traits.si, W.traits.dlDoc, W.traits.alert0), W.plan, W.traits.n);
  return { pCum, base, briefP, readP, quietP, drive, chTot, out: outcome(W) };
}
