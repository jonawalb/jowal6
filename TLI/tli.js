// Taiwan Leadership Index, light jwalberg.com edition: China + Taiwan network with a profile panel.
(function () {
  const D = window.TLI;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COLOR = { CHN: '#b3261e', TWN: '#1f7a4d' };
  const OUT = new Set(['removed', 'under_investigation', 'unaccounted']);
  const STATUS = { removed: 'Removed', under_investigation: 'Under investigation', unaccounted: 'Replaced, fate not announced', retired: 'Retired' };
  const LAYER = {
    co: { label: 'Served together', color: '#5b84b1', dash: null },
    hi: { label: 'Reporting line', color: '#16191c', dash: null },
    ca: { label: 'Appeared together', color: '#c27c0e', dash: '5 3' },
    rel: { label: 'Personal relation', color: '#3a5fa0', dash: null },
    fa: { label: 'Same faction', color: '#7b4fa0', dash: '2 3' },
  };
  const ORDER = ['hi', 'rel', 'fa', 'co', 'ca'];
  const relColor = s => (s === 1 ? '#2f62b0' : s === -1 ? '#c0392b' : '#8a939c');
  const PICKS = ['Xi Jinping', 'Zhang Youxia', 'He Weidong', 'Lin Xiangyang', 'Lai Ching-te', 'Wellington Koo', 'Cheng Li-wun'];

  const people = D.people.map(p => ({ ...p }));
  const byId = new Map(people.map(p => [p.id, p]));
  const edges = D.edges.filter(e => byId.has(e.a) && byId.has(e.b)).map(e => ({ ...e, source: e.a, target: e.b }));
  const nbrs = new Map(people.map(p => [p.id, []]));
  edges.forEach(e => { nbrs.get(e.a).push(e); nbrs.get(e.b).push(e); });
  people.forEach(p => { p.deg = nbrs.get(p.id).length; p.r = p.t === 1 ? 9 : p.t === 2 ? 6 : 4.5; });

  const state = { layers: new Set(Object.keys(LAYER)), purged: true, sel: null };

  // Controls
  $('layers').innerHTML = Object.entries(LAYER).map(([k, v]) =>
    `<button type="button" data-l="${k}" aria-pressed="true"><i style="border-top-color:${v.color};${v.dash ? 'border-top-style:dashed' : ''}"></i>${v.label}</button>`).join('');
  $('layers').addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    const k = b.dataset.l; state.layers.has(k) ? state.layers.delete(k) : state.layers.add(k);
    b.setAttribute('aria-pressed', state.layers.has(k)); render();
  });
  $('purged').addEventListener('change', e => { state.purged = e.target.checked; render(); });
  $('names').innerHTML = people.map(p => `<option value="${esc(p.n)}">`).join('');
  $('q').addEventListener('change', e => {
    const v = e.target.value.trim().toLowerCase();
    const p = people.find(x => x.n.toLowerCase() === v) || people.find(x => x.n.toLowerCase().includes(v) || (x.nn || '').includes(e.target.value.trim()));
    if (p) select(p.id, true);
  });
  $('asof').textContent = `Data as of ${D.asOf}.`;

  // Graph
  const host = $('graph');
  const W = () => host.clientWidth, H = () => host.clientHeight;
  const svg = d3.select(host).append('svg');
  const g = svg.append('g');
  const zoom = d3.zoom().scaleExtent([0.3, 4]).on('zoom', ev => { g.attr('transform', ev.transform); const k = ev.transform.k; g.selectAll('.node text').style('font-size', (11 / Math.sqrt(k)) + 'px').attr('stroke-width', 3 / k); });
  svg.call(zoom).on('dblclick.zoom', null);
  svg.on('click', ev => { if (ev.target === svg.node()) select(null); });

  const linkG = g.append('g'), nodeG = g.append('g');
  const link = linkG.selectAll('line').data(edges).join('line').attr('class', 'link')
    .attr('stroke', e => (e.l === 'rel' ? relColor(e.sign) : LAYER[e.l].color))
    .attr('stroke-dasharray', e => LAYER[e.l].dash)
    .attr('stroke-width', e => (e.l === 'hi' ? 1.6 : e.l === 'rel' ? 1.8 : 1.1));
  const node = nodeG.selectAll('g').data(people).join('g').attr('class', 'node')
    .on('click', (ev, p) => { ev.stopPropagation(); select(p.id); })
    .on('mouseenter', (ev, p) => tip(p, ev)).on('mousemove', (ev, p) => tip(p, ev)).on('mouseleave', () => { $('tip').hidden = true; })
    .call(d3.drag().on('start', (ev, p) => { if (!ev.active) sim.alphaTarget(0.2).restart(); p.fx = p.x; p.fy = p.y; })
      .on('drag', (ev, p) => { p.fx = ev.x; p.fy = ev.y; })
      .on('end', (ev, p) => { if (!ev.active) sim.alphaTarget(0); p.fx = null; p.fy = null; }));
  node.append('circle').attr('r', p => p.r)
    .attr('fill', p => (OUT.has(p.st) ? '#fff' : COLOR[p.c]))
    .attr('stroke', p => (OUT.has(p.st) ? COLOR[p.c] : '#fff'))
    .attr('stroke-width', p => (OUT.has(p.st) ? 2.4 : 1.2));
  node.append('text').attr('dx', p => p.r + 3).attr('dy', 4).text(p => p.n);

  const sim = d3.forceSimulation(people)
    .force('link', d3.forceLink(edges).id(p => p.id).distance(e => (e.l === 'co' ? 34 : 46)).strength(e => (e.l === 'co' ? 0.25 : 0.5)))
    .force('charge', d3.forceManyBody().strength(p => (p.t === 1 ? -220 : -70)))
    .force('x', d3.forceX(p => (p.c === 'CHN' ? 0.3 : 0.7) * W()).strength(0.09))
    .force('y', d3.forceY(() => H() / 2).strength(0.07))
    .force('collide', d3.forceCollide(p => (p.t === 1 ? p.r + 16 : p.r + 3)).strength(0.9))
    .on('tick', () => {
      link.attr('x1', e => e.source.x).attr('y1', e => e.source.y).attr('x2', e => e.target.x).attr('y2', e => e.target.y);
      node.attr('transform', p => `translate(${p.x},${p.y})`);
    });
  sim.on('end', () => { if (!state.fitted) { state.fitted = true; fit(); } });

  function visible(p) { return state.purged || !OUT.has(p.st); }
  function render() {
    const vis = new Set(people.filter(visible).map(p => p.id));
    const sel = state.sel, near = new Set();
    if (sel) { near.add(sel); nbrs.get(sel).forEach(e => { if (state.layers.has(e.l)) { near.add(e.a); near.add(e.b); } }); }
    link.attr('display', e => (state.layers.has(e.l) && vis.has(e.a) && vis.has(e.b) ? null : 'none'))
      .classed('faded', e => sel && !(e.a === sel || e.b === sel || e.source.id === sel || e.target.id === sel));
    node.attr('display', p => (vis.has(p.id) ? null : 'none')).classed('faded', p => sel && !near.has(p.id));
    node.select('text').attr('display', p => ((sel ? near.has(p.id) : p.t === 1) ? null : 'none'))
      .attr('font-weight', p => (p.id === sel ? 700 : 500));
  }

  function tip(p, ev) {
    const t = $('tip'), r = host.getBoundingClientRect();
    const cur = p.posts.find(x => !x.e) || p.posts[0];
    t.innerHTML = `<b>${esc(p.n)}${p.nn ? ' ' + esc(p.nn) : ''}</b>${cur ? esc(cur.t) + ', ' + esc(cur.o) : ''}${OUT.has(p.st) ? `<br>${STATUS[p.st]}${p.sd ? ' (' + esc(p.sd) + ')' : ''}` : ''}`;
    t.hidden = false;
    const x = ev.clientX - r.left + 14, y = ev.clientY - r.top + 14;
    t.style.left = Math.min(x, r.width - 270) + 'px'; t.style.top = Math.min(y, r.height - 70) + 'px';
  }

  function fit(ids) {
    const pts = people.filter(p => (ids ? ids.has(p.id) : visible(p)) && p.x != null);
    if (!pts.length) return;
    const [x0, x1] = d3.extent(pts, p => p.x), [y0, y1] = d3.extent(pts, p => p.y);
    const pad = 80, k = Math.min(ids ? 1.7 : 1.4, 0.95 / Math.max((x1 - x0 + pad) / W(), (y1 - y0 + pad) / H()));
    svg.transition().duration(600).call(zoom.transform, d3.zoomIdentity.translate(W() / 2, H() / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2));
  }
  $('zin').onclick = () => svg.transition().call(zoom.scaleBy, 1.4);
  $('zout').onclick = () => svg.transition().call(zoom.scaleBy, 1 / 1.4);
  $('zfit').onclick = () => fit();

  // Panel
  const when = x => `${x.s || '?'} – ${x.e || 'now'}`;
  const srcLink = (u, label = 'source') => (u ? `<a class="src" href="${esc(u)}" target="_blank" rel="noopener">${label}</a>` : '');
  function photo(p) {
    const ini = p.n.split(/\s+/).map(w => w[0]).slice(0, 2).join('');
    return p.ph ? `<img src="${esc(p.ph)}" alt="" referrerpolicy="no-referrer" onerror="this.outerHTML='<span class=&quot;ini&quot;>${esc(ini)}</span>'">` : `<span class="ini">${esc(ini)}</span>`;
  }
  function home() {
    const picks = PICKS.map(n => people.find(p => p.n === n)).filter(Boolean);
    const out = people.filter(p => OUT.has(p.st) && p.c === 'CHN').length;
    $('panel').innerHTML = `
      <h2>How to read it</h2>
      <p>Each circle is an official; red for China, green for Taiwan. Lines are documented ties. Hollow circles are people who have been removed or put under investigation since 2022. In China that is much of the military's top tier.</p>
      <div class="stats"><div><b>${D.counts.CHN}</b><span>Chinese officials</span></div><div><b>${D.counts.TWN}</b><span>Taiwanese officials</span></div><div><b>${D.counts.edges}</b><span>sourced ties</span></div></div>
      <p>Click anyone to see their posts, their ties and the source behind each one. Drag to move, scroll to zoom.</p>
      <h3>Start here</h3>
      <div class="picks">${picks.map(p => `<button type="button" data-id="${p.id}">${esc(p.n)}</button>`).join('')}</div>
      <h3>Removed or investigated</h3>
      <p>${out} Chinese officials in this view are hollow. Turn them off with the switch above the network to see who is left.</p>`;
  }
  function profile(p) {
    const ties = nbrs.get(p.id).filter(e => state.layers.has(e.l))
      .sort((a, b) => ORDER.indexOf(a.l) - ORDER.indexOf(b.l) || byId.get(a.a === p.id ? a.b : a.a).t - byId.get(b.a === p.id ? b.b : b.a).t);
    const shown = ties.slice(0, 40);
    $('panel').innerHTML = `
      <div class="who">${photo(p)}<div><h2>${esc(p.n)}<span class="native">${esc(p.nn || '')}</span></h2>
        <span class="badge ${p.c.toLowerCase()}">${p.c === 'CHN' ? 'China' : 'Taiwan'}</span>
        ${STATUS[p.st] ? ` <span class="badge status">${STATUS[p.st]}${p.sd ? ' · ' + esc(p.sd) : ''}</span>` : ''}</div></div>
      ${p.note ? `<p>${esc(p.note)} ${srcLink(p.ss)}</p>` : ''}
      <h3>Posts</h3>
      <ul class="posts">${p.posts.map(x => `<li>${esc(x.t)}, ${esc(x.o)}<br><span class="when">${esc(when(x))}</span> ${srcLink(x.src)}</li>`).join('') || '<li>No posts on record.</li>'}</ul>
      <h3>Ties (${ties.length})</h3>
      <ul class="ties">${shown.map(e => {
        const o = byId.get(e.a === p.id ? e.b : e.a), w = (e.why || [])[0];
        const kind = e.l === 'rel' ? (e.sign === 1 ? 'Friendly relation' : e.sign === -1 ? 'Adversarial relation' : 'Relation') : LAYER[e.l].label;
        return `<li><button type="button" data-id="${o.id}">${esc(o.n)}</button><span class="kind">${kind}</span>${w ? `<div class="why">${esc(w.text)} ${srcLink((w.sources || [])[0])}</div>` : ''}</li>`;
      }).join('') || '<li>No ties with the current filters.</li>'}</ul>
      ${ties.length > shown.length ? `<p class="src">Showing 40 of ${ties.length}.</p>` : ''}
      ${p.php ? `<p class="src">Photo: <a href="${esc(p.php)}" target="_blank" rel="noopener">Wikimedia Commons</a></p>` : ''}
      <p><button type="button" class="back" data-id="">← Back to overview</button></p>`;
  }
  $('panel').addEventListener('click', ev => {
    const b = ev.target.closest('button[data-id]'); if (!b) return;
    select(b.dataset.id || null, !!b.dataset.id);
  });

  function select(id, zoomTo) {
    state.sel = id && byId.has(id) ? id : null;
    history.replaceState(null, '', state.sel ? '#p=' + encodeURIComponent(state.sel) : location.pathname);
    state.sel ? profile(byId.get(state.sel)) : home();
    render();
    if (state.sel && zoomTo) {
      const near = new Set([state.sel]); nbrs.get(state.sel).forEach(e => { near.add(e.a); near.add(e.b); });
      fit(near);
    }
  }

  const m = /#p=([^&]+)/.exec(location.hash);
  home(); render();
  if (m) setTimeout(() => select(decodeURIComponent(m[1]), true), 900);
  window.addEventListener('resize', () => { sim.force('x').x(p => (p.c === 'CHN' ? 0.3 : 0.7) * W()); sim.force('y').y(H() / 2); sim.alpha(0.3).restart(); });
})();
