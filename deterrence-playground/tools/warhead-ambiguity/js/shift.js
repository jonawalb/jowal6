// Is It a Nuke? Play mode engine: a watch shift of alerts on the existing model (model.js). Pure, no DOM, so
// scripts/balance.mjs can run it in node.
// The player is a watch officer. Each alert has a hidden truth drawn from the context priors, and its evidence
// arrives in stages on a clock: second sensor, launch site, then trajectory. Launch on warning must be ordered
// before a deadline, and any response before impact; the trajectory may resolve after either. Hidden until the
// debrief: the actual entanglement (evidence is generated at it, but read at the assumed level) and a possible
// common-mode sensor fault. EVERY NUMBER HERE IS NOTIONAL: clock minutes, sensor rates, fault odds, shift layout.
import { CONTEXTS, COSTS, SITES, TRAJS, siteDist, trajDist, update, expCosts } from './model.js';
import { makeRng } from './rng.js';

export const G = {
  n: 8,                 // alerts per shift
  lrC: 20,              // weight of a second sensor that confirms (the explorer's default)
  hit: 0.9,             // a real launch is confirmed by the second sensor this often
  faultP: 0.25,         // chance the shift has a common-mode sensor fault
  faultHit: 0.6,        // with a fault, a false alarm is "confirmed" this often
  tSensor: 1, tSite: 3, // minutes after detection when the second sensor and the launch site report
  tauMin: 4, tauMax: 9, // the trajectory resolves at a whole minute in this range
  Tmin: 6, Tmax: 14,    // minutes from detection to impact
  lead: 2,              // every response must be ordered this many minutes before impact
  rideC: { peace: 0, crisis: 60, war: 60 }, // riding out a real conventional strike: lost forces and position
  survs: [0, 0.2, 0.4], Eos: [0.2, 0.4, 0.6], Eoff: [[-0.2, 1], [0, 2], [0.2, 2], [0.4, 1]],
};
export const STAGES = ['First sensor', 'Second sensor', 'Launch site', 'Trajectory'];

const r2 = x => Math.round(x * 100) / 100;
const pickId = (rng, list, dist) => list[rng.pick(list.map(x => dist[x.id]))].id;

/** Build a whole shift from a seed. Every hidden draw happens here, so the player's choices cannot change them. */
export function newShift(seed) {
  seed = (seed >>> 0) || 1;
  const rng = makeRng(seed);
  const surv = G.survs[rng.int(0, G.survs.length - 1)];
  const Eo = G.Eos[rng.int(0, G.Eos.length - 1)];
  const E = r2(Math.min(1, Math.max(0, Eo + G.Eoff[rng.pick(G.Eoff.map(x => x[1]))][0])));
  const fault = rng.u() < G.faultP;
  const peaceEnd = rng.int(1, 3), warStart = rng.int(5, 6);
  const alerts = [];
  for (let i = 0; i < G.n; i++) {
    const ctx = i < peaceEnd ? 'peace' : i < warStart ? 'crisis' : 'war';
    const c = CONTEXTS[ctx];
    const truth = ['F', 'C', 'N'][rng.pick([1 - c.pReal, c.pReal * (1 - c.pNuc), c.pReal * c.pNuc])];
    const pConf = truth === 'F' ? (fault ? G.faultHit : G.hit / G.lrC) : G.hit;
    const s2 = rng.u() < pConf ? 1 : 0;
    const site = pickId(rng, SITES, siteDist(truth, E));
    const traj = pickId(rng, TRAJS, trajDist(truth, E));
    const tau = rng.int(G.tauMin, G.tauMax);
    const T = rng.int(G.Tmin, G.Tmax);
    alerts.push({ i, ctx, truth, s2, site, traj, tau, T, D: T - G.lead, faultHit: truth === 'F' && fault && s2 === 1 });
  }
  return { seed, surv, Eo, E, fault, alerts };
}

/** Model parameters the observer uses for alert a: context priors, the ASSUMED entanglement, shift survivability. */
export function params(sh, a, rd) {
  const c = CONTEXTS[a.ctx];
  return { ctx: a.ctx, pReal: c.pReal, pNuc: c.pNuc, Eo: rd ? rd.Eo : sh.Eo, E: sh.E, lrC: G.lrC, surv: sh.surv, lowCap: 1, K: 50 };
}
/** How the observer reads evidence: assumed entanglement and the chance a false alarm is "confirmed". */
export const baseRead = sh => ({ Eo: sh.Eo, qF: G.hit / G.lrC });

/** Belief after `stage` pieces of evidence, ev = { s2, site, traj }. A silent second sensor counts against a real
 *  launch by the same Bayes rule the explorer uses for a confirming one. */
export function belief(sh, a, ev, stage, rd = baseRead(sh)) {
  const P = params(sh, a, rd);
  const lr = stage >= 1 && !ev.s2 ? (1 - G.hit) / (1 - rd.qF) : G.hit / rd.qF;
  const ch = update({ ...P, lrC: lr }, ev.site || 'unk', ev.traj || 'unclear', 1);
  return ch[stage].mu;
}

/** Riding out a real conventional strike loses forces and position: a notional game cost on top of the model's. */
export const rideC = ctx => G.rideC[ctx] || 0;

/** Expected cost of each response under belief mu. The game adds rideC to riding out a conventional strike. */
export function options(sh, a, mu, lowOpen = true) {
  const ec = expCosts(params(sh, a), mu, COSTS);
  ec.wait += mu.C * rideC(a.ctx);
  const ids = lowOpen ? ['wait', 'conv', 'low'] : ['wait', 'conv'];
  const best = ids.reduce((b, x) => (ec[x] < ec[b] ? x : b), ids[0]);
  return { ec, ids, best };
}

/** Realized notional cost of response `act` when the truth is `truth`, in context ctx. */
export function cost(sh, truth, act, ctx) {
  const c = COSTS[act];
  return c[truth] + (truth === 'N' ? c.Nloss * (1 - sh.surv) : 0) + (truth === 'C' && act === 'wait' ? rideC(ctx) : 0);
}

// ---- One alert as the player sees it. Every response must be ordered by the deadline D (the launch window,
// G.lead minutes before impact); an officer who has not ordered anything by then has ridden it out. ----

/** Fresh view of alert i: what the console shows at detection. */
export function startAlert(sh, i) {
  return { i, t: 0, stage: 0, ev: {}, lowOpen: true, done: false, log: [{ t: 0, what: 'detect' }] };
}

/** What is known now: belief, open responses, clock. Never exposes hidden fields. */
export function view(sh, v, rd = baseRead(sh)) {
  const a = sh.alerts[v.i];
  const mu = belief(sh, a, v.ev, v.stage, rd);
  return { ...v, ctx: a.ctx, T: a.T, D: a.D, mu, ...options(sh, a, mu, v.lowOpen) };
}

/** Minute of the next event: the next report if it comes by the deadline, else the deadline. (Used by the
 *  real-time clock; the UI must not display it, since it can reveal when the trajectory resolves.) */
export function nextEventTime(sh, v) {
  const a = sh.alerts[v.i];
  const r = v.stage === 0 ? G.tSensor : v.stage === 1 ? G.tSite : v.stage === 2 ? a.tau : Infinity;
  return r <= a.D ? r : a.D;
}

/** Advance the clock to the next event: the next report, or the deadline (then you have ridden it out). */
export function waitNext(sh, v, rd) {
  const a = sh.alerts[v.i];
  if (v.done) return v;
  const n = { ...v, ev: { ...v.ev }, log: [...v.log] };
  const r = v.stage === 0 ? G.tSensor : v.stage === 1 ? G.tSite : v.stage === 2 ? a.tau : Infinity;
  if (r <= a.D) {
    n.t = r; n.stage = v.stage + 1;
    if (n.stage === 1) n.ev.s2 = a.s2; else if (n.stage === 2) n.ev.site = a.site; else n.ev.traj = a.traj;
    n.log.push({ t: r, what: STAGES[n.stage] });
    return n;
  }
  n.t = a.D; n.log.push({ t: a.D, what: 'closed' });
  return commit(sh, n, 'wait', true, rd);
}

/** Order a response (or ride it out). Ends the alert and scores it. */
export function commit(sh, v, act, impact = false, rd = baseRead(sh)) {
  const a = sh.alerts[v.i];
  const vw = view(sh, v, rd);
  return { ...v, done: true, act, impact, costv: cost(sh, a.truth, act, a.ctx), at: { t: v.t, stage: v.stage, mu: vw.mu, ec: vw.ec, best: vw.best, ids: vw.ids } };
}

// ---- Look-ahead: the model's own value of waiting for the next report (used by the sim and the debrief) ----

function pred(sh, a, mu, stage, rd) {
  const Eo = rd.Eo;
  if (stage === 0) { const q = mu.F * rd.qF + (mu.C + mu.N) * G.hit; return [[{ s2: 1 }, q], [{ s2: 0 }, 1 - q]]; }
  if (stage === 1) return SITES.map(s => [{ site: s.id }, ['F', 'C', 'N'].reduce((x, k) => x + mu[k] * siteDist(k, Eo)[s.id], 0)]);
  return TRAJS.map(s => [{ traj: s.id }, ['F', 'C', 'N'].reduce((x, k) => x + mu[k] * trajDist(k, Eo)[s.id], 0)]);
}

/** Expected cost of acting optimally from here, by the model's own beliefs: { now, cont, best }. */
export function lookAhead(sh, a, ev, stage, t, lowOpen = true, rd = baseRead(sh)) {
  const mu = belief(sh, a, ev, stage, rd);
  const o = options(sh, a, mu, true);
  const now = o.ec[o.best];
  let cont = Infinity;
  if (stage < 2) {
    const tn = stage === 0 ? G.tSensor : G.tSite; // always before the deadline (D >= Tmin - lead)
    cont = pred(sh, a, mu, stage, rd).reduce((s, [e, p]) => s + p * lookAhead(sh, a, { ...ev, ...e }, stage + 1, tn, true, rd).v, 0);
  } else if (stage === 2) {
    const taus = []; for (let k = G.tauMin; k <= G.tauMax; k++) if (k > t) taus.push(k);
    const before = taus.length ? taus.filter(k => k <= a.D).length / taus.length : 0;
    const trajV = pred(sh, a, mu, 2, rd).reduce((s, [e, p]) => { const o3 = options(sh, a, belief(sh, a, { ...ev, ...e }, 3, rd)); return s + p * o3.ec[o3.best]; }, 0);
    cont = before * trajV + (1 - before) * o.ec.wait;
  }
  return { now, cont, best: o.best, v: Math.min(now, cont) };
}

// ---- Learning from what has landed. After impact the truth of an alert is known, so a careful officer can update
// its read of the sensors and of entanglement before the next alert. hist: [{ truth, s2, site, traj }]. ----

/** Reading learned from revealed alerts: Pr(sensor fault) and the posterior-mean entanglement on a 0.1 grid. */
export function learnRead(sh, hist) {
  let odds = G.faultP / (1 - G.faultP);
  const q0 = G.hit / G.lrC;
  const grid = G.Eoff.map(([d, w]) => [Math.min(1, Math.max(0, sh.Eo + d)), w]);
  for (const h of hist) {
    if (h.truth === 'F') odds *= h.s2 ? G.faultHit / q0 : (1 - G.faultHit) / (1 - q0);
    else grid.forEach(g => { g[1] *= siteDist(h.truth, g[0])[h.site] * trajDist(h.truth, g[0])[h.traj]; });
  }
  const pf = odds / (1 + odds), W = grid.reduce((x, g) => x + g[1], 0);
  return { Eo: r2(grid.reduce((x, g) => x + g[0] * g[1], 0) / W), qF: pf * G.faultHit + (1 - pf) * q0, pf };
}
export const reveal = a => ({ truth: a.truth, s2: a.s2, site: a.site, traj: a.traj });

// ---- Strategies and play-out (for the sim). A strategy sees view(sh, v, rd) and the revealed history only. ----

const lookStrat = learn => (w, sh, hist) => {
  const rd = learn ? learnRead(sh, hist) : baseRead(sh);
  const L = lookAhead(sh, sh.alerts[w.i], w.ev, w.stage, w.t, w.lowOpen, rd);
  if (w.stage === 3) return L.best;
  return L.best !== 'wait' && L.now < L.cont - 1e-9 ? L.best : 'next';
};
export const STRATS = {
  'always ride it out': () => 'wait',
  'always strike conventionally': () => 'conv',
  'launch at first evidence': () => 'low',
  'wait for everything': w => (w.stage < 3 ? 'next' : w.best),
  "model's best now": w => (w.best === 'wait' && w.stage < 3 ? 'next' : w.best),
  'look-ahead, no learning': lookStrat(false),
  'look-ahead + learns (thoughtful)': lookStrat(true),
};

export function playAlert(sh, i, strat, hist = []) {
  let v = startAlert(sh, i);
  for (let k = 0; k < 20 && !v.done; k++) {
    const d = strat(view(sh, v), sh, hist);
    v = d === 'next' ? waitNext(sh, v) : commit(sh, v, d);
  }
  return v;
}
export function playShift(sh, strat) {
  const hist = [];
  return sh.alerts.map((a, i) => { const r = playAlert(sh, i, strat, hist); hist.push(reveal(a)); return r; });
}

/** Summary of a played shift: total cost and the four error counts. */
export function tally(sh, results) {
  const t = { cost: 0, falseLaunch: 0, convLaunch: 0, riddenOut: 0, caught: 0, nuc: 0 };
  results.forEach((r, i) => {
    const tr = sh.alerts[i].truth;
    t.cost += r.costv;
    if (r.act === 'low' && tr === 'F') t.falseLaunch++;
    if (r.act === 'low' && tr === 'C') t.convLaunch++;
    if (tr === 'N') { t.nuc++; if (r.act === 'low') t.caught++; else t.riddenOut++; }
  });
  return t;
}

/** Hindsight floor: the cost had every truth been known at detection. */
export const hindsight = sh => sh.alerts.reduce((s, a) => s + Math.min(...['wait', 'conv', 'low'].map(x => cost(sh, a.truth, x, a.ctx))), 0);
