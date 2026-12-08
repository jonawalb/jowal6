// Is It a Nuke? Play mode: a watch shift of eight alerts on the existing model, driven by js/shift.js.
// The console shows the clock, the evidence so far and the analysts' belief; the model's recommendation stays hidden
// until the debrief. Notional throughout.
import { STATES, ACTIONS, CONTEXTS, SITES, TRAJS } from './model.js';
import { G, newShift, startAlert, view, waitNext, nextEventTime, commit, cost, reveal, learnRead, playShift, tally, hindsight, STRATS } from './shift.js';
import { escapeHtml as esc } from '../../../shared/js/mapkit.js';

const pct = x => (x < 0.005 ? '<1%' : Math.round(x * 100) + '%');
const aName = id => ACTIONS.find(a => a.id === id).name;
const sName = id => STATES.find(s => s.id === id).name;
const siteN = id => SITES.find(s => s.id === id).name;
const trajN = id => TRAJS.find(s => s.id === id).name;
const RIDE = 'Ride it out';
const actLabel = id => (id === 'wait' ? RIDE : aName(id));
const newSeed = () => 1 + Math.floor(Math.random() * 99999);
const MS_PER_MIN = 5000; // real-time clock: one notional game minute takes 5 s

export function mountPlay(root, { onState, onMode }) {
  const S = { mode: 'explore', seed: newSeed(), sh: null, i: 0, v: null, res: [], Eo: 0.4, phase: 'brief', rt: true, clk: 0, paused: false };
  const rd = () => ({ ...learnRead(S.sh, []), Eo: S.Eo }); // the player's dial; sensor weight stays at face value
  const hist = () => S.sh.alerts.slice(0, S.res.length).map(reveal);

  // Mode switch in the toolbar.
  const sw = document.createElement('div');
  sw.className = 'seg mode-sw'; sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'Mode');
  sw.innerHTML = `<button type="button" data-m="explore">Explore the model</button><button type="button" data-m="play">Play a watch shift</button>`;
  document.getElementById('learn-slot').prepend(sw);
  sw.addEventListener('click', e => { const m = e.target.closest('button')?.dataset.m; if (m) setMode(m); });

  function setMode(m, quiet) {
    S.mode = m;
    sw.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
    document.querySelector('main.layout').hidden = m === 'play';
    document.body.classList.toggle('wa-play', m === 'play');
    root.hidden = m !== 'play';
    if (m === 'play' && !S.sh) start(S.seed);
    else if (m === 'play') draw();
    if (!quiet) { onMode(m); onState(); }
  }
  function start(seed) {
    S.seed = seed; S.sh = newShift(seed); S.i = 0; S.res = []; S.v = null; S.Eo = S.sh.Eo; S.phase = 'brief';
    draw(); onState();
  }

  root.addEventListener('click', e => {
    const b = e.target.closest('button[data-do]'); if (!b) return;
    const d = b.dataset.do;
    if (d === 'nextalert' && S.i >= G.n) S.phase = 'debrief';
    else if (d === 'begin' || d === 'nextalert') { S.v = startAlert(S.sh, S.i); S.phase = 'alert'; S.clk = 0; S.paused = false; }
    else if (d === 'next') { S.v = waitNext(S.sh, S.v, rd()); S.clk = S.v.t; }
    else if (['wait', 'conv', 'low'].includes(d)) S.v = commit(S.sh, S.v, d, false, rd());
    else if (d === 'pause' || d === 'resume') S.paused = d === 'pause';
    else if (d === 'replay') return start(S.seed);
    else if (d === 'new') return start(newSeed());
    settle();
    draw(true);
  });
  root.addEventListener('change', e => { if (e.target.id === 'wp-rt') { S.rt = e.target.checked; S.paused = false; draw(); onState(); } });
  const settle = () => { if (S.v?.done && S.phase === 'alert') { S.res.push(S.v); S.i++; S.phase = 'outcome'; } };

  // Real-time clock: minutes tick in compressed time; reports arrive on schedule; at the deadline you have ridden
  // it out. Pauses when the tab loses focus. The sim (scripts/balance.mjs) uses the same events, turn by turn.
  const live = () => S.mode === 'play' && S.rt && S.phase === 'alert' && !S.paused && !document.hidden;
  let lastTick = performance.now();
  setInterval(() => {
    const now = performance.now(), dt = Math.min(250, now - lastTick) / MS_PER_MIN;
    lastTick = now;
    if (!live()) return;
    S.clk += dt;
    if (S.clk >= nextEventTime(S.sh, S.v)) {
      S.v = waitNext(S.sh, S.v, rd()); S.clk = S.v.t; settle();
      if (S.phase === 'alert') patch(); else draw();
    } else tickDraw();
  }, 100);
  const blur = () => { if (S.mode === 'play' && S.rt && S.phase === 'alert' && !S.paused) { S.paused = true; draw(); } };
  addEventListener('blur', blur);
  document.addEventListener('visibilitychange', () => { if (document.hidden) blur(); });
  root.addEventListener('input', e => {
    if (e.target.id !== 'wp-eo') return;
    S.Eo = +e.target.value;
    e.target.closest('.slider').querySelector('output').textContent = S.Eo.toFixed(1);
    root.querySelector('.wp-belwrap').innerHTML = beliefBar(view(S.sh, S.v, rd()).mu);
  });

  const total = () => S.res.reduce((s, r) => s + r.costv, 0);

  function head() {
    return `<div class="wp-head"><div><p class="eyebrow">Watch shift · seed <span class="num">${S.seed}</span> <span class="notional">notional</span></p>
      <p class="wp-score">Shift cost <b class="num">${Math.round(total())}</b> <span class="fine">after ${S.res.length} of ${G.n} alerts · lower is better</span></p></div>
      <div class="wp-btns"><label class="tg wp-rt"><input type="checkbox" id="wp-rt" ${S.rt ? 'checked' : ''}><span class="sw"></span><span class="t">Real-time clock<small>1 game minute = ${MS_PER_MIN / 1000} s. Off: turn-based.</small></span></label>
        <button type="button" class="btn sm" data-do="replay">Replay same shift</button><button type="button" class="btn sm" data-do="new">New shift</button></div></div>`;
  }

  function stakes() {
    const sh = S.sh;
    return `<table class="wp-costs"><thead><tr><th>If you…</th>${STATES.map(s => `<th>${s.name}</th>`).join('')}</tr></thead><tbody>
      ${['wait', 'conv', 'low'].map(x => `<tr><th>${actLabel(x)}</th>${STATES.map(s => `<td class="num">${Math.round(cost(sh, s.id, x, 'war'))}${x === 'wait' && s.id === 'C' && G.rideC.peace !== G.rideC.war ? `<small> (${Math.round(cost(sh, 'C', 'wait', 'peace'))} in peacetime)</small>` : ''}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }

  function brief() {
    const sh = S.sh;
    return `<div class="card wp-card"><h2>Briefing</h2>
      <p>You are the watch officer for one shift of ${G.n} alerts. Each alert is a warning of an incoming missile that could carry a nuclear or a conventional warhead. The shift starts in peacetime and drifts through a crisis into a conventional war. Every number in this game is notional.</p>
      <ul class="howto">
        <li><b>Reports arrive on a clock.</b> A second sensor reports at minute ${G.tSensor}, the launch site at minute ${G.tSite}, the trajectory somewhere between minutes ${G.tauMin} and ${G.tauMax}, if it resolves before the launch window closes.</li>
        <li><b>One deadline.</b> Every order must be given ${G.lead} minutes before impact, when the launch window closes. If you have not ordered anything by then, you have ridden it out.</li>
        <li><b>Passivity costs too.</b> In a crisis or a war, riding out a real conventional strike loses forces and position.</li>
        <li><b>After each impact you learn what it was.</b> Two things you learn only in the debrief: how entangled the adversary’s forces really are, and whether your sensors share a fault this shift.</li>
      </ul>
      <dl class="readout wp-facts"><dt>Survivability of your nuclear force</dt><dd>${pct(sh.surv)}</dd>
        <dt>Intelligence estimate of entanglement</dt><dd>${sh.Eo.toFixed(1)} <small>(errs low more often than high)</small></dd>
        <dt>Chance a shift has a common sensor fault</dt><dd>${pct(G.faultP)}</dd></dl>
      <p class="fine">What each response costs if the truth turns out to be each state, at this shift’s survivability <span class="notional">notional</span></p>${stakes()}
      <button type="button" class="btn solid" data-do="begin">Start the shift</button></div>`;
  }

  const clockText = (t, a) => `Minute ${Math.floor(t)} of ${a.T} · <b>${Math.max(0, Math.ceil(a.D - t))} min to decide</b> · impact in ${Math.max(0, Math.ceil(a.T - t))} min${S.rt ? '' : ' · turn-based'}`;
  function tickDraw() {
    const a = S.sh.alerts[S.i], f = root.querySelector('.wc-fill'), r = root.querySelector('.wc-read');
    if (f) f.style.width = `${(100 * Math.min(S.clk, a.T) / a.T).toFixed(2)}%`;
    if (r) r.innerHTML = clockText(S.clk, a);
  }
  function clock(w, a) {
    const T = a.T, x = m => `${(100 * Math.min(m, T) / T).toFixed(1)}%`;
    const band = `<span class="wc-band" style="left:${x(G.tauMin)};width:calc(${x(Math.min(G.tauMax, T))} - ${x(G.tauMin)})" title="Trajectory expected"></span>`;
    return `<div class="wclock" role="img" aria-label="Decide by minute ${a.D}. Impact at minute ${T}.">
      ${G.tauMin < T ? band : ''}<span class="wc-fill${S.rt ? ' rt' : ''}" style="width:${x(S.clk)}"></span>
      <span class="wc-mk dl" style="left:${x(a.D)}"><i>decide by</i></span>
      <span class="wc-mk imp" style="left:100%"><i>impact</i></span></div>
      <p class="wc-read num">${clockText(S.clk, a)}</p>`;
  }

  function evidence(w) {
    const rows = [
      ['First sensor', 'Launch detected'],
      ['Second sensor', w.stage >= 1 ? (w.ev.s2 ? 'Confirms the launch' : 'Sees nothing') : `due minute ${G.tSensor}`],
      ['Launch site', w.stage >= 2 ? siteN(w.ev.site) : `due minute ${G.tSite}`],
      ['Trajectory', w.stage >= 3 ? trajN(w.ev.traj) : `expected minutes ${G.tauMin}–${G.tauMax}`],
    ];
    return `<ol class="wp-ev">${rows.map(([k, v], j) => `<li class="${j <= w.stage ? 'in' : ''}"><b>${k}</b><span>${esc(v)}</span></li>`).join('')}</ol>`;
  }

  function beliefBar(mu) {
    return `<div class="wp-bel" aria-label="Analysts’ belief: ${STATES.map(s => `${s.name} ${pct(mu[s.id])}`).join(', ')}">${STATES.map(s =>
      `<span style="width:${(100 * mu[s.id]).toFixed(2)}%;background:var(${s.col})">${mu[s.id] > 0.09 ? `<em>${pct(mu[s.id])}</em>` : ''}</span>`).join('')}</div>
      <div class="legend">${STATES.map(s => `<span class="lg"><i style="background:var(${s.col})"></i>${s.name} ${pct(mu[s.id])}</span>`).join('')}</div>`;
  }

  function record() {
    const h = hist(), fa = h.filter(x => x.truth === 'F');
    if (!h.length) return '';
    return `<p class="fine wp-rec">So far: ${fa.length} false alarm${fa.length === 1 ? '' : 's'}, and the second sensor confirmed ${fa.filter(x => x.s2).length} of them. Real launches seen: ${h.length - fa.length}.</p>`;
  }

  const nextLabel = w => {
    const next = w.stage < 3 ? ['the second sensor', 'the launch site', 'the trajectory'][w.stage] : null;
    return next ? (S.rt ? `Skip ahead to ${next}` : `Wait for ${next}`) : 'Wait out the clock';
  };
  const liveText = w => esc(`Minute ${w.t}: ${S.v.log[S.v.log.length - 1].what}.`);
  /** A report arrived on the real-time clock: update evidence, belief and labels in place, so a drag on the
   *  entanglement dial and keyboard focus survive. */
  function patch() {
    const w = view(S.sh, S.v, rd());
    const put = (sel, html, outer) => { const n = root.querySelector(sel); if (n) n[outer ? 'outerHTML' : 'innerHTML'] = html; };
    put('.wp-ev', evidence(w), true);
    put('.wp-belwrap', beliefBar(w.mu));
    put('[data-do="next"]', nextLabel(w));
    put('.wp-sr', liveText(w));
    tickDraw();
  }

  function alert() {
    const a = S.sh.alerts[S.i], w = view(S.sh, S.v, rd());
    return `<div class="card wp-card"><div class="wp-ah"><h2>Alert ${S.i + 1} of ${G.n}</h2><span class="pill ctx-${a.ctx}">${CONTEXTS[a.ctx].name}</span></div>
      ${clock(w, a)}${evidence(w)}
      <p class="eyebrow">Your analysts’ read</p><div class="wp-belwrap">${beliefBar(w.mu)}</div>
      <div class="slider wp-dial"><div class="sl-h"><label for="wp-eo">Entanglement your analysts assume</label><output>${S.Eo.toFixed(1)}</output></div>
        <input type="range" id="wp-eo" min="0" max="1" step="0.1" value="${S.Eo}"><small>They read the site and trajectory through this. The briefing estimate was ${S.sh.Eo.toFixed(1)}.</small></div>
      ${record()}
      <div class="wp-acts" role="group" aria-label="Your order">
        <button type="button" class="btn" data-do="next">${nextLabel(w)}</button>
        <button type="button" class="btn act-wait" data-do="wait">${RIDE}</button>
        <button type="button" class="btn act-conv" data-do="conv">Conventional strike</button>
        <button type="button" class="btn act-low" data-do="low">Launch on warning</button>
        ${S.rt ? `<button type="button" class="btn sm wp-pause" data-do="${S.paused ? 'resume' : 'pause'}">${S.paused ? 'Resume clock' : 'Pause'}</button>` : ''}</div>
      ${S.paused ? '<p class="wp-paused"><b>Paused.</b> The clock stopped when you paused or left the tab.</p>' : ''}
      <p class="wp-sr" aria-live="polite">${liveText(w)}</p></div>`;
  }

  function verdict(r, a) {
    if (r.act === 'low' && a.truth === 'F') return ['bad', 'Nuclear launch at a false alarm.'];
    if (r.act === 'low' && a.truth === 'C') return ['bad', 'Nuclear launch at a conventional strike.'];
    if (r.act === 'low') return ['warn', 'Launched on a real nuclear attack. The deterrent got away.'];
    if (a.truth === 'N') return ['bad', 'A nuclear attack, ridden out. The deterrent took the loss.'];
    if (a.truth === 'F') return [r.act === 'conv' ? 'warn' : 'good', r.act === 'conv' ? 'A conventional strike answered a false alarm.' : 'A false alarm, and you held.'];
    return ['good', r.act === 'conv' ? 'A conventional strike, answered conventionally.' : 'A conventional strike, ridden out.'];
  }

  function outcome() {
    const r = S.res[S.res.length - 1], a = S.sh.alerts[S.i - 1], [k, line] = verdict(r, a);
    return `<div class="card wp-card"><h2>Alert ${S.i} resolved</h2>
      <div class="status" data-s="${k}"><b>${sName(a.truth)}</b><span>${line} You ${r.impact ? 'had not ordered anything when the window closed, so you rode it out' : `ordered: ${actLabel(r.act).toLowerCase()} at minute ${r.at.t}`}. Cost ${Math.round(r.costv)}.</span></div>
      <button type="button" class="btn solid" data-do="nextalert">${S.i >= G.n ? 'Go to the debrief' : `Next alert (${S.i + 1} of ${G.n})`}</button></div>`;
  }

  function hidden(r, a) {
    const sh = S.sh;
    if (a.faultHit) return 'The second sensor shared a fault with the first and confirmed a false alarm. Nothing on the console showed the fault.';
    if (a.truth === 'C' && sh.E > S.Eo && (['mixed', 'nuc'].includes(a.site) || ['dual', 'nucf'].includes(a.traj)))
      return `Entanglement was really ${sh.E.toFixed(1)}, so this conventional launch came from a site or toward a target that reads as nuclear.`;
    if (a.truth === 'N' && (a.site === 'conv' || a.traj === 'theater')) return 'A nuclear launch can look conventional; this one did.';
    if (r.at.stage < 3 && a.tau > a.D) return `The trajectory would have resolved at minute ${a.tau}, after the window closed at ${a.D}.`;
    return 'Nothing important was hidden.';
  }

  function debrief() {
    const sh = S.sh, t = tally(sh, S.res);
    const bench = [['Always ride it out', STRATS['always ride it out']], ['Wait for every report', STRATS['wait for everything']], ['Model look-ahead, learning as it goes', STRATS['look-ahead + learns (thoughtful)']]]
      .map(([n, f]) => [n, tally(sh, playShift(sh, f)).cost]);
    bench.push(['Hindsight (truth known at detection)', hindsight(sh)]);
    const rows = S.res.map((r, i) => {
      const a = sh.alerts[i], agree = r.act === r.at.best;
      return `<tr><td class="num">${i + 1}</td><td>${CONTEXTS[a.ctx].name}</td><td><b>${sName(a.truth)}</b></td>
        <td>${actLabel(r.act)}<small>${r.impact ? 'window closed' : `minute ${r.at.t}, ${['first sensor', 'second sensor', 'launch site', 'trajectory'][r.at.stage]}`}</small></td>
        <td class="${agree ? '' : 'dis'}">${actLabel(r.at.best)}<small>Pr(nuclear) ${pct(r.at.mu.N)}</small></td><td class="num">${Math.round(r.costv)}</td><td class="fine">${hidden(r, a)}</td></tr>`;
    }).join('');
    return `<div class="card wp-card"><h2>Debrief</h2>
      <div class="rates">
        <div class="tile"><b class="num">${Math.round(t.cost)}</b><span>your shift cost</span></div>
        <div class="tile${t.falseLaunch + t.convLaunch ? ' bad' : ''}"><b>${t.falseLaunch + t.convLaunch}</b><span>wrongful nuclear launches (${t.falseLaunch} at false alarms)</span></div>
        <div class="tile${t.riddenOut ? ' bad' : ''}"><b>${t.riddenOut} / ${t.nuc}</b><span>nuclear attacks ridden out</span></div>
        <div class="tile"><b>${S.res.filter(r => r.act === 'conv' && sh.alerts[S.res.indexOf(r)].truth === 'F').length}</b><span>conventional strikes at false alarms</span></div></div>
      <p class="wp-hid"><b>Hidden this shift.</b> Actual entanglement ${sh.E.toFixed(1)} (briefing estimate ${sh.Eo.toFixed(1)}). ${sh.fault ? `Your sensors <b>shared a fault</b>: false alarms were “confirmed” ${pct(G.faultHit)} of the time.` : 'No sensor fault.'}</p>
      <div class="tablewrap"><table class="wp-deb"><thead><tr><th>#</th><th>Context</th><th>Truth</th><th>You</th><th>Model, at your evidence</th><th>Cost</th><th>What you could not have known</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="fine">“Model, at your evidence” is the lowest expected cost at the moment you acted, read through the entanglement you assumed. Shaded where you differed.</p>
      <h3>The same shift, played other ways</h3>
      <dl class="readout">${bench.map(([n, c]) => `<dt>${n}</dt><dd class="num">${Math.round(c)}</dd>`).join('')}<dt><b>You</b></dt><dd class="num"><b>${Math.round(t.cost)}</b></dd></dl>
      <p class="fine">${marginLine(bench, t.cost)} Most shifts hold no nuclear attack, so one shift is partly luck: compare yourself with the other ways of playing this same shift.</p>
      <div class="wp-btns"><button type="button" class="btn solid" data-do="replay">Replay same shift</button><button type="button" class="btn" data-do="new">New shift</button></div></div>`;
  }

  function marginLine(bench, you) {
    const [ride, all, look] = bench.map(b => b[1]), d = x => Math.round(Math.abs(x));
    const vs = (n, c) => (you < c ? `${d(c - you)} below ${n}` : you > c ? `${d(you - c)} above ${n}` : `level with ${n}`);
    return `You finished ${vs('riding everything out', ride)}, ${vs('waiting for every report', all)} and ${vs('the learning look-ahead', look)}.`;
  }

  function log() {
    if (!S.res.length || S.phase === 'debrief') return '';
    return `<div class="card wp-card wp-log"><p class="eyebrow">This shift</p><ol>${S.res.map((r, i) => {
      const a = S.sh.alerts[i];
      return `<li><span>${CONTEXTS[a.ctx].name}</span><b>${sName(a.truth)}</b><span>${actLabel(r.act)}</span><span class="num">${Math.round(r.costv)}</span></li>`;
    }).join('')}</ol></div>`;
  }

  function draw(focus) {
    if (S.mode !== 'play') return;
    const body = S.phase === 'brief' ? brief() : S.phase === 'alert' ? alert() : S.phase === 'outcome' ? outcome() : debrief();
    root.innerHTML = head() + `<div class="wp-grid"><div class="wp-main">${body}</div>${log()}</div>`;
    if (focus) root.querySelector('.wp-main [data-do]:not([disabled])')?.focus({ preventScroll: true });
  }

  return {
    hash: () => (S.mode === 'play' ? { mode: 'play', seed: String(S.seed), ...(S.rt ? {} : { turn: '1' }) } : {}),
    fromHash(q) {
      const sd = Number(q.get('seed'));
      if (Number.isInteger(sd) && sd > 0) S.seed = sd;
      S.rt = q.get('turn') !== '1';
      setMode(q.get('mode') === 'play' ? 'play' : 'explore', true);
    },
  };
}
