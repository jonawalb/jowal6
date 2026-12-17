(function () {
  const P = window.PARK, L = window.L, PL = window.ParkLogic;
  const COLORS = { none: '#9aa1ad' };
  const $ = id => document.getElementById(id);
  const DIN = P.center;

  // ---- Boston wall-clock helpers ----
  function bostonNow() {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).map(x => [x.type, x.value]));
    return new Date(Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute));
  }
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  // ---- geometry helpers ----
  const KX = 111320 * Math.cos(DIN[0] * Math.PI / 180), KY = 111320;
  const mxy = c => [(c[0] - DIN[1]) * KX, (c[1] - DIN[0]) * KY];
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
  L.layerGroup(P.snow.map(g => L.polyline(g.map(c => [c[1], c[0]]), { color: '#2b6cd4', weight: 14, opacity: .14, interactive: false }))).addTo(map);
  L.layerGroup(P.nodata.map(n => L.polyline(n.g.map(c => [c[1], c[0]]), { color: COLORS.none, weight: 4, dashArray: '2 6', opacity: .9 })
    .bindPopup(`<b>${n.st}</b><br>No sweeping schedule on file for this block. Notify Boston can't warn you here, so the posted sign is the only source.`))).addTo(map);

  const snowNames = new Set(P.snowNames.map(s => s.toLowerCase()));
  const isSnow = st => snowNames.has(st.toLowerCase().replace(/^west /, 'w ').replace(/^east /, 'e ')) || snowNames.has(st.toLowerCase());

  const BASE = { color: '#3d4350', weight: 5, opacity: .85 };
  const curbLines = P.curbs.map((c, i) => {
    c.rules = c.r.map(id => P.rules[id]);
    c.side = sideWord(c);
    c.m = mxy(mid(c.g));
    c.snow = isSnow(c.st);
    const ll = c.g.map(x => [x[1], x[0]]);
    const line = L.polyline(ll, Object.assign({ lineCap: 'butt', interactive: false }, BASE)).addTo(map);
    // wide invisible hit area so a finger can tap a 5px line
    const hit = L.polyline(ll, { weight: 22, opacity: 0, lineCap: 'butt' }).addTo(map);
    hit.on('click', e => tap(i, e));
    hit.on('mouseover', () => { if (!sel.includes(i)) line.setStyle({ color: '#000', weight: 7 }); });
    hit.on('mouseout', () => { if (!sel.includes(i)) line.setStyle(BASE); });
    line.hit = hit;
    return line;
  });

  L.circleMarker(DIN, { radius: 9, color: '#16181d', weight: 3, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(map)
    .bindTooltip("Mike's City Diner", { permanent: true, direction: 'top', offset: [0, -8] });

  const signLayer = L.layerGroup(P.signs.map(s => L.circleMarker([s.lat, s.lon], { radius: 6, color: '#fff', weight: 1.5, fillColor: '#e0611a', fillOpacity: 1 })
    .bindPopup(`<b>311: ${s.type}</b><br>${s.addr}<br>Opened ${s.date} · ${s.status}<br><span style="color:#5b6270">Case ${s.id}</span>${s.note ? '<br>' + s.note : ''}`))).addTo(map);
  const permitLayer = L.layerGroup(P.permits.map(p => L.circleMarker([p.lat, p.lon], { radius: 6, color: '#fff', weight: 1.5, fillColor: '#7a3fc2', fillOpacity: 1 })
    .bindPopup(`<b>Street occupancy permit</b> ${p.n}<br>${p.c}<br>Issued ${p.i}, expires ${p.e}<br><span style="color:#5b6270">Expect temporary No Parking signs near here on the permit days. Exact dates aren't public in this file.</span>`))).addTo(map);
  $('showSigns').onchange = e => e.target.checked ? signLayer.addTo(map) : map.removeLayer(signLayer);
  $('showPermits').onchange = e => e.target.checked ? permitLayer.addTo(map) : map.removeLayer(permitLayer);

  // ---- selection: one side of one block ----
  let sel = [], month = null;
  const sideKey = r => /odd/i.test(r.side) ? 'Odd' : /even/i.test(r.side) ? 'Even' : r.side;
  const curbSide = c => sideKey(c.rules[0]);
  // the block = curbs of the same street whose midpoints sit within 30 m of the tapped one
  const blockOf = i => P.curbs.map((d, j) => j).filter(j => P.curbs[j].st === P.curbs[i].st && Math.hypot(P.curbs[j].m[0] - P.curbs[i].m[0], P.curbs[j].m[1] - P.curbs[i].m[1]) < 30);
  function pxDist(latlng, j) {
    const p = map.latLngToLayerPoint(latlng), pts = curbLines[j].getLatLngs().map(x => map.latLngToLayerPoint(x));
    let best = 1e9;
    for (let k = 0; k + 1 < pts.length; k++) best = Math.min(best, L.LineUtil.pointToSegmentDistance(p, pts[k], pts[k + 1]));
    return best;
  }
  function tap(i, e) {
    const block = blockOf(i), keys = [...new Set(block.map(j => curbSide(P.curbs[j])))];
    if (keys.length > 1 && map.getZoom() < 18) {
      map.fitBounds(L.featureGroup(block.map(j => curbLines[j])).getBounds(), { maxZoom: 19, padding: [40, 40] });
      return choose(block);
    }
    const near = block.reduce((b, j) => pxDist(e.latlng, j) < pxDist(e.latlng, b) ? j : b, block[0]);
    select(near);
  }
  function choose(block) {
    sel.forEach(j => curbLines[j].setStyle(BASE)); sel = [];
    const c = P.curbs[block[0]];
    const opts = [...new Map(block.map(j => [curbSide(P.curbs[j]), j])).entries()];
    $('detail').innerHTML = `<h3>${c.st}</h3><p class="verdict">${c.rules[0].from} → ${c.rules[0].to}</p><p>Which side are you parking on? Tap the line on the map, or pick here:</p>` +
      '<div class="chips">' + opts.map(([k, j]) => `<button type="button" data-j="${j}">${/^(Odd|Even)$/.test(k) ? k + '-numbered side' : k}${P.curbs[j].side ? ' (' + P.curbs[j].side + ')' : ''}</button>`).join('') + '</div>';
    $('detail').querySelectorAll('[data-j]').forEach(b => b.onclick = () => select(+b.dataset.j));
  }
  function select(i) {
    sel.forEach(j => curbLines[j].setStyle(BASE));
    const k = curbSide(P.curbs[i]);
    // same side of the same block (divided roads can have two pieces)
    sel = blockOf(i).filter(j => curbSide(P.curbs[j]) === k);
    sel.forEach(j => curbLines[j].setStyle({ color: '#2b6cd4', weight: 8, opacity: 1 }));
    const n = bostonNow(); month = [n.getUTCFullYear(), n.getUTCMonth()];
    drawDetail();
    if (window.innerWidth < 900) $('detail').scrollIntoView({ behavior: 'smooth' });
  }

  const short = d => { const h = d.getUTCHours(), m = d.getUTCMinutes(); return (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? 'a' : 'p'); };

  function calendar(rules) {
    const [y, mo] = month, first = new Date(Date.UTC(y, mo, 1)), last = new Date(Date.UTC(y, mo + 1, 1));
    const hits = {};
    for (const r of rules) for (const w of PL.windows(r, first, last)) {
      if (w.s < first || w.s >= last) continue;
      const day = w.s.getUTCDate(), prev = hits[day], lvl = w.flag ? 'maybe' : 'no';
      const txt = short(w.s) + '–' + short(w.e);
      hits[day] = { lvl: prev && prev.lvl === 'no' ? 'no' : lvl, txt: prev ? prev.txt + ' ' + txt : txt };
    }
    const n = bostonNow(), todayKey = n.getUTCFullYear() === y && n.getUTCMonth() === mo ? n.getUTCDate() : -1;
    let h = '<div class="cal">' + ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => `<div class="dow">${d}</div>`).join('');
    for (let k = 0; k < first.getUTCDay(); k++) h += '<div class="d pad"></div>';
    const days = (last - first) / PL.DAY;
    for (let d = 1; d <= days; d++) {
      const x = hits[d];
      const past = y < n.getUTCFullYear() || (y === n.getUTCFullYear() && (mo < n.getUTCMonth() || (mo === n.getUTCMonth() && d < n.getUTCDate())));
      h += `<div class="d${x ? ' ' + x.lvl : ''}${d === todayKey ? ' today' : ''}${past ? ' past' : ''}" title="${x ? 'No parking ' + x.txt : 'Open all day'}"><b>${d}</b>${x ? x.txt : 'OK'}</div>`;
    }
    return h + '</div>';
  }

  function drawDetail() {
    const c = P.curbs[sel[0]], k = curbSide(c);
    const rules = [...new Set(sel.flatMap(j => P.curbs[j].rules))];
    const block = rules[0];
    const other = blockOf(sel[0]).find(j => curbSide(P.curbs[j]) !== k);
    let h = `<h3>${c.st}</h3><p class="verdict"><b>${/^(Odd|Even)$/.test(k) ? k + '-numbered side' : k}${c.side ? ' (' + c.side + ')' : ''}</b> · ${block.from} → ${block.to}${c.snow ? ' · <b>snow emergency artery</b>: towed when a snow emergency is declared' : ''}</p>`;
    h += rules.map(r => `<p class="rule-t">No parking ${PL.describe(r)}${r.from !== block.from || r.to !== block.to ? ' · rule covers ' + r.from + ' → ' + r.to : ''}</p>`).join('');
    h += `<div class="cal-head"><button type="button" id="prevM" aria-label="Previous month">‹</button><b>${MONTHS[month[1]]} ${month[0]}</b><button type="button" id="nextM" aria-label="Next month">›</button></div>`;
    h += calendar(rules);
    if (other !== undefined) h += `<p style="margin:12px 0 0"><button type="button" id="otherSide">Other side of this block →</button></p>`;
    h += `<p class="key">Red = no parking during the time shown (12a–7a means overnight: move the car the evening before). Amber = city sources disagree (5th week of the month, or a block filed under the Roxbury calendar): read the sign. Green = no sweeping. Temporary paper signs, resident-permit and meter rules are not included.</p>`;
    $('detail').innerHTML = h;
    $('prevM').onclick = () => { month = month[1] === 0 ? [month[0] - 1, 11] : [month[0], month[1] - 1]; drawDetail(); };
    $('nextM').onclick = () => { month = month[1] === 11 ? [month[0] + 1, 0] : [month[0], month[1] + 1]; drawDetail(); };
    if (other !== undefined) $('otherSide').onclick = () => { const m = month; select(other); month = m; drawDetail(); };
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

})();
