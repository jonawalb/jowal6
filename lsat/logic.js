// Pure functions (no DOM) so they can be tested in Node.
import { SKILLS } from './data.js';

export const REVIEW_DAYS = [1, 1, 2, 4, 8, 16]; // Tutor adaptation: spaced review by level
export const TARGET = 4;

export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (iso, n) => {
  const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
export const daysAgo = (iso, ref = today()) =>
  Math.round((new Date(ref + 'T12:00:00') - new Date(iso + 'T12:00:00')) / 864e5);

export function emptyState() {
  const skills = {};
  for (const s of SKILLS) skills[s.id] = { level: 0, evidence: [], nextReview: null, notes: '' };
  return { version: 1, skills, attempts: [], sessions: [], tests: [], errors: [], xp: [], bosses: [], badges: {}, quests: null, speedBest: {}, settings: { targetScore: 165, bossTarget: 0.8 } };
}

// Merge a loaded state with the current skill list (new skills get defaults).
export function normalize(st) {
  const base = emptyState();
  if (!st || typeof st !== 'object') return base;
  for (const k of ['attempts', 'sessions', 'tests', 'errors', 'xp', 'bosses']) base[k] = Array.isArray(st[k]) ? st[k] : [];
  for (const k of ['badges', 'speedBest']) if (st[k] && typeof st[k] === 'object') base[k] = st[k];
  if (st.settings) base.settings = { ...base.settings, ...st.settings };
  if (st.quests && st.quests.date) base.quests = st.quests;
  for (const id of Object.keys(base.skills)) if (st.skills && st.skills[id]) base.skills[id] = { ...base.skills[id], ...st.skills[id] };
  return base;
}

// ---------- Level rules (Tutor adaptation of the Socratic Tutor's evaluation rules) ----------
// Raising a level needs 2+ passing checks since the last level change.
// Level 4+ needs at least one passing check on an official question.
// Level 5 needs a passing teach-back / edge-case check.
export function canRaise(sk, to) {
  if (to <= sk.level) return { ok: true };
  const since = sk.changedAt || '0000';
  const passes = sk.evidence.filter(e => e.result === 'pass' && e.date >= since);
  const why = [];
  if (passes.length < 2) why.push(`needs 2 passing checks since the last level change (has ${passes.length})`);
  if (to >= 4 && !sk.evidence.some(e => e.result === 'pass' && e.kind === 'official')) why.push('Level 4 needs a pass on official LSAT questions (LawHub or Adept)');
  if (to >= 5 && !sk.evidence.some(e => e.result === 'pass' && e.kind === 'teach')) why.push('Level 5 needs a passing teach-back or edge-case check');
  return why.length ? { ok: false, why } : { ok: true };
}

export function setLevel(sk, to, date = today()) {
  sk.level = to; sk.changedAt = date;
  sk.nextReview = addDays(date, REVIEW_DAYS[to]);
}

// ---------- Accuracy ----------
export function skillAccuracy(attempts, id, windowDays = 30, ref = today()) {
  const a = attempts.filter(x => x.skill === id && daysAgo(x.date, ref) <= windowDays);
  const n = a.length, c = a.filter(x => x.correct).length;
  return { n, c, acc: n ? c / n : null };
}

// ---------- Priority (Tutor adaptation) ----------
export function priorities(state, ref = today()) {
  return SKILLS.map(s => {
    const sk = state.skills[s.id];
    const gap = Math.max(0, TARGET - sk.level);
    const misses = Math.min(5, state.errors.filter(e => e.skill === s.id && !e.resolved && daysAgo(e.date, ref) <= 14).length);
    const { n, acc } = skillAccuracy(state.attempts, s.id, 30, ref);
    const accPen = n >= 4 ? (1 - acc) * 6 : 0;
    const due = sk.nextReview && sk.nextReview <= ref ? 3 : 0;
    const logicBase = s.area === 'logic' && sk.level < 3 ? 1 : 0; // conditional logic underpins several LR types
    const score = gap * 3 + misses * 2 + accPen + due + logicBase;
    const reasons = [];
    if (gap) reasons.push(`Level ${sk.level}/5`);
    if (misses) reasons.push(`${misses} open miss${misses > 1 ? 'es' : ''} in 14 days`);
    if (n >= 4) reasons.push(`${Math.round(acc * 100)}% on last ${n}`);
    if (due) reasons.push('review due');
    return { skill: s, score, reasons, due: !!due };
  }).sort((a, b) => b.score - a.score);
}

export function nextAction(s, level) {
  if (level <= 1) return `Read the LawHub guide, then run a Teach session with the tutor.`;
  if (level === 2) return `Tutor session (Teach mode) until you can do it with help.`;
  if (level === 3) return `Do 5–8 official ${s.name} questions untimed (LawHub or Adept), blind-review, log every miss.`;
  if (level === 4) return `Mixed timed set; keep it from slipping. Try a teach-back to reach 5.`;
  return `Maintenance: occasional review only.`;
}

// ---------- Results importer (for Adept LR / LawHub copy-paste) ----------
const BAD = /(✗|✘|❌|\bincorrect\b|\bwrong\b|\bmissed\b|\bfalse\b|\bno\b(?=\s*$))/i;
const GOOD = /(✓|✔|✅|\bcorrect\b|\bright\b|\btrue\b|\byes\b(?=\s*$))/i;

const ALIASES = (() => {
  const out = [];
  for (const s of SKILLS) {
    for (const a of [s.name, ...(s.aliases || [])]) out.push({ a: a.toLowerCase(), id: s.id, area: s.area });
  }
  return out.sort((x, y) => y.a.length - x.a.length);
})();

export function matchSkill(text, area = 'lr') {
  const t = ' ' + text.toLowerCase().replace(/[_/]/g, ' ').replace(/[^a-z0-9’' ]+/g, ' ').replace(/\s+/g, ' ') + ' ';
  for (const x of ALIASES) {
    if (area && x.area !== area && x.area !== 'logic') continue;
    if (t.includes(' ' + x.a + ' ')) return x.id;
  }
  return null;
}

function parseTime(t) {
  let m = t.match(/\b(\d{1,2}):(\d{2})\b/);
  if (m) return +m[1] * 60 + +m[2];
  m = t.match(/\b(\d{1,4})\s*(?:s|sec|secs|seconds)\b/i);
  if (m) return +m[1];
  return null;
}

function correctness(t) {
  if (BAD.test(t)) return false;
  if (GOOD.test(t)) return true;
  return null;
}

// Returns rows: { raw, q, skill, correct, time }
export function parseResults(text, area = 'lr') {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const qStart = /^(?:q(?:uestion)?\s*#?\s*\d+|#\s*\d+|\d+\s*[.)]|\d+\s*$)/i;
  let blocks;
  const starts = lines.filter(l => qStart.test(l)).length;
  const bothOnLine = lines.filter(l => matchSkill(l, area) && correctness(l) !== null).length;
  if (starts >= 2 && bothOnLine < starts / 2) {
    blocks = []; let cur = null;
    for (const l of lines) {
      if (qStart.test(l)) { if (cur) blocks.push(cur); cur = [l]; }
      else if (cur) cur.push(l);
    }
    if (cur) blocks.push(cur);
    blocks = blocks.map(b => b.join(' | '));
  } else {
    blocks = lines;
  }
  const rows = [];
  for (const b of blocks) {
    const skill = matchSkill(b, area);
    const correct = correctness(b.replace(/\b(in)?correct answer\b/ig, ''));
    if (!skill && correct === null) continue;
    if (/^(question|#|q)\b.*\b(type|result|correct)\b/i.test(b) && correct === null) continue; // header row
    const qm = b.match(/^(?:q(?:uestion)?\s*#?\s*|#\s*)?(\d{1,3})\b/i);
    rows.push({ raw: b.slice(0, 160), q: qm ? +qm[1] : null, skill, correct, time: parseTime(b) });
  }
  return rows;
}

// ---------- Tutor save-state parser ----------
// Format:
// LSAT-STATE v1
// skill: lr-flaw | level: 3 | result: pass | evidence: ...
// misconception: lr-flaw | ...
// next: ...
// END
export function parseTutorState(text) {
  const ids = new Set(SKILLS.map(s => s.id));
  const out = { skills: [], misconceptions: [], next: [] , unknown: [] };
  const body = text.replace(/\*\*/g, '').replace(/`/g, '');
  for (const raw of body.split(/\r?\n/)) {
    const l = raw.trim().replace(/^[-*]\s*/, '');
    let m = l.match(/^skill:\s*([a-z-]+)\s*\|\s*level:\s*(\d)(?:\s*\/\s*5)?\s*(?:\|\s*result:\s*(pass|fail|partial))?\s*(?:\|\s*(?:kind:\s*(tutor|teach)\s*\|\s*)?evidence:\s*(.*))?$/i);
    if (m) {
      const id = m[1].toLowerCase();
      if (!ids.has(id)) { out.unknown.push(id); continue; }
      out.skills.push({ id, level: Math.min(5, +m[2]), result: (m[3] || 'partial').toLowerCase(), kind: (m[4] || 'tutor').toLowerCase(), evidence: (m[5] || '').trim() });
      continue;
    }
    m = l.match(/^misconception:\s*([a-z-]+)\s*\|\s*(.+)$/i);
    if (m && ids.has(m[1].toLowerCase())) { out.misconceptions.push({ id: m[1].toLowerCase(), text: m[2].trim() }); continue; }
    m = l.match(/^next:\s*(.+)$/i);
    if (m) out.next.push(m[1].trim());
  }
  return out;
}

// =====================================================================
// Game layer (Tutor adaptation): redo ladder, XP and rank, streak,
// daily quests, weekly boss, badges. Pure functions on the state object.
// =====================================================================

// ---------- Redo queue: miss -> redo after 1 day -> 7 days; two right in a row clears it,
// then one keeper check 21 days later. A miss at any point restarts the ladder.
export const REDO_STEPS = [1, 7];
export const KEEPER_DAYS = 21;
export function newErrorDates(date) { return { review: addDays(date, REDO_STEPS[0]), right: 0, resolved: false, tries: 0 }; }
export function logRedo(er, ok, date = today()) {
  er.tries = (er.tries || 0) + 1;
  if (er.resolved) { // keeper check
    er.keeper = null;
    if (ok) { er.kept = true; return 'kept'; }
    er.resolved = false; er.right = 0; er.review = addDays(date, REDO_STEPS[0]); return 'reopened';
  }
  if (ok) {
    er.right = (er.right || 0) + 1;
    if (er.right >= 2) { er.resolved = true; er.review = null; er.keeper = addDays(date, KEEPER_DAYS); return 'cleared'; }
    er.review = addDays(date, REDO_STEPS[er.right]); return 'up';
  }
  er.right = 0; er.review = addDays(date, REDO_STEPS[0]); return 'again';
}
export const redoDue = (errors, ref = today()) =>
  errors.filter(e => (!e.resolved && e.review && e.review <= ref) || (e.resolved && e.keeper && e.keeper <= ref));

// ---------- XP ----------
export const XP = {
  session: 10, blind: 20, why: 15, redo: 10, redoMiss: 5, kept: 20, tutor: 15, teach: 40,
  levelUp: 25, drill: 10, question: 1, boss: 50, bossWin: 50, quest: 20, allQuests: 30,
};
const BONUS = new Set(['quest', 'allQuests', 'bossWin', 'badge']);
export const STREAK_MIN = 20; // XP from real work needed for a day to count
export const totalXP = st => st.xp.reduce((a, x) => a + (+x.pts || 0), 0);
// Rank n+1 costs 100 + 50(n-1) more XP than rank n: 0, 100, 250, 450, 700, ...
export function rankOf(xp) {
  let r = 1, need = 0, step = 100;
  while (xp >= need + step) { need += step; r++; step += 50; }
  return { rank: r, floor: need, next: need + step, into: xp - need, span: step };
}

// ---------- Streak with one freeze per week (Mon–Sun) ----------
export function weekOf(iso) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); }
export function activeDays(st) {
  const by = {};
  for (const x of st.xp) if (!BONUS.has(x.kind)) by[x.date] = (by[x.date] || 0) + (+x.pts || 0);
  return new Set(Object.keys(by).filter(d => by[d] >= STREAK_MIN));
}
export function streak(days, ref = today()) {
  // Today not done yet doesn't break the streak; start from yesterday in that case.
  let d = days.has(ref) ? ref : addDays(ref, -1);
  let n = 0; const used = new Map(); let earliest = null;
  for (let i = 0; i < 2000; i++) {
    if (days.has(d)) { n++; earliest = d; }
    else { const w = weekOf(d); if (used.has(w)) break; used.set(w, d); }
    d = addDays(d, -1);
  }
  // A freeze only counts if it sits between active days.
  const freezes = [...used.values()].filter(f => earliest && f > earliest);
  const thisWeekUsed = freezes.some(f => weekOf(f) === weekOf(ref));
  return { days: n, freezes, freezeLeft: !thisWeekUsed, todayDone: days.has(ref) };
}

// ---------- Daily quests ----------
function seeded(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1e6) / 1e6; }; }
const isUnfilled = e => !e.resolved && /fill in why/.test(e.why || '');
export function makeQuests(st, date = today(), focus = null) {
  const rnd = seeded(date);
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const due = redoDue(st.errors, date).length;
  const unfilled = st.errors.filter(isUnfilled).length;
  const q = [];
  if (due) q.push({ id: 'redo', kinds: ['redo', 'redoMiss', 'kept'], need: Math.min(2, due), label: `Redo ${Math.min(2, due)} missed question${Math.min(2, due) > 1 ? 's' : ''} from your queue` });
  else if (unfilled) q.push({ id: 'why', kinds: ['why'], need: Math.min(2, unfilled), label: `Write the "why" for ${Math.min(2, unfilled)} imported miss${Math.min(2, unfilled) > 1 ? 'es' : ''}` });
  else q.push({ id: 'drill', kinds: ['drill'], need: 1, label: 'Do 5+ conditional drill items and log them' });
  const mid = [
    { id: 'speed', kinds: ['speed'], need: 1, label: 'Finish a speed round' },
    { id: 'speed2', kinds: ['speed'], need: 2, label: 'Finish 2 speed rounds' },
    { id: 'drill', kinds: ['drill'], need: 1, label: 'Do 5+ conditional drill items and log them' },
  ].filter(x => !q.some(y => y.id === x.id));
  q.push(pick(mid));
  const big = [
    { id: 'blind', kinds: ['blind'], need: 1, label: 'Blind-review a practice set and log it as a session' },
    { id: 'tutor', kinds: ['tutor', 'teach'], need: 1, label: focus ? `Tutor session on ${focus} (apply its STATE block)` : 'Run a tutor session and apply its STATE block' },
    { id: 'questions', kinds: ['question'], need: 10, label: 'Import 10 official questions (LawHub or Adept)' },
  ];
  q.push(pick(big));
  return { date, list: q, awarded: [], all: false };
}
export function questProgress(st, q, date) {
  return Math.min(q.need, st.xp.filter(x => x.date === date && q.kinds.includes(x.kind)).reduce((a, x) => a + (x.kind === 'question' ? (+x.n || 1) : 1), 0));
}

// ---------- Weekly boss: a timed LR section logged here ----------
export function bossStatus(st, ref = today()) {
  const wk = weekOf(ref);
  const acc = b => b.correct / b.total;
  const thisWeek = st.bosses.filter(b => weekOf(b.date) === wk);
  const before = st.bosses.filter(b => weekOf(b.date) < wk);
  const prevWeek = before.length ? weekOf(before.map(b => b.date).sort().pop()) : null;
  const prevBest = prevWeek ? Math.max(...before.filter(b => weekOf(b.date) === prevWeek).map(acc)) : null;
  const best = thisWeek.length ? thisWeek.reduce((a, b) => acc(b) > acc(a) ? b : a) : null;
  const beat = b => acc(b) >= st.settings.bossTarget || (prevBest != null && acc(b) > prevBest);
  return { week: wk, thisWeek, best, prevBest, defeated: !!best && beat(best), beat };
}

// ---------- Badges ----------
export const BADGES = [
  { id: 'first-boss', name: 'First boss', desc: 'Log your first weekly boss section' },
  { id: 'boss-win', name: 'Boss down', desc: 'Beat a weekly boss' },
  { id: 'target-hit', name: 'On target', desc: 'Hit your section target on a boss' },
  { id: 'streak-7', name: 'Seven straight', desc: '7-day streak' },
  { id: 'streak-30', name: 'Thirty straight', desc: '30-day streak' },
  { id: 'redo-10', name: 'Fixer', desc: 'Clear 10 missed questions' },
  { id: 'redo-50', name: 'Closer', desc: 'Clear 50 missed questions' },
  { id: 'first-4', name: 'Independent', desc: 'Reach Level 4 on any skill' },
  { id: 'logic-3', name: 'Logician', desc: 'Every Logic Toolbox skill at Level 3+' },
  { id: 'speed-10', name: 'Perfect round', desc: '10/10 in a speed round' },
  { id: 'quests-all', name: 'Full board', desc: 'Finish all three daily quests' },
  { id: 'rank-5', name: 'Rank 5', desc: 'Reach Rank 5' },
  { id: 'rank-10', name: 'Rank 10', desc: 'Reach Rank 10' },
  { id: 'pt-target', name: 'Target score', desc: 'Score your target on a practice test' },
];
export function earnedBadges(st, ref = today()) {
  const out = [];
  const cleared = st.errors.filter(e => e.resolved).length;
  const s = streak(activeDays(st), ref).days;
  const r = rankOf(totalXP(st)).rank;
  if (st.bosses.length) out.push('first-boss');
  if (st.bosses.some(b => b.won)) out.push('boss-win');
  if (st.bosses.some(b => b.correct / b.total >= st.settings.bossTarget)) out.push('target-hit');
  if (s >= 7) out.push('streak-7');
  if (s >= 30) out.push('streak-30');
  if (cleared >= 10) out.push('redo-10');
  if (cleared >= 50) out.push('redo-50');
  if (SKILLS.some(x => st.skills[x.id].level >= 4)) out.push('first-4');
  if (SKILLS.filter(x => x.area === 'logic').every(x => st.skills[x.id].level >= 3)) out.push('logic-3');
  if (st.xp.some(x => x.kind === 'speed' && x.perfect)) out.push('speed-10');
  if (st.xp.some(x => x.kind === 'allQuests')) out.push('quests-all');
  if (r >= 5) out.push('rank-5');
  if (r >= 10) out.push('rank-10');
  if (st.tests.some(t => +t.score >= +st.settings.targetScore)) out.push('pt-target');
  return out;
}
