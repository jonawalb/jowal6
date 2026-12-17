// Learn, Listen and Visuals views. Uses the small API app.js exposes as window.FN.
(function () {
  'use strict';
  var $ = function (sel, el) { return (el || document).querySelector(sel); };
  var F = function () { return window.FN; };
  var esc = function (s) { return F().esc(s); };
  var GROUP_NAMES = { _read: 'The Long Read', _book: 'Prep book', _morning: 'Morning of the call', _mock: 'Mock calls (phone locked)', _talk: 'Conversations (two voices)', _drive: 'Drive series: learn to explain it (3 voices)' };

  function lessons() { return F().B.lessons || []; }
  function lessonById(id) { return lessons().filter(function (l) { return l.id === id; })[0]; }
  function groupName(g) { if (GROUP_NAMES[g]) return GROUP_NAMES[g]; var f = F().B.fields.filter(function (x) { return x.field === g; })[0]; return f ? f.name : g; }
  var FIRST = ['_drive', '_morning', '_talk', '_mock', '_read', '_book'];
  function groups(list) {
    var order = [], by = {};
    list.forEach(function (x) { if (!by[x.group]) { by[x.group] = []; order.push(x.group); } by[x.group].push(x); });
    order.sort(function (a, b) { var ia = FIRST.indexOf(a), ib = FIRST.indexOf(b); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); });
    return order.map(function (g) { return { g: g, items: by[g] }; });
  }
  function prog(id) { var S = F().S; S.lessons = S.lessons || {}; return S.lessons[id] || (S.lessons[id] = { i: 0, right: 0, total: 0 }); }
  function shuffle(n) { var o = []; for (var i = 0; i < n; i++) o.push(i); for (var r = n - 1; r > 0; r--) { var j = Math.floor(Math.random() * (r + 1)), t = o[r]; o[r] = o[j]; o[j] = t; } return o; }
  function credit(item, g) { if (!item || !F().CARDS[item.split('::')[0]]) return; var S = F().S; S.items[item] = F().capExam(FSRS.review(S.items[item], g, F().now())); }

  /* ---------- fill-in blanks ---------- */
  function autoBlanks(text, lesson) {
    var out = [], m, rx = /(?:\b[dr]\s?=\s?[−-]?\.?\d[\d.]*|\$?\d[\d,.]*\s?(?:%|percent\b)|\b(?:1[6-9]|20)\d\d(?:s)?\b|\b\d{2,}[\d,.]*\b)/g;
    while ((m = rx.exec(text)) && out.length < 4) if (out.indexOf(m[0]) < 0) out.push(m[0].trim());
    var c = F().CARDS[(lesson.cards || [])[0]];
    ((c && c.studies) || []).forEach(function (s) {
      var name = (s.citation || '').split(',')[0].trim();
      if (name.length > 2 && text.indexOf(name) >= 0 && out.indexOf(name) < 0 && out.length < 6) out.push(name);
    });
    return out;
  }
  function blanked(text, blanks) {
    var work = text, keys = [];
    blanks.slice().sort(function (a, b) { return b.length - a.length; }).forEach(function (b) {
      var at = work.indexOf(b); if (!b || at < 0) return;
      keys.push(b); work = work.slice(0, at) + '\u0001' + (keys.length - 1) + '\u0002' + work.slice(at + b.length);
    });
    return esc(work).replace(/\u0001(\d+)\u0002/g, function (_, k) {
      var a = keys[+k]; return '<button class="blank" data-a="' + esc(a) + '">' + new Array(Math.min(14, Math.max(4, a.length)) + 1).join('_') + '</button>';
    });
  }
  function wireBlanks(el) {
    el.querySelectorAll('.blank').forEach(function (b) { b.onclick = function () { b.textContent = b.dataset.a; b.classList.add('shown'); b.disabled = true; }; });
  }

  /* ---------- lesson engine (used by the Learn tab and by Today for new cards) ---------- */
  function runLesson(box, lesson, opts) {
    opts = opts || {};
    var p = prog(lesson.id), S = F().S;
    if (!S.settings.readMode || !lesson.steps.length) return runSwipe(box, lesson, opts);
    if (p.i >= lesson.steps.length) { p.i = 0; p.right = 0; p.total = 0; }
    function finish() {
      p.done = F().now(); p.i = lesson.steps.length;
      (lesson.cards || []).forEach(function (id) { if (F().CARDS[id] && !S.seen[id]) { S.seen[id] = F().now(); F().logToday('new'); } });
      F().save();
      if (opts.onDone) return opts.onDone();
      var all = lessons(), k = all.indexOf(lesson), nxt = all[k + 1];
      box.innerHTML = '<div class="step"><div class="step-kind">Lesson done</div><div class="q">' + esc(lesson.title) + '</div>' +
        '<p>' + p.right + ' of ' + p.total + ' checks right. ' + ((lesson.cards || []).length ? 'Its cards are now in your review schedule.' : '') + '</p>' +
        '<div class="row">' + (nxt ? '<a class="btn" href="#/learn/' + encodeURIComponent(nxt.id) + '">Next: ' + esc(nxt.title) + '</a>' : '') +
        ' <a class="btn ghost" href="#/learn">All lessons</a></div></div>';
      box.onkey = function (k2) { if (k2 === 'Enter' && nxt) location.hash = '#/learn/' + encodeURIComponent(nxt.id); };
    }
    function render() {
      if (p.i >= lesson.steps.length) return finish();
      var st = lesson.steps[p.i], blanksOn = !!S.settings.blanks;
      var head = '<div class="lesson-head"><div><div class="step-kind">' + (opts.inline ? 'New: learn it' : 'Lesson') + ' · step ' + (p.i + 1) + ' of ' + lesson.steps.length + '</div>' +
        '<div class="muted">' + esc(lesson.title) + '</div></div>' +
        '<span><label class="check small"><input type="checkbox" id="blanks"' + (blanksOn ? ' checked' : '') + '> Fill-in blanks</label> <button class="ghost small" id="asswipe">One idea per screen</button></span></div>' +
        '<div class="progress thin"><i style="width:' + Math.round(100 * p.i / lesson.steps.length) + '%"></i></div>';
      var body = '';
      if (st.type === 'teach') {
        var txt = blanksOn ? blanked(st.text, st.blanks || autoBlanks(st.text, lesson)) : esc(st.text);
        body = (st.heading && st.heading !== lesson.title ? '<h3>' + esc(st.heading) + '</h3>' : '') +
          (st.list && !blanksOn ? '<ul class="facts">' + st.list.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '<p class="teach">' + txt + '</p>') +
          '<div class="row">' + (blanksOn ? '<button class="ghost" id="reveal">Reveal all</button> ' : '') + '<button id="cont">Continue <span class="kbd">enter</span></button></div>';
      } else if (st.kind === 'quiz') {
        body = (st.lead ? '<p class="muted">' + esc(st.lead) + '</p>' : '') + '<div class="q">' + esc(st.question) + '</div><div class="opts"></div><div class="answer" hidden></div>';
      } else {
        body = '<div class="q">' + esc(st.q) + '</div><button id="show">Show answer <span class="kbd">space</span></button><div class="answer" hidden><p>' + esc(st.a) + '</p>' +
          '<div class="row"><button class="again" id="miss">Missed it <small>key 1</small></button> <button class="good" id="got">Got it <small>key 3</small></button></div></div>';
      }
      box.innerHTML = '<div class="step lesson">' + head + body + '</div>';
      $('#blanks', box).onchange = function () { S.settings.blanks = this.checked; F().save(); render(); };
      $('#asswipe', box).onclick = function () { S.settings.readMode = false; F().save(); runSwipe(box, lesson, opts); };
      var adv = function () { p.i++; F().save(); render(); };
      if (st.type === 'teach') {
        wireBlanks(box);
        var rv = $('#reveal', box); if (rv) rv.onclick = function () { box.querySelectorAll('.blank:not(.shown)').forEach(function (b) { b.click(); }); };
        $('#cont', box).onclick = adv; box.onkey = function (k) { if (k === 'Enter') adv(); };
      } else if (st.kind === 'quiz') {
        var order = shuffle(st.options.length), chosen = false, opts2 = $('.opts', box);
        order.forEach(function (oi, i) { var b = document.createElement('button'); b.className = 'opt'; b.innerHTML = '<span class="kbd">' + (i + 1) + '</span> ' + esc(st.options[oi]); b.onclick = function () { choose(i); }; opts2.appendChild(b); });
        var choose = function (i) {
          if (chosen) return; chosen = true;
          var right = order[i] === st.answer;
          opts2.querySelectorAll('.opt').forEach(function (b, k) { b.disabled = true; if (order[k] === st.answer) b.classList.add('right'); else if (k === i) b.classList.add('wrong'); });
          p.total++; if (right) p.right++; credit(st.item, right ? 3 : 1); F().save();
          var a = $('.answer', box); a.hidden = false; a.innerHTML = '<p><b>' + (right ? 'Right.' : 'Not quite.') + '</b> ' + esc(st.explain) + '</p>';
          var b = document.createElement('button'); b.innerHTML = 'Continue <span class="kbd">enter</span>'; b.onclick = adv; a.appendChild(b);
          box.onkey = function (k) { if (k === 'Enter' || k === ' ') adv(); };
        };
        box.onkey = function (k) { var n = +k; if (n >= 1 && n <= st.options.length) choose(n - 1); };
      } else {
        var shown = false;
        var show = function () { if (shown) return; shown = true; $('#show', box).hidden = true; $('.answer', box).hidden = false; };
        var rate = function (ok) { p.total++; if (ok) p.right++; credit(st.item, ok ? 3 : 1); adv(); };
        $('#show', box).onclick = show; $('#got', box).onclick = function () { rate(true); }; $('#miss', box).onclick = function () { rate(false); };
        box.onkey = function (k) { if (!shown && (k === ' ' || k === 'Enter')) show(); else if (shown && k === '1') rate(false); else if (shown && (k === '3' || k === 'Enter')) rate(true); };
      }
    }
    render();
  }

  /* ---------- Swipe: one idea per screen ---------- */
  var NUM_RX = /(\$\d[\d,.]*\s?(?:billion|million|trillion|[BMK])?|\b\d[\d,.]*\s?(?:%|percent\b)|\b(?:1[6-9]|20)\d\d\b|\b\d[\d,.]*\s?(?:billion|million|trillion)\b)/i;
  function sentences(t) { return (t || '').replace(/\s+/g, ' ').match(/[^.!?]+(?:[.!?]+["')\]]*|$)/g) || []; }
  function chunks(t, max) {
    var out = [], cur = '';
    sentences(t).forEach(function (s) { s = s.trim(); if (!s) return; if (cur && (cur + ' ' + s).split(' ').length > max) { out.push(cur); cur = s; } else cur = cur ? cur + ' ' + s : s; });
    if (cur) out.push(cur); return out;
  }
  function autoBeat(txt, head) { var m = txt.match(NUM_RX); return m && txt.split(' ').length <= 40 ? { t: 'big', big: m[0].trim(), say: txt, head: head } : { t: 'say', say: txt, head: head }; }
  function autoBeats(lesson) {
    var out = [], st = lesson.steps;
    for (var i = 0; i < st.length; i++) {
      var s = st[i], head = s.heading && s.heading !== lesson.title ? s.heading : '';
      if (s.type === 'teach') {
        var nx = st[i + 1];
        if (s.camp && nx && nx.camp && !(st[i - 1] || {}).camp) out.push({ t: 'vs', a: { h: s.heading, say: sentences(s.text)[0] }, b: { h: nx.heading, say: sentences(nx.text)[0] }, say: 'The two sides in one line each. The next screens give each in full.' });
        (s.list || chunks(s.text, 24)).forEach(function (c, k) { out.push(autoBeat(c, k === 0 ? head : '')); });
      } else if (s.kind === 'quiz') {
        out.push({ t: 'guess', lead: s.lead, q: s.question, options: s.options, answer: s.answer, reveal: s.explain, item: s.item });
      } else {
        out.push({ t: 'recall', q: s.q, a: s.a, item: s.item });
      }
    }
    return out;
  }
  function beatsFor(lesson) { return lesson.beats && lesson.beats.length ? lesson.beats : autoBeats(lesson); }
  function hl(say, em) { var e = esc(say); if (!em || say.indexOf(em) < 0) return e; return e.replace(esc(em), '<mark>' + esc(em) + '</mark>'); }

  function runSwipe(box, lesson, opts) {
    opts = opts || {};
    var S = F().S, beats = beatsFor(lesson), p = prog(lesson.id), state = {};
    if (p.b == null || p.b >= beats.length) { p.b = 0; p.right = 0; p.total = 0; }
    function finish() {
      p.done = F().now(); p.b = beats.length;
      (lesson.cards || []).forEach(function (id) { if (F().CARDS[id] && !S.seen[id]) { S.seen[id] = F().now(); F().logToday('new'); } });
      F().save();
      if (opts.onDone) return opts.onDone();
      var all = lessons(), k = all.indexOf(lesson), nxt = all[k + 1];
      box.innerHTML = '<div class="swipe done"><div class="step-kind">Done</div><div class="big">' + p.right + ' / ' + p.total + '</div><p>guesses right in <b>' + esc(lesson.title) + '</b>.' +
        ((lesson.cards || []).length ? ' Its flashcards are now in your review schedule.' : '') + '</p><div class="row">' +
        (nxt ? '<a class="btn" href="#/learn/' + encodeURIComponent(nxt.id) + '">Next: ' + esc(nxt.title) + '</a> ' : '') +
        '<a class="btn ghost" href="#/learn">All lessons</a></div></div>';
      box.onkey = function (k2) { if ((k2 === 'Enter' || k2 === 'ArrowRight') && nxt) location.hash = '#/learn/' + encodeURIComponent(nxt.id); };
    }
    function locked(b) { return (b.t === 'guess' || b.t === 'recall') && !state[p.b]; }
    function go(d) {
      var b = beats[p.b];
      if (d > 0 && b && locked(b)) { var el = $('.swipe', box); if (el) { el.classList.remove('nudge'); void el.offsetWidth; el.classList.add('nudge'); } return; }
      p.b = Math.max(0, p.b + d); F().save(); render(d);
    }
    function render(d) {
      if (p.b >= beats.length) return finish();
      var b = beats[p.b], body = '';
      var segs = beats.map(function (_, i) { return '<i class="' + (i < p.b ? 'past' : i === p.b ? 'now' : '') + '"></i>'; }).join('');
      var top = '<div class="segs">' + segs + '</div><div class="swipe-top"><span class="muted small">' + esc(lesson.title) + '</span>' +
        (lesson.steps.length ? '<button class="ghost small" id="asread">Read as text</button>' : '') + '</div>';
      var icon = b.icon ? '<div class="icon">' + esc(b.icon) + '</div>' : '';
      var head = b.head ? '<div class="step-kind">' + esc(b.head) + '</div>' : '';
      if (b.t === 'big') body = head + icon + '<div class="big">' + esc(b.big) + '</div><p class="say">' + esc(b.say) + '</p>';
      else if (b.t === 'vs') body = head + '<div class="vs"><div><h4>' + esc(b.a.h) + '</h4><p>' + esc(b.a.say) + '</p></div><div class="vsx">vs</div><div><h4>' + esc(b.b.h) + '</h4><p>' + esc(b.b.say) + '</p></div></div>' + (b.say ? '<p class="say small">' + esc(b.say) + '</p>' : '');
      else if (b.t === 'flow') body = head + '<div class="flow">' + b.steps.map(function (s) { return '<span>' + esc(s) + '</span>'; }).join('<b>→</b>') + '</div><p class="say">' + esc(b.say || '') + '</p>';
      else if (b.t === 'pic') body = head + '<div class="icon huge">' + esc(b.icon || '') + '</div><p class="say">' + esc(b.say) + '</p>';
      else if (b.t === 'line') body = '<div class="step-kind">Say it on the call</div><p class="say line">“' + esc(b.say) + '”</p><p class="muted small">Say it out loud once before you move on.</p>';
      else if (b.t === 'guess') body = '<div class="step-kind">Guess first</div>' + (b.lead ? '<p class="muted small">' + esc(b.lead) + '</p>' : '') + '<p class="say q">' + esc(b.q) + '</p><div class="opts"></div><div class="answer" hidden></div>';
      else if (b.t === 'recall') body = '<div class="step-kind">From memory</div><p class="say q">' + esc(b.q) + '</p><button id="show">Show</button><div class="answer" hidden><p>' + esc(b.a) + '</p><div class="row"><button class="again" id="miss">Missed it</button> <button class="good" id="got">Got it</button></div></div>';
      else body = head + icon + '<p class="say">' + hl(b.say, b.em) + '</p>';
      box.innerHTML = '<div class="swipe-wrap">' + top + '<div class="swipe ' + (d < 0 ? 'in-l' : 'in-r') + ' t-' + b.t + '">' + body + '</div>' +
        '<div class="swipe-nav"><button class="ghost" id="sback"' + (p.b ? '' : ' disabled') + '>←</button><span class="mono small muted">' + (p.b + 1) + ' / ' + beats.length + '</span><button id="snext">' + (p.b === beats.length - 1 ? 'Finish' : 'Next →') + '</button></div></div>';
      if (lesson.steps.length) $('#asread', box).onclick = function () { S.settings.readMode = true; F().save(); runLesson(box, lesson, opts); };
      $('#sback', box).onclick = function () { go(-1); }; $('#snext', box).onclick = function () { go(1); };
      var card = $('.swipe', box);
      card.onclick = function (e) { if (e.target.closest('button, a') || locked(b)) return; var r = card.getBoundingClientRect(); go(e.clientX - r.left < r.width / 3 ? -1 : 1); };
      var x0 = null, y0 = null;
      card.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
      card.addEventListener('touchend', function (e) { if (x0 == null) return; var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { card.onclick = null; setTimeout(function () { go(dx < 0 ? 1 : -1); }, 0); } }, { passive: true });
      var keys = function (k) { if (k === 'ArrowRight' || k === 'Enter' || k === ' ') go(1); else if (k === 'ArrowLeft') go(-1); };
      box.onkey = keys;
      if (b.t === 'guess') {
        var order = shuffle(b.options.length), o = $('.opts', box);
        order.forEach(function (oi, i) { var el = document.createElement('button'); el.className = 'opt'; el.innerHTML = '<span class="kbd">' + (i + 1) + '</span> ' + esc(b.options[oi]); el.onclick = function () { choose(i); }; o.appendChild(el); });
        var choose = function (i) {
          if (state[p.b]) return; var right = order[i] === b.answer; state[p.b] = 1;
          o.querySelectorAll('.opt').forEach(function (el, k) { el.disabled = true; if (order[k] === b.answer) el.classList.add('right'); else if (k === i) el.classList.add('wrong'); });
          p.total++; if (right) p.right++; credit(b.item, right ? 3 : 1); F().save();
          var a = $('.answer', box); a.hidden = false; a.innerHTML = '<p><b>' + (right ? 'Yes.' : 'No.') + '</b> ' + esc(b.reveal || '') + '</p>';
          box.onkey = keys;
        };
        box.onkey = function (k) { var n = +k; if (n >= 1 && n <= b.options.length) choose(n - 1); else if (k === 'ArrowLeft') go(-1); };
        if (state[p.b]) box.onkey = keys;
      } else if (b.t === 'recall') {
        var shown = false, show = function () { shown = true; $('#show', box).hidden = true; $('.answer', box).hidden = false; };
        var rate = function (ok) { if (state[p.b]) return; state[p.b] = 1; p.total++; if (ok) p.right++; credit(b.item, ok ? 3 : 1); go(1); };
        $('#show', box).onclick = show; $('#got', box).onclick = function () { rate(true); }; $('#miss', box).onclick = function () { rate(false); };
        box.onkey = function (k) { if (!shown && (k === ' ' || k === 'Enter')) show(); else if (shown && k === '1') rate(false); else if (shown && (k === '3' || k === 'Enter')) rate(true); else if (k === 'ArrowLeft') go(-1); };
      }
    }
    render(1);
  }

  /* ---------- Learn tab ---------- */
  function renderLearn(view, id) {
    if (id) {
      var l = lessonById(id); if (!l) { view.innerHTML = '<p>No such lesson.</p>'; return; }
      var talk = trackFor((F().B.talks || {})[l.id]);
      var card = (l.cards || []).length === 1 && l.auto ? '<a href="#/card/' + encodeURIComponent(l.cards[0]) + '">Full card</a> · ' : '';
      view.innerHTML = '<p class="muted small"><a href="#/learn">All lessons</a> · ' + card + (trackFor(l.id) ? '<a href="#" id="listen1">Listen to this lesson</a>' : '') +
        (talk ? ' · <a href="#" id="talk1">Hear it as a conversation</a>' : '') + '</p><div id="stepbox"></div>';
      var tk = $('#talk1'); if (tk) tk.onclick = function (e) { e.preventDefault(); playQueue([talk], 0); };
      var ln = $('#listen1'); if (ln) ln.onclick = function (e) { e.preventDefault(); playQueue([trackFor(l.id)], 0); };
      return runLesson($('#stepbox'), l);
    }
    var all = lessons(), S = F().S;
    var done = all.filter(function (l) { return prog(l.id).done; }).length;
    var h = '<h1>Learn</h1><p class="muted">One idea per screen. Tap or swipe to move on; you guess before each answer. Finishing a lesson puts its ' + (F().META.unit || 'debates') +
      ' into your review schedule. Prefer paragraphs? Tap <b>Read as text</b> inside any lesson.</p>' +
      '<p class="mono small">' + done + ' of ' + all.length + ' lessons done</p>';
    groups(all).forEach(function (gr) {
      var gd = gr.items.filter(function (l) { return prog(l.id).done; }).length;
      h += '<details class="lgroup"' + (gr.g.charAt(0) === '_' || gr.items.length < 30 && gd < gr.items.length ? ' open' : '') + '><summary><h2>' + esc(groupName(gr.g)) + ' <span class="muted mono">' + gd + '/' + gr.items.length + '</span></h2></summary><ol class="list lessons">' +
        gr.items.map(function (l) {
          var p = prog(l.id), st = p.done ? '<span class="repl replicated">done ' + p.right + '/' + p.total + '</span>' : (p.b ? '<span class="repl mixed">screen ' + (p.b + 1) + '</span>' : p.i ? '<span class="repl mixed">step ' + (p.i + 1) + '/' + l.steps.length + '</span>' : '');
          var mins = l.minutes || Math.max(2, Math.round(l.steps.length * 0.7));
          return '<li><a href="#/learn/' + encodeURIComponent(l.id) + '"><span class="t">' + esc(l.title) + '</span></a> <span class="muted mono">' + mins + ' min</span> ' + st + '</li>';
        }).join('') + '</ol></details>';
    });
    view.innerHTML = h;
  }

  /* ---------- Listen ---------- */
  var player = null, queue = [], qi = 0, urls = {}, pre = null;
  function tracks() { return F().B.audio || []; }
  var CASTS = { a: 'British host, American guests', b: 'American host, British skeptic' };
  function cast() { return F().S.settings.cast || 'a'; }
  function listenTracks() {
    var all = tracks().filter(function (t) { return t.group !== '_clip'; }), has = {};
    all.forEach(function (t) { if (t.cast === cast()) has[t.base] = 1; });
    return all.filter(function (t) { return !t.cast || t.cast === cast() || (t.cast === 'a' && !has[t.base]); });
  }
  function trackFor(id) { return tracks().filter(function (t) { return t.id === id; })[0]; }
  function decryptTrack(t) {
    if (urls[t.id]) return Promise.resolve(urls[t.id]);
    return fetch('data/audio/' + t.file).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(function (buf) {
      var raw = F().keyRaw();
      if (!raw) return buf;
      return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']).then(function (key) {
        var u = new Uint8Array(buf); return crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, key, u.slice(12));
      });
    }).then(function (plain) { return (urls[t.id] = URL.createObjectURL(new Blob([plain], { type: 'audio/mp4' }))); });
  }
  function ensurePlayer() {
    if (player) return player;
    var bar = document.createElement('div'); bar.id = 'player'; bar.className = 'player'; bar.hidden = true;
    bar.innerHTML = '<div class="ptitle mono small" id="ptitle"></div><audio id="paudio" controls preload="auto"></audio>' +
      '<div class="row pbtns"><button class="ghost" id="pprev">Prev</button><button class="ghost" id="pnext">Next</button>' +
      '<span class="prates" role="group" aria-label="Speed">' + [1, 1.1, 1.25, 1.5].map(function (r) { return '<button class="small ghost" data-rate="' + r + '">' + r + '\u00d7</button>'; }).join('') + '</span>' +
      '<button class="ghost" id="psave">Save file</button><button class="ghost" id="pclose">Close</button></div>';
    document.body.appendChild(bar);
    player = $('#paudio');
    var S = F().S;
    if ([1, 1.1, 1.25, 1.5].indexOf(S.settings.rate) < 0) S.settings.rate = 1;
    function showRate() { bar.querySelectorAll('[data-rate]').forEach(function (b) { b.classList.toggle('ghost', +b.dataset.rate !== (S.settings.rate || 1)); }); }
    bar.querySelectorAll('[data-rate]').forEach(function (b) { b.onclick = function () { S.settings.rate = +b.dataset.rate; player.playbackRate = S.settings.rate; F().save(); showRate(); }; });
    showRate();
    $('#pprev').onclick = function () { if (qi > 0) load(qi - 1); };
    $('#pnext').onclick = function () { if (qi < queue.length - 1) load(qi + 1); };
    $('#pclose').onclick = function () { player.pause(); bar.hidden = true; document.body.classList.remove('has-player'); };
    $('#psave').onclick = function () { var t = queue[qi]; if (!t) return; decryptTrack(t).then(function (u) { var a = document.createElement('a'); a.href = u; a.download = t.title.replace(/[^\w\s-]/g, '').slice(0, 60) + '.m4a'; a.click(); }); };
    player.addEventListener('ended', function () {
      var S2 = F().S; S2.listened = S2.listened || {}; S2.listened[queue[qi].id] = F().now(); F().save();
      if (qi < queue.length - 1) load(qi + 1);
      if (location.hash.indexOf('#/listen') === 0) markListened();
    });
    player.addEventListener('ratechange', function () { });
    player.addEventListener('loadedmetadata', function () { player.playbackRate = S.settings.rate || 1; });
    player.addEventListener('play', function () { player.playbackRate = S.settings.rate || 1; });
    if ('mediaSession' in navigator) {
      var ms = navigator.mediaSession;
      ms.setActionHandler('play', function () { player.play(); });
      ms.setActionHandler('pause', function () { player.pause(); });
      ms.setActionHandler('previoustrack', function () { if (qi > 0) load(qi - 1); });
      ms.setActionHandler('nexttrack', function () { if (qi < queue.length - 1) load(qi + 1); });
      try { ms.setActionHandler('seekbackward', function () { player.currentTime = Math.max(0, player.currentTime - 15); }); ms.setActionHandler('seekforward', function () { player.currentTime += 30; }); } catch (e) { /* unsupported */ }
    }
    return player;
  }
  function load(i) {
    qi = i; var t = queue[i];
    $('#ptitle').textContent = (i + 1) + '/' + queue.length + ' · ' + t.title;
    decryptTrack(t).then(function (u) {
      player.src = u; player.play().catch(function () { /* needs a tap on iOS */ });
      if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: F().META.title || 'Field Notes', album: groupName(t.group) });
      // Decrypt the next track now, so it can start while the phone is locked.
      if (queue[i + 1]) decryptTrack(queue[i + 1]).catch(function () { });
      Object.keys(urls).forEach(function (k) { if (k !== t.id && (!queue[i + 1] || k !== queue[i + 1].id) && (!queue[i - 1] || k !== queue[i - 1].id)) { URL.revokeObjectURL(urls[k]); delete urls[k]; } });
    }).catch(function (e) { $('#ptitle').textContent = 'Could not load audio: ' + e.message; });
  }
  function playQueue(list, start) {
    ensurePlayer(); queue = list; $('#player').hidden = false; document.body.classList.add('has-player'); load(start || 0);
  }
  function fmt(s) { var m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; }
  function markListened() {
    var L = F().S.listened || {};
    document.querySelectorAll('[data-track]').forEach(function (el) { el.classList.toggle('heard', !!L[el.dataset.track]); });
  }
  function renderListen(view) {
    var ts = listenTracks();
    if (!ts.length) { view.innerHTML = '<h1>Listen</h1><p class="muted">Audio has not been built for this site yet.</p>'; return; }
    var total = ts.reduce(function (a, t) { return a + t.seconds; }, 0);
    var h = '<h1>Listen</h1><p class="muted">Start with the Drive series. Every track keeps playing with the phone locked, and Play all runs a whole group in order; use the lock-screen controls to skip. ' +
      fmt(total) + ' in ' + ts.length + ' tracks.</p><p class="small muted">Before you set off: tap <b>Save for offline</b> on a group while on wifi. Files are stored encrypted on this device.</p>';
    groups(ts).forEach(function (gr, gi) {
      var secs = gr.items.reduce(function (a, t) { return a + t.seconds; }, 0);
      h += '<details class="lgroup"' + (gi === 0 ? ' open' : '') + '><summary><h2>' + esc(groupName(gr.g)) + ' <span class="muted mono">' + fmt(secs) + '</span></h2></summary>' +
        '<div class="row"><button data-playall="' + esc(gr.g) + '">Play all</button> <button class="ghost" data-offline="' + esc(gr.g) + '">Save for offline</button> <span class="mono small" data-offstat="' + esc(gr.g) + '"></span></div>' +
        '<ol class="list lessons">' + gr.items.map(function (t, i) {
          return '<li data-track="' + esc(t.id) + '"><a href="#" data-play="' + esc(gr.g) + '" data-i="' + i + '"><span class="t">' + esc(t.title) + '</span></a> <span class="muted mono">' + fmt(t.seconds) + '</span></li>';
        }).join('') + '</ol></details>';
    });
    if (tracks().some(function (t) { return t.cast; })) {
      h = h.replace('</p><p class="small muted">Before you set off', '</p><div class="row castpick"><span class="small muted">Voices:</span> ' +
        Object.keys(CASTS).map(function (k) { return '<button class="small' + (k === cast() ? '' : ' ghost') + '" data-cast="' + k + '">' + esc(CASTS[k]) + '</button>'; }).join(' ') +
        '</div><p class="small muted">Before you set off');
    }
    view.innerHTML = h; markListened();
    view.querySelectorAll('[data-cast]').forEach(function (b) { b.onclick = function () { F().S.settings.cast = b.dataset.cast; F().save(); renderListen(view); }; });
    var byG = {}; groups(ts).forEach(function (gr) { byG[gr.g] = gr.items; });
    view.querySelectorAll('[data-playall]').forEach(function (b) { b.onclick = function () { playQueue(byG[b.dataset.playall], 0); }; });
    view.querySelectorAll('[data-play]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); playQueue(byG[a.dataset.play], +a.dataset.i); }; });
    view.querySelectorAll('[data-offline]').forEach(function (b) {
      b.onclick = function () {
        var list = byG[b.dataset.offline], n = 0, stat = view.querySelector('[data-offstat="' + b.dataset.offline + '"]');
        b.disabled = true;
        var step = function () {
          if (n >= list.length) { stat.textContent = 'saved ' + list.length + ' tracks'; return; }
          fetch('data/audio/' + list[n].file).then(function () { n++; stat.textContent = n + '/' + list.length; step(); }).catch(function () { stat.textContent = 'stopped at ' + n + ' (offline?)'; b.disabled = false; });
        };
        step();
      };
    });
    if (window.caches) groups(ts).forEach(function (gr) {
      caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf('fn-audio') === 0; }).map(function (k) { return caches.open(k); })); }).then(function (cs) {
        return Promise.all(gr.items.map(function (t) { return Promise.all(cs.map(function (c) { return c.match('data/audio/' + t.file); })).then(function (r) { return r.some(Boolean); }); }));
      }).then(function (hits) { var c = hits.filter(Boolean).length, el = view.querySelector('[data-offstat="' + gr.g + '"]'); if (el && c) el.textContent = c + '/' + gr.items.length + ' offline'; });
    });
  }


  /* ---------- Mock call ---------- */
  var call = null;
  function clip(id) { return tracks().filter(function (t) { return t.id === id; })[0]; }
  function allDrills() {
    var out = [];
    F().B.fields.forEach(function (f) {
      if (f.field === 'logistics') return;
      f.debates.forEach(function (c) { (c.drill || []).forEach(function (d, i) { var id = c.id + '::d' + i; if (clip('q:' + id)) out.push({ id: id, d: d, card: c, section: f.field }); }); });
    });
    return out;
  }
  function pickCall(n) {
    var ds = allDrills(), S = F().S;
    var opener = ds.filter(function (x) { return x.d.q.trim() === 'Tell me about yourself.'; })[0];
    // Weakest first: unseen or low recall strength gets picked more often.
    var weight = function (x) { var r = FSRS.retrievability(S.items[x.id], F().now()); return r == null ? 1 : 1.2 - r; };
    var pool = ds.filter(function (x) { return x !== opener; }).map(function (x) { return { x: x, k: Math.pow(Math.random(), 1 / weight(x)) }; })
      .sort(function (a, b) { return b.k - a.k; }).map(function (o) { return o.x; });
    var seen = {}, picks = [];
    pool.forEach(function (x) { if (picks.length < n - 1 && !seen[x.card.id]) { seen[x.card.id] = 1; picks.push(x); } });
    return (opener ? [opener] : []).concat(picks);
  }
  function playClip(id) {
    var t = clip(id), a = $('#callaudio');
    if (!t) return Promise.resolve();
    return decryptTrack(t).then(function (u) {
      return new Promise(function (res) { a.onended = res; a.onerror = res; a.src = u; a.play().catch(res); });
    });
  }
  function renderCall(view) {
    if (!allDrills().length) { view.innerHTML = '<h1>Mock call</h1><p class="muted">No interviewer audio built for this site.</p>'; return; }
    var S = F().S, o = S.settings.call || (S.settings.call = { n: 8, follow: true, rec: true, hide: true });
    view.innerHTML = '<h1>Mock call</h1><p class="muted">An interviewer voice asks the questions; you answer out loud, as on the phone. It starts with "Tell me about yourself", then picks questions you know least well. ' +
      'Recordings stay in this page only: nothing is uploaded, and they are gone when you leave.</p>' +
      '<div class="callopts"><label>Questions <select id="cn"><option>5</option><option>8</option><option>12</option></select></label>' +
      '<label class="check"><input type="checkbox" id="cf"> Follow-up questions</label>' +
      '<label class="check"><input type="checkbox" id="cr"> Record my answers</label>' +
      '<label class="check"><input type="checkbox" id="ch"> Phone mode: hide the question text</label></div>' +
      '<div class="row"><button id="cgo">Start the call</button></div><audio id="callaudio" hidden></audio><div id="stepbox"></div>';
    $('#cn').value = String(o.n); $('#cf').checked = o.follow; $('#cr').checked = o.rec; $('#ch').checked = o.hide;
    $('#cgo').onclick = function () {
      o.n = +$('#cn').value; o.follow = $('#cf').checked; o.rec = $('#cr').checked; o.hide = $('#ch').checked; F().save();
      var go = function (stream) {
        call = { qs: pickCall(o.n), i: 0, stream: stream, takes: [], o: o };
        $('.callopts').hidden = true; $('#cgo').hidden = true;
        playClip('x:hello').then(function () { ask(); });
      };
      if (o.rec && navigator.mediaDevices && window.MediaRecorder) navigator.mediaDevices.getUserMedia({ audio: true }).then(go).catch(function () { o.rec = false; go(null); });
      else go(null);
    };
  }
  function ask(isFollow) {
    var box = $('#stepbox'), q = call.qs[call.i];
    if (!q) return closeCall();
    var text = isFollow ? q.d.followup : q.d.q, secs = isFollow ? 45 : (q.d.seconds || 90);
    box.innerHTML = '<div class="step"><div class="step-kind">Question ' + (call.i + 1) + ' of ' + call.qs.length + (isFollow ? ' · follow-up' : '') + '</div>' +
      '<div class="q">' + (call.o.hide ? '<span class="muted">Listening...</span>' : esc(text)) + '</div>' +
      '<div class="drill-timer" id="tm">' + secs + 's</div><div class="progress"><i id="tbar" style="width:100%"></i></div>' +
      '<div class="row"><button id="cdone" disabled>Done answering <span class="kbd">enter</span></button> <button class="ghost" id="crep">Repeat question</button> <button class="ghost" id="cend">End call</button></div></div>';
    var left = secs, timer = null, rec = null, chunks = [], t0 = 0;
    var take = { q: q, follow: !!isFollow, text: text, secs: secs };
    var startAnswer = function () {
      $('#cdone').disabled = false; t0 = Date.now();
      if (call.o.hide) $('.q', box).innerHTML = '<span class="muted">Answer now.</span>';
      if (call.stream) { rec = new MediaRecorder(call.stream); rec.ondataavailable = function (e) { chunks.push(e.data); }; rec.start(); }
      timer = setInterval(function () { left--; $('#tm').textContent = left >= 0 ? left + 's' : 'over by ' + (-left) + 's'; $('#tm').classList.toggle('over', left < 0); $('#tbar').style.width = Math.max(0, 100 * left / secs) + '%'; }, 1000);
    };
    var finish = function () {
      if (take.done) return; take.done = true; $('#cdone').disabled = true;
      clearInterval(timer); take.used = Math.round((Date.now() - t0) / 1000);
      var after = function () {
        call.takes.push(take);
        if (!isFollow && call.o.follow && q.d.followup && clip('f:' + q.id)) return playClip('f:' + q.id).then(function () { ask(true); });
        call.i++; ask();
      };
      if (rec && rec.state !== 'inactive') { rec.onstop = function () { take.url = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })); after(); }; rec.stop(); } else after();
    };
    $('#cdone').onclick = function () { if (!$('#cdone').disabled) finish(); };
    $('#crep').onclick = function () { playClip((isFollow ? 'f:' : 'q:') + q.id); };
    $('#cend').onclick = function () { clearInterval(timer); if (rec && rec.state !== 'inactive') rec.stop(); call.qs = call.qs.slice(0, call.i); closeCall(); };
    box.onkey = function (k) { if (k === 'Enter' && !$('#cdone').disabled) finish(); };
    if (isFollow) startAnswer(); else playClip('q:' + q.id).then(startAnswer);
  }
  function closeCall() {
    if (call.stream) call.stream.getTracks().forEach(function (t) { t.stop(); });
    var box = $('#stepbox');
    box.innerHTML = '<div class="step"><div class="step-kind">Call over: review your answers</div><p class="muted">Listen back to each answer next to the points, then rate it. Ratings feed your review schedule.</p>' +
      call.takes.map(function (t, k) {
        var d = t.q.d, over = t.used > t.secs;
        return '<div class="take"><h3>' + (t.follow ? 'Follow-up: ' : '') + esc(t.text) + '</h3>' +
          '<p class="mono small' + (over ? ' over' : '') + '">' + t.used + 's of ' + t.secs + 's' + (over ? ' (too long)' : '') + '</p>' +
          (t.url ? '<audio controls src="' + t.url + '"></audio>' : '') +
          (t.follow ? '' : '<ul>' + (d.points || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' + (d.trap ? '<p><b>Trap:</b> ' + esc(d.trap) + '</p>' : '') +
            '<div class="rate" data-k="' + k + '"><button class="again" data-g="1">Again</button><button class="hard" data-g="2">Hard</button><button class="good" data-g="3">Good</button><button class="easy" data-g="4">Easy</button></div>') + '</div>';
      }).join('') + '<div class="row"><button id="cagain">Another call</button></div></div>';
    box.querySelectorAll('.rate').forEach(function (r) {
      r.querySelectorAll('button').forEach(function (b) {
        b.onclick = function () { credit(call.takes[+r.dataset.k].q.id, +b.dataset.g); F().save(); r.innerHTML = '<span class="mono small">rated ' + b.textContent + '</span>'; };
      });
    });
    $('#cagain').onclick = function () { renderCall($('#view')); };
    box.onkey = null;
  }

  /* ---------- Call sheet ---------- */
  function renderSheet(view) {
    var sh = F().B.sheet;
    if (!sh) { view.innerHTML = '<p>No call sheet for this site.</p>'; return; }
    view.innerHTML = '<h1>' + esc(sh.title) + '</h1><p class="muted small noprint">Keep this open during the call. <a href="#" id="pr">Print</a></p><div class="sheet">' +
      sh.sections.map(function (s) { return '<section><h3>' + esc(s.h) + '</h3><ul>' + s.items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></section>'; }).join('') + '</div>';
    $('#pr').onclick = function (e) { e.preventDefault(); window.print(); };
  }

  /* ---------- Visuals ---------- */
  function renderVisuals(view) {
    var V = F().B.visuals, h = '';
    if (V) {
      h += '<h1>Visuals</h1><h2>The compute stack</h2><p class="muted">Top to bottom, from design software to deployment. Tap a layer.</p><div class="stack">' +
        (V.stack || []).map(function (s, i) {
          return '<div class="layer" data-i="' + i + '"><button class="layer-btn"><span class="mono">' + (i + 1) + '</span> ' + esc(s.layer) + '</button><div class="layer-body" hidden>' +
            '<dl><dt>Leaders</dt><dd>' + esc(s.leaders) + '</dd><dt>China</dt><dd>' + esc(s.china) + '</dd>' + (s.hook ? '<dt>Policy hook</dt><dd>' + esc(s.hook) + '</dd>' : '') + '</dl>' +
            (s.detail ? '<p>' + esc(s.detail) + '</p>' : '') + chips(s.cards) + '</div></div>';
        }).join('') + '</div>';
      if ((V.metrics || []).length) h += '<h2>Metrics</h2><p class="muted">Say the definition, then tap to check.</p><div class="flips">' + V.metrics.map(function (m) {
        return '<button class="flip"><b>' + esc(m.term) + '</b><span hidden>' + esc(m.definition) + '</span></button>';
      }).join('') + '</div>';
      if ((V.timeline || []).length) h += timeline(V.timeline.map(function (t) { return { sort: t.sort, date: t.date, text: t.event, group: t.group, tag: t.tag }; }), 'Timeline, 2022 to 2027');
    } else {
      var ev = [];
      F().B.fields.forEach(function (f) {
        f.debates.forEach(function (c) {
          (c.studies || []).forEach(function (s) { if (s.year && c.tier === 1) ev.push({ sort: String(s.year), date: String(s.year), text: s.finding, head: s.citation.split(/\s\(\d{4}/)[0], group: f.field, card: c.id }); });
        });
      });
      h += '<h1>Visuals</h1>' + timeline(ev, 'Landmark studies by decade (core debates)');
    }
    view.innerHTML = h;
    view.querySelectorAll('.layer-btn').forEach(function (b) { b.onclick = function () { var body = b.nextElementSibling; body.hidden = !body.hidden; b.parentNode.classList.toggle('open', !body.hidden); }; });
    view.querySelectorAll('.flip').forEach(function (b) { b.onclick = function () { var s = $('span', b); s.hidden = !s.hidden; b.classList.toggle('open', !s.hidden); }; });
    wireTimeline(view);
  }
  function chips(ids) {
    ids = (ids || []).filter(function (id) { return F().CARDS[id]; });
    return ids.length ? '<div class="chips">' + ids.map(function (id) { return '<a class="chip" href="#/card/' + encodeURIComponent(id) + '">' + esc(F().CARDS[id].title) + '</a>'; }).join('') + '</div>' : '';
  }
  function timeline(ev, title) {
    ev.sort(function (a, b) { return a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0; });
    var gs = []; ev.forEach(function (e) { if (gs.indexOf(e.group) < 0) gs.push(e.group); });
    var period = function (e) { var y = +e.sort.slice(0, 4); return ev.length > 80 ? Math.floor(y / 10) * 10 + 's' : String(y); };
    var h = '<h2>' + esc(title) + '</h2><div class="row small"><label class="check small"><input type="checkbox" id="tl-test"> Test me: hide the events</label></div>' +
      '<div class="chips tl-filter">' + gs.map(function (g, i) { return '<button class="chip on" data-g="' + esc(g) + '"><i class="dot g' + (i % 9) + '"></i>' + esc(groupName(g)) + '</button>'; }).join('') + '</div><div class="timeline">';
    var last = null;
    ev.forEach(function (e) {
      var p = period(e); if (p !== last) { h += '<div class="tl-year">' + esc(p) + '</div>'; last = p; }
      h += '<div class="tl-ev" data-g="' + esc(e.group) + '"><span class="dot g' + (gs.indexOf(e.group) % 9) + '"></span><div><div class="mono small">' + esc(e.date) + (e.tag ? ' · ' + esc(e.tag) : '') + (e.head ? ' · ' + esc(e.head) : '') + '</div>' +
        '<div class="tl-text">' + esc(e.text) + (e.card ? ' <a class="mono small" href="#/learn/' + encodeURIComponent('c:' + e.card) + '">lesson</a>' : '') + '</div></div></div>';
    });
    return h + '</div>';
  }
  function wireTimeline(view) {
    var off = {};
    view.querySelectorAll('.tl-filter .chip').forEach(function (b) {
      b.onclick = function () { off[b.dataset.g] = !off[b.dataset.g]; b.classList.toggle('on', !off[b.dataset.g]); view.querySelectorAll('.tl-ev').forEach(function (e) { e.hidden = !!off[e.dataset.g]; }); };
    });
    var t = $('#tl-test', view); if (!t) return;
    t.onchange = function () { view.querySelector('.timeline').classList.toggle('testing', t.checked); };
    view.querySelectorAll('.tl-ev').forEach(function (e) { e.onclick = function (ev) { if (ev.target.tagName !== 'A') e.classList.toggle('peek'); }; });
  }

  window.FNL = { renderSheet: renderSheet, renderCall: renderCall, renderLearn: renderLearn, renderListen: renderListen, renderVisuals: renderVisuals, runLesson: runLesson, runSwipe: runSwipe, lessonById: lessonById };
})();
