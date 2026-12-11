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
  return { version: 1, skills, attempts: [], sessions: [], tests: [], errors: [] };
}

// Merge a loaded state with the current skill list (new skills get defaults).
export function normalize(st) {
  const base = emptyState();
  if (!st || typeof st !== 'object') return base;
  for (const k of ['attempts', 'sessions', 'tests', 'errors']) base[k] = Array.isArray(st[k]) ? st[k] : [];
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
