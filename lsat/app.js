import { LEVELS, AXES, AREAS, FOUNDATIONS, SKILLS, FLAWS, ERROR_TYPES, DISTINCTIONS, TRANSLATIONS, DRILL_C, DRILL_N } from './data.js';
import { emptyState, normalize, canRaise, setLevel, skillAccuracy, priorities, nextAction, parseResults, parseTutorState, today, daysAgo, addDays, REVIEW_DAYS } from './logic.js';

const KEY = 'lsat-dash-v1';
let S = load();
const byId = Object.fromEntries(SKILLS.map(s => [s.id, s]));
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));
const pct = x => x == null ? '—' : Math.round(x * 100) + '%';
const fmtT = s => s == null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function load() { try { return normalize(JSON.parse(localStorage.getItem(KEY))); } catch { return emptyState(); } }
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 2600);
}
const levelBadge = l => `<span class="lvl l${l}" title="${esc(LEVELS[l])}">${l}/5</span>`;
const skillOptions = (sel, area) => SKILLS.filter(s => !area || s.area === area).map(s =>
  `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(AREAS.find(a => a.id === s.area).name.split(' ').map(w => w[0]).join(''))} · ${esc(s.name)}</option>`).join('');

// ---------- Tabs ----------
const TABS = ['overview', 'curriculum', 'tutor', 'progress', 'errors', 'study'];
let tutorSkill = null;
function show(tab) {
  if (!TABS.includes(tab)) tab = 'overview';
  for (const b of $$('nav button')) b.setAttribute('aria-selected', b.dataset.tab === tab);
  for (const t of TABS) $('#tab-' + t).hidden = t !== tab;
  RENDER[tab]();
  if (location.hash.slice(1) !== tab) history.replaceState(null, '', '#' + tab);
}
$$('nav button').forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
window.addEventListener('hashchange', () => show(location.hash.slice(1)));

// ---------- Overview ----------
function renderOverview() {
  const P = priorities(S);
  const top = P[0];
  const sk = S.skills[top.skill.id];
  const due = P.filter(p => p.due);
  const wk = S.sessions.filter(x => daysAgo(x.date) < 7);
  const wkAtt = S.attempts.filter(x => daysAgo(x.date) < 7);
  const mins = wk.reduce((a, x) => a + (+x.minutes || 0), 0);
  const openErr = S.errors.filter(e => !e.resolved).length;
  const errDue = S.errors.filter(e => !e.resolved && e.review && e.review <= today()).length;
  const baseline = S.attempts.length > 0 || S.sessions.length > 0;
  $('#tab-overview').innerHTML = `
    ${baseline ? '' : `<div class="card hero" style="margin-bottom:16px"><h3>Step 1 · Diagnostic baseline</h3>
      <p>Nothing logged yet, so every skill sits at 0 and the priorities below are just the curriculum order. Take one fresh <b>LR</b> section and one fresh <b>RC</b> section in LawHub (or an Adept LR set), blind-review them, then bring the results in on <a href="#study">Study &amp; Performance</a>. Use the <a href="#tutor">tutor</a> to place each skill's starting level.</p></div>`}
    <div class="grid g2">
      <div class="card hero">
        <h3>Next up</h3>
        <div class="row" style="justify-content:space-between"><div class="big">${esc(top.skill.name)}</div>${levelBadge(sk.level)}</div>
        <p class="muted small">${esc(AREAS.find(a => a.id === top.skill.area).name)} · ${esc(top.reasons.join(' · ') || 'curriculum order')}</p>
        <p>${esc(nextAction(top.skill, sk.level))}</p>
        <div class="row">
          <a class="btn" href="${top.skill.links[0][1]}" target="_blank" rel="noopener">Open LawHub guide</a>
          <button class="btn ghost" data-tutor="${top.skill.id}">Tutor this</button>
          <button class="btn ghost" data-card="${top.skill.id}">Checklist</button>
        </div>
      </div>
      <div class="card">
        <h3>This week</h3>
        <div class="grid g3" style="grid-template-columns:repeat(4,1fr)">
          <div class="stat"><span class="k">Minutes</span><span class="big">${mins}</span></div>
          <div class="stat"><span class="k">Questions</span><span class="big">${wkAtt.length + wk.reduce((a, x) => a + (+x.total || 0), 0)}</span></div>
          <div class="stat"><span class="k">Accuracy</span><span class="big">${pct(weekAcc(wk, wkAtt))}</span></div>
          <div class="stat"><span class="k">Open errors</span><span class="big">${openErr}</span></div>
        </div>
        ${errDue ? `<p><span class="pill red">${errDue} error${errDue > 1 ? 's' : ''} due to redo</span> <a href="#errors">Error Log</a></p>` : ''}
        ${due.length ? `<p class="small"><b>Reviews due:</b> ${due.map(p => `<a href="#" data-tutor-review="${p.skill.id}">${esc(p.skill.name)}</a>`).join(', ')}</p>` : '<p class="small muted">No spaced reviews due.</p>'}
      </div>
    </div>
    <div class="card" style="margin-top:16px">
      <h3>Priority queue <span class="tag-adapt">Tutor adaptation</span></h3>
      <div class="scroll"><table><thead><tr><th>#</th><th>Skill</th><th>Level</th><th>Why</th><th>Do next</th><th></th></tr></thead><tbody>
      ${P.slice(0, 8).map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.skill.name)}<div class="small muted">${esc(AREAS.find(a => a.id === p.skill.area).name)}</div></td><td>${levelBadge(S.skills[p.skill.id].level)}</td><td class="small">${esc(p.reasons.join(' · ') || '—')}</td><td class="small">${esc(nextAction(p.skill, S.skills[p.skill.id].level))}</td><td><button class="btn ghost" data-tutor="${p.skill.id}">Tutor</button></td></tr>`).join('')}
      </tbody></table></div>
      <p class="note">Score = 3 × levels below 4 + 2 × open misses (14 days) + up to 6 for low accuracy (30 days, 4+ questions) + 3 if a spaced review is due + 1 for conditional-logic skills below Level 3.</p>
    </div>
    <div class="card" style="margin-top:16px"><h3>The daily loop</h3>
      <ol class="steps"><li>Take the top skill above.</li><li>Read the LawHub guide and the checklist.</li><li>Socratic tutor session; paste its STATE block back.</li><li>Official practice in LawHub or Adept LR.</li><li>Import the results; log every miss in the Error Log with <i>why</i> and a fix.</li><li>Reassess the level (it only goes up with evidence).</li></ol></div>`;
}
function weekAcc(sessions, atts) {
  let c = atts.filter(a => a.correct).length, n = atts.length;
  for (const s of sessions) if (+s.total) { c += +s.correct || 0; n += +s.total; }
  return n ? c / n : null;
}

// ---------- Curriculum ----------
let curArea = 'lr', curQuery = '';
function renderCurriculum() {
  const list = SKILLS.filter(s => s.area === curArea && (!curQuery || (s.name + ' ' + (s.aliases || []).join(' ')).toLowerCase().includes(curQuery)));
  $('#tab-curriculum').innerHTML = `
    <div class="row" style="margin-bottom:14px">
      ${AREAS.map(a => `<button class="btn ${a.id === curArea ? '' : 'ghost'}" data-area="${a.id}">${esc(a.name)}</button>`).join('')}
      <input id="cq" placeholder="Search skills…" value="${esc(curQuery)}" style="margin-left:auto;min-width:200px" aria-label="Search skills">
    </div>
    <div class="card" style="margin-bottom:16px"><h3>Foundations</h3><div class="row small">${FOUNDATIONS[curArea].map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${esc(t)}</a>`).join(' · ')}</div></div>
    <div class="grid g2">${list.map(skillCard).join('')}</div>
    ${curArea === 'logic' ? translationTable() : ''}
    <div class="card" style="margin-top:16px"><h3>Distinctions to keep separate</h3><table><tbody>${DISTINCTIONS.map(([a, b]) => `<tr><td><b>${esc(a)}</b></td><td>${esc(b)}</td></tr>`).join('')}</tbody></table></div>`;
  const q = $('#cq');
  q.addEventListener('input', e => { curQuery = e.target.value.toLowerCase(); const pos = e.target.selectionStart; renderCurriculum(); const n = $('#cq'); n.focus(); n.setSelectionRange(pos, pos); });
}
function skillCard(s) {
  const sk = S.skills[s.id];
  const acc = skillAccuracy(S.attempts, s.id, 3650);
  const errs = S.errors.filter(e => e.skill === s.id);
  const lastEv = sk.evidence.slice(-3).reverse();
  return `<div class="card skillcard" id="card-${s.id}">
    <header><h3 style="margin:0">${esc(s.name)}</h3>${levelBadge(sk.level)}</header>
    <p class="small muted" style="margin:4px 0 8px">${esc(LEVELS[sk.level])}${sk.nextReview ? ` · review ${sk.nextReview}` : ''}${acc.n ? ` · ${acc.c}/${acc.n} official (${pct(acc.acc)})` : ''}${errs.length ? ` · ${errs.length} logged miss${errs.length > 1 ? 'es' : ''}` : ''}${s.skippable ? ' · <span class="pill">skip-and-return OK</span>' : ''}</p>
    <div class="links">${s.links.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">↗ ${esc(t)}</a>`).join('')}</div>
    ${s.evidence ? `<p class="small"><b>Mastery evidence:</b> ${esc(s.evidence)}<br><b>Frequent error:</b> ${esc(s.error)}</p>` : ''}
    <details><summary>Checklist</summary><ol class="steps">${s.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
    <b class="small">Traps</b><ul class="traps small">${s.traps.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>
    ${lastEv.length ? `<details><summary>Evidence (${sk.evidence.length})</summary><ul class="small">${lastEv.map(e => `<li>${e.date} · ${esc(e.kind)} · <span class="${e.result === 'pass' ? 'ok' : e.result === 'fail' ? 'bad' : ''}">${esc(e.result)}</span> ${esc(e.note || '')}</li>`).join('')}</ul></details>` : ''}
    <div class="row" style="margin-top:10px"><button class="btn ghost" data-tutor="${s.id}">Tutor this</button><button class="btn ghost" data-evidence="${s.id}">Log evidence / set level</button></div>
    <div class="evform" id="ev-${s.id}" hidden></div>
  </div>`;
}
function translationTable() {
  return `<div class="card" style="margin-top:16px"><h3>LawHub translation guide</h3><div class="scroll"><table><thead><tr><th>Language</th><th>Translation</th><th>Contrapositive</th></tr></thead><tbody>
  ${[['If X, then Y', 'X → Y', '¬Y → ¬X'], ['X if Y', 'Y → X', '¬X → ¬Y'], ['X only if Y', 'X → Y', '¬Y → ¬X'], ['Only X are Y', 'Y → X', '¬X → ¬Y'], ['Any X is Y', 'X → Y', '¬Y → ¬X'], ['Every X is Y', 'X → Y', '¬Y → ¬X'], ['No X is Y', 'X → ¬Y', 'Y → ¬X'], ['X cannot be Y', 'X → ¬Y', 'Y → ¬X'], ['Without X, there can be no Y', 'Y → X', '¬X → ¬Y'], ['X requires Y', 'X → Y', '¬Y → ¬X'], ['In order for X to be true, Y must be true', 'X → Y', '¬Y → ¬X'], ['X depends on Y', 'X → Y', '¬Y → ¬X'], ['X happens whenever Y happens', 'Y → X', '¬X → ¬Y'], ['No X unless Y', 'X → Y', '¬Y → ¬X']]
    .map(r => `<tr><td>${esc(r[0])}</td><td><code>${esc(r[1])}</code></td><td><code>${esc(r[2])}</code></td></tr>`).join('')}
  </tbody></table></div><p class="small">Ask: <b>what is required for what?</b> The required condition is necessary and goes on the right. Only the original and its contrapositive are guaranteed; the converse and inverse are not.</p></div>`;
}
function evidenceForm(id) {
  const box = $('#ev-' + id); if (!box) return;
  if (!box.hidden) { box.hidden = true; return; }
  const sk = S.skills[id];
  box.hidden = false;
  box.innerHTML = `<div class="note"><span class="tag-adapt">Tutor adaptation</span> Levels go up only with evidence: 2+ passing checks since the last change; Level 4 needs a pass on official questions; Level 5 needs a teach-back.</div>
   <div class="row" style="margin-top:8px">
    <label>Kind<select name="kind"><option value="official">Official questions (LawHub / Adept)</option><option value="tutor">Tutor session</option><option value="drill">Drill</option><option value="teach">Teach-back / edge case</option><option value="self">Self-check</option></select></label>
    <label>Result<select name="result"><option>pass</option><option>partial</option><option>fail</option></select></label>
    <label style="flex:1">Note<input name="note" placeholder="e.g. 6/7 untimed, PT 141 S2"></label>
   </div>
   <div class="row" style="margin-top:8px"><button class="btn" data-addev="${id}">Add evidence</button>
    <label class="inline">Set level <select name="lvl">${LEVELS.map((l, i) => `<option value="${i}" ${i === sk.level ? 'selected' : ''}>${i} · ${esc(l)}</option>`).join('')}</select></label>
    <button class="btn ghost" data-setlvl="${id}">Apply level</button></div>
   <p class="small bad" data-msg></p>`;
}
function addEvidence(id, ev) {
  S.skills[id].evidence.push({ date: today(), ...ev });
  const sk = S.skills[id];
  if (!sk.nextReview || ev.result === 'pass') sk.nextReview = addDays(today(), REVIEW_DAYS[sk.level]);
  if (ev.result === 'fail') sk.nextReview = addDays(today(), 1);
  save();
}
function tryLevel(id, to) {
  const sk = S.skills[id];
  const chk = canRaise(sk, to);
  if (!chk.ok) return chk.why;
  setLevel(sk, to); save(); return null;
}

// ---------- Tutor ----------
const SOCRATIC = `SOCRATIC TUTOR METHOD (adapted from Jane Street's agent_skills/socratic-tutor, github.com/janestreet/agent_skills)
Teach mainly by asking questions that make me reason, predict and explain, not by lecturing.
- Ask ONE question at a time, then stop and wait. No hints, sample answers or teaching after the question.
- Prefer questions that make me: predict an outcome, explain why, find the flaw in a plausible-but-wrong claim, apply an idea to a new case, or connect two ideas.
- When I'm wrong, don't give the answer. Ask a narrower question that exposes the contradiction. Explain directly only after 2-3 failed attempts, then re-test the same idea from a different angle.
- When I'm right, sometimes play devil's advocate ("are you sure? what about X?").
- Short explanations (a few sentences) only for genuinely new material I couldn't derive, then back to questions.
- Be strict. Levels are earned: raise a level only after 2+ independent checks, at least one unprompted recall (not right after being told). A vague or partly right answer is not correct; probe. Don't credit me with insights I didn't state. No flattery: "Not quite — why would X happen if Y were true?" beats "Great try!".
- Interleave spaced review: re-test earlier skills without warning; if I fail, lower the level.
- Level 5 requires handling an edge case or adversarial question AND explaining it well enough to teach it.
Levels: 0 unaware · 1 heard of it · 2 can follow along · 3 can do with help · 4 can do independently · 5 can teach it / handle edge cases.
Render the skill map as ASCII bars (█ ░) after every level change or when I say "show progress".
My commands: "show progress", "harder" / "easier", "just tell me" (answer directly for this one question only), "save state".`;

function tutorPrompt(id, mode) {
  const s = byId[id], sk = S.skills[id];
  const misses = S.errors.filter(e => e.skill === id).slice(-6);
  const acc = skillAccuracy(S.attempts, id, 60);
  const dueIds = priorities(S).filter(p => p.due && p.skill.id !== id).map(p => p.skill.id).slice(0, 4);
  const related = DISTINCTIONS.filter(([a]) => a.toLowerCase().split(/vs\.?/).some(part => s.name.toLowerCase().includes(part.trim().split(' ')[0]) && part.trim().length > 3));
  const modeText = {
    teach: `MODE: TEACH. Focus skill: ${s.name} [${id}], currently Level ${sk.level}/5.${sk.level === 0 && !sk.evidence.length ? ' Start with a 3-5 question diagnostic (easy to hard, one at a time, no teaching until it is done) to place my real level, then show the map and start teaching.' : ' Start by checking what I remember (one cold-recall question), then continue the teaching loop.'} Break the skill into its subskills from the checklist below.`,
    review: `MODE: SPACED REVIEW. Without warning or hints, re-test these skills with 1-2 questions each: ${[id, ...dueIds].map(x => byId[x].name + ' [' + x + ']').join(', ')}. Lower a level if I fail.`,
    final: `MODE: FINAL ASSESSMENT for ${AREAS.find(a => a.id === s.area).name}. Ask a mixed assessment: at least one question per skill below at Level 3 or higher in this area, plus one integrative problem. Grade strictly.`,
  }[mode];
  const map = SKILLS.filter(x => mode === 'final' ? x.area === s.area : true).map(x => `${x.id.padEnd(20)} ${'█'.repeat(S.skills[x.id].level)}${'░'.repeat(5 - S.skills[x.id].level)} ${S.skills[x.id].level}/5  ${x.name}`).join('\n');
  return `You are my LSAT tutor for this session.

${SOCRATIC}

LSAT SOURCE RULES
- LawHub (LSAC) is the authority. The checklist and traps below summarize LawHub's lesson for this question type; teach to them, and if you disagree, say so and tell me to check the LawHub lesson: ${s.links.map(l => l[1]).join(' ')}
- Questions you write must be labeled "Tutor-created example". Don't reproduce official LSAT questions from memory. Tutor-created examples can earn at most Level 3; Level 4 needs my results on official questions, which I report separately.
- Use LSAT-style stimuli: short arguments with five answer choices (A–E) when testing a question type.

${modeText}

FOCUS SKILL: ${s.name} (${AREAS.find(a => a.id === s.area).name})
Checklist (LawHub):
${s.steps.map((x, i) => `${i + 1}. ${x}`).join('\n')}
Common wrong answers / traps: ${s.traps.join('; ')}
${s.evidence ? `Mastery evidence: ${s.evidence}. Frequent error: ${s.error}.` : ''}
${related.length ? 'Keep separate: ' + related.map(([a, b]) => `${a} — ${b}`).join(' ') : ''}

MY DATA
Official-question accuracy on this skill (60 days): ${acc.n ? `${acc.c}/${acc.n}` : 'no data yet'}
Recent mistakes on this skill: ${misses.length ? misses.map(e => `[${e.etype}${e.flaw ? '; ' + e.flaw : ''}] ${e.why}`).join(' / ') : 'none logged'}
Notes: ${sk.notes || '—'}

My current skill map:
${map}

SAVE STATE
When I say "save state", or when we finish, output this block exactly (plain text, one line per skill you actually tested, ids from the map above; result = pass, partial or fail; kind = tutor, or teach for a passed teach-back/edge case):
LSAT-STATE v1
skill: <id> | level: <0-5> | result: <pass|partial|fail> | kind: <tutor|teach> | evidence: <one line: what I did>
misconception: <id> | <one line>
next: <one line: what to do next>
END`;
}

function renderTutor() {
  const P = priorities(S);
  tutorSkill = tutorSkill || P[0].skill.id;
  $('#tab-tutor').innerHTML = `
  <div class="grid g2">
    <div class="card hero">
      <h3>1 · Build the session</h3>
      <div class="row"><label style="flex:1">Skill<select id="tSkill">${skillOptions(tutorSkill)}</select></label>
      <label>Mode<select id="tMode"><option value="teach">Teach</option><option value="review">Spaced review</option><option value="final">Final assessment (area)</option></select></label></div>
      <p class="small muted">Copies a prompt with the Socratic method, the LawHub checklist, your skill map and your logged mistakes. Paste it into a new chat in Claude or ChatGPT.</p>
      <div class="row"><button class="btn" id="tCopy">Copy tutor prompt</button><a class="btn ghost" href="https://claude.ai/new" target="_blank" rel="noopener">Open Claude</a><a class="btn ghost" href="https://chatgpt.com/" target="_blank" rel="noopener">Open ChatGPT</a></div>
      <details style="margin-top:10px"><summary class="small">Preview prompt</summary><textarea id="tPrev" readonly style="min-height:260px"></textarea></details>
    </div>
    <div class="card">
      <h3>2 · Bring the result back</h3>
      <p class="small muted">At the end, type <b>save state</b> in the chat and paste the LSAT-STATE block here.</p>
      <textarea id="tIn" placeholder="LSAT-STATE v1&#10;skill: lr-flaw | level: 3 | result: pass | kind: tutor | evidence: ...&#10;END"></textarea>
      <div class="row" style="margin-top:8px"><button class="btn" id="tParse">Read block</button></div>
      <div id="tOut"></div>
    </div>
  </div>
  <div class="card" style="margin-top:16px" id="drill"></div>`;
  const upd = () => { tutorSkill = $('#tSkill').value; $('#tPrev').value = tutorPrompt(tutorSkill, $('#tMode').value); };
  $('#tSkill').addEventListener('change', upd); $('#tMode').addEventListener('change', upd); upd();
  $('#tCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('#tPrev').value); toast('Prompt copied — paste it into a new chat'); }
    catch { $('#tPrev').closest('details').open = true; $('#tPrev').select(); toast('Select-all and copy the preview'); }
  });
  $('#tParse').addEventListener('click', () => {
    const r = parseTutorState($('#tIn').value);
    if (!r.skills.length && !r.misconceptions.length) { $('#tOut').innerHTML = `<p class="bad small">No "skill: … | level: …" lines found. Ask the tutor to "save state" again in the exact format.</p>`; return; }
    $('#tOut').innerHTML = `<table style="margin-top:10px"><thead><tr><th>Skill</th><th>Now</th><th>Tutor says</th><th>Result</th><th>Apply?</th></tr></thead><tbody>
      ${r.skills.map((x, i) => { const cur = S.skills[x.id].level; const cap = x.level >= 4 && !S.skills[x.id].evidence.some(e => e.kind === 'official' && e.result === 'pass'); return `<tr><td>${esc(byId[x.id].name)}<div class="small muted">${esc(x.evidence)}</div></td><td>${levelBadge(cur)}</td><td>${levelBadge(x.level)}${cap ? '<div class="small" style="color:var(--warn)">needs official-question pass for 4+</div>' : ''}</td><td>${esc(x.result)}</td><td><input type="checkbox" data-ti="${i}" checked aria-label="apply"></td></tr>`; }).join('')}
      </tbody></table>
      ${r.misconceptions.length ? `<p class="small"><b>Misconceptions</b> (saved to skill notes): ${r.misconceptions.map(m => esc(byId[m.id].name + ': ' + m.text)).join(' · ')}</p>` : ''}
      ${r.next.length ? `<p class="small"><b>Next:</b> ${esc(r.next.join(' '))}</p>` : ''}
      ${r.unknown.length ? `<p class="small bad">Unknown skill ids ignored: ${esc(r.unknown.join(', '))}</p>` : ''}
      <button class="btn" id="tApply">Apply</button> <span class="small muted">Adds the evidence; raises a level only if the rules allow, otherwise records it and tells you what's missing.</span><div id="tMsg" class="small"></div>`;
    $('#tApply').addEventListener('click', () => {
      const msgs = [];
      r.skills.forEach((x, i) => {
        if (!$(`[data-ti="${i}"]`).checked) return;
        addEvidence(x.id, { kind: x.kind === 'teach' ? 'teach' : 'tutor', result: x.result, note: x.evidence });
        const cur = S.skills[x.id].level;
        let to = x.level;
        if (to >= 4 && !S.skills[x.id].evidence.some(e => e.kind === 'official' && e.result === 'pass')) to = Math.max(cur, 3);
        if (!S.skills[x.id].changedAt && to !== cur) { setLevel(S.skills[x.id], to); msgs.push(`${byId[x.id].name}: placed at ${to} (first diagnostic)`); }
        else if (to < cur) { setLevel(S.skills[x.id], to); msgs.push(`${byId[x.id].name}: lowered to ${to}`); }
        else if (to > cur) { const why = tryLevel(x.id, to); msgs.push(why ? `${byId[x.id].name}: stays ${cur} (${why.join('; ')})` : `${byId[x.id].name}: raised to ${to}`); }
      });
      for (const m of r.misconceptions) S.skills[m.id].notes = (S.skills[m.id].notes ? S.skills[m.id].notes + ' | ' : '') + m.text;
      save();
      $('#tMsg').innerHTML = msgs.length ? msgs.map(esc).join('<br>') : 'Evidence saved; no level changes.';
      toast('Tutor results saved');
    });
  });
  renderDrill();
}

// ---------- Conditional drill (Tutor-created examples from LawHub's translation table) ----------
let D = null;
const neg = x => x.startsWith('~') ? x.slice(1) : '~' + x;
function newDrillItem() {
  const tpl = TRANSLATIONS[Math.floor(Math.random() * TRANSLATIONS.length)];
  const pool = tpl.kind === 'c' ? DRILL_C : DRILL_N;
  const v = pool[Math.floor(Math.random() * pool.length)];
  let text = tpl.t.replace(/\{(\w+)\}/g, (_, k) => k === 'A1cap' ? 'A ' + v.A1 : v[k]);
  text = text[0].toUpperCase() + text.slice(1);
  return { tpl, v, text, step: 1 };
}
function sym(v, x) { return (x.startsWith('~') ? '¬' : '') + v[x.replace('~', '')]; }
function renderDrill() {
  if (!D) D = { n: 0, c: 0, item: newDrillItem(), log: {} };
  const { item } = D; const v = item.v;
  const opts = ['A', '~A', 'B', '~B'].map(x => `<option value="${x}">${esc(sym(v, x))}</option>`).join('');
  $('#drill').innerHTML = `<h3>Conditional translation drill <span class="tag-adapt">Tutor-created examples</span></h3>
   <p class="small muted">Built on LawHub's translation guide. ${D.n ? `Score ${D.c}/${D.n}.` : 'Translate the rule, then give its contrapositive.'} Symbols: <b>${esc(v.A)}</b>, <b>${esc(v.B)}</b>.</p>
   <div class="drill-q">“${esc(item.text)}”</div>
   <div class="arrowpick"><span>Rule:</span><select id="dl" aria-label="left side">${opts}</select><span>→</span><select id="dr" aria-label="right side">${opts}</select></div>
   <div class="arrowpick" style="margin-top:8px"><span>Contrapositive:</span><select id="cl" aria-label="contrapositive left">${opts}</select><span>→</span><select id="cr" aria-label="contrapositive right">${opts}</select></div>
   <div class="row" style="margin-top:10px"><button class="btn" id="dCheck">Check</button><button class="btn ghost" id="dNext">Skip</button>${D.n >= 5 ? `<button class="btn ghost" id="dLog">Log ${D.c}/${D.n} as evidence</button>` : ''}</div>
   <div id="dRes" style="margin-top:8px"></div>`;
  $('#dr').value = 'B'; $('#cl').value = '~B'; $('#cr').value = '~A';
  $('#dNext').addEventListener('click', () => { D.item = newDrillItem(); renderDrill(); });
  $('#dCheck').addEventListener('click', () => {
    const [L, R] = item.tpl.rule; const cL = neg(R), cR = neg(L);
    const ok1 = $('#dl').value === L && $('#dr').value === R;
    const ok2 = $('#cl').value === cL && $('#cr').value === cR;
    D.n++; if (ok1 && ok2) D.c++;
    const key = item.tpl.src; D.log[key] = D.log[key] || { n: 0, c: 0 }; D.log[key].n++; if (ok1 && ok2) D.log[key].c++;
    $('#dRes').innerHTML = `<p class="${ok1 && ok2 ? 'ok' : 'bad'}"><b>${ok1 && ok2 ? 'Correct.' : 'Not quite.'}</b> Pattern: <i>${esc(item.tpl.src)}</i> → <code>${esc(sym(v, L))} → ${esc(sym(v, R))}</code>; contrapositive <code>${esc(sym(v, cL))} → ${esc(sym(v, cR))}</code>.
      ${!ok1 ? (($('#dl').value === R && $('#dr').value === L) ? ' You reversed the arrow: ask <b>what is required for what?</b>' : '') : ''}
      ${ok1 && !ok2 ? ' Contrapositive: reverse AND negate both sides.' : ''}</p>
      <button class="btn" id="dGo">Next</button>`;
    $('#dCheck').disabled = true;
    $('#dGo').addEventListener('click', () => { D.item = newDrillItem(); renderDrill(); });
    $('#dGo').focus();
  });
  const lg = $('#dLog');
  if (lg) lg.addEventListener('click', () => {
    const acc = D.c / D.n;
    const detail = Object.entries(D.log).map(([k, x]) => `${k} ${x.c}/${x.n}`).join('; ');
    const result = acc >= 0.9 ? 'pass' : acc >= 0.7 ? 'partial' : 'fail';
    for (const id of ['lg-suff-nec', 'lg-contra']) addEvidence(id, { kind: 'drill', result, note: `Drill ${D.c}/${D.n}: ${detail}` });
    const map = { 'X if Y': 'lg-if', 'X happens whenever Y happens': 'lg-if', 'X only if Y': 'lg-onlyif', 'Only X are Y': 'lg-onlyif', 'No X unless Y': 'lg-unless' };
    const per = {};
    for (const [k, x] of Object.entries(D.log)) if (map[k]) { per[map[k]] = per[map[k]] || { n: 0, c: 0 }; per[map[k]].n += x.n; per[map[k]].c += x.c; }
    for (const [id, x] of Object.entries(per)) addEvidence(id, { kind: 'drill', result: x.c === x.n ? 'pass' : x.c / x.n >= 0.5 ? 'partial' : 'fail', note: `Drill ${x.c}/${x.n}` });
    toast('Drill logged as evidence'); D = null; renderDrill();
  });
}

// ---------- Progress ----------
function renderProgress() {
  const axisVals = AXES.map(a => { const ss = SKILLS.filter(s => s.axis === a.id); return ss.reduce((t, s) => t + S.skills[s.id].level, 0) / ss.length; });
  const overall = SKILLS.reduce((t, s) => t + S.skills[s.id].level, 0) / (SKILLS.length * 5);
  const top = priorities(S)[0].skill.id;
  const map = AREAS.map(a => {
    const ss = SKILLS.filter(s => s.area === a.id);
    const ov = ss.reduce((t, s) => t + S.skills[s.id].level, 0) / (ss.length * 5);
    const bar = (f, w) => '█'.repeat(Math.round(f * w)) + '░'.repeat(w - Math.round(f * w));
    return `Topic: ${a.name.padEnd(34)} overall: ${bar(ov, 10)} ${Math.round(ov * 100)}%\n${'-'.repeat(66)}\n` +
      ss.map(s => { const l = S.skills[s.id].level; const line = `${s.name.slice(0, 34).padEnd(36)}[${bar(l / 5, 10)}]  ${l}/5${l >= 4 ? '  * independent' : ''}${s.id === top ? '  <- current focus' : ''}`; return s.id === top ? `<span class="focus">${esc(line)}</span>` : esc(line); }).join('\n') + '\n';
  }).join('\n');
  $('#tab-progress').innerHTML = `<div class="radar-wrap">
    <div class="card" style="background:#000;border-left:0;padding:8px">${radar(axisVals)}</div>
    <div>
      <h2>Stats</h2>
      <div class="grid g3" style="grid-template-columns:repeat(3,1fr);margin-bottom:12px">
        <div class="stat"><span class="k">Overall</span><span class="big">${Math.round(overall * 100)}%</span></div>
        <div class="stat"><span class="k">At Level 4+</span><span class="big">${SKILLS.filter(s => S.skills[s.id].level >= 4).length}/${SKILLS.length}</span></div>
        <div class="stat"><span class="k">Max</span><span class="big">5</span></div>
      </div>
      <table><tbody>${AXES.map((a, i) => `<tr><td>${esc(a.name)}</td><td style="width:55%"><div style="height:10px;background:#222"><div style="height:10px;width:${axisVals[i] / 5 * 100}%;background:var(--red)"></div></div></td><td>${axisVals[i].toFixed(1)}/5</td></tr>`).join('')}</tbody></table>
      <p class="note"><span class="tag-adapt">Tutor adaptation</span> Each axis is the average level of its skills. Structure: conclusion, role, technique, disputes, match structure · Gaps &amp; Flaws: flaw, match flaw, necessary and sufficient assumption · Evaluate: strengthen/weaken, helpful to know, explain/resolve, principles · Inference: entailment, strongly supported · Conditional Logic: the Logic Toolbox skills · Reading: all RC skills.</p>
    </div></div>
    <div class="card" style="margin-top:16px"><h3>Skill map</h3><div class="map">${map}</div></div>`;
}
function radar(vals) {
  const W = 520, cx = 260, cy = 262, R = 180, n = vals.length;
  const pt = (i, r) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  const ring = r => Array.from({ length: n }, (_, i) => pt(i, r).join(',')).join(' ');
  const star = Array.from({ length: 24 }, (_, i) => { const a = i * Math.PI / 12; const r = i % 2 ? 228 : 250; return [cx + r * Math.cos(a), cy + r * Math.sin(a)].join(','); }).join(' ');
  const poly = vals.map((v, i) => pt(i, Math.max(0.15, v) / 5 * R).join(',')).join(' ');
  return `<svg viewBox="-120 -6 ${W + 240} ${W + 12}" role="img" aria-label="Mastery star chart: ${AXES.map((a, i) => `${a.name} ${vals[i].toFixed(1)} of 5`).join(', ')}">
   <polygon points="${star}" fill="#e5132b"/>
   <polygon points="${ring(R + 22)}" fill="#000" transform="rotate(4 ${cx} ${cy})"/>
   ${[1, 2, 3, 4, 5].map(k => `<polygon points="${ring(k / 5 * R)}" fill="none" stroke="${k === 5 ? '#fff' : '#3a3a3a'}" stroke-width="${k === 5 ? 2 : 1}"/>`).join('')}
   ${vals.map((_, i) => { const [x, y] = pt(i, R); return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="#3a3a3a"/>`; }).join('')}
   <polygon points="${poly}" fill="#e5132b" fill-opacity=".85" stroke="#fff" stroke-width="3" stroke-linejoin="miter"/>
   ${vals.map((v, i) => { const [x, y] = pt(i, R + 34); const anchor = Math.abs(x - cx) < 10 ? 'middle' : x > cx ? 'start' : 'end'; return `<g transform="translate(${x},${y})"><text text-anchor="${anchor}" dy="${y < cy - 100 ? -4 : y > cy + 100 ? 16 : 5}" font-family="Anton,Impact,sans-serif" font-size="19" fill="#fff" stroke="#000" stroke-width="5" paint-order="stroke" transform="skewX(-10)">${esc(AXES[i].name.toUpperCase())} ${v.toFixed(1)}</text></g>`; }).join('')}
  </svg>`;
}

// ---------- Error Log ----------
let errFilter = 'open';
function renderErrors() {
  const list = S.errors.filter(e => errFilter === 'all' || (errFilter === 'open' ? !e.resolved : errFilter === 'due' ? !e.resolved && e.review && e.review <= today() : e.skill === errFilter)).slice().reverse();
  const counts = {};
  for (const e of S.errors) counts[e.etype] = (counts[e.etype] || 0) + 1;
  const topTypes = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  $('#tab-errors').innerHTML = `<div class="grid g2">
   <div class="card hero"><h3>Log a miss</h3>
    <form id="errForm" class="grid" style="gap:8px">
     <div class="row"><label>Date<input type="date" name="date" value="${today()}"></label>
      <label>Source<select name="source"><option>LawHub</option><option>Adept LR</option><option>Tutor</option><option>Other</option></select></label>
      <label style="flex:1">Where<input name="ref" placeholder="PT 141 · S2 · Q14"></label></div>
     <label>Skill<select name="skill">${skillOptions('')}</select></label>
     <div class="row"><label style="flex:1">Why I missed it<select name="etype">${ERROR_TYPES.map(x => `<option>${esc(x)}</option>`).join('')}</select></label>
      <label style="flex:1">Flaw in the stimulus (if any)<select name="flaw"><option value="">—</option>${FLAWS.map(x => `<option>${esc(x)}</option>`).join('')}</select></label></div>
     <label>What I was thinking vs. what was right<textarea name="why" style="min-height:60px;font-family:inherit" placeholder="Picked C because it matched the topic; B was right because…"></textarea></label>
     <label>Fix / rule for next time<input name="fix" placeholder="Negate NA choices before picking"></label>
     <div class="row"><button class="btn" type="submit">Add to log</button><span class="small muted">Redo date is set 3 days out.</span></div>
    </form></div>
   <div class="card"><h3>Patterns</h3>
    ${topTypes.length ? `<table><tbody>${topTypes.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join('')}</tbody></table>` : '<p class="muted small">Nothing logged yet.</p>'}
    <h3 style="margin-top:12px">By skill</h3>
    ${errBySkill()}
   </div></div>
   <div class="card" style="margin-top:16px">
    <div class="row" style="margin-bottom:8px"><h3 style="margin:0">Log</h3>
     <select id="errF" style="margin-left:auto" aria-label="filter"><option value="open">Open</option><option value="due">Due to redo</option><option value="all">All</option>${skillOptions(errFilter)}</select></div>
    <div class="scroll"><table><thead><tr><th>Date</th><th>Where</th><th>Skill</th><th>Why</th><th>Fix</th><th>Redo</th><th></th></tr></thead><tbody>
    ${list.map(e => `<tr><td class="small">${e.date}<div class="muted">${esc(e.source)}</div></td><td class="small">${esc(e.ref)}</td><td>${esc(byId[e.skill]?.name || e.skill)}</td><td class="small"><b>${esc(e.etype)}</b>${e.flaw ? ` · ${esc(e.flaw)}` : ''}<div>${esc(e.why)}</div></td><td class="small">${esc(e.fix)}</td><td class="small">${e.resolved ? '<span class="pill ok">done</span>' : e.review <= today() ? `<span class="pill red">${e.review}</span>` : e.review}</td>
     <td>${e.resolved ? '' : `<button class="btn ghost" data-redo="${e.id}" title="Redid it correctly">Redid ✓</button> <button class="btn ghost" data-again="${e.id}" title="Missed it again">Again ✗</button>`} <button class="btn ghost" data-delerr="${e.id}" aria-label="delete">×</button></td></tr>`).join('') || '<tr><td colspan="7" class="muted">No entries.</td></tr>'}
    </tbody></table></div></div>`;
  $('#errF').value = errFilter;
  $('#errF').addEventListener('change', e => { errFilter = e.target.value; renderErrors(); });
  $('#errForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    S.errors.push({ id: uid(), ...f, review: addDays(f.date, 3), resolved: false, tries: 0 });
    save(); toast('Miss logged'); renderErrors();
  });
}
function errBySkill() {
  const c = {}; for (const e of S.errors.filter(e => !e.resolved)) c[e.skill] = (c[e.skill] || 0) + 1;
  const r = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 6);
  return r.length ? `<table><tbody>${r.map(([k, v]) => `<tr><td>${esc(byId[k]?.name || k)}</td><td>${v} open</td></tr>`).join('')}</tbody></table>` : '<p class="muted small">—</p>';
}

// ---------- Study & Performance ----------
let pending = null;
function renderStudy() {
  const byWeek = {};
  for (const a of S.attempts) { const w = weekOf(a.date); byWeek[w] = byWeek[w] || { n: 0, c: 0 }; byWeek[w].n++; if (a.correct) byWeek[w].c++; }
  for (const s of S.sessions) if (+s.total) { const w = weekOf(s.date); byWeek[w] = byWeek[w] || { n: 0, c: 0 }; byWeek[w].n += +s.total; byWeek[w].c += +s.correct || 0; }
  const weeks = Object.keys(byWeek).sort().slice(-12);
  const accRows = SKILLS.map(s => ({ s, ...skillAccuracy(S.attempts, s.id, 3650), r: skillAccuracy(S.attempts, s.id, 14) })).filter(x => x.n);
  $('#tab-study').innerHTML = `<div class="grid g2">
   <div class="card hero"><h3>Import results (Adept LR, LawHub)</h3>
    <p class="small muted">Copy the results or review page (select all → copy) and paste it here. The importer looks for a question type and a right/wrong mark on each question. Check the preview, fix any type it couldn't match, then import.</p>
    <div class="row"><label>Source<select id="iSrc"><option>Adept LR</option><option>LawHub</option><option>Other</option></select></label>
     <label>Section<select id="iArea"><option value="lr">Logical Reasoning</option><option value="rc">Reading Comprehension</option></select></label>
     <label>Date<input type="date" id="iDate" value="${today()}"></label>
     <label class="inline"><input type="checkbox" id="iTimed"> Timed</label></div>
    <textarea id="iText" placeholder="1. Flaw — Correct — 1:12&#10;2. Necessary Assumption — Incorrect — 2:05&#10;…or CSV / tab-separated with a type column and a result column"></textarea>
    <div class="row" style="margin-top:8px"><button class="btn" id="iParse">Preview</button><label class="inline"><input type="checkbox" id="iErr" checked> Add misses to the Error Log</label></div>
    <div id="iPrev"></div></div>
   <div class="card"><h3>Log a study session</h3>
    <form id="sForm" class="grid" style="gap:8px">
     <div class="row"><label>Date<input type="date" name="date" value="${today()}"></label><label>Minutes<input type="number" name="minutes" min="0" style="width:80px"></label>
      <label>Section<select name="section"><option>LR</option><option>RC</option><option>Logic</option><option>Mixed</option></select></label>
      <label>Source<select name="source"><option>LawHub</option><option>Adept LR</option><option>Tutor</option><option>Other</option></select></label></div>
     <div class="row"><label>Correct<input type="number" name="correct" min="0" style="width:70px"></label><label>Of<input type="number" name="total" min="0" style="width:70px"></label>
      <label class="inline"><input type="checkbox" name="timed"> Timed</label><label class="inline"><input type="checkbox" name="blind"> Blind-reviewed</label></div>
     <label>Note<input name="note"></label><div><button class="btn" type="submit">Add session</button></div></form>
    <h3 style="margin-top:14px">Practice test</h3>
    <form id="pForm" class="row"><label>Date<input type="date" name="date" value="${today()}"></label><label style="flex:1">Test<input name="name" placeholder="PrepTest 141"></label><label>Score<input type="number" name="score" min="120" max="180" style="width:80px"></label><label>Blind review<input type="number" name="br" min="120" max="180" style="width:80px"></label><button class="btn" type="submit">Add</button></form>
   </div></div>
   <div class="grid g2" style="margin-top:16px">
    <div class="card chart"><h3>Weekly accuracy</h3>${lineChart(weeks.map(w => [w.slice(5), byWeek[w].c / byWeek[w].n]), v => Math.round(v * 100) + '%', 0, 1)}</div>
    <div class="card chart"><h3>Practice tests</h3>${lineChart(S.tests.slice().sort((a, b) => a.date < b.date ? -1 : 1).map(t => [t.date.slice(5), +t.score]), v => v, 120, 180)}
     ${S.tests.length ? `<table class="small"><tbody>${S.tests.slice().reverse().map(t => `<tr><td>${t.date}</td><td>${esc(t.name)}</td><td>${t.score}${t.br ? ` · BR ${t.br}` : ''}</td><td><button class="btn ghost" data-deltest="${t.id}" aria-label="delete">×</button></td></tr>`).join('')}</tbody></table>` : ''}</div>
   </div>
   <div class="card" style="margin-top:16px"><h3>Accuracy by question type (imported questions)</h3>
    ${accRows.length ? `<div class="scroll"><table><thead><tr><th>Skill</th><th>All time</th><th>Last 14 days</th><th>Level</th></tr></thead><tbody>${accRows.sort((a, b) => a.acc - b.acc).map(x => `<tr><td>${esc(x.s.name)}</td><td>${x.c}/${x.n} · ${pct(x.acc)}</td><td>${x.r.n ? `${x.r.c}/${x.r.n} · ${pct(x.r.acc)}` : '—'}</td><td>${levelBadge(S.skills[x.s.id].level)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">Import a results page to see this.</p>'}</div>
   <div class="card" style="margin-top:16px"><h3>Session history</h3><div class="scroll"><table><thead><tr><th>Date</th><th>Min</th><th>Section</th><th>Source</th><th>Score</th><th>Flags</th><th>Note</th><th></th></tr></thead><tbody>
    ${S.sessions.slice().reverse().slice(0, 40).map(s => `<tr><td>${s.date}</td><td>${esc(s.minutes)}</td><td>${esc(s.section)}</td><td>${esc(s.source)}</td><td>${+s.total ? `${s.correct}/${s.total}` : '—'}</td><td class="small">${s.timed ? 'timed ' : ''}${s.blind ? 'BR' : ''}</td><td class="small">${esc(s.note)}</td><td><button class="btn ghost" data-delsess="${s.id}" aria-label="delete">×</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted">No sessions yet.</td></tr>'}
   </tbody></table></div></div>
   <div class="card" style="margin-top:16px"><h3>Data</h3><div class="row"><button class="btn ghost" id="undoImport" ${S.attempts.length ? '' : 'disabled'}>Undo last import</button><button class="btn ghost" id="resetAll">Reset everything</button></div><p class="small muted">${S.attempts.length} imported questions · ${S.sessions.length} sessions · ${S.errors.length} errors. Back up regularly; clearing browser data erases progress.</p></div>`;

  $('#iParse').addEventListener('click', () => {
    const rows = parseResults($('#iText').value, $('#iArea').value);
    pending = rows;
    if (!rows.length) { $('#iPrev').innerHTML = '<p class="bad small">Couldn\'t find any questions. Paste a sample into a message to Jon so the importer can be tuned to that layout, or use “Log a study session”.</p>'; return; }
    const area = $('#iArea').value;
    $('#iPrev').innerHTML = `<p class="small">${rows.length} questions · ${rows.filter(r => r.correct === true).length} right · ${rows.filter(r => r.correct === false).length} wrong · ${rows.filter(r => !r.skill).length} unmatched type · ${rows.filter(r => r.correct === null).length} unknown result</p>
     <div class="scroll" style="max-height:320px;overflow:auto"><table><thead><tr><th>Q</th><th>Type</th><th>Result</th><th>Time</th><th>Line</th></tr></thead><tbody>
     ${rows.map((r, i) => `<tr><td>${r.q ?? ''}</td><td><select data-ps="${i}"><option value="">— pick —</option>${skillOptions(r.skill, area)}${skillOptions(r.skill, 'logic')}</select></td><td><select data-pc="${i}"><option value="">?</option><option value="1" ${r.correct === true ? 'selected' : ''}>✓</option><option value="0" ${r.correct === false ? 'selected' : ''}>✗</option></select></td><td>${fmtT(r.time)}</td><td class="small muted">${esc(r.raw)}</td></tr>`).join('')}
     </tbody></table></div><button class="btn" id="iGo" style="margin-top:8px">Import</button>`;
    $('#iGo').addEventListener('click', () => {
      const batch = uid(), date = $('#iDate').value || today(), src = $('#iSrc').value, timed = $('#iTimed').checked;
      let n = 0, skipped = 0;
      pending.forEach((r, i) => {
        const skill = $(`[data-ps="${i}"]`).value, c = $(`[data-pc="${i}"]`).value;
        if (!skill || c === '') { skipped++; return; }
        S.attempts.push({ id: uid(), batch, date, source: src, q: r.q, skill, correct: c === '1', time: r.time, timed });
        if (c === '0' && $('#iErr').checked) S.errors.push({ id: uid(), date, source: src, ref: `${src} ${date}${r.q ? ' · Q' + r.q : ''}`, skill, etype: 'Concept gap', flaw: '', why: '(imported — fill in why)', fix: '', review: addDays(date, 3), resolved: false, tries: 0, batch });
        n++;
      });
      // official-question evidence per skill (pass ≥ 80%, fail < 50%)
      const per = {};
      for (const a of S.attempts.filter(a => a.batch === batch)) { per[a.skill] = per[a.skill] || { n: 0, c: 0 }; per[a.skill].n++; if (a.correct) per[a.skill].c++; }
      for (const [id, x] of Object.entries(per)) if (x.n >= 3) addEvidence(id, { kind: 'official', result: x.c / x.n >= 0.8 ? 'pass' : x.c / x.n < 0.5 ? 'fail' : 'partial', note: `${src} ${x.c}/${x.n}${timed ? ' timed' : ''}`, batch });
      save(); toast(`Imported ${n}${skipped ? `, skipped ${skipped} incomplete` : ''}`); pending = null; renderStudy();
    });
  });
  $('#sForm').addEventListener('submit', e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); S.sessions.push({ id: uid(), ...f, timed: !!f.timed, blind: !!f.blind }); save(); toast('Session saved'); renderStudy(); });
  $('#pForm').addEventListener('submit', e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); if (!f.score) return toast('Add a score'); S.tests.push({ id: uid(), ...f }); save(); toast('Test saved'); renderStudy(); });
  $('#undoImport').addEventListener('click', () => {
    const last = S.attempts[S.attempts.length - 1]?.batch; if (!last) return;
    const n = S.attempts.filter(a => a.batch === last).length;
    if (!confirm(`Remove the last import (${n} questions, its auto-added errors and evidence)?`)) return;
    S.attempts = S.attempts.filter(a => a.batch !== last); S.errors = S.errors.filter(e => e.batch !== last);
    for (const sk of Object.values(S.skills)) sk.evidence = sk.evidence.filter(e => e.batch !== last);
    save(); renderStudy();
  });
  $('#resetAll').addEventListener('click', () => { if (confirm('Erase ALL progress in this browser? Download a backup first if unsure.')) { S = emptyState(); save(); renderStudy(); } });
}
function weekOf(iso) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); }
function lineChart(pts, fmt, lo, hi) {
  if (!pts.length) return '<p class="muted small">No data yet.</p>';
  const W = 520, H = 200, p = 34;
  const x = i => p + (pts.length === 1 ? (W - 2 * p) / 2 : i * (W - 2 * p) / (pts.length - 1));
  const y = v => H - p - (v - lo) / (hi - lo) * (H - 2 * p);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(pts.map(q => `${q[0]}: ${fmt(q[1])}`).join(', '))}">
   ${[0, .5, 1].map(f => { const v = lo + f * (hi - lo); return `<line x1="${p}" x2="${W - p}" y1="${y(v)}" y2="${y(v)}" stroke="#2c2c30"/><text x="${p - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#a7a29a">${fmt(v)}</text>`; }).join('')}
   <polyline points="${pts.map((q, i) => `${x(i)},${y(q[1])}`).join(' ')}" fill="none" stroke="#e5132b" stroke-width="3"/>
   ${pts.map((q, i) => `<rect x="${x(i) - 5}" y="${y(q[1]) - 5}" width="10" height="10" fill="#fff" transform="rotate(45 ${x(i)} ${y(q[1])})"/><text x="${x(i)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#a7a29a">${esc(q[0])}</text>`).join('')}
  </svg>`;
}

// ---------- Global click handling ----------
document.addEventListener('click', e => {
  const t = e.target.closest('[data-tutor],[data-tutor-review],[data-card],[data-area],[data-evidence],[data-addev],[data-setlvl],[data-redo],[data-again],[data-delerr],[data-delsess],[data-deltest]');
  if (!t) return;
  const d = t.dataset;
  if (d.tutor) { tutorSkill = d.tutor; show('tutor'); }
  else if (d.tutorReview) { e.preventDefault(); tutorSkill = d.tutorReview; show('tutor'); $('#tMode').value = 'review'; $('#tMode').dispatchEvent(new Event('change')); }
  else if (d.card) { const s = byId[d.card]; curArea = s.area; curQuery = ''; show('curriculum'); const c = $('#card-' + d.card); c.querySelector('details').open = true; c.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  else if (d.area) { curArea = d.area; renderCurriculum(); }
  else if (d.evidence) evidenceForm(d.evidence);
  else if (d.addev) {
    const box = $('#ev-' + d.addev);
    addEvidence(d.addev, { kind: $('[name=kind]', box).value, result: $('[name=result]', box).value, note: $('[name=note]', box).value });
    toast('Evidence added'); renderCurriculum(); evidenceForm(d.addev);
  } else if (d.setlvl) {
    const box = $('#ev-' + d.setlvl); const to = +$('[name=lvl]', box).value;
    const why = tryLevel(d.setlvl, to);
    if (why) $('[data-msg]', box).textContent = 'Not yet: ' + why.join('; ') + '.';
    else { toast(`Level set to ${to}`); renderCurriculum(); }
  } else if (d.redo || d.again) {
    const er = S.errors.find(x => x.id === (d.redo || d.again)); er.tries = (er.tries || 0) + 1;
    if (d.redo) { er.resolved = true; } else { er.review = addDays(today(), 3); }
    save(); renderErrors();
  } else if (d.delerr) { if (confirm('Delete this entry?')) { S.errors = S.errors.filter(x => x.id !== d.delerr); save(); renderErrors(); } }
  else if (d.delsess) { S.sessions = S.sessions.filter(x => x.id !== d.delsess); save(); renderStudy(); }
  else if (d.deltest) { S.tests = S.tests.filter(x => x.id !== d.deltest); save(); renderStudy(); }
});

// ---------- Backup ----------
$('#exportBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `lsat-dashboard-${today()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$('#importFile').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!data.skills) throw new Error('not a dashboard backup');
    if (!confirm('Replace the progress in this browser with this backup?')) return;
    S = normalize(data); save(); show(location.hash.slice(1)); toast('Backup restored');
  } catch (err) { toast('Could not read that file: ' + err.message); }
  e.target.value = '';
});

const RENDER = { overview: renderOverview, curriculum: renderCurriculum, tutor: renderTutor, progress: renderProgress, errors: renderErrors, study: renderStudy };
show(location.hash.slice(1) || 'overview');
