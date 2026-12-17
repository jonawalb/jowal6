(function () {
  const P = window.PARK, L = window.L, PL = window.ParkLogic;
  const COLORS = { go: '#1d8a4e', maybe: '#c98a00', no: '#d03838', none: '#9aa1ad' };
  const $ = id => document.getElementById(id);
  const DIN = P.center;

  // ---- Boston wall-clock helpers ----
  function bostonNow() {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).map(x => [x.type, x.value]));
    return new Date(Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute));
  }
  const toInput = d => d.toISOString().slice(0, 16);
  const fromInput = s => { const [a, b] = s.split('T'); const [y, m, d] = a.split('-').map(Number); const [h, mi] = b.split(':').map(Number); return new Date(Date.UTC(y, m - 1, d, h, mi)); };
  const atHour = (d, h, addDays = 0) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + addDays, h));

  function setQuick(q) {
    const n = bostonNow(); let a = n, b;
    if (q === 'tonight') { const h = n.getUTCHours(); if (h < 5) b = atHour(n, 9); else { a = h < 17 ? atHour(n, 18) : n; b = atHour(n, 9, 1); } }
    else if (q === 'now3') b = new Date(n.getTime() + 3 * 3600e3);
    else if (q === 'day') b = new Date(n.getTime() + 24 * 3600e3);
    else if (q === 'weekend') { const toFri = (5 - n.getUTCDay() + 7) % 7; a = atHour(n, 18, toFri); if (a < n) a = n; b = atHour(a, 9, 3); }
    $('from').value = toInput(a); $('to').value = toInput(b);
    document.querySelectorAll('[data-q]').forEach(x => x.classList.toggle('on', x.dataset.q === q));
    render();
  }

  // ---- geometry helpers ----
  const KX = 111320 * Math.cos(DIN[0] * Math.PI / 180), KY = 111320;
  const meters = (lat, lon) => Math.hypot((lat - DIN[0]) * KY, (lon - DIN[1]) * KX);
  const mid = g => g[Math.floor(g.length / 2)];
  function sideWord(curb) {
    if (curb.c !== 'L' && curb.c !== 'R') return '';
    const g = curb.g, a = g[0], b = g[g.length - 1];
    const dx = (b[0] - a[0]) * KX, dy = (b[1] - a[1]) * KY;
    const nx = curb.c === 'L' ? -dy : dy, ny = curb.c === 'L' ? dx : -dx;
    const ang = (Math.atan2(nx, ny) * 180 / Math.PI + 360) % 360;
    return ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(ang / 45) % 8] + ' side';
  }

  // ---- map ----
  const map = L.map('map', { zoomControl: true, scrollWheelZoom: true }).setView(DIN, 16);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, className: 'tiles', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);
  const snowLayer = L.layerGroup(P.snow.map(g => L.polyline(g.map(c => [c[1], c[0]]), { color: '#2b6cd4', weight: 12, opacity: .14, interactive: false }))).addTo(map);
  const noneLayer = L.layerGroup(P.nodata.map(n => L.polyline(n.g.map(c => [c[1], c[0]]), { color: COLORS.none, weight: 4, dashArray: '2 6', opacity: .9 })
    .bindPopup(`<b>${n.st}</b><br>No sweeping schedule on file for this block. Notify Boston can't warn you here, so the posted sign is the only source.`))).addTo(map);

  const snowNames = new Set(P.snowNames.map(s => s.toLowerCase().replace('street', 'st').replace('avenue', 'ave')));
  const isSnow = st => { const k = st.toLowerCase().replace(/^west /, 'w ').replace(/^east /, 'e '); return [...snowNames].some(s => s.replace(/^west /, 'w ') === k); };

  const curbLines = P.curbs.map((c, i) => {
    c.rules = c.r.map(id => P.rules[id]);
    c.side = sideWord(c);
    c.dist = meters(mid(c.g)[1], mid(c.g)[0]);
    c.snow = isSnow(c.st);
    const line = L.polyline(c.g.map(x => [x[1], x[0]]), { weight: 5, opacity: .95, lineCap: 'butt' }).addTo(map);
    line.on('click', () => showDetail(i));
    return line;
  });

  L.circleMarker(DIN, { radius: 9, color: '#16181d', weight: 3, fillColor: '#fff', fillOpacity: 1 }).addTo(map)
    .bindTooltip("Mike's City Diner", { permanent: true, direction: 'top', offset: [0, -8] });

  const signLayer = L.layerGroup(P.signs.map(s => L.circleMarker([s.lat, s.lon], { radius: 6, color: '#fff', weight: 1.5, fillColor: '#e0611a', fillOpacity: 1 })
    .bindPopup(`<b>311: ${s.type}</b><br>${s.addr}<br>Opened ${s.date} · ${s.status}<br><span style="color:#5b6270">Case ${s.id}</span>${s.note ? '<br>' + s.note : ''}`))).addTo(map);
  const permitLayer = L.layerGroup(P.permits.map(p => L.circleMarker([p.lat, p.lon], { radius: 6, color: '#fff', weight: 1.5, fillColor: '#7a3fc2', fillOpacity: 1 })
    .bindPopup(`<b>Street occupancy permit</b> ${p.n}<br>${p.c}<br>Issued ${p.i}, expires ${p.e}<br><span style="color:#5b6270">Expect temporary No Parking signs near here on the permit days. Exact dates aren't public in this file.</span>`))).addTo(map);
  $('showSigns').onchange = e => e.target.checked ? signLayer.addTo(map) : map.removeLayer(signLayer);
  $('showPermits').onchange = e => e.target.checked ? permitLayer.addTo(map) : map.removeLayer(permitLayer);

  // ---- evaluate ----
  let last = [];
  function evalCurb(c, a, b, snow) {
    const r = PL.status(c.rules, a, b);
    if (snow && c.snow) { r.st = 'no'; r.snow = true; }
    return r;
  }
  function render() {
    const a = fromInput($('from').value), b = fromInput($('to').value), snow = $('snow').checked;
    if (!(b > a)) { $('summary').textContent = 'Pick an end time after the start time.'; return; }
    last = P.curbs.map((c, i) => { const r = evalCurb(c, a, b, snow); curbLines[i].setStyle({ color: COLORS[r.st] }); return r; });
    const near = P.curbs.map((c, i) => ({ c, i, r: last[i] })).filter(x => x.c.dist < 450);
    const cnt = k => near.filter(x => x.r.st === k).length;
    $('summary').innerHTML = `${PL.fmtDT(a)} → ${PL.fmtDT(b)}. Within ~5 blocks: <b style="color:${COLORS.go}">${cnt('go')}</b> clear, <b style="color:${COLORS.maybe}">${cnt('maybe')}</b> check-the-sign, <b style="color:${COLORS.no}">${cnt('no')}</b> swept.`;
    // best clear curbs, one per street+side, nearest first
    const seen = new Set(), best = [];
    for (const x of near.filter(x => x.r.st === 'go').sort((p, q) => p.c.dist - q.c.dist)) {
      const k = x.c.st + '|' + x.c.rules[0].side + '|' + x.c.rules[0].from;
      if (seen.has(k)) continue; seen.add(k); best.push(x); if (best.length >= 8) break;
    }
    $('best').innerHTML = '<h3>Closest clear curbs</h3>' + (best.length ? '<ol>' + best.map(x =>
      `<li data-i="${x.i}">${x.c.st}, ${x.c.rules[0].side.toLowerCase()} side${x.c.side ? ' (' + x.c.side + ')' : ''}, ${x.c.rules[0].from} → ${x.c.rules[0].to} · ${Math.max(1, Math.round(x.c.dist * 1.3 / 80))} min walk</li>`).join('') + '</ol>' : '<p class="verdict">Nothing nearby is clear for the whole window. Try a shorter window.</p>') +
      '<p class="verdict" style="margin-top:8px">Checks sweeping and snow routes only. Still read the sign for resident-permit, meter and temporary rules.</p>';
    $('best').querySelectorAll('li').forEach(li => li.onclick = () => { const i = +li.dataset.i; map.fitBounds(curbLines[i].getBounds(), { maxZoom: 18 }); showDetail(i); });
  }

  function showDetail(i) {
    const c = P.curbs[i], r = last[i] || { st: 'go', hits: [] };
    const n = bostonNow(), horizon = new Date(n.getTime() + 21 * PL.DAY);
    const tagTxt = { go: 'Clear for your window', maybe: 'Sources disagree: read the sign', no: 'Not OK for your window' }[r.st];
    let h = `<h3>${c.st}</h3><p class="verdict">${c.rules[0].side} side${c.side ? ' · ' + c.side : ''}${c.snow ? ' · snow emergency artery' : ''}</p><span class="tag t-${r.st}">${tagTxt}</span>`;
    if (r.snow) h += '<p class="verdict">Snow emergency declared: cars on this artery get ticketed and towed.</p>';
    for (const rule of c.rules) {
      const next = PL.windows(rule, n, horizon).slice(0, 4);
      h += `<div class="rule"><b>${rule.from} → ${rule.to}</b> (${rule.side})<br>${PL.describe(rule)}` +
        (next.length ? '<ul class="next">' + next.map(w => `<li>${PL.fmtDT(w.s)} – ${PL.fmtT(w.e.toISOString().slice(11, 16))}${w.flag === 'fifth' ? ' · 5th week: city says not enforced on every-other-week streets, data says swept' : w.flag === 'season' ? ' · filed as Roxbury (Apr–Nov), but it sits in the South End (Mar–Dec)' : ''}</li>`).join('') + '</ul>' : '<p class="next">No sweeping in the next 3 weeks.</p>') +
        `<div style="font-size:12px;color:#5b6270">City record ${rule.district || 'no district'} · last edited ${rule.updated}</div></div>`;
    }
    $('detail').innerHTML = h;
  }

  // ---- findings ----
  const F = [
    ['South End sweeping runs through December', 'The Public Works street-cleaning page says daytime sweeping in the South End (also the North End and Beacon Hill) continues to December 31 and restarts March 1. The Parking Clerk\'s "tips" page says sweeping runs April 1 to November 30. Anyone going by the tips page, or by habit from other neighborhoods, gets ticketed in March and December.', 'boston.gov Street Cleaning page (12/3/26) vs. Tips for avoiding parking tickets'],
    ['Washington St is swept overnight every week, all year', 'Washington St from E Berkeley St to Lenox St: even side Monday night into Tuesday, odd side Tuesday night into Wednesday, midnight to 7 AM, every week, no winter break. The overnight ticket is $90, more than twice the $40 daytime one. Mass Ave, Tremont St, Harrison Ave and Columbus Ave near her also have overnight or early-morning (5–7 AM) sweeping.', 'Street Sweeping Schedules dataset; fines table'],
    ['Same street, different calendar', 'The city files some nearby blocks under "Roxbury" (Camden, Williams, Kendall and Hammond Sts, Shawmut Ave south of Lenox St, Harrison Ave south of E Lenox St). Those follow the April–November calendar. One block away, "South End" blocks run March–December. Shawmut Ave and Harrison Ave switch calendars, and even the side pattern, partway along.', 'Street Sweeping Schedules dataset, district field'],
    ['The "5th week" rule contradicts the city\'s own data', 'The city page says every-other-week streets are not enforced in the 5th week of a month. Yet 56 nearby schedule rows are coded "1st, 3rd & 5th", and some signs say the same. When a month has a 5th Wednesday or Thursday, the website and the sign can disagree. Dec 2026 has five Wednesdays and five Thursdays (Dec 30 and 31).', 'boston.gov "The fifth week of the month"; dataset week_5 field'],
    ['Broken or missing signs on her blocks', 'There are 75 open or in-progress 311 sign cases within about 6 blocks, including a sign-repair case at 1710–1718 Washington St (the diner\'s own block, open since Sept 21) and five reports since Oct 15 at Union Park St & Washington St. A ticket on a block with an open sign case is a strong appeal.', '311 Service Requests (orange dots on the map)'],
    ['Some blocks have no schedule on file at all', 'Newland St, Haven St, W Haven St, Ivanhoe St, Concord Pl, part of Worcester Sq and more have no sweeping row in the city data. Notify Boston can\'t remind her about these blocks; only the posted sign can.', 'Street segments vs. sweeping schedule join (grey dashed lines)'],
    ['Temporary signs beat permanent ones', 'There are 20 open moving-truck permits within about 6 blocks this month. Paper "No Parking" signs outrank every other sign on the block and may go up just 48 hours ahead (24 on commercial streets), so a car left in a legal spot can become illegal while it sits there.', 'Moving Truck Permits; Traffic Rules Art. IV §1, IX-A §4'],
    ['Rules no sign mentions', 'Boston tickets within 20 feet of an intersection (except at meters), within 10 feet of a hydrant, and within 2 feet of a driveway, and no sign has to say so. A posted sign "shall not be construed as permission" to break these. If either ticket wasn\'t for street cleaning, check this first.', 'Traffic Rules Art. IV §1(6)'],
    ['A real conflict inside the data', 'For the even side of Mass Ave, one row says every night 12:01–7 AM and another says Wednesdays only. The data holds both. Treat Mass Ave as every night.', 'Street Sweeping Schedules rows 1723 vs. 2990'],
  ];
  $('finds').innerHTML = F.map((f, i) => `<div class="find"><div class="n">Finding ${i + 1}</div><h3>${f[0]}</h3><p>${f[1]}</p><p class="src">${f[2]}</p></div>`).join('');

  // ---- appeal letter ----
  const REASONS = {
    missing: 'The sign that should govern this spot was missing, knocked down, turned or unreadable when I parked (photos attached). Without a legible Official Traffic Sign, the restriction was not posted as the Traffic Rules require.',
    contra: 'The signs on this block contradict each other (photos attached), so I could not tell which restriction applied.',
    season: 'The posted sign lists months that did not include the date of this ticket (photo attached).',
    fifth: 'The ticket was issued in the fifth week of the month on an every-other-week street. The City\'s street cleaning page states that "If we clean your street every other week, parking restrictions aren\'t enforced in the fifth week."',
    temp: 'The temporary No Parking signs were posted less than 48 hours before the restriction began, which is less than the notice required by Article IX-A, Section 4 of the Traffic Rules.',
    '311': 'The City already has an open 311 case about the signage at this location (case number below), which confirms the sign was defective.'
  };
  function letter() {
    const v = id => $(id).value.trim();
    const picks = [...document.querySelectorAll('#kit .checks input:checked')].map(x => x.value);
    const body = picks.length ? picks.map((k, i) => `${i + 1}. ${REASONS[k]}`).join('\n\n') : '[Tick the reasons that are true. Only claim what the photos show.]';
    $('letter').value =
`To the Office of the Parking Clerk, City of Boston

Re: Appeal of parking ticket ${v('k-no') || '[ticket number]'}
Date and time: ${v('k-when') || '[date and time]'}
Location: ${v('k-where') || '[street, side, cross street]'}
Violation: ${v('k-viol') || '[violation]'}

I am appealing this ticket. I read the posted signs and parked where they allowed.

${body}
${v('k-311') ? '\n311 case: ' + v('k-311') + '\n' : ''}
Attached: time-stamped photos of my car, the signs at both ends of the block, and the curb.

I ask that the ticket be dismissed. If it is not, I request a hearing.

Thank you,
[Name]
[Plate and state]
[Phone / email]`;
  }
  document.querySelectorAll('#kit input').forEach(x => x.addEventListener('input', letter));
  $('copy').onclick = () => { navigator.clipboard.writeText($('letter').value); $('copy').textContent = 'Copied'; setTimeout(() => $('copy').textContent = 'Copy letter', 1500); };
  letter();

  // ---- wire up ----
  document.querySelectorAll('[data-q]').forEach(b => b.onclick = () => setQuick(b.dataset.q));
  ['from', 'to', 'snow'].forEach(id => $(id).addEventListener('change', () => { document.querySelectorAll('[data-q]').forEach(x => x.classList.remove('on')); render(); }));
  setQuick('tonight');
})();
