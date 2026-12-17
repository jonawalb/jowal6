// Pure schedule logic. All times are Boston wall-clock, held in Date objects as if UTC.
(function (root) {
  const DAY = 86400000;
  const DAYNAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const ORD = ['', '1st', '2nd', '3rd', '4th', '5th'];

  function hm(s) { const [h, m] = s.split(':').map(Number); return (h * 60 + m) * 60000; }

  // Which months a rule's daytime program runs. South End daytime: Mar 1 - Dec 31; elsewhere Apr 1 - Nov 30.
  function season(rule) {
    if (rule.yearRound) return { months: null, label: 'all year' };
    if (rule.district === 'South End') return { months: [3, 12], label: 'Mar 1 – Dec 31 (South End)' };
    return { months: [4, 11], label: 'Apr 1 – Nov 30 (rest of Boston)' };
  }
  function inSeason(rule, month) {
    const s = season(rule); if (!s.months) return true;
    return month >= s.months[0] && month <= s.months[1];
  }
  // Sweeping windows for one rule between [a, b). Each: {s, e, flag} flag: '' hard, 'fifth', 'season'
  function windows(rule, a, b) {
    const out = [];
    const start = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate()) - DAY);
    for (let d = start; d < b; d = new Date(d.getTime() + DAY)) {
      const wd = d.getUTCDay();
      if (!(rule.everyDay || rule.days.includes(wd))) continue;
      const n = Math.ceil(d.getUTCDate() / 7);
      const weekly = rule.weeks.length >= 4 || rule.everyDay;
      let flag = '';
      if (!rule.weeks.includes(n) && !rule.everyDay) continue;
      if (n === 5 && !weekly) flag = 'fifth';
      const month = d.getUTCMonth() + 1;
      if (!inSeason(rule, month)) {
        if (rule.district !== 'South End' && (month === 3 || month === 12)) flag = 'season';
        else continue;
      }
      let s = new Date(d.getTime() + hm(rule.start)), e = new Date(d.getTime() + hm(rule.end));
      if (e <= s) e = new Date(e.getTime() + DAY);
      if (e > a && s < b) out.push({ s, e, flag });
    }
    return out;
  }

  // Status of a curb (list of rules) over [a, b): 'no' | 'maybe' | 'go'
  function status(rules, a, b) {
    let st = 'go', hits = [];
    for (const r of rules) for (const w of windows(r, a, b)) {
      hits.push(Object.assign({ rule: r }, w));
      if (!w.flag) st = 'no'; else if (st !== 'no') st = 'maybe';
    }
    return { st, hits };
  }

  function describe(rule) {
    const days = rule.everyDay ? 'every day' : rule.days.map(d => DAYNAMES[d]).join(' & ');
    const weekly = rule.weeks.length >= 4 || rule.everyDay;
    const wk = weekly ? 'every ' : rule.weeks.map(n => ORD[n]).join(', ').replace(/, ([^,]*)$/, ' & $1') + ' ';
    const overnight = hm(rule.start) < hm('05:00');
    const t = fmtT(rule.start) + '–' + fmtT(rule.end);
    let when = rule.everyDay ? 'every night' : (weekly ? 'every ' : wk) + days;
    if (overnight && !rule.everyDay) when += ' (the night before, ' + DAYNAMES[(rule.days[0] + 6) % 7] + ' into ' + DAYNAMES[rule.days[0]] + ')';
    return when + ', ' + t + '; ' + season(rule).label;
  }
  function fmtT(s) {
    let [h, m] = s.split(':').map(Number);
    if (h === 0 && m <= 1) return 'midnight';
    if (h === 12 && m === 0) return 'noon';
    const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
    return h + (m ? ':' + String(m).padStart(2, '0') : '') + ' ' + ap;
  }
  function fmtDT(d) {
    return DAYNAMES[d.getUTCDay()].slice(0, 3) + ' ' + (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + ' ' +
      fmtT(String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'));
  }

  root.ParkLogic = { windows, status, describe, season, fmtDT, fmtT, DAY };
  if (typeof module !== 'undefined') module.exports = root.ParkLogic;
})(typeof window !== 'undefined' ? window : globalThis);
