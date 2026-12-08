// Nuclear Entanglement, Play mode: the war phase by phase. DOM only; the game logic is in js/play.js.
// Hero per action: the committed phase column lands first, then the new indicators arrive row by row.
import { CATS, CHANNELS, PHASES } from './model.js';
import { G0, newWar, commit, effect, project, belief, hotlinesLeft, outcome, debrief } from './play.js';
import { pct, el, frame, axes } from './ui.js';
import { replay } from './fxkit.js';
import { shake } from '../../../shared/js/motion.js';

const PH = ['opening', 'widening', 'sustained', 'late'];
const pts = x => Math.round(x * 100);
const READS = [['calm', 'Calm'], ['tense', 'Tense'], ['danger', 'Dangerous']];
const SEV = ['calm', 'watch', 'alarm'];
const randSeed = () => 1 + Math.floor(Math.random() * 99999);

export function mountPlay(stage, panel, onHash) {
  const projText = x => `If you strike these every phase to the end: effect ${pts(x)} (objective ${pts(W.objective)}, stretch ${pts(W.objective + G0.stretch)}).`;
  let W = null, pick = null, landed = -1;
  const start = seed => { W = newWar(seed); pick = { strikes: {}, hotline: false, exclude: false, read: null }; landed = -1; render(); onHash(); };

  function render() {
    stage.innerHTML = `${W.over ? debriefCard() : ''}
      <div class="card fig" id="pl-board"><div class="fig-h"><p class="eyebrow">${W.over ? 'Your campaign' : `Orders for phase ${W.t + 1} of 4, ${PH[W.t]}`}</p>
        <p class="fine">${W.over ? 'Bars show damage to each category.' : 'Pick the categories to strike this phase. Earlier phases are locked.'} Nuclear roles are intelligence estimates with 90% ranges <span class="notional">notional</span></p></div>
        ${board()}${W.over ? '' : orders()}</div>
      <div class="card fig"><div class="fig-h"><p class="eyebrow">What you can see of the target</p><p class="fine">Indicators are noisy. Some show things that did not happen; some changes go unseen.</p></div>
        <div id="pl-log">${log()}</div></div>`;
    panel.innerHTML = status();
    wire();
    if (W.phases.length - 1 > landed) {          // a phase just landed: column first, then its indicators
      const t = W.phases.length - 1; landed = t;
      stage.querySelectorAll(`.pl-c[data-t="${t}"]`).forEach((c, i) => replay(c, 'fx-hit', i * 40));
      stage.querySelectorAll('#pl-log .ph-new li').forEach((li, i) => li.style.setProperty('--i', i + 3));
      if (W.nuclear) shake(panel.querySelector('.status'));
    }
  }

  function board() {
    const B = belief(W);
    const head = `<div class="pl-h"></div>${PH.map((p, t) => `<div class="pl-h ph${t === W.t && !W.over ? ' now' : ''}">Phase ${t + 1}<span>${p}</span></div>`).join('')}`;
    const rows = CATS.map((c, i) => {
      const b = B[i], lo = Math.max(0, b.est - b.bar), hi = Math.min(1, b.est + b.bar);
      const cells = PH.map((_, t) => {
        if (t < W.phases.length) {
          const on = W.plan[c.id][t], dmg = W.phases[t].D[c.id];
          return `<div class="pl-c past" data-t="${t}" aria-label="${c.short}, phase ${t + 1}: ${on ? 'struck' : 'not struck'}, damage ${pct(dmg)}" role="img"><span class="pl-strike">${on ? 'Strike' : '·'}</span><span class="pl-bar" style="width:${(dmg * 100).toFixed(1)}%"></span><span class="pl-d num">${dmg > 0.005 ? pct(dmg) : ''}</span></div>`;
        }
        if (t === W.t && !W.over) {
          const on = !!pick.strikes[c.id];
          return `<button type="button" class="pl-c" data-c="${c.id}" aria-pressed="${on}" aria-label="${c.short}, phase ${t + 1}: ${on ? 'strike' : 'no strike'}"><span class="pl-strike">${on ? 'Strike' : '·'}</span></button>`;
        }
        return `<div class="pl-c future" aria-hidden="true"></div>`;
      }).join('');
      return `<div class="pl-r"><p class="pl-n">${c.name}
        <span class="pl-meta"><span class="pill" title="This war's conventional value of the category">value ${pts(W.v[i])}</span>
        <span class="rb" title="Estimated nuclear role ${pct(b.est)}, 90% range ${pct(lo)} to ${pct(hi)}"><i style="left:${lo * 100}%;width:${(hi - lo) * 100}%"></i><b style="left:${b.est * 100}%"></b></span>
        <span class="rtxt num">role ${pct(b.est)} ± ${pts(b.bar)}</span></span></p>${cells}</div>`;
    }).join('');
    return `<div class="planner play-board" role="group" aria-label="Strike board">${head}${rows}</div>`;
  }

  function orders() {
    const left = hotlinesLeft(W), proj = project(W, pick.strikes, pick);
    return `<div class="orders">
      <label class="tg"><input type="checkbox" id="pl-hot" ${pick.hotline ? 'checked' : ''} ${left ? '' : 'disabled'}><span class="sw"></span><span class="t">Send a hotline message (${left} of ${G0.hotlineMax} left)
        <small>Explain this phase’s strikes to the target’s leaders. Cuts misinterpreted warning and ambiguity, and may talk an alerted target down. Costs ${pts(G0.hotlineCost)} points of conventional effect.</small></span></label>
      <label class="tg"><input type="checkbox" id="pl-ex" ${W.excl || pick.exclude ? 'checked' : ''} ${W.excl ? 'disabled' : ''}><span class="sw"></span><span class="t">${W.excl ? `Exclusions declared in phase ${W.exclAt + 1}` : 'Declare strike exclusions'}
        <small>Leave the nuclear-serving share of every category off the target list for the rest of the war, and say so. Damage you do from now on spares 70% of that share: less risk, and you give up 70% of that share’s conventional value. Damage already done still counts in full. Cannot be undone.</small></span></label>
      <div class="rd" role="group" aria-label="Your read of this phase’s danger"><span class="fine">Your read of the danger this phase (optional, shown in the debrief):</span>
        <span class="seg">${READS.map(([v, t]) => `<button type="button" data-read="${v}" aria-pressed="${pick.read === v}">${t}</button>`).join('')}</span></div>
      <div class="go"><p class="fine num" id="pl-proj">${projText(proj)}</p>
        <button type="button" class="btn solid" id="pl-go">Commit phase ${W.t + 1}</button></div></div>`;
  }

  function log() {
    if (!W.phases.length) return `<p class="fine">Nothing yet. After each phase you will see the target’s readiness, movements, statements and any warning shots, and how it answered strikes on each category.</p>`;
    return W.phases.map((ph, t) => ({ ph, t })).reverse().map(({ ph, t }) => {
      const sig = Object.entries(ph.sig || {}).map(([id, z]) => `${CATS.find(c => c.id === id).short}: ${z > 0.6 ? 'sharp' : z > 0.35 ? 'measured' : 'muted'}`);
      const items = ph.used ? [`<li class="sev-alarm"><i></i>The target used a nuclear weapon at the end of phase ${t + 1}. The war has gone nuclear.</li>`]
        : [...ph.ind.map(x => `<li class="sev-${SEV[x.sev]}"><i></i>${x.text}</li>`),
          ...(sig.length ? [`<li class="sev-calm"><i></i>Its response to your strikes, by category: ${sig.join('; ')}.</li>`] : [])];
      return `<div class="ph-log${t === W.phases.length - 1 ? ' ph-new' : ''}"><p class="ph-t">After phase ${t + 1}${ph.used ? '' : ': no nuclear use'}</p><ul>${items.join('')}</ul></div>`;
    }).join('');
  }

  function status() {
    const eff = effect(W, W.phases.length - 1), o = outcome(W);
    const s = W.nuclear ? 'bad' : W.over ? (o.win ? 'good' : 'warn') : 'warn';
    const head = W.nuclear ? 'Nuclear use' : W.over ? (o.stretched ? 'Stretch objective met' : o.win ? 'Objective met, no nuclear use' : 'No nuclear use, objective missed') : `Phase ${W.t + 1} of 4`;
    const tr = W.brief;
    return `<div class="sec"><p class="eyebrow">War ${W.seed}</p>
      <div class="status" data-s="${s}" aria-live="polite"><b class="ttl">${head}</b><span>${W.over ? `Score ${o.score > 0 ? '+' : '−'}${Math.abs(o.score)}.` : 'The chance of nuclear use is hidden. Read the indicators.'}</span></div>
      <dl class="readout"><dt>Conventional effect so far</dt><dd class="num">${pts(eff)} / ${pts(W.objective)} needed, ${pts(W.objective + G0.stretch)} stretch</dd></dl>
      <div class="obj"><span style="width:${Math.min(100, (eff / W.objective) * 100).toFixed(1)}%"></span></div>
      <p class="fine">With no nuclear use by the end of phase 4: stretch objective +${G0.score.stretch}, objective +${G0.score.win}, objective missed +${G0.score.held}. Nuclear use: ${'−' + Math.abs(G0.score.nuclear)}. At the end of each phase the game rolls for nuclear use from that phase’s hidden chance.</p></div>
      <div class="sec"><p class="eyebrow">Briefing on the target</p>
      <dl class="readout">
        <dt>Confidence in its second strike</dt><dd>${G0.survNames[tr.si]}</dd>
        <dt>Damage-limitation doctrine</dt><dd>${tr.dlDoc ? 'likely' : 'unlikely'}</dd>
        <dt>Alert posture at the start</dt><dd>${tr.alert0 ? 'high' : 'routine'}</dd></dl>
      <p class="fine">Each line is right more often than not, but not always <span class="notional">notional</span>. A target that doubts its second strike reads gaps in its picture as the worst case, reacts faster and turns pressure into use more readily.</p></div>
      <div class="sec"><p class="eyebrow">This war</p><div class="plan-actions">
        <button type="button" class="btn sm" id="pl-replay">Replay same war</button><button type="button" class="btn sm" id="pl-new">New war</button></div>
        <p class="fine">The war number is in the address bar. The same war with the same orders plays out the same way.</p></div>`;
  }

  function debriefCard() {
    const R = debrief(W), o = R.out, n = W.phases.length, tr = W.traits, b = W.brief;
    const rows = [['Confidence in its second strike', G0.survNames[b.si], G0.survNames[tr.si]], ['Damage-limitation doctrine', b.dlDoc ? 'likely' : 'unlikely', tr.dlDoc ? 'yes' : 'no'],
      ['Alert posture at the start', b.alert0 ? 'high' : 'routine', tr.alert0 ? 'high' : 'routine'], ['Rhetoric', '–', tr.loud ? 'loud whatever the danger' : 'tracks the danger'],
      ...CATS.map((c, i) => [`Nuclear role: ${c.short}`, `${pct(W.est[i])} ± ${pts(1.65 * G0.nErr)}`, pct(tr.n[i])])];
    const reacts = W.phases.flatMap((ph, t) => ph.react.map(r => `phase ${t + 1}: ${{ alert: 'raised its alert', disperse: 'dispersed its forces', delegate: 'pre-delegated launch authority', 'stand down': 'stood down a level of alert', recall: 'took back delegated authority' }[r]}`));
    const cum = R.pCum[n - 1], quietCum = 1 - R.quietP.reduce((s, p) => s * (1 - p), 1);
    const mix = (k, v) => `background:color-mix(in srgb, var(${CHANNELS.find(c => c.id === k).col}) ${Math.round(v * 70)}%, transparent)`;
    return `<div class="card fig debrief"><div class="fig-h"><p class="eyebrow">Debrief: war ${W.seed}</p><p class="fine">Everything that was hidden. <span class="notional">notional</span></p></div>
      <p class="db-head"><b>${W.nuclear ? `The target used nuclear weapons in phase ${n}.` : o.stretched ? 'You met the stretch objective without nuclear use.' : o.win ? 'You met the objective without nuclear use.' : 'No nuclear use, but you missed the objective.'}</b>
        Conventional effect ${pts(o.eff)} against ${pts(W.objective)} needed. The real chance of nuclear use over the phases played was ${pct(cum)}. The same war without entangled strikes: ${pct(R.base[n - 1])}. Your plan against a target that never reacted: ${pct(quietCum)}.</p>
      <svg id="pl-curve" class="lines" role="img" aria-label="Real chance of nuclear use per phase, against the briefing's estimate and your reads"></svg>
      <div class="legend"><span class="lg"><i style="background:var(--bad)"></i>Real chance this phase (the roll had to come in under it)</span><span class="lg"><i class="dia"></i>What the briefing implied</span><span class="lg"><i class="dot"></i>Your read</span><span class="lg"><i class="tick"></i>The roll</span></div>
      <div class="db-grid"><div><p class="eyebrow">Briefing against the truth</p><div class="tablewrap"><table class="db-t"><thead><tr><th></th><th>Briefing</th><th>Truth</th></tr></thead><tbody>
        ${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td><b>${r[2]}</b></td></tr>`).join('')}</tbody></table></div>
        <p class="fine">What the target did: ${reacts.length ? reacts.join('; ') : 'nothing you could have seen'}.</p></div>
      <div><p class="eyebrow">Which strikes drove which channel</p><div class="tablewrap"><table class="db-t drive"><thead><tr><th></th>${CHANNELS.map(c => `<th title="${c.name}">${c.term}</th>`).join('')}</tr></thead><tbody>
        ${R.drive.map(r => `<tr><td>${r.short}</td>${CHANNELS.map(c => `<td class="num" style="${mix(c.id, r[c.id])}">${r[c.id] > 0.005 ? pct(r[c.id]) : ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        <p class="fine">Each cell is the category’s share of that channel’s pressure over the war. ${tr.dlDoc ? '' : 'The target had no damage-limitation doctrine, so that channel stayed shut.'}</p></div></div></div>`;
  }

  function drawCurve() {
    const svg = stage.querySelector('#pl-curve'); if (!svg) return;
    const R = debrief(W), n = W.phases.length, narrow = (svg.clientWidth || 700) < 560;
    const ymax = Math.max(0.1, ...W.phases.map(p => p.p), ...R.briefP, ...R.readP.filter(x => x != null)) * 1.25;
    const F = frame(svg, { W: narrow ? 360 : 720, H: 230, m: { l: 44, r: 12, t: 12, b: 34 }, x: [0, PHASES], y: [0, ymax] });
    const { g, sx, sy } = F, bw = (sx(1) - sx(0)) * 0.42;
    W.phases.forEach((ph, t) => {
      const cx = sx(t + 0.5);
      el('rect', { x: cx - bw / 2, y: sy(ph.p), width: bw, height: sy(0) - sy(ph.p), class: 'db-bar' + (ph.used ? ' used' : '') }, g);
      el('text', { x: cx, y: sy(ph.p) - 5, 'text-anchor': 'middle', class: 'tk' }, g, pct(ph.p));
      if (ph.roll <= ymax) el('line', { x1: cx - bw / 2 - 6, x2: cx + bw / 2 + 6, y1: sy(ph.roll), y2: sy(ph.roll), class: 'db-roll' }, g);
      else el('text', { x: cx, y: sy(ymax) + 10, 'text-anchor': 'middle', class: 'db-roll-up' }, g, `roll ${ph.roll.toFixed(2)} ↑`);
      const bp = R.briefP[t]; el('path', { d: `M${cx + bw / 2 + 12} ${sy(bp) - 5}l5 5l-5 5l-5 -5z`, class: 'db-brief' }, g);
      if (R.readP[t] != null) el('circle', { cx: cx - bw / 2 - 12, cy: sy(R.readP[t]), r: 5, class: 'db-read' }, g);
    });
    for (let t = n; t < PHASES; t++) el('text', { x: sx(t + 0.5), y: sy(0) - 8, 'text-anchor': 'middle', class: 'tk' }, g, 'not played');
    axes(F, { yt: [0, ymax / 2, ymax].map(v => +v.toFixed(2)), yf: v => pct(v) });
    const a = g.querySelector('.axis');
    PH.forEach((_, i) => el('text', { x: sx(i + 0.5), y: 230 - 12, 'text-anchor': 'middle' }, a, `Phase ${i + 1}`));
  }

  function wire() {
    const q = s => stage.querySelector(s);
    stage.querySelectorAll('button.pl-c').forEach(b => b.addEventListener('click', () => { pick.strikes[b.dataset.c] = pick.strikes[b.dataset.c] ? 0 : 1; refreshOrders(b); }));
    q('#pl-hot')?.addEventListener('change', e => { pick.hotline = e.target.checked; refreshOrders(); });
    q('#pl-ex')?.addEventListener('change', e => { pick.exclude = e.target.checked; refreshOrders(); });
    stage.querySelectorAll('[data-read]').forEach(b => b.addEventListener('click', () => {
      pick.read = pick.read === b.dataset.read ? null : b.dataset.read;
      stage.querySelectorAll('[data-read]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.read === pick.read)));
    }));
    q('#pl-go')?.addEventListener('click', () => {
      commit(W, pick);
      pick = { strikes: { ...pick.strikes }, hotline: false, exclude: false, read: null };   // keep the strike set as a default
      render();
      (W.over ? stage.querySelector('.debrief') : stage.querySelector('#pl-log'))?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    });
    panel.querySelector('#pl-replay').addEventListener('click', () => start(W.seed));
    panel.querySelector('#pl-new').addEventListener('click', () => start(randSeed()));
    drawCurve();
  }
  // Toggling a strike only changes that cell and the projection, so the board does not jump.
  function refreshOrders(btn) {
    if (btn) { const on = !!pick.strikes[btn.dataset.c]; btn.setAttribute('aria-pressed', String(on)); btn.querySelector('.pl-strike').textContent = on ? 'Strike' : '·'; }
    stage.querySelector('#pl-proj').textContent = projText(project(W, pick.strikes, pick));
  }

  return {
    start: seed => start(seed || randSeed()),
    seed: () => W?.seed,
    redraw: () => { if (W) drawCurve(); },
  };
}
