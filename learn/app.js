// Field Notes: debate-based learning portal. Data arrives AES-GCM encrypted (data/bundle.enc);
// the key is derived from the password with PBKDF2 in the browser. Progress lives in localStorage.
(function () {
  'use strict';
  var FIELD_ORDER = ['affective', 'psych', 'soc', 'polisci', 'intel'];
  var DECK = location.pathname.replace(/index\.html$/, '').replace(/\/$/, '').split('/').pop() || 'main';
  var STATE_KEY = 'fieldnotes-state-v1-' + DECK, PWKEY = 'fieldnotes-key-v1-' + DECK;
  var META = {};             // deck metadata from the bundle (title, exam date, unit word)
  var PALETTE = ['#8e3b5f', '#2f5d8a', '#7a5c2e', '#3a7a56', '#4a4a6a', '#9a4a1f', '#2f6f73', '#6a4a8a', '#5a5a2a'];
  var B = null;              // decrypted bundle
  var CARDS = {}, ORDER = []; // id -> card; ordered ids
  var S = loadState();
  var session = null;        // today's queue
  var bonusNew = 0;          // extra new debates requested for today only
  var KEYRAW = null;         // AES key bytes, kept in memory to decrypt audio
  var $ = function (sel, el) { return (el || document).querySelector(sel); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var now = function () { return Date.now(); };
  var today = function () { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };

  /* ---------- state ---------- */
  function loadState() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(STATE_KEY)); } catch (e) { /* fresh */ }
    s = s || {};
    s.items = s.items || {}; s.seen = s.seen || {}; s.pred = s.pred || {}; s.attached = s.attached || {};
    s.dismissed = s.dismissed || {}; s.log = s.log || {};
    s.settings = Object.assign({ newPerDay: null, fields: null, tier2: true }, s.settings || {});
    return s;
  }
  function save() { localStorage.setItem(STATE_KEY, JSON.stringify(S)); }
  function logToday(k) { var t = today(); S.log[t] = S.log[t] || { reviews: 0, new: 0, correct: 0, predicted: 0 }; S.log[t][k] += 1; }

  /* ---------- crypto gate ---------- */
  var b64d = function (s) { var b = atob(s.trim()), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  var b64e = function (u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };
  function deriveRaw(pw, cfg) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']).then(function (base) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: b64d(cfg.salt), iterations: cfg.iter, hash: 'SHA-256' }, base, 256);
    }).then(function (b) { return new Uint8Array(b); });
  }
  function openBundle(raw, enc) {
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']).then(function (key) {
      var bytes = b64d(enc);
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
    }).then(function (plain) {
      var stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'));
      return new Response(stream).json();
    });
  }
  function boot() {
    fetch('config.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (cfg) {
      if (cfg.dev) return fetch('data/bundle.json').then(function (r) { return r.json(); }).then(start);
      return fetch('data/bundle.enc', { cache: 'no-cache' }).then(function (r) { return r.text(); }).then(function (enc) {
        var stored = localStorage.getItem(PWKEY) || sessionStorage.getItem(PWKEY);
        var tryRaw = function (raw) { return openBundle(raw, enc); };
        var ask = function () {
          $('#gate').hidden = false;
          $('#gate-form').onsubmit = function (e) {
            e.preventDefault();
            var msg = $('#gate-msg'); msg.textContent = 'Unlocking...';
            deriveRaw($('#gate-pw').value, cfg).then(function (raw) {
              return tryRaw(raw).then(function (b) {
                (($('#gate-remember').checked) ? localStorage : sessionStorage).setItem(PWKEY, b64e(raw)); KEYRAW = raw;
                $('#gate').hidden = true; start(b);
              });
            }).catch(function () { msg.textContent = 'Wrong password.'; });
          };
        };
        if (stored) tryRaw(KEYRAW = b64d(stored)).then(function (b) { $('#gate').hidden = true; start(b); }).catch(function () { localStorage.removeItem(PWKEY); ask(); });
        else ask();
      });
    }).catch(function (e) { document.body.textContent = 'Could not load: ' + e; });
  }

  /* ---------- data ---------- */
  function start(bundle) {
    B = bundle; $('#gate').hidden = true; $('#app').hidden = false;
    META = B.meta || {};
    if (META.fieldOrder) FIELD_ORDER = META.fieldOrder;
    B.fields.sort(function (a, b) { return FIELD_ORDER.indexOf(a.field) - FIELD_ORDER.indexOf(b.field); });
    if (!META.fieldOrder && B.fields.some(function (f) { return FIELD_ORDER.indexOf(f.field) < 0; })) FIELD_ORDER = B.fields.map(function (f) { return f.field; });
    if (META.title) { document.title = META.title; $('.brand').textContent = META.title; }
    if (META.searchHint) $('#search').placeholder = META.searchHint;
    if (!(B.papers || []).length) $('[data-nav=papers]').hidden = true;
    if (!(B.inbox || []).length && !B.inbox_built) $('[data-nav=inbox]').hidden = true;
    if (!(B.bridges || []).length) $('[data-nav=graph]').hidden = true;
    if (!(B.lessons || []).length) $('[data-nav=learn]').hidden = true;
    if (!B.sheet) $('[data-nav=sheet]').hidden = true;
    if (!(B.audio || []).length) $('[data-nav=listen]').hidden = true;
    if (!(B.audio || []).some(function (t) { return t.group === '_clip'; })) $('[data-nav=call]').hidden = true;
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () { });
    var css = B.fields.map(function (f, i) { return '.ftag.' + f.field + '{background:' + (f.color || PALETTE[i % PALETTE.length]) + '}'; }).join('');
    if (META.fieldOrder || B.fields.some(function (f) { return ['affective', 'psych', 'soc', 'polisci', 'intel'].indexOf(f.field) < 0; })) { var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); }
    B.fields.forEach(function (f) {
      (f.subfields || []).sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
      f.debates.forEach(function (c) { CARDS[c.id] = c; ORDER.push(c.id); });
    });
    B.bridgeIndex = {};
    (B.bridges || []).forEach(function (br) {
      if (!CARDS[br.a] || !CARDS[br.b]) return;
      (B.bridgeIndex[br.a] = B.bridgeIndex[br.a] || []).push({ other: br.b, why: br.why });
      (B.bridgeIndex[br.b] = B.bridgeIndex[br.b] || []).push({ other: br.a, why: br.why });
    });
    var pending = (B.inbox || []).filter(function (x) { return !S.dismissed[x.id] && !isAttached(x.id); }).length;
    if (pending) { $('#inbox-count').hidden = false; $('#inbox-count').textContent = pending; }
    $('#foot').textContent = ORDER.length + ' ' + unit() + ' across ' + B.fields.length + ' ' + (META.sectionWord || 'fields') + '. Built ' + (B.built || '') + '. Progress is stored in this browser; export it from Settings.';
    $('#search').addEventListener('input', function () { if (this.value.trim()) location.hash = '#/search/' + encodeURIComponent(this.value.trim()); });
    window.addEventListener('hashchange', route);
    document.addEventListener('keydown', onKey);
    route();
  }
  function unit() { return META.unit || 'debates'; }
  function activeFields() { return S.settings.fields || FIELD_ORDER; }
  function daysLeft() { if (!META.exam) return null; return Math.max(0, (new Date(META.exam + 'T08:00:00') - now()) / FSRS.DAY); }
  function newPerDay() {
    if (S.settings.newPerDay != null) return S.settings.newPerDay;
    if (META.exam) { var unseen = ORDER.filter(function (id) { return !S.seen[id]; }).length; return Math.ceil(unseen / Math.max(1, Math.ceil(daysLeft() - 0.5))); }
    return META.defaultNew || 5;
  }
  function fieldOf(id) { return B.fields.filter(function (f) { return f.field === CARDS[id].field; })[0]; }
  function itemsOf(c) {
    var out = [];
    (c.studies || []).forEach(function (s) { if (s.predict) out.push({ id: c.id + '::p:' + s.key, kind: 'predict', card: c, study: s }); });
    (c.recall || []).forEach(function (r, i) { out.push({ id: c.id + '::r' + i, kind: 'recall', card: c, r: r }); });
    (c.quiz || []).forEach(function (q, i) { out.push({ id: c.id + '::q' + i, kind: 'predict', card: c, quiz: q }); });
    (c.drill || []).forEach(function (d, i) { out.push({ id: c.id + '::d' + i, kind: 'drill', card: c, d: d }); });
    return out;
  }
  function mastery(c) {
    if (!S.seen[c.id]) return null;
    var rs = itemsOf(c).map(function (it) { return FSRS.retrievability(S.items[it.id], now()); }).filter(function (x) { return x != null; });
    if (!rs.length) return 0.5;
    return rs.reduce(function (a, b) { return a + b; }, 0) / rs.length;
  }
  function color(m) {
    if (m == null) return 'var(--bg-alt)';
    var stops = [[0, [179, 38, 30]], [0.6, [183, 121, 31]], [0.85, [120, 160, 90]], [1, [58, 122, 86]]];
    for (var i = 1; i < stops.length; i++) if (m <= stops[i][0]) {
      var a = stops[i - 1], b = stops[i], t = (m - a[0]) / (b[0] - a[0]);
      return 'rgb(' + a[1].map(function (v, k) { return Math.round(v + (b[1][k] - v) * t); }).join(',') + ')';
    }
    return 'rgb(58,122,86)';
  }
  function isAttached(inboxId) { return Object.keys(S.attached).some(function (k) { return S.attached[k].indexOf(inboxId) >= 0; }); }

  /* ---------- routing ---------- */
  function route() {
    var h = location.hash.replace(/^#\//, '') || 'today';
    var parts = h.split('/'), v = parts[0];
    document.querySelectorAll('[data-nav]').forEach(function (a) { a.classList.toggle('on', a.dataset.nav === v); });
    var view = $('#view'); window.scrollTo(0, 0);
    if (v === 'card') return renderCard(view, decodeURIComponent(parts[1]));
    if (v === 'map') return renderMap(view);
    if (v === 'graph') return renderGraph(view);
    if (v === 'papers') return renderPapers(view);
    if (v === 'inbox') return renderInbox(view);
    if (v === 'settings') return renderSettings(view);
    if (v === 'search') return renderSearch(view, decodeURIComponent(parts.slice(1).join('/')));
    if (v === 'field') return renderField(view, parts[1]);
    if (v === 'learn') return FNL.renderLearn(view, parts[1] && decodeURIComponent(parts.slice(1).join('/')));
    if (v === 'listen') return FNL.renderListen(view);
    if (v === 'visuals') return FNL.renderVisuals(view);
    if (v === 'call') return FNL.renderCall(view);
    if (v === 'sheet') return FNL.renderSheet(view);
    if (v === 'weak') return renderWeak(view);
    renderToday(view);
  }

  /* ---------- today / session ---------- */
  function newCandidates() {
    var unlocked = function (c) { return (c.prereqs || []).every(function (p) { return !CARDS[p] || S.seen[p]; }); };
    var pools = activeFields().map(function (f) {
      return ORDER.filter(function (id) {
        var c = CARDS[id];
        return c.field === f && !S.seen[id] && (S.settings.tier2 || c.tier === 1);
      }).sort(function (a, b) { return CARDS[a].tier - CARDS[b].tier || (unlocked(CARDS[b]) - unlocked(CARDS[a])); });
    });
    // Interleave fields round-robin, starting with the field you touched least recently.
    var out = [], i = 0;
    while (pools.some(function (p) { return p.length; })) { var p = pools[i % pools.length]; if (p.length) out.push(p.shift()); i++; }
    return out;
  }
  function buildSession() {
    var t = now(), steps = [];
    var due = [];
    ORDER.forEach(function (id) {
      if (!S.seen[id]) return;
      itemsOf(CARDS[id]).forEach(function (it) { var st = S.items[it.id]; if (!st || st.due <= t) due.push(it); });
    });
    due.sort(function (a, b) { return ((S.items[a.id] || {}).due || 0) - ((S.items[b.id] || {}).due || 0); });
    var doneNew = (S.log[today()] || {}).new || 0;
    var fresh = newCandidates().slice(0, Math.max(0, newPerDay() + bonusNew - doneNew));
    // New cards: predict first (blind), then read, then immediate retrieval.
    var newSteps = [];
    fresh.forEach(function (id) {
      var c = CARDS[id], its = itemsOf(c);
      newSteps.push.apply(newSteps, introSteps(c));
    });
    // Reviews first (they are due), interleaved; new material after.
    due.slice(0, 80).forEach(function (it) { steps.push({ type: it.kind, it: it }); });
    session = { steps: steps.concat(newSteps), i: 0, total: steps.length + newSteps.length, newCount: fresh.length, dueCount: Math.min(due.length, 80) };
  }
  /** New card: predict study results blind, read, then retrieve (recall, fact quiz, spoken drill). */
  function introSteps(c) {
    var its = itemsOf(c), out = [];
    // Teach first: a step-by-step lesson built from the card, then the spoken drills.
    if (!S.settings.classicNew && window.FNL && FNL.lessonById('c:' + c.id)) {
      out.push({ type: 'lesson', card: c });
      its.filter(function (x) { return x.kind === 'drill'; }).forEach(function (x) { out.push({ type: 'drill', it: x, first: true }); });
      return out;
    }
    its.filter(function (x) { return x.kind === 'predict' && x.study; }).forEach(function (x) { out.push({ type: 'predict', it: x, first: true }); });
    out.push({ type: 'read', card: c });
    its.filter(function (x) { return x.kind === 'recall'; }).forEach(function (x) { out.push({ type: 'recall', it: x, first: true }); });
    its.filter(function (x) { return x.kind === 'predict' && x.quiz; }).forEach(function (x) { out.push({ type: 'predict', it: x, first: true }); });
    its.filter(function (x) { return x.kind === 'drill'; }).forEach(function (x) { out.push({ type: 'drill', it: x, first: true }); });
    return out;
  }
  function renderToday(view) {
    if (!session || session.i >= session.steps.length) buildSession();
    var seen = Object.keys(S.seen).length;
    var lg = S.log[today()] || { reviews: 0, new: 0 };
    var streak = 0; for (var d = new Date(); ; d.setDate(d.getDate() - 1)) { var k = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); if (S.log[k] && (S.log[k].reviews || S.log[k].new)) streak++; else if (streak || k !== today()) break; }
    var head = '<h1>Today</h1><div class="stats">' +
      '<div class="stat"><b>' + session.dueCount + '</b><span>reviews due</span></div>' +
      '<div class="stat"><b>' + session.newCount + '</b><span>new ' + unit() + '</span></div>' +
      '<div class="stat"><b>' + seen + '/' + ORDER.length + '</b><span>' + unit() + ' started</span></div>' +
      (META.exam ? '<div class="stat"><b>' + (daysLeft() < 1 ? Math.round(daysLeft() * 24) + 'h' : daysLeft().toFixed(1)) + '</b><span>' + (daysLeft() < 1 ? 'hours' : 'days') + ' to ' + esc(META.examLabel || 'exam') + '</span></div>'
        : '<div class="stat"><b>' + streak + '</b><span>day streak</span></div>') + '</div>';
    if (session.i >= session.steps.length) {
      view.innerHTML = head + '<div class="step"><div class="q">Done for today.</div><p class="muted">' + lg.reviews + ' reviews, ' + lg.new + ' new ' + unit() + '. Come back later, browse the <a href="#/map">map</a>, or retest your <a href="#/weak">weak spots</a>.</p>' +
        '<div class="row"><button class="ghost" id="more">Add 3 more new ' + unit() + '</button>' + (META.drillAll ? ' <button class="ghost" id="drillall">Drill every question now</button>' : '') + '</div></div>';
      var da = $('#drillall'); if (da) da.onclick = function () { drillAll(); renderToday(view); };
      $('#more').onclick = function () { bonusNew += 3; session = null; renderToday(view); };
      return;
    }
    head += '<p class="small muted"><a href="#/weak">Weak spots</a> · the items you miss most, with a one-tap retest.</p>';
    var st = session.steps[session.i];
    var pct = Math.round(100 * session.i / session.total);
    view.innerHTML = head + '<div class="progress"><i style="width:' + pct + '%"></i></div><div id="stepbox"></div>';
    var box = $('#stepbox');
    if (st.type === 'read') return stepRead(box, st);
    if (st.type === 'lesson') return FNL.runLesson(box, FNL.lessonById('c:' + st.card.id), { inline: true, onDone: next });
    if (st.type === 'predict') return stepPredict(box, st);
    if (st.type === 'drill') return stepDrill(box, st);
    return stepRecall(box, st);
  }
  function next() { session.i++; renderToday($('#view')); }
  function rateButtons(onRate) {
    var wrap = document.createElement('div'); wrap.className = 'rate';
    [['again', 1, 'Again', '1'], ['hard', 2, 'Hard', '2'], ['good', 3, 'Good', '3'], ['easy', 4, 'Easy', '4']].forEach(function (r) {
      var b = document.createElement('button'); b.className = r[0]; b.innerHTML = r[2] + '<small>key ' + r[3] + '</small>';
      b.onclick = function () { onRate(r[1]); }; wrap.appendChild(b);
    });
    return wrap;
  }
  /** Before an exam, no interval may run past it: cap each gap at half the time left (min 3 hours). */
  function capExam(st) {
    var dl = daysLeft(); if (dl == null || dl <= 0 || st.due - now() < 3600000) return st;
    st.due = Math.min(st.due, now() + Math.max(3 * 3600000, dl * FSRS.DAY / 2)); return st;
  }
  function drillAll() {
    var extra = [];
    ORDER.forEach(function (id) { itemsOf(CARDS[id]).forEach(function (it) { if (it.kind === 'drill') extra.push({ type: 'drill', it: it }); }); });
    for (var i = extra.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = extra[i]; extra[i] = extra[j]; extra[j] = t; }
    session = { steps: extra, i: 0, total: extra.length, newCount: 0, dueCount: extra.length };
  }
  function grade(it, g) {
    S.items[it.id] = capExam(FSRS.review(S.items[it.id], g, now()));
    if (g === 1) session.steps.splice(Math.min(session.steps.length, session.i + 6), 0, { type: it.kind, it: it }), session.total++;
    logToday('reviews'); save(); next();
  }
  function cardLine(c) { return '<div class="card-head"><span class="ftag ' + c.field + '">' + esc(fieldOf(c.id).name || c.field) + '</span><span class="muted">' + esc(subName(c)) + '</span></div>'; }
  function subName(c) { var f = fieldOf(c.id); var s = (f.subfields || []).filter(function (x) { return x.slug === c.subfield; })[0]; return s ? s.name : c.subfield; }
  function stepPredict(box, st) {
    var it = st.it, s = it.study, p = it.quiz || s.predict;
    var kind = it.quiz ? 'Quick check' : (st.first ? 'Predict before you read' : 'Review: what did they find?');
    box.innerHTML = '<div class="step">' + cardLine(it.card) + '<div class="step-kind">' + kind + '</div>' +
      '<div class="muted">' + esc(it.card.title) + '</div>' + (s ? '<p><b>' + esc(s.citation.split(/\s\(\d{4}/)[0].replace(/[.,]\s*$/, '')) + ' (' + s.year + ').</b> ' + esc(s.design) + '</p>' : '') +
      '<div class="q">' + esc(p.question) + '</div><div class="opts"></div><div class="answer" hidden></div></div>';
    var opts = $('.opts', box);
    // Shuffle the options on every showing, so the answer's position carries no information.
    var order = p.options.map(function (_, i) { return i; });
    for (var r = order.length - 1; r > 0; r--) { var j = Math.floor(Math.random() * (r + 1)), t = order[r]; order[r] = order[j]; order[j] = t; }
    order.forEach(function (oi, i) {
      var b = document.createElement('button'); b.className = 'opt'; b.innerHTML = '<span class="kbd">' + (i + 1) + '</span> ' + esc(p.options[oi]);
      b.onclick = function () { choose(i); }; opts.appendChild(b);
    });
    var chosen = false;
    function choose(i) {
      if (chosen) return; chosen = true;
      var right = order[i] === p.answer;
      opts.querySelectorAll('.opt').forEach(function (b, k) { b.disabled = true; if (order[k] === p.answer) b.classList.add('right'); else if (k === i) b.classList.add('wrong'); });
      logToday('predicted'); if (right) logToday('correct');
      if (st.first) S.pred[it.id] = right;
      var ans = $('.answer', box); ans.hidden = false;
      ans.innerHTML = '<p><b>' + (right ? 'Right.' : 'Not quite.') + '</b> ' + esc(p.explain) + '</p>' + (s ? '<p class="muted">Finding: ' + esc(s.finding) + (s.effect ? ' (' + esc(s.effect) + ')' : '') + '</p>' : '');
      if (st.first) {
        var b = document.createElement('button'); b.textContent = 'Continue'; b.onclick = function () { S.items[it.id] = capExam(FSRS.review(null, right ? 3 : 1, now())); save(); next(); };
        ans.appendChild(b); box.onkey = function (k) { if (k === 'Enter' || k === ' ') b.click(); };
      } else {
        ans.appendChild(rateButtons(function (g) { grade(it, g); }));
        box.onkey = function (k) { if ('1234'.indexOf(k) >= 0) grade(it, +k); };
      }
      save();
    }
    box.onkey = function (k) { var n = +k; if (n >= 1 && n <= p.options.length) choose(n - 1); };
  }
  function stepRecall(box, st) {
    var it = st.it;
    box.innerHTML = '<div class="step">' + cardLine(it.card) + '<div class="step-kind">' + (st.first ? 'Check: answer from memory' : 'Recall') + '</div>' +
      '<div class="muted">' + esc(it.card.title) + '</div><div class="q">' + esc(it.r.q) + '</div>' +
      '<button id="show">Show answer <span class="kbd">space</span></button><div class="answer" hidden><p>' + esc(it.r.a) + '</p>' +
      '<p class="kbd"><a href="#/card/' + encodeURIComponent(it.card.id) + '" target="_blank">Open the full card</a></p></div></div>';
    var shown = false;
    function show() { if (shown) return; shown = true; $('#show').hidden = true; var a = $('.answer', box); a.hidden = false; a.appendChild(rateButtons(function (g) { grade(it, g); })); }
    $('#show').onclick = show;
    box.onkey = function (k) { if (!shown && (k === ' ' || k === 'Enter')) show(); else if (shown && '1234'.indexOf(k) >= 0) grade(it, +k); };
  }
  /** Spoken drill: answer out loud against a timer, then compare with the points, follow-up and trap. */
  function stepDrill(box, st) {
    var it = st.it, d = it.d, secs = d.seconds || 90, left = secs, timer = null;
    box.innerHTML = '<div class="step">' + cardLine(it.card) + '<div class="step-kind">Drill: answer out loud</div>' +
      '<div class="q">' + esc(d.q) + '</div><div class="drill-timer" id="tm">' + secs + 's</div><div class="progress"><i id="tbar" style="width:100%"></i></div>' +
      '<div class="row"><button id="go">Start the clock <span class="kbd">space</span></button><button class="ghost" id="stop">Done, show the points <span class="kbd">enter</span></button></div>' +
      '<div class="answer" hidden><h3>Points to hit</h3><ul>' + (d.points || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
      (d.followup ? '<p><b>Likely follow-up:</b> ' + esc(d.followup) + '</p>' : '') + (d.trap ? '<p><b>Trap:</b> ' + esc(d.trap) + '</p>' : '') +
      (META.rubric ? '<p class="muted mono">' + esc(META.rubric) + '</p>' : '') + '</div></div>';
    var started = false, shown = false;
    function tick() { left--; $('#tm').textContent = left >= 0 ? left + 's' : 'over by ' + (-left) + 's'; $('#tm').classList.toggle('over', left < 0); $('#tbar').style.width = Math.max(0, 100 * left / secs) + '%'; }
    function go() { if (started) return; started = true; $('#go').disabled = true; timer = setInterval(tick, 1000); }
    function show() {
      if (shown) return; shown = true; clearInterval(timer); $('#go').hidden = true; $('#stop').hidden = true;
      var a = $('.answer', box); a.hidden = false;
      var used = secs - left; a.insertAdjacentHTML('afterbegin', started ? '<p class="mono">Time used: ' + used + 's of ' + secs + 's' + (used > secs ? ' (too long)' : '') + '</p>' : '');
      a.appendChild(rateButtons(function (g) { clearInterval(timer); grade(it, g); }));
    }
    $('#go').onclick = go; $('#stop').onclick = show;
    box.onkey = function (k) { if (!started && k === ' ') go(); else if (!shown && (k === 'Enter' || (started && k === ' '))) show(); else if (shown && '1234'.indexOf(k) >= 0) { clearInterval(timer); grade(it, +k); } };
    window.addEventListener('hashchange', function h() { clearInterval(timer); window.removeEventListener('hashchange', h); });
  }
  function stepRead(box, st) {
    var c = st.card;
    box.innerHTML = '<div class="step"><div class="step-kind">Read the ' + (META.unitOne || 'debate') + '</div>' + cardBody(c, true) + '<div class="row"><button id="done">I have it. Test me <span class="kbd">enter</span></button></div></div>';
    var go = function () { S.seen[c.id] = now(); logToday('new'); save(); next(); };
    $('#done').onclick = go; box.onkey = function (k) { if (k === 'Enter') go(); };
  }
  function onKey(e) {
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    var box = $('#stepbox'); if (box && box.onkey) { box.onkey(e.key); if (e.key === ' ') e.preventDefault(); }
  }

  /* ---------- weak spots ---------- */
  function weakItems() {
    var t = now(), out = [];
    ORDER.forEach(function (id) {
      itemsOf(CARDS[id]).forEach(function (it) {
        var st = S.items[it.id]; if (!st) return;
        var r = FSRS.retrievability(st, t), missedFirst = S.pred[it.id] === false;
        var score = (st.lapses || 0) * 2 + (missedFirst ? 1 : 0) + (r != null ? (1 - r) * 3 : 0) + (st.d || 5) / 5;
        if ((st.lapses || 0) > 0 || missedFirst || (r != null && r < 0.8) || (st.d || 0) >= 7) out.push({ it: it, score: score, r: r, lapses: st.lapses || 0 });
      });
    });
    return out.sort(function (a, b) { return b.score - a.score; });
  }
  function itemLabel(it) {
    if (it.study) return it.study.predict.question; if (it.quiz) return it.quiz.question; if (it.d) return it.d.q; return it.r.q;
  }
  function renderWeak(view) {
    var w = weakItems();
    var h = '<h1>Weak spots</h1><p class="muted">Items you have missed, rated hard, or are about to forget, worst first.</p>';
    if (!w.length) { view.innerHTML = h + '<p>Nothing weak yet. Come back after a few sessions.</p>'; return; }
    h += '<div class="row"><button id="retest">Retest the top ' + Math.min(15, w.length) + ' now</button></div><ol class="list">' + w.slice(0, 40).map(function (x) {
      var c = x.it.card;
      return '<li><span class="ftag ' + c.field + '">' + esc(fieldOf(c.id).name || c.field) + '</span> ' + esc(itemLabel(x.it)) +
        '<div class="muted small">' + esc(c.title) + ' · ' + (x.lapses ? 'missed ' + x.lapses + 'x · ' : '') + (x.r != null ? 'recall ' + Math.round(x.r * 100) + '%' : '') +
        ' · <a href="#/card/' + encodeURIComponent(c.id) + '">card</a></div></li>';
    }).join('') + '</ol>';
    view.innerHTML = h;
    $('#retest').onclick = function () {
      var steps = w.slice(0, 15).map(function (x) { return { type: x.it.kind, it: x.it }; });
      session = { steps: steps, i: 0, total: steps.length, newCount: 0, dueCount: steps.length };
      location.hash = '#/today';
    };
  }

  /* ---------- card ---------- */
  function link(s) {
    if (s.doi) return 'https://doi.org/' + s.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '');
    if (s.url) return s.url;
    if (s.openalex) return 'https://openalex.org/' + s.openalex.replace(/^https?:\/\/openalex\.org\//, '');
    if (s.isbn) return 'https://openlibrary.org/isbn/' + String(s.isbn).replace(/[^0-9X]/gi, '');
    return null;
  }
  function cardBody(c, compact) {
    var h = cardLine(c) + '<h1>' + esc(c.title) + '<span class="tier">tier ' + c.tier + '</span></h1><p class="stakes">' + esc(c.stakes) + '</p>';
    if (c.facts && c.facts.length) h += '<h2>Key facts</h2><ul class="facts">' + c.facts.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    if ((c.camps || []).length) h += '<h2>' + (META.campsLabel || 'The camps') + '</h2><div class="camps">' + c.camps.map(function (cp) {
      return '<div class="camp"><h3>' + esc(cp.name) + '</h3><p>' + esc(cp.claim) + '</p>' + (cp.proponents && cp.proponents.length ? '<p class="who">' + esc(cp.proponents.join(', ')) + '</p>' : '') +
        (cp.strongest_evidence ? '<p class="who">Best evidence: ' + esc(cp.strongest_evidence) + '</p>' : '') + '</div>';
    }).join('') + '</div>';
    if (c.position) h += '<div class="readthis"><b>Your position.</b> ' + esc(c.position) + '</div>';
    if ((c.studies || []).length) h += '<h2>Key studies</h2>' + c.studies.map(function (s) {
      var u = link(s);
      return '<div class="study"><div class="cite">' + esc(s.citation) + (u ? ' <a class="mono" href="' + esc(u) + '" target="_blank" rel="noopener">source</a>' : '') + '</div><dl>' +
        '<dt>Design</dt><dd>' + esc(s.design) + '</dd><dt>Finding</dt><dd>' + esc(s.finding) + '</dd>' +
        (s.effect ? '<dt>Effect</dt><dd>' + esc(s.effect) + '</dd>' : '') +
        '<dt>Replication</dt><dd><span class="repl ' + esc(s.replication) + '">' + esc(s.replication) + '</span> ' + esc(s.replication_note || '') + '</dd>' +
        (s.unverified ? '<dt>Check</dt><dd><span class="repl failed">unverified</span> Finding not confirmed against an accessible abstract; read the source before citing.</dd>' : '') + '</dl></div>';
    }).join('');
    if (c.current_state) h += '<h2>Where it stands</h2><p>' + esc(c.current_state) + '</p>';
    if (c.open_questions && c.open_questions.length) h += '<h3>Open questions</h3><ul>' + c.open_questions.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ul>';
    var mine = c.my_papers || [];
    if (mine.length) h += '<h2>Your papers</h2>' + mine.map(function (m) { var p = paper(m.paper_id); return '<div class="mine"><b>' + esc(p ? p.title : m.paper_id) + '.</b> ' + esc(m.how) + '</div>'; }).join('');
    var rt = c.read_this;
    if (rt) { var ru = link(rt); h += '<h2>If you read one thing</h2><div class="readthis"><b>' + esc(rt.citation) + '</b>' + (rt.pages ? ' <span class="muted">(' + esc(rt.pages) + ')</span>' : '') + (ru ? ' <a class="mono" href="' + esc(ru) + '" target="_blank" rel="noopener">source</a>' : '') + '<p>' + esc(rt.why) + '</p></div>'; }
    var att = (S.attached[c.id] || []).map(function (id) { return (B.inbox || []).filter(function (x) { return x.id === id; })[0]; }).filter(Boolean);
    if (att.length) h += '<h2>New evidence you attached</h2>' + att.map(inboxBrief).join('');
    if (!compact) {
      var br = B.bridgeIndex[c.id] || [];
      if (br.length) h += '<h2>Bridges to other fields</h2><ul class="list">' + br.map(function (x) { var o = CARDS[x.other]; return '<li><span class="ftag ' + o.field + '">' + esc(o.field) + '</span> <a href="#/card/' + encodeURIComponent(o.id) + '"><span class="t">' + esc(o.title) + '</span></a><div class="muted">' + esc(x.why) + '</div></li>'; }).join('') + '</ul>';
      var pre = (c.prereqs || []).filter(function (p) { return CARDS[p]; });
      if (pre.length) h += '<h3>Learn first</h3><div class="chips">' + pre.map(function (p) { return '<a class="chip" href="#/card/' + encodeURIComponent(p) + '">' + esc(CARDS[p].title) + '</a>'; }).join('') + '</div>';
      if (c.concepts && c.concepts.length) h += '<h3>Concepts</h3><div class="chips">' + c.concepts.map(function (k) { return '<a class="chip" href="#/search/' + encodeURIComponent(k) + '">' + esc(k) + '</a>'; }).join('') + '</div>';
      if ((c.drill || []).length) h += '<h2>Drill questions</h2>' + c.drill.map(function (d) { return '<details class="study"><summary><b>' + esc(d.q) + '</b></summary><ul>' + (d.points || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' + (d.followup ? '<p><b>Follow-up:</b> ' + esc(d.followup) + '</p>' : '') + (d.trap ? '<p><b>Trap:</b> ' + esc(d.trap) + '</p>' : '') + '</details>'; }).join('');
      if ((c.source_refs || []).length) h += '<p class="muted mono">Source: ' + esc(c.source_refs.join('; ')) + '</p>';
      h += '<h3>Self-test</h3><ul>' + (c.recall || []).map(function (r) { return '<li><details><summary>' + esc(r.q) + '</summary><p>' + esc(r.a) + '</p></details></li>'; }).join('') + '</ul>';
    }
    return h;
  }
  function paper(id) { return (B.papers || []).filter(function (p) { return p.id === id; })[0]; }
  function renderCard(view, id) {
    var c = CARDS[id]; if (!c) { view.innerHTML = '<p>No such debate.</p>'; return; }
    var m = mastery(c);
    view.innerHTML = cardBody(c, false) + '<div class="row muted">' + (m == null ? 'Not started yet.' : 'Recall strength now: ' + Math.round(m * 100) + '%') +
      ' <a class="btn ghost" href="#/learn/c:' + encodeURIComponent(c.id) + '">Learn it step by step</a>' +
      (S.seen[c.id] ? '' : ' <button class="ghost" id="learn">Add to today</button>') + '</div>';
    var b = $('#learn'); if (b) b.onclick = function () {
      buildSession(); var extra = introSteps(c);
      session.steps = extra.concat(session.steps); session.total += extra.length; location.hash = '#/today';
    };
  }

  /* ---------- map ---------- */
  function renderMap(view) {
    var h = '<h1>Map</h1><p class="muted">Every square is a ' + (META.unitOne || 'debate') + '. Color shows how well you would recall it today (FSRS retrievability). Bold squares are core (tier 1). Unstarted squares open a step-by-step lesson.</p>' +
      '<div class="legend"><span><i style="background:var(--bg-alt)"></i>not started</span><span><i style="background:' + color(0.3) + '"></i>fading</span><span><i style="background:' + color(0.75) + '"></i>shaky</span><span><i style="background:' + color(0.97) + '"></i>solid</span></div>';
    B.fields.forEach(function (f) {
      var seen = f.debates.filter(function (c) { return S.seen[c.id]; }).length;
      h += '<div class="field-block"><h2><span class="ftag ' + f.field + '">' + esc(f.field) + '</span><a href="#/field/' + f.field + '">' + esc(f.name) + '</a> <span class="muted mono">' + seen + '/' + f.debates.length + '</span></h2>';
      (f.subfields || []).forEach(function (sf) {
        var cs = f.debates.filter(function (c) { return c.subfield === sf.slug; });
        if (!cs.length) return;
        h += '<div class="sub"><div class="sub-name">' + esc(sf.name) + '</div><div class="cells">' + cs.map(function (c, i) {
          var m = mastery(c);
          return '<a class="cell t' + c.tier + '" title="' + esc(c.title) + (m == null ? '' : ' (' + Math.round(m * 100) + '%)') + '" href="#/' + (m == null && B.lessons ? 'learn/c:' : 'card/') + encodeURIComponent(c.id) + '" style="background:' + color(m) + (m != null ? ';color:#fff' : '') + '">' + (i + 1) + '</a>';
        }).join('') + '</div></div>';
      });
      h += '</div>';
    });
    view.innerHTML = h;
  }
  function renderField(view, field) {
    var f = B.fields.filter(function (x) { return x.field === field; })[0]; if (!f) return renderMap(view);
    var h = '<h1>' + esc(f.name) + '</h1><p>' + esc(f.blurb || '') + '</p>';
    (f.subfields || []).forEach(function (sf) {
      var cs = f.debates.filter(function (c) { return c.subfield === sf.slug; }); if (!cs.length) return;
      h += '<h2>' + esc(sf.name) + '</h2><ul class="list">' + cs.map(listItem).join('') + '</ul>';
    });
    if (f.coverage_sources && f.coverage_sources.length) h += '<h2>Coverage checked against</h2><ul>' + f.coverage_sources.map(function (s) { var u = s.doi_or_url ? (/^10\./.test(s.doi_or_url) ? 'https://doi.org/' + s.doi_or_url : s.doi_or_url) : null; return '<li>' + esc(s.title) + ' <span class="muted">(' + esc(s.kind) + ')</span>' + (u ? ' <a class="mono" href="' + esc(u) + '" target="_blank" rel="noopener">link</a>' : '') + '</li>'; }).join('') + '</ul>';
    if (f.coverage_gaps && f.coverage_gaps.length) h += '<h3>Deliberately left out</h3><ul>' + f.coverage_gaps.map(function (g) { return '<li class="muted">' + esc(g) + '</li>'; }).join('') + '</ul>';
    view.innerHTML = h;
  }
  function listItem(c) {
    var m = mastery(c);
    return '<li><a href="#/card/' + encodeURIComponent(c.id) + '"><span class="cell" style="display:inline-grid;width:14px;height:14px;vertical-align:-2px;margin-right:.5rem;background:' + color(m) + '"></span><span class="t">' + esc(c.title) + '</span></a><span class="tier">tier ' + c.tier + '</span></li>';
  }

  /* ---------- graph ---------- */
  function renderGraph(view) {
    view.innerHTML = '<h1>Bridges</h1><p class="muted">Debates linked across fields. Thick lines are cross-field bridges; thin grey lines are prerequisites. Node color = field; node fill shows recall strength. Drag to rearrange; click to open.</p>' +
      '<div class="row"><label class="check"><input type="checkbox" id="only-x" checked> Only debates with a cross-field bridge</label></div><div class="graph-tip" id="tip"></div><svg id="graph"></svg>';
    var draw = function () {
      if (!window.d3) return setTimeout(draw, 100);
      var onlyX = $('#only-x').checked;
      var links = (B.bridges || []).filter(function (b) { return CARDS[b.a] && CARDS[b.b]; }).map(function (b) { return { source: b.a, target: b.b, why: b.why, x: true }; });
      var bridged = {}; links.forEach(function (l) { bridged[l.source] = bridged[l.target] = 1; });
      var ids = ORDER.filter(function (id) { return !onlyX || bridged[id]; });
      var keep = {}; ids.forEach(function (id) { keep[id] = 1; });
      ids.forEach(function (id) { (CARDS[id].prereqs || []).forEach(function (p) { if (keep[p]) links.push({ source: p, target: id, x: false }); }); });
      var nodes = ids.map(function (id) { return { id: id, c: CARDS[id] }; });
      var svg = d3.select('#graph'); svg.selectAll('*').remove();
      var W = svg.node().clientWidth, H = svg.node().clientHeight;
      var fc = { affective: '#8e3b5f', psych: '#2f5d8a', soc: '#7a5c2e', polisci: '#3a7a56', intel: '#4a4a6a' };
      var g = svg.append('g');
      svg.call(d3.zoom().scaleExtent([0.3, 4]).on('zoom', function (e) { g.attr('transform', e.transform); }));
      var sim = d3.forceSimulation(nodes).force('link', d3.forceLink(links).id(function (d) { return d.id; }).distance(function (l) { return l.x ? 90 : 40; }))
        .force('charge', d3.forceManyBody().strength(-110)).force('center', d3.forceCenter(W / 2, H / 2))
        .force('x', d3.forceX(function (d) { return W * (0.12 + 0.19 * FIELD_ORDER.indexOf(d.c.field)); }).strength(0.08)).force('y', d3.forceY(H / 2).strength(0.04));
      var link = g.append('g').selectAll('line').data(links).join('line').attr('stroke', function (l) { return l.x ? '#1e1e1c' : '#ddd8ce'; }).attr('stroke-width', function (l) { return l.x ? 1.4 : 1; })
        .on('mouseover', function (e, l) { if (l.why) $('#tip').innerHTML = '<b>' + esc(l.source.c.title) + '</b> ↔ <b>' + esc(l.target.c.title) + '</b><br>' + esc(l.why); });
      var node = g.append('g').selectAll('circle').data(nodes).join('circle').attr('r', function (d) { return d.c.tier === 1 ? 7 : 5; })
        .attr('fill', function (d) { var m = mastery(d.c); return m == null ? '#fff' : color(m); }).attr('stroke', function (d) { return fc[d.c.field]; }).attr('stroke-width', 2.5).style('cursor', 'pointer')
        .on('mouseover', function (e, d) { $('#tip').innerHTML = '<span class="ftag ' + d.c.field + '">' + d.c.field + '</span> <b>' + esc(d.c.title) + '</b>'; })
        .on('click', function (e, d) { location.hash = '#/card/' + encodeURIComponent(d.id); })
        .call(d3.drag().on('start', function (e, d) { if (!e.active) sim.alphaTarget(0.3).restart(); d.fx = d.x; d.fy = d.y; })
          .on('drag', function (e, d) { d.fx = e.x; d.fy = e.y; }).on('end', function (e, d) { if (!e.active) sim.alphaTarget(0); d.fx = d.fy = null; }));
      sim.on('tick', function () {
        link.attr('x1', function (d) { return d.source.x; }).attr('y1', function (d) { return d.source.y; }).attr('x2', function (d) { return d.target.x; }).attr('y2', function (d) { return d.target.y; });
        node.attr('cx', function (d) { return d.x; }).attr('cy', function (d) { return d.y; });
      });
    };
    $('#only-x').onchange = draw; draw();
  }

  /* ---------- papers ---------- */
  function renderPapers(view) {
    var h = '<h1>My papers</h1><p class="muted">For each of your papers, the debates it sits inside, and the referee objection each one invites.</p>';
    (B.papers || []).forEach(function (p) {
      var hits = [];
      ORDER.forEach(function (id) { (CARDS[id].my_papers || []).forEach(function (m) { if (m.paper_id === p.id) hits.push({ c: CARDS[id], how: m.how }); }); });
      if (!hits.length) return;
      var known = hits.filter(function (x) { var m = mastery(x.c); return m != null && m >= 0.8; }).length;
      h += '<h2>' + esc(p.title) + ' <span class="muted mono">' + known + '/' + hits.length + ' solid</span></h2><p class="muted">' + esc(p.gist) + '</p><ul class="list">' +
        hits.map(function (x) { return '<li><span class="ftag ' + x.c.field + '">' + x.c.field + '</span> <a href="#/card/' + encodeURIComponent(x.c.id) + '"><span class="t">' + esc(x.c.title) + '</span></a><div>' + esc(x.how) + '</div></li>'; }).join('') + '</ul>';
    });
    view.innerHTML = h;
  }

  /* ---------- inbox ---------- */
  function inboxBrief(x) {
    return '<div class="new-evidence"><div class="cite"><b>' + esc(x.title) + '</b> <span class="muted">' + esc((x.authors || []).slice(0, 3).join(', ')) + (x.authors && x.authors.length > 3 ? ' et al.' : '') + ', ' + esc(x.venue || '') + ', ' + esc(x.date || '') + '</span>' +
      (x.doi ? ' <a class="mono" href="https://doi.org/' + esc(x.doi) + '" target="_blank" rel="noopener">source</a>' : '') + '</div>' +
      (x.abstract ? '<details><summary class="muted">Abstract</summary><p>' + esc(x.abstract) + '</p></details>' : '') + '</div>';
  }
  function renderInbox(view) {
    var items = (B.inbox || []).filter(function (x) { return !S.dismissed[x.id] && !isAttached(x.id); });
    var h = '<h1>Inbox</h1><p class="muted">New papers from the field journals, pulled weekly from OpenAlex and matched to the debates they bear on. Attach the ones that change a debate; they appear on that card. ' + (B.inbox_built ? 'Last pull: ' + esc(B.inbox_built) + '.' : '') + '</p>';
    if (!items.length) { view.innerHTML = h + '<p>Nothing new.</p>'; return; }
    h += items.map(function (x) {
      return '<div data-id="' + esc(x.id) + '">' + inboxBrief(x) + '<div class="row">' +
        (x.matches || []).filter(function (m) { return CARDS[m]; }).slice(0, 3).map(function (m) { return '<button class="ghost attach" data-card="' + esc(m) + '">Attach to: ' + esc(CARDS[m].title.slice(0, 60)) + '</button>'; }).join('') +
        '<button class="ghost dismiss">Dismiss</button></div></div>';
    }).join('');
    view.innerHTML = h;
    view.querySelectorAll('[data-id]').forEach(function (el) {
      var id = el.dataset.id;
      el.querySelectorAll('.attach').forEach(function (b) { b.onclick = function () { (S.attached[b.dataset.card] = S.attached[b.dataset.card] || []).push(id); save(); el.remove(); }; });
      $('.dismiss', el).onclick = function () { S.dismissed[id] = 1; save(); el.remove(); };
    });
  }

  /* ---------- search ---------- */
  function renderSearch(view, q) {
    var t = q.toLowerCase();
    var hits = ORDER.map(function (id) { return CARDS[id]; }).filter(function (c) {
      var hay = [c.title, c.stakes, (c.concepts || []).join(' '), (c.camps || []).map(function (x) { return x.name + ' ' + (x.proponents || []).join(' '); }).join(' '), (c.studies || []).map(function (s) { return s.citation; }).join(' '), (c.facts || []).join(' '), (c.drill || []).map(function (d) { return d.q; }).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(t) >= 0;
    });
    view.innerHTML = '<h1>Search: ' + esc(q) + '</h1><p class="muted">' + hits.length + ' debates</p><ul class="list">' + hits.map(function (c) { return listItem(c).replace('<li>', '<li><span class="ftag ' + c.field + '">' + c.field + '</span> '); }).join('') + '</ul>';
  }

  /* ---------- settings ---------- */
  function renderSettings(view) {
    var h = '<h1>Settings</h1><div class="form-row"><label>New debates per day <input type="number" id="npd" min="0" max="30" value="' + newPerDay() + '"></label></div>' +
      '<div class="form-row"><span>Fields in rotation:</span>' + B.fields.map(function (f) { return '<label class="check"><input type="checkbox" class="fld" value="' + f.field + '"' + (activeFields().indexOf(f.field) >= 0 ? ' checked' : '') + '> ' + esc(f.name) + '</label>'; }).join('') + '</div>' +
      '<div class="form-row"><label class="check"><input type="checkbox" id="t2"' + (S.settings.tier2 ? ' checked' : '') + '> Include tier 2 (advanced) debates</label></div>' +
      '<h2>Move progress between devices</h2><p class="muted">Progress lives in this browser. Export on one device, import on the other.</p>' +
      '<div class="row"><button class="ghost" id="exp">Export progress</button><label class="ghost" style="border:1px solid var(--border);padding:.5rem 1rem;cursor:pointer">Import progress<input type="file" id="imp" accept=".json" hidden></label></div>' +
      '<h2>Lock</h2><div class="row"><button class="ghost" id="lock">Forget password on this device</button></div>';
    view.innerHTML = h;
    $('#npd').onchange = function () { S.settings.newPerDay = Math.max(0, +this.value || 0); save(); session = null; };
    view.querySelectorAll('.fld').forEach(function (cb) { cb.onchange = function () { S.settings.fields = Array.prototype.filter.call(view.querySelectorAll('.fld'), function (x) { return x.checked; }).map(function (x) { return x.value; }); save(); session = null; }; });
    $('#t2').onchange = function () { S.settings.tier2 = this.checked; save(); session = null; };
    $('#exp').onclick = function () { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' })); a.download = 'fieldnotes-progress-' + today() + '.json'; a.click(); };
    $('#imp').onchange = function () { var f = this.files[0]; if (!f) return; f.text().then(function (t) { localStorage.setItem(STATE_KEY, t); S = loadState(); session = null; location.hash = '#/today'; }); };
    $('#lock').onclick = function () { localStorage.removeItem(PWKEY); sessionStorage.removeItem(PWKEY); location.reload(); };
  }

  window.FN = {
    get B() { return B; }, get S() { return S; }, get META() { return META; }, CARDS: CARDS,
    esc: esc, save: save, now: now, logToday: logToday, capExam: capExam, keyRaw: function () { return KEYRAW; }
  };
  boot();
})();
