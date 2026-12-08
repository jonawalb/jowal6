// Posture duel: the play mode's game logic. Pure module (no DOM), so scripts/balance.mjs can run it in Node.
// Every number in this file is NOTIONAL: budgets, buy sizes, starting postures, crisis odds, B's types and
// intelligence noise are game settings, not estimates of any country. The exchange itself is the existing
// Kent & Thaler model (js/model.js evaluate()); the game only changes the postures fed into it.
import { evaluate } from './model.js';

export const ROUNDS = 10, BUDGET = 5;
export const BUYS = {                     // one budget point buys:
  L: { n: 'Launchers', d: '+25 fixed launchers (silos) at your current warheads each, up to 450' },
  S: { n: 'Survivability', d: '+1 survivable launcher, +5 points of alert rate, +4 points of hardening' },
  C: { n: 'Counterforce', d: '+4 points of damage expectancy, +0.4 warheads per fixed launcher (up to 6)' },
  I: { n: 'Intelligence', d: 'Sharper estimates of B, and earlier warning: more of your alert forces escape a surprise strike' },
};
export const TYPES = {
  security: { n: 'Security-seeker', fear: 0.8, d: 'buys survivability first and strikes only when it feels cornered' },
  opportunist: { n: 'Opportunist', fear: 1.0, d: 'builds counterforce while you watch it poorly or look exposed, and grabs a cheap first strike' },
  hawk: { n: 'Hawk', fear: 1.45, d: 'buys counterforce and launchers and reads every crisis as a threat' },
};
const START = { nf: 200, mf: 2, ns: 30, ms: 12, alert: 0.4, de: 0.6, w80: 900, hold: 0, hard: 0 };
const CAP = { alert: 0.9, hard: 0.5, de: 0.95, mf: 6, nf: 450 };
const P_CRISIS = 0.45, STANDDOWN_REASSURE = 0.25, STANDDOWN_ALERT = 0.1;
export const SCORE = { peace: 10, war: 40, end: 20, leverage: 20, leverageCap: 5, blink: 2 };

// ---- Seeded random numbers (one stream per round and purpose, so choices never shift later draws) ----
function mulberry32(a) {
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function rng(seed, stream, round = 0) {
  const u = mulberry32((Math.imul(seed, 2654435761) ^ Math.imul(stream + 1, 40503) ^ Math.imul(round + 7, 97531)) >>> 0);
  for (let i = 0; i < 4; i++) u();
  const z = () => { let a, b, r; do { a = u() * 2 - 1; b = u() * 2 - 1; r = a * a + b * b; } while (r >= 1 || r === 0); return a * Math.sqrt(-2 * Math.log(r) / r); };
  return { u, z };
}
const ST = { setup: 1, event: 10, intelA: 20, intelB: 30, ai: 40, roll: 50 };

// ---- Model bridge ----
/** Share of a side's alert forces that get away when struck: poor intelligence means late warning. */
export const warning = intel => 1 - 0.55 / (1 + intel);
/**
 * Run Kent & Thaler on two game postures. Hardening lowers the attacker's kill chance against that side;
 * each victim's alert rate is cut by its warning share (wa for A, wb for B) in the strike it suffers.
 */
export function pairEval(a, b, wa = 1, wb = 1) {
  const A = { ...a, de: a.de * (1 - b.hard) }, B = { ...b, de: b.de * (1 - a.hard) };
  const E1 = evaluate({ A, B: { ...B, alert: B.alert * wb }, prl: false, wpt: 2 });   // A strikes first
  const E2 = evaluate({ A: { ...A, alert: A.alert * wa }, B, prl: false, wpt: 2 });   // B strikes first
  const c1A = E1.c1A, c2B = E1.c2B, c1B = E2.c1B, c2A = E2.c2A;
  const rA = c2A > 0 ? Math.min(1, c1A / c2A) : 1, rB = c2B > 0 ? Math.min(1, c1B / c2B) : 1;
  return { c1A, c2A, c1B, c2B, rA, rB, index: rA * rB };
}
const sdOf = intel => 0.45 / (1 + 0.8 * intel);   // log-scale error of an estimate
const EST_KEYS = ['nf', 'mf', 'ns', 'alert', 'de', 'hard'];
/** A noisy estimate of a posture: each field off by a log-normal factor. lo/hi are 90% ranges. */
export function estimate(p, intel, r) {
  const sd = sdOf(intel), est = { ...p }, lo = {}, hi = {};
  EST_KEYS.forEach(k => {
    const f = Math.exp(sd * r.z());
    est[k] = k in CAP ? Math.min(CAP[k], p[k] * f) : p[k] * f;
    lo[k] = est[k] * Math.exp(-1.645 * sd); hi[k] = k in CAP ? Math.min(CAP[k], est[k] * Math.exp(1.645 * sd)) : est[k] * Math.exp(1.645 * sd);
  });
  return { est, lo, hi, sd };
}

export function applyBuys(p, b) {
  const q = { ...p };
  q.nf = Math.min(CAP.nf, q.nf + 25 * (b.L || 0));
  q.ns += (b.S || 0); q.alert = Math.min(CAP.alert, q.alert + 0.05 * (b.S || 0)); q.hard = Math.min(CAP.hard, q.hard + 0.04 * (b.S || 0));
  q.de = Math.min(CAP.de, q.de + 0.04 * (b.C || 0)); q.mf = Math.min(CAP.mf, q.mf + 0.4 * (b.C || 0));
  return q;
}

// ---- Side B's budget ----
function bBuys(st, r) {
  const t = st.typeB, last = st.log[st.log.length - 1];
  const rBseen = last ? last.bView.rB : 0.6;
  let b;
  if (t === 'security') b = st.B.alert >= CAP.alert - 1e-9 && st.B.hard >= CAP.hard - 1e-9 ? { L: 2, S: 2, I: 1 } : { S: 3, L: 1, I: 1 };
  else if (t === 'hawk') b = st.B.de < CAP.de - 1e-9 || st.B.mf < CAP.mf - 1e-9 ? { C: 3, L: 2 } : st.B.nf < CAP.nf ? { L: 4, S: 1 } : { S: 5 };
  else b = rBseen < 0.5 || st.intelA < 2 ? { C: 3, L: 2 } : { S: 2, C: 1, L: 2 };   // builds counterforce while you are thinly watched
  if (r.u() < 0.3) {                      // a little noise in B's budget
    const ks = Object.keys(b).filter(k => b[k] > 0), from = ks[Math.floor(r.u() * ks.length)], to = 'LSCI'[Math.floor(r.u() * 4)];
    b[from]--; b[to] = (b[to] || 0) + 1;
  }
  return b;
}

// ---- Duel lifecycle ----
export function newDuel(seed) {
  seed = (seed >>> 0) || 1;
  const r = rng(seed, ST.setup);
  const typeB = ['security', 'opportunist', 'hawk'][Math.floor(r.u() * 3)];
  const st = { seed, typeB, round: 0, A: { ...START }, B: { ...START }, intelA: 0, intelB: 2, log: [], phase: 'budget', war: null, score: 0 };
  st.view = sight(st);
  return st;
}

/** What each side sees this round: estimates of the other and the indices computed from them. */
function sight(st) {
  const k = st.round;
  const eB = estimate(st.B, st.intelA, rng(st.seed, ST.intelA, k)), eA = estimate(st.A, st.intelB, rng(st.seed, ST.intelB, k));
  const wa = warning(st.intelA), wb = warning(st.intelB);
  const T = pairEval(st.A, st.B, wa, wb), Av = pairEval(st.A, eB.est, wa, wb), Bv = pairEval(eA.est, st.B, wa, wb);
  return { eB, eA, T, aView: { rA: Av.rA, rB: Av.rB, index: Av.index, c1A: Av.c1A, c2A: Av.c2A }, bView: { rA: Bv.rA, rB: Bv.rB, index: Bv.index } };
}

/** Fear of the other side striking, as a leader would gauge it: crisis severity times how much the other gains by going first. */
export const fear = (sev, otherRatio, mult = 1) => sev * mult * (1.3 - otherRatio);

/** Player's budget for the year. buys: {L,S,C,I} summing to at most BUDGET. */
export function allocate(st, buys) {
  if (st.phase !== 'budget') return st;
  const tot = ['L', 'S', 'C', 'I'].reduce((s, k) => s + Math.max(0, Math.floor(buys[k] || 0)), 0);
  if (tot > BUDGET) throw new Error('over budget');
  const bb = bBuys(st, rng(st.seed, ST.ai, st.round));
  st.A = applyBuys(st.A, buys); st.B = applyBuys(st.B, bb);
  st.intelA += buys.I || 0; st.intelB += bb.I || 0;
  st.round++;
  st.view = sight(st);
  const ev = rng(st.seed, ST.event, st.round);
  const isCrisis = st.round >= 2 && ev.u() < P_CRISIS, sev = 0.2 + 0.5 * ev.u();
  st.rec = { round: st.round, buysA: { ...buys }, buysB: bb, trueIndex: st.view.T.index, aIndex: st.view.aView.index, bIndex: st.view.bView.index, crisis: isCrisis ? { sev } : null, bView: st.view.bView };
  if (isCrisis) {
    const v = st.view, c = st.rec.crisis, sd = sdOf(st.intelA);
    c.fearA = fear(sev, v.aView.rB);                         // your leader's gauge, from your estimate of B
    const bWait = bDecision(st, 'wait');                      // what B would feel if you simply wait
    const ri = rng(st.seed, ST.intelA + 5, st.round);
    c.bFearEst = Math.max(0, bWait.fB + 0.5 * sd * ri.z());   // intelligence read of B's fear, sharper with more intel
    c.bRatioEst = Math.min(1, bWait.rB * Math.exp(0.5 * sd * ri.z()));
    c.bSd = 0.5 * sd;
    c.adviceA = c.fearA > v.aView.rA ? 'strike' : c.bFearEst > c.bRatioEst - 0.08 ? 'standdown' : 'wait';
    st.phase = 'crisis';
  } else finishRound(st, 'none');
  return st;
}

/** B's crisis reasoning given A's action: its fear of A striking and its own break-even ratio, both from its estimate of A. */
function bDecision(st, action) {
  const c = st.rec.crisis;
  let A = st.A, bv = st.view.bView, eA = st.view.eA.est;
  if (action === 'standdown') { A = { ...A, alert: Math.max(0, A.alert - STANDDOWN_ALERT) }; eA = { ...eA, alert: Math.max(0, eA.alert - STANDDOWN_ALERT) }; bv = pairEval(eA, st.B, warning(st.intelA), warning(st.intelB)); }
  const roll = rng(st.seed, ST.roll, st.round);
  let fB = fear(c.sev, bv.rA, TYPES[st.typeB].fear) + 0.06 * roll.z() - (action === 'standdown' ? STANDDOWN_REASSURE : 0);
  if (st.typeB === 'opportunist' && bv.rB < 0.45) fB += 0.2;       // sees a cheap first strike
  return { fB: Math.max(0, fB), rB: bv.rB, A };
}

/** Player's crisis choice: 'wait' | 'standdown' | 'strike'. */
export function respond(st, action) {
  if (st.phase !== 'crisis') return st;
  const c = st.rec.crisis, T = st.view.T;
  if (action === 'strike') {
    st.war = { first: 'A', costA: T.c1A, costB: T.c2B, round: st.round };
  } else {
    const d = bDecision(st, action);
    c.fearB = d.fB; c.rBseen = d.rB; c.margin = d.rB - d.fB;       // margin < 0: B strikes
    if (d.fB > d.rB) {
      const Tw = action === 'standdown' ? pairEval(d.A, st.B, warning(st.intelA), warning(st.intelB)) : T;
      st.war = { first: 'B', costA: Tw.c2A, costB: Tw.c1B, round: st.round };
    }
  }
  if (action === 'standdown') {          // the stand-down is real: A keeps the lower alert rate from now on
    st.A = { ...st.A, alert: Math.max(0, st.A.alert - STANDDOWN_ALERT) };
    st.view = sight(st);
  }
  c.action = action;
  finishRound(st, action);
  return st;
}

function finishRound(st, action) {
  if (st.rec.crisis) st.rec.crisis.war = !!st.war;
  st.log.push(st.rec); st.rec = null;
  if (st.war) { st.score += SCORE.war * (1 - st.war.costA); st.phase = 'over'; return; }
  st.score += SCORE.peace;
  const c = st.log[st.log.length - 1].crisis;
  if (c) {                                // a crisis that ends in peace still has a winner: the bigger arsenal has the leverage
    const wa = st.A.nf * st.A.mf + st.A.ns * st.A.ms, wb = st.B.nf * st.B.mf + st.B.ns * st.B.ms;
    c.leverage = Math.max(-SCORE.leverageCap, Math.min(SCORE.leverageCap, SCORE.leverage * (wa / (wa + wb) - 0.5))) - (action === 'standdown' ? SCORE.blink : 0);
    st.score += c.leverage;
  }
  if (st.round >= ROUNDS) { st.final = st.view.T; st.score += SCORE.end * (1 - st.final.c2A); st.phase = 'over'; return; }
  st.phase = 'budget';
}

/** Run a whole duel with a strategy { buys(st) -> {L,S,C,I}, crisis(st) -> action }. */
export function playOut(seed, strat) {
  const st = newDuel(seed);
  while (st.phase !== 'over') {
    if (st.phase === 'budget') allocate(st, strat.buys(st));
    else respond(st, strat.crisis(st));
  }
  return st;
}
