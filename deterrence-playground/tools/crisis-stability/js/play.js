// Play mode, "Posture duel": the DOM side of js/duel.js. Everything here is a notional game on the
// Kent & Thaler model; the calculator's state is left untouched while you play.
import { newDuel, allocate, respond, BUYS, TYPES, BUDGET, ROUNDS, SCORE } from './duel.js';

const $ = id => document.getElementById(id);
const f2 = v => v.toFixed(2), pct = v => Math.round(v * 100) + '%', int = v => Math.round(v).toLocaleString();
const ROWS = [
  ['nf', 'Fixed launchers', int], ['mf', 'Warheads per fixed launcher', v => v.toFixed(1)], ['ns', 'Survivable launchers', int],
  ['alert', 'Alert rate', pct], ['hard', 'Hardening', pct], ['de', 'Damage expectancy', pct],
];
const ACTIONS = {
  wait: ['Wait', 'Keep forces as they are and ride out the crisis.'],
  standdown: ['Stand down', `Lower your alert by 10 points to reassure B. Costs ${SCORE.blink} points of standing.`],
  strike: ['Strike first', 'Launch a counterforce strike now. The duel ends in war.'],
};
let st = null, buys = null, onHash = () => {};
const warheads = p => p.nf * p.mf + p.ns * p.ms;

export function playSeed() { return st ? st.seed : null; }

function start(seed) {
  st = newDuel(seed);
  buys = { L: 1, S: 2, C: 1, I: 1 };
  onHash();
  render();
}

// ---- Rendering ----
function render() {
  const over = st.phase === 'over';
  $('d-year').textContent = over ? 'Duel over' : `Year ${st.phase === 'crisis' ? st.round : st.round + 1} of ${ROUNDS}`;
  $('d-score').textContent = Math.round(st.score);
  $('d-seed').textContent = st.seed;
  renderPostures();
  renderCrisis();
  renderLog();
  renderBudget();
  $('d-debrief').hidden = !over;
  if (over) renderDebrief();
}

function renderPostures() {
  const v = st.view, e = v.eB;
  const est = k => `${ROWS.find(r => r[0] === k)[2](e.est[k])} <small>(${ROWS.find(r => r[0] === k)[2](e.lo[k])}–${ROWS.find(r => r[0] === k)[2](e.hi[k])})</small>`;
  const wEst = warheads(e.est), wLo = e.lo.nf * e.lo.mf + e.lo.ns * e.est.ms, wHi = e.hi.nf * e.hi.mf + e.hi.ns * e.est.ms;
  $('d-post').innerHTML = ROWS.map(([k, n, f]) => `<tr><th scope="row">${n}</th><td class="num ca">${f(st.A[k])}</td><td class="num cb">${est(k)}</td></tr>`).join('') +
    `<tr class="tot"><th scope="row">Warheads</th><td class="num ca">${int(warheads(st.A))}</td><td class="num cb">${int(wEst)} <small>(${int(wLo)}–${int(wHi)})</small></td></tr>`;
  $('d-idx').textContent = f2(v.aView.index);
  $('d-ratios').innerHTML = `Your break-even <b class="num ca">${f2(v.aView.rA)}</b> · B's break-even as you estimate it <b class="num cb">${f2(v.aView.rB)}</b>`;
  $('d-costs').innerHTML = `If war came now, by your estimate: striking first costs you <b class="num">${f2(v.aView.c1A)}</b>; being struck first costs you <b class="num">${f2(v.aView.c2A)}</b>.`;
}

function renderCrisis() {
  const box = $('d-crisis');
  const c = st.phase === 'crisis' ? st.rec.crisis : null;
  box.hidden = !c;
  if (!c) return;
  const v = st.view;
  const adv = { strike: 'Your threat gauge is above your break-even. A Kent and Thaler leader would strike first.',
    standdown: 'Your intelligence read puts B close to its break-even. Your advisers suggest standing down.',
    wait: 'Your threat gauge is below your break-even, and B looks short of its own. Your advisers suggest waiting.' }[c.adviceA];
  box.innerHTML = `<p class="eyebrow">Year ${st.round}: crisis <span class="notional">notional</span></p>
    <p class="d-sev">Crisis severity <b class="num">${f2(c.sev)}</b>. Each leader now weighs the chance of being struck against its break-even ratio.</p>
    <div class="d-gauges">
      ${gauge('Your sense of threat', c.fearA, v.aView.rA, 'Your break-even', 'ca')}
      ${gauge('B\'s fear (intelligence read)', c.bFearEst, c.bRatioEst, 'B\'s break-even (read)', 'cb', c.bSd)}
    </div>
    <p class="fine">${adv} A leader strikes when its sense of threat passes its break-even. B acts on its own estimate of your forces, which may be wrong.</p>
    <div class="d-acts">${Object.entries(ACTIONS).map(([k, [n, d]]) => `<button type="button" class="btn${k === 'wait' ? ' solid' : ''}" data-a="${k}"><b>${n}</b><small>${d}</small></button>`).join('')}</div>`;
  box.querySelectorAll('button').forEach(b => b.onclick = () => { respond(st, b.dataset.a); render(); flash(st.phase === 'over' ? 'd-debrief' : 'd-postcard'); });
}

/** A horizontal bar: threat (filled) against a break-even marker, scale 0–1.2. */
function gauge(label, val, mark, markLabel, cls, sd) {
  const x = v => Math.max(0, Math.min(100, v / 1.2 * 100));
  const band = sd ? `<i class="g-band" style="left:${x(val - 1.645 * sd)}%;width:${x(val + 1.645 * sd) - x(val - 1.645 * sd)}%"></i>` : '';
  return `<div class="gauge"><div class="g-h"><span>${label}</span><b class="num">${f2(val)}${sd ? ` ± ${f2(1.645 * sd)}` : ''}</b></div>
    <div class="g-bar ${cls}" role="img" aria-label="${label} ${f2(val)} against ${markLabel} ${f2(mark)}">${band}<i class="g-fill" style="width:${x(val)}%"></i><i class="g-mark" style="left:${x(mark)}%"></i></div>
    <div class="g-f"><span>${markLabel} <b class="num">${f2(mark)}</b></span></div></div>`;
}

function renderLog() {
  $('d-log').innerHTML = st.log.slice().reverse().map(r => {
    const b = r.buysA, buys = ['L', 'S', 'C', 'I'].filter(k => b[k]).map(k => `${BUYS[k].n.toLowerCase()} ${b[k]}`).join(', ') || 'nothing';
    const c = r.crisis;
    const out = !c ? 'Quiet year.' : c.war ? (st.war.first === 'A' ? 'Crisis: you struck first. War.' : 'Crisis: B struck first. War.')
      : `Crisis (severity ${f2(c.sev)}): you chose to ${ACTIONS[c.action][0].toLowerCase()}; peace held${c.leverage ? `, standing ${c.leverage > 0 ? '+' : ''}${c.leverage.toFixed(1)}` : ''}.`;
    return `<li><b>Year ${r.round}.</b> Points: ${buys}. Index as you saw it ${f2(r.aIndex)}. ${out}</li>`;
  }).join('') || '<li>No years played yet. Spend your budget and end the year.</li>';
}

function renderBudget() {
  const used = Object.values(buys).reduce((a, x) => a + x, 0), left = BUDGET - used, live = st.phase === 'budget';
  $('d-left').textContent = `${left} of ${BUDGET} points left`;
  Object.keys(BUYS).forEach(k => {
    $('d-n-' + k).textContent = buys[k];
    $('d-m-' + k).disabled = !live || buys[k] <= 0;
    $('d-p-' + k).disabled = !live || left <= 0;
  });
  $('d-end').disabled = !live;
  $('d-end').textContent = st.phase === 'crisis' ? 'Answer the crisis first' : st.phase === 'over' ? 'Duel over' : `End year ${st.round + 1}`;
}

function renderDebrief() {
  const w = st.war, T = TYPES[st.typeB];
  const outcome = !w ? `Peace held for all ${ROUNDS} years.` : w.first === 'A'
    ? `You struck first in year ${w.round}. War cost you ${f2(w.costA)} and B ${f2(w.costB)} on the report's scale (0 is no damage, 1.0 total loss).`
    : `B struck first in year ${w.round}. War cost you ${f2(w.costA)} and B ${f2(w.costB)} on the report's scale.`;
  const eB = st.view.eB.est;
  $('d-db-text').innerHTML = `<p><b>${outcome}</b> Final score <b class="num">${Math.round(st.score)}</b>.</p>
    <p>Side B was ${/^[AEIOU]/.test(T.n) ? 'an' : 'a'} <b>${T.n.toLowerCase()}</b>: it ${T.d}.</p>`;
  $('d-db-post').innerHTML = ROWS.map(([k, n, f]) => `<tr><th scope="row">${n}</th><td class="num ca">${f(st.A[k])}</td><td class="num cb">${f(st.B[k])}</td><td class="num">${f(eB[k])}</td></tr>`).join('') +
    `<tr class="tot"><th scope="row">Warheads</th><td class="num ca">${int(warheads(st.A))}</td><td class="num cb">${int(warheads(st.B))}</td><td class="num">${int(warheads(eB))}</td></tr>`;
  drawTrack($('d-track'));
  const close = st.log.filter(r => r.crisis && r.crisis.margin !== undefined).sort((a, b) => a.crisis.margin - b.crisis.margin).slice(0, 3);
  $('d-close').innerHTML = close.map(r => {
    const c = r.crisis;
    return `<li><b>Year ${r.round}</b> (severity ${f2(c.sev)}, you chose to ${ACTIONS[c.action][0].toLowerCase()}): B's fear <b class="num">${f2(c.fearB)}</b> against its break-even <b class="num">${f2(c.rBseen)}</b>, as it saw your forces. ${c.margin < 0 ? 'B struck.' : `Margin ${f2(c.margin)}.`}</li>`;
  }).join('') || '<li>No crisis went to B\'s decision.</li>';
}

/** True index against the index each side perceived, year by year. */
function drawTrack(svg) {
  const W = Math.max(300, Math.round(svg.clientWidth || 560)), H = 210, L = 38, R = 12, Tm = 12, B = 30, n = ROUNDS;
  const x = i => L + (W - L - R) * (i - 1) / (n - 1), y = v => Tm + (H - Tm - B) * (1 - v);
  const line = (k, cls) => `<path class="tk ${cls}" d="${st.log.map((r, i) => `${i ? 'L' : 'M'}${x(r.round).toFixed(1)},${y(r[k]).toFixed(1)}`).join('')}"/>` +
    st.log.map(r => `<circle class="tkd ${cls}" cx="${x(r.round).toFixed(1)}" cy="${y(r[k]).toFixed(1)}" r="3"/>`).join('');
  const grid = [0, 0.25, 0.5, 0.75, 1].map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax-t" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v.toFixed(2)}</text>`).join('');
  const xs = Array.from({ length: n }, (_, i) => `<text class="ax-t" x="${x(i + 1)}" y="${H - 12}" text-anchor="middle">${i + 1}</text>`).join('');
  const cr = st.log.filter(r => r.crisis).map(r => `<rect class="tk-cr${r.crisis.war ? ' war' : ''}" x="${x(r.round) - 7}" y="${Tm}" width="14" height="${H - Tm - B}"/>`).join('');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `<rect class="plotbg" x="${L}" y="${Tm}" width="${W - L - R}" height="${H - Tm - B}"/>${grid}${cr}${xs}` +
    `<text class="ax-l" x="${(L + W - R) / 2}" y="${H}" text-anchor="middle">Year (shaded: crisis; red: war)</text>` +
    line('trueIndex', 'tk-true') + line('aIndex', 'tk-a') + line('bIndex', 'tk-b');
}

function flash(id) {
  const el = $(id);
  if (!el) return;
  el.classList.remove('fx-flash'); void el.offsetWidth; el.classList.add('fx-flash');
}

// ---- Mount ----
export function mountPlay({ seed, onEnter, onExit, hash }) {
  onHash = hash;
  const setMode = play => {
    document.querySelector('main.layout').classList.toggle('playing', play);
    $('mode').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', (b.dataset.m === 'play') === play));
    if (play) { if (!st) start(seed || rand()); else onHash(); onEnter(); } else { onExit(); }
  };
  $('mode').querySelectorAll('button').forEach(b => b.onclick = () => setMode(b.dataset.m === 'play'));
  $('d-buys').innerHTML = Object.entries(BUYS).map(([k, b]) => `<div class="d-buy">
      <div class="d-buy-t"><b>${b.n}</b><small>${b.d}</small></div>
      <div class="d-step"><button type="button" class="btn" id="d-m-${k}" aria-label="One less point on ${b.n}">−</button><output id="d-n-${k}" class="num" aria-live="polite">0</output><button type="button" class="btn" id="d-p-${k}" aria-label="One more point on ${b.n}">+</button></div>
    </div>`).join('');
  Object.keys(BUYS).forEach(k => {
    $('d-m-' + k).onclick = () => { buys[k] = Math.max(0, buys[k] - 1); renderBudget(); };
    $('d-p-' + k).onclick = () => { buys[k]++; renderBudget(); };
  });
  $('d-end').onclick = () => { if (st.phase !== 'budget') return; allocate(st, buys); render(); flash(st.phase === 'crisis' ? 'd-crisis' : st.phase === 'over' ? 'd-debrief' : 'd-postcard'); };
  $('d-new').onclick = () => start(rand());
  $('d-replay').onclick = () => start(st.seed);
  $('d-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(location.href); $('d-copy').textContent = 'Link copied'; } catch { $('d-copy').textContent = 'Copy failed'; }
    setTimeout(() => { $('d-copy').textContent = 'Copy link'; }, 1600);
  };
  if (seed) setMode(true);
  let rz = null;
  addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (st && st.phase === 'over') drawTrack($('d-track')); }, 120); });
}
const rand = () => 1 + Math.floor(Math.random() * 999999);
