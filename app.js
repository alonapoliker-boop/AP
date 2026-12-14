window.AM = {
  race: Date.UTC(2027,1,26),
  zc: {e:'z-e', m:'z-m', t:'z-t', r:'z-r', race:'z-race'},
  tcol: {easy:'var(--z-e)', long:'var(--z-m)', quality:'var(--z-t)', race:'var(--z-race)'},
  ticon: {easy:'🟢', long:'🟠', quality:'🔴', race:'🏁'},
  dayn: ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'],
  dayShort: ['א','ב','ג','ד','ה','ו','ש'],
  iso: d => d.toISOString().slice(0,10),
  today: () => { const n = new Date(); return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())).toISOString().slice(0,10); },
  dt: s => new Date(s + 'T00:00:00Z'),
  fmt: d3.utcFormat('%-d.%-m'),
  monday: s => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0,10); },
  sbar: (structure, small) => {
    const bar = document.createElement('div'); bar.className = 'sbar' + (small ? ' sm' : '');
    const segs = String(structure || '').split(',').map(s => s.split(':')).filter(p => p.length === 2);
    const tot = segs.reduce((a, p) => a + +p[1], 0) || 1;
    segs.forEach(([z, km]) => { const s = document.createElement('div'); s.className = 'seg ' + (AM.zc[z] || 'z-e'); s.style.flexGrow = km; s.style.flexBasis = '0';
      if (!small && +km / tot > 0.08) s.textContent = km; bar.append(s); });
    return bar;
  }
};

/* ---------- calcs ---------- */
dash.calc('weekly', { inputs: ['runs', 'plan'], fn: (runs, plan) => {
  const m = new Map();
  const get = w => { if (!m.has(w)) m.set(w, {week_start: w, done_km: 0, planned_km: 0, done_runs: 0}); return m.get(w); };
  runs.forEach(r => { const o = get(AM.monday(r.date)); o.done_km += +r.km; o.done_runs += 1; });
  plan.forEach(p => { if (p.optional !== 'yes') get(p.week_start).planned_km += +p.km; });
  return [...m.values()].sort((a,b) => a.week_start < b.week_start ? -1 : 1).map(o => ({...o, done_km: Math.round(o.done_km*10)/10, planned_km: Math.round(o.planned_km*10)/10}));
}});

dash.calc('intensity', { inputs: ['runs'], fn: (runs) => {
  const z = hr => hr <= 145 ? 'easy' : hr <= 160 ? 'mod' : 'hard';
  const c = {easy: 0, mod: 0, hard: 0};
  runs.forEach(r => c[z(+r.avg_hr)]++);
  const n = runs.length || 1;
  return ['easy','mod','hard'].map(k => ({zone: k, runs: c[k], share: Math.round(100*c[k]/n)}));
}});

dash.calc('scorecard', { inputs: ['runs', 'plan'], fn: (runs, plan) => {
  const today = AM.today(), weeks = new Map();
  plan.forEach(p => { if (!weeks.has(p.week)) weeks.set(p.week, {week: String(p.week), start: p.week_start, phase: p.phase, planned_km: 0, planned_runs: 0}); const w = weeks.get(p.week); if (p.optional !== 'yes') { w.planned_km += +p.km; w.planned_runs++; } });
  return [...weeks.values()].filter(w => w.start <= today).map(w => {
    const rs = runs.filter(r => AM.monday(r.date) === w.start);
    const done = rs.reduce((s,r) => s + +r.km, 0);
    return {week: w.week, start: w.start, phase: w.phase, planned_km: Math.round(w.planned_km*10)/10, done_km: Math.round(done*10)/10,
      pct: w.planned_km ? Math.round(100*done/w.planned_km) : null, done_runs: rs.length, planned_runs: w.planned_runs,
      long_km: rs.length ? Math.round(Math.max(...rs.map(r => +r.km))*10)/10 : 0};
  });
}});

dash.calc('stats', { inputs: ['runs', 'metrics'], fn: (runs, metrics) => {
  const today = AM.dt(AM.today());
  const ago = d => (today - AM.dt(d)) / 864e5;
  const m = k => { const r = metrics.find(x => x.metric === k); return r ? parseFloat(r.value) : 0; };
  const long28 = Math.max(0, ...runs.filter(r => ago(r.date) < 28).map(r => +r.km));
  const wk = runs.filter(r => ago(r.date) < 7).reduce((a, r) => a + +r.km, 0);
  const longs = runs.filter(r => +r.km >= 25).length;
  const c = v => Math.max(0, Math.min(100, Math.round(v)));
  return [
    {stat: 'endurance', name: 'סיבולת', value: c(long28 / 32 * 100), hint: 'עולה עם הארוכות'},
    {stat: 'volume', name: 'נפח', value: c(wk / 50 * 100), hint: 'ק"מ בשבוע האחרון'},
    {stat: 'speed', name: 'מהירות', value: c((m('vo2max') - 40) / 20 * 100), hint: 'עולה עם אימוני איכות'},
    {stat: 'recovery', name: 'התאוששות', value: c(m('sleep_score')), hint: 'שינה של 7+ שעות'},
    {stat: 'fuel', name: 'דלק', value: c(longs * 25), hint: 'ג\'לים בארוכות של 25+'}
  ];
}});

dash.calc('pmc', { inputs: ['runs', 'plan'], fn: (runs, plan) => {
  const trimp = (min, hr) => { const r = Math.max(0, Math.min(1, (hr - 46) / (190 - 46))); return min * r * 0.64 * Math.exp(1.92 * r); };
  const today = AM.today();
  const load = new Map(), add = (d, v) => load.set(d, (load.get(d) || 0) + v);
  runs.forEach(r => add(r.date, trimp(+r.minutes, +r.avg_hr)));
  const est = {easy: [6.08, 140], long: [6.0, 147], quality: [5.3, 160], race: [5.45, 156]};
  plan.forEach(p => { if (p.date <= today || p.optional === 'yes') return; const e = est[p.type] || est.easy; add(p.date, trimp(+p.km * e[0], e[1])); });
  const days = runs.map(r => r.date).sort();
  if (!days.length) return [];
  const d0 = AM.dt(days[0]), end = AM.dt('2027-02-26');
  const lim = new Date(d0.getTime() + 28 * 864e5).toISOString().slice(0, 10);
  const first28 = [...load.entries()].filter(([d]) => d < lim).reduce((a, [, v]) => a + v, 0) / 28;
  let ctl = first28, atl = first28; const out = [];
  for (let d = new Date(d0); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const ds = AM.iso(d), l = load.get(ds) || 0, form = ctl - atl;
    ctl += (l - ctl) / 42; atl += (l - atl) / 7;
    out.push({date: ds, load: Math.round(l), ctl: Math.round(ctl * 10) / 10, atl: Math.round(atl * 10) / 10, tsb: Math.round(form * 10) / 10, kind: ds <= today ? 'done' : 'plan'});
  }
  return out;
}});

dash.calc('readiness', { inputs: ['metrics', 'pmc'], fn: (metrics, pmc) => {
  const m = k => metrics.find(x => x.metric === k) || {};
  const c = v => Math.max(0, Math.min(100, Math.round(v)));
  const today = AM.today();
  const t = pmc.filter(r => r.date <= today).slice(-1)[0] || {tsb: 0};
  const hs = String(m('hrv').status || '');
  const parts = [
    {part: 'sleep', name: 'שינה', score: c(parseFloat(m('sleep_score').value) || 0), w: 0.35},
    {part: 'hrv', name: 'HRV', score: hs.includes('מאוזן') ? 85 : hs.includes('נמוך') ? 45 : 65, w: 0.25},
    {part: 'rhr', name: 'דופק מנוחה', score: c(100 - Math.max(0, (parseFloat(m('rhr').value) || 46) - 46) * 8), w: 0.2},
    {part: 'form', name: 'רעננות', score: c((t.tsb + 30) / 40 * 100), w: 0.2}
  ];
  return [{part: 'total', name: 'מוכנות', score: c(parts.reduce((a, p) => a + p.score * p.w, 0)), w: 1}, ...parts];
}});

dash.calc('grades', { inputs: ['runs', 'plan'], fn: (runs, plan) => {
  const day = s => AM.dt(s).getTime() / 864e5;
  const used = new Set();
  return runs.filter(r => r.date >= '2026-12-07').sort((a, b) => a.date < b.date ? -1 : 1).map(r => {
    const cands = plan.filter(p => p.type !== 'race' && !used.has(p.date) && Math.abs(day(p.date) - day(r.date)) <= 1)
      .sort((a, b) => Math.abs(day(a.date) - day(r.date)) - Math.abs(day(b.date) - day(r.date)) || Math.abs(a.km - r.km) - Math.abs(b.km - r.km));
    const p = cands[0]; if (p) used.add(p.date);
    const km = +r.km, hr = +r.avg_hr;
    let grade = 'warn', note = '', target = '';
    if (!p) { note = 'לא בתוכנית'; target = '—'; }
    else if (p.type === 'easy') { target = 'דופק עד 145'; grade = hr <= 145 ? 'ok' : hr <= 150 ? 'warn' : 'bad'; note = hr <= 145 ? 'קלה באמת. ככה בונים בסיס.' : 'מהר מדי לריצה קלה. האט ל-5:55–6:20.'; }
    else if (p.type === 'long') { const mp = /m:/.test(p.structure || ''); const lim = mp ? 158 : 150; target = Math.round(+p.km) + ' ק"מ, דופק עד ' + lim;
      const dist = km >= 0.9 * +p.km; grade = dist && hr <= lim ? 'ok' : dist && hr <= lim + 6 ? 'warn' : 'bad';
      note = !dist ? 'קצרה מהמתוכנן.' : hr <= lim ? 'מרחק ודופק במקום.' : 'המרחק הושלם, אבל הדופק גבוה מדי לארוכה.'; }
    else { target = Math.round(+p.km) + ' ק"מ איכות'; grade = km >= 0.85 * +p.km ? 'ok' : km >= 0.6 * +p.km ? 'warn' : 'bad'; note = grade === 'ok' ? 'אימון האיכות בוצע.' : 'קצר מהמתוכנן.'; }
    return {date: r.date, plan_date: p ? p.date : null, km: Math.round(km * 10) / 10, pace: r.pace, hr, type: p ? p.type : 'extra', title: p ? p.title : 'ריצה חופשית', target, grade, note};
  });
}});

dash.calc('history', { inputs: ['runs'], fn: (runs) => {
  if (!runs.length) return [];
  const sec = p => { const [a, b] = String(p).split(':').map(Number); return a * 60 + b; };
  const ds = runs.map(r => r.date).sort();
  const weeks = Math.max(1, (AM.dt(AM.today()) - AM.dt(ds[0])) / 6048e5);
  const km = runs.reduce((a, r) => a + +r.km, 0);
  const longest = runs.reduce((a, r) => +r.km > +a.km ? r : a, runs[0]);
  const fast = runs.filter(r => +r.km >= 5).reduce((a, r) => !a || sec(r.pace) < sec(a.pace) ? r : a, null);
  const hours = runs.reduce((a, r) => a + +r.minutes, 0) / 60;
  return [
    {key: 'runs', label: 'ריצות', value: runs.length},
    {key: 'km', label: 'ק"מ', value: Math.round(km)},
    {key: 'hours', label: 'שעות ריצה', value: Math.round(hours)},
    {key: 'longest', label: 'הארוכה', value: Math.round(+longest.km * 10) / 10},
    {key: 'fastest', label: 'הקצב הכי מהיר', value: fast ? fast.pace : '—'},
    {key: 'weekly', label: 'ממוצע לשבוע', value: Math.round(km / weeks)},
    {key: 'since', label: 'מאז', value: ds[0]}
  ];
}});

dash.calc('monthly', { inputs: ['runs'], fn: (runs) =>
  [...d3.rollup(runs, v => d3.sum(v, r => +r.km), r => r.date.slice(0, 7))].sort().map(([month, km]) => ({month, km: Math.round(km * 10) / 10, runs: runs.filter(r => r.date.startsWith(month)).length}))
});

/* ---------- today ---------- */
dash.draw('days', el => { el.textContent = Math.max(0, Math.ceil((AM.race - Date.now()) / 864e5)); });

dash.draw('phases', el => {
  const d = dash.data('plan'); el.replaceChildren();
  if (d.status !== 'ok') return;
  const today = AM.today();
  [...d3.group(d.data, r => r.week_start).keys()].sort().forEach(w => { const end = AM.dt(w); end.setUTCDate(end.getUTCDate() + 6); const s = document.createElement('div');
    s.className = 'ph' + (AM.iso(end) < today ? ' done' : (w <= today ? ' now' : '')); el.append(s); });
});

dash.draw('today', el => {
  const rd = dash.data('readiness'), p = dash.data('plan'), wk = dash.data('weekly'); el.replaceChildren();
  const today = AM.today(), cw = AM.monday(today);
  const cell = (ic, lab, val, sub) => { const c = document.createElement('div'); c.className = 'tcell';
    const l = document.createElement('span'); l.className = 'tl'; l.textContent = ic + ' ' + lab;
    const v = document.createElement('b'); v.textContent = val;
    const s = document.createElement('span'); s.className = 'ts'; s.textContent = sub || '';
    c.append(l, v, s); el.append(c); };
  if (rd.status === 'ok' && rd.data && rd.data.length) { const t = rd.data[0]; cell('🔋', 'מוכנות', t.score, t.score >= 75 ? 'מוכן ללחוץ' : t.score >= 55 ? 'לפי התוכנית, בלי להוסיף' : 'יום קל או מנוחה'); }
  if (p.status === 'ok') {
    const td = p.data.find(r => r.date === today);
    const nx = td || p.data.filter(r => r.date > today).sort((a, b) => a.date < b.date ? -1 : 1)[0];
    if (nx) cell(AM.ticon[nx.type] || '⚡', td ? 'היום' : 'הבא · ' + AM.dayn[AM.dt(nx.date).getUTCDay()], nx.km, 'ק"מ · ' + nx.title + (nx.optional === 'yes' ? ' (רשות)' : ''));
    else cell('🎉', 'התוכנית', 'הושלמה', '');
  }
  if (wk.status === 'ok' && wk.data) { const w = wk.data.find(x => x.week_start === cw) || {done_km: 0, planned_km: 0}; cell('📅', 'השבוע', w.done_km, 'מתוך ' + w.planned_km + ' ק"מ השבוע'); }
});

dash.draw('ring', el => {
  const d = dash.data('weekly'); el.replaceChildren();
  if (d.status !== 'ok' || !d.data) return;
  const wk = AM.monday(AM.today());
  const r = d.data.find(x => x.week_start === wk) || {done_km: 0, planned_km: 0};
  const S = 180, R = 76, sw = 18, pct = r.planned_km ? Math.min(1, r.done_km / r.planned_km) : 0;
  const svg = d3.select(el).append('svg').attr('width', S).attr('height', S).attr('role','img').attr('aria-label', 'השבוע: ' + r.done_km + ' מתוך ' + r.planned_km + ' ק"מ');
  const g = svg.append('g').attr('transform', `translate(${S/2},${S/2})`);
  const arc = d3.arc().innerRadius(R - sw/2).outerRadius(R + sw/2).cornerRadius(sw/2).startAngle(0);
  g.append('path').attr('d', arc({endAngle: 2*Math.PI})).style('fill','var(--color-border-line)');
  if (pct > 0) g.append('path').attr('d', arc({endAngle: 2*Math.PI*pct})).style('fill','var(--z-e)').style('filter', 'drop-shadow(0 0 8px #22c55e)');
  const c = document.createElement('div'); c.className = 'c';
  const b = document.createElement('b'); b.textContent = r.done_km;
  const s = document.createElement('span'); s.textContent = 'מתוך ' + r.planned_km + ' ק"מ';
  c.append(b, s); el.append(c);
});

dash.draw('days7', el => {
  const p = dash.data('plan'), rn = dash.data('runs'); el.replaceChildren();
  if (p.status !== 'ok') return;
  const today = AM.today(), wk = AM.monday(today);
  const runs = rn.status === 'ok' ? rn.data : [];
  for (let i = 0; i < 7; i++) {
    const dd = AM.dt(wk); dd.setUTCDate(dd.getUTCDate() + i); const ds = AM.iso(dd);
    const ses = p.data.find(r => r.date === ds), run = runs.find(r => r.date === ds);
    const day = document.createElement('div'); day.className = 'day';
    const dn = document.createElement('div'); dn.className = 'dn'; dn.textContent = AM.dayShort[dd.getUTCDay()] + "'";
    const bub = document.createElement('div'); bub.className = 'bub' + (ds === today ? ' today' : '');
    if (ses) { bub.style.background = AM.tcol[ses.type]; bub.style.border = 'none'; bub.textContent = ses.km; if (ses.optional === 'yes' && !run) bub.classList.add('opt'); }
    else if (run) { bub.style.background = 'var(--z-e)'; bub.style.border = 'none'; bub.textContent = (+run.km).toFixed(0); }
    else { bub.classList.add('rest'); bub.textContent = '·'; }
    const ck = document.createElement('div'); ck.className = 'ck';
    if (run) ck.textContent = '✅ ' + (+run.km).toFixed(1);
    else if (ses && ds < today) ck.textContent = '❌';
    day.append(dn, bub, ck); el.append(day);
  }
});

/* ---------- journey: mountain climb ---------- */
window.AMG = {
  colors: {endurance: '#22c55e', volume: '#06b6d4', speed: '#ef4444', recovery: '#3b82f6', fuel: '#f59e0b'},
  icons: {endurance: '🫁', volume: '📦', speed: '⚡', recovery: '😴', fuel: '⛽'}
};

window.AMC = {
  phase: {
    'מעבר': 'יציאה לדרך: מתרגלים למבנה של איכות, קלה וארוכה בכל שבוע.',
    'בסיס': 'מחנה בסיס: הרבה ריצה קלה וארוכות שגדלות בהדרגה. כאן נבנה המנוע האירובי.',
    'הקלה': 'מחנה מנוחה: נפח נמוך יותר, והגוף סופג את העבודה ומתחזק.',
    'בנייה': 'הנפח עולה והארוכות מתארכות. כאן נבנית הסיבולת של המרתון.',
    'שיא': 'השבוע הקשה ביותר: ארוכה של 32 ק"מ. מכאן הדרך לפסגה פתוחה.',
    'ספציפי': 'חזרה גנרלית: 18 ק"מ בקצב מרתון, עם ג\'לים ונעליים של יום המרוץ.',
    'טייפר': 'מורידים נפח ושומרים על חדות. הרגליים מתרעננות לקראת הפסגה.',
    'מרוץ': 'הפסגה: 42.2 ק"מ בתל אביב.'
  },
  stars: d3.range(60).map(i => [((i * 73) % 100) / 100, ((i * 37) % 45) / 100, (i % 3) + 1])
};

dash.draw('climb', {
  mount: (el) => {
    el.replaceChildren();
    const box = document.createElement('div'); box.className = 'cbox';
    const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); box.append(svgEl);
    const hud = document.createElement('div'); hud.className = 'hud'; const h1 = document.createElement('span'), h2 = document.createElement('span'); hud.append(h1, h2); box.append(hud);
    const ctl = document.createElement('div'); ctl.className = 'gctl';
    const play = document.createElement('button'); play.className = 'btn on'; play.textContent = '▶ טפס';
    const lg = document.createElement('div'); lg.className = 'heat';
    [['הושלם', '#22c55e'], ['חלקי', '#f59e0b'], ['פוספס', '#ef4444'], ['לפניך', '#475569']].forEach(([t, c]) => { const s = document.createElement('span'); const sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = c; s.append(sw, document.createTextNode(t)); lg.append(s); });
    ctl.append(play, lg);
    const pop = document.createElement('div'); pop.className = 'qpop';
    const stats = document.createElement('div'); stats.className = 'stats';
    el.append(box, ctl, pop, stats);
    const m = {box, svgEl, h1, h2, pop, stats, sel: null, anim: null, t: null};
    play.onclick = () => { if (m.anim) cancelAnimationFrame(m.anim); const t0 = performance.now(); const step = t => { m.t = Math.min(1, (t - t0) / 3500); m.render(); if (m.t < 1) m.anim = requestAnimationFrame(step); else { m.t = null; m.anim = null; m.render(); } }; m.anim = requestAnimationFrame(step); };
    m.render = () => AMC.render(m);
    return m;
  },
  update: (el, m) => m.render()
});

AMC.render = (m) => {
  const p = dash.data('plan'), r = dash.data('runs'), g = dash.data('grades'), s = dash.data('stats');
  if (p.status !== 'ok') return;
  const today = AM.today(), cw = AM.monday(today);
  const runs = r.status === 'ok' ? r.data : [], grades = g.status === 'ok' && g.data ? g.data : [];
  const weeks = [...d3.group(p.data, x => x.week)].map(([wk, ses]) => {
    const start = ses[0].week_start, end = AM.dt(start); end.setUTCDate(end.getUTCDate() + 6);
    const planned = ses.filter(x => x.optional !== 'yes').reduce((a, x) => a + +x.km, 0);
    const done = runs.filter(x => AM.monday(x.date) === start).reduce((a, x) => a + +x.km, 0);
    const past = AM.iso(end) < today, now = start === cw;
    const pct = planned ? done / planned : 0;
    const st = ses.some(x => x.type === 'race') ? 'race' : past ? (pct >= 0.9 ? 'ok' : pct >= 0.7 ? 'warn' : 'bad') : now ? 'now' : 'future';
    return {wk, ses, start, planned, done: Math.round(done * 10) / 10, st, phase: ses[0].phase};
  });
  const total = weeks.reduce((a, w) => a + w.planned, 0);
  let cum = 0; weeks.forEach(w => { w.t0 = cum / total; cum += w.planned; w.t1 = cum / total; });
  const doneKm = runs.filter(x => x.date >= weeks[0].start).reduce((a, x) => a + +x.km, 0);
  const shouldKm = p.data.filter(x => x.optional !== 'yes' && x.date < today).reduce((a, x) => a + +x.km, 0);
  const W = m.box.clientWidth || 600, H = Math.round(Math.max(380, Math.min(520, W * 0.8)));
  const top = 96, base = H - 36, cx = W / 2;
  const half = t => (1 - t) * (W * 0.42) + 18;
  const camp = (w, i) => { const t = w.t1; const side = i % 2 ? 1 : -1; return [cx + side * Math.max(44, half(t) * 0.62) * (w.st === 'race' ? 0 : 1), base - t * (base - top)]; };
  const P = [[cx - half(0) * 0.62, base + 6], ...weeks.map(camp)];
  const svg = d3.select(m.svgEl).attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'טיפוס להר המרתון: ' + Math.round(doneKm) + ' מתוך ' + Math.round(total) + ' ק"מ');
  svg.selectAll('*').remove();
  const defs = svg.append('defs');
  const mg = defs.append('linearGradient').attr('id', 'cmt').attr('x1', 0).attr('y1', 0).attr('x2', 0).attr('y2', 1);
  mg.append('stop').attr('offset', 0).attr('stop-color', '#4c1d95'); mg.append('stop').attr('offset', 1).attr('stop-color', '#0b1222');
  const tg = defs.append('linearGradient').attr('id', 'ctr'); tg.append('stop').attr('offset', 0).attr('stop-color', '#22d3ee'); tg.append('stop').attr('offset', 1).attr('stop-color', '#a78bfa');
  AMC.stars.forEach(([x, y, k]) => svg.append('circle').attr('cx', x * W).attr('cy', y * H).attr('r', k * 0.6).style('fill', '#e0f2fe').style('opacity', 0.25 + k * 0.15));
  svg.append('path').attr('d', `M0 ${H} L${W * 0.1} ${H * 0.55} L${W * 0.22} ${H * 0.68} L${W * 0.3} ${H * 0.5} L${cx} ${H} Z`).style('fill', '#1e1b4b').style('opacity', .7);
  svg.append('path').attr('d', `M${cx} ${H} L${W * 0.72} ${H * 0.45} L${W * 0.82} ${H * 0.6} L${W * 0.92} ${H * 0.4} L${W} ${H * 0.55} L${W} ${H} Z`).style('fill', '#1e1b4b').style('opacity', .7);
  const Y = t => base - t * (base - top);
  const mt = `M${cx - half(0) - 30} ${H} L${cx - half(0.3) - 10} ${Y(0.3) + 10} L${cx - half(0.55)} ${Y(0.55)} L${cx - half(0.8) + 4} ${Y(0.8) - 6} L${cx} ${top - 26} L${cx + half(0.75)} ${Y(0.75)} L${cx + half(0.5) + 8} ${Y(0.5) - 8} L${cx + half(0.2) + 16} ${Y(0.2)} L${cx + half(0) + 30} ${H} Z`;
  svg.append('path').attr('d', mt).style('fill', 'url(#cmt)').style('stroke', '#a78bfa').style('stroke-width', 2).style('filter', 'drop-shadow(0 0 14px rgba(167,139,250,.55))');
  svg.append('path').attr('d', `M${cx - 34} ${top + 14} L${cx} ${top - 26} L${cx + 30} ${top + 10} L${cx + 14} ${top + 4} L${cx} ${top + 16} L${cx - 14} ${top + 6} Z`).style('fill', '#e0f2fe').style('opacity', .9);
  const line = d3.line().curve(d3.curveCatmullRom.alpha(0.5));
  const trail = svg.append('path').attr('d', line(P)).style('fill', 'none').style('stroke', 'rgba(226,232,240,.35)').style('stroke-width', 4).style('stroke-dasharray', '2 8').style('stroke-linecap', 'round');
  const tn = trail.node(), L = tn.getTotalLength();
  const atT = t => { let lo = 0, hi = L; for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; (base - tn.getPointAtLength(mid).y) / (base - top) < t ? lo = mid : hi = mid; } return lo; };
  const realT = Math.min(1, doneKm / total), shouldT = Math.min(1, shouldKm / total);
  const curT = m.t != null ? m.t * realT : realT;
  const lenNow = atT(curT);
  if (lenNow > 0) svg.append('path').attr('d', line(P)).style('fill', 'none').style('stroke', 'url(#ctr)').style('stroke-width', 6).style('stroke-linecap', 'round').style('stroke-dasharray', lenNow + ' ' + L).style('filter', 'drop-shadow(0 0 6px #22d3ee)');
  const col = {ok: '#22c55e', warn: '#f59e0b', bad: '#ef4444', now: '#22d3ee', future: '#334155', race: '#a78bfa'};
  weeks.forEach((w, i) => {
    const [x, y] = P[i + 1], race = w.st === 'race';
    const gg = svg.append('g').attr('transform', `translate(${x},${y})`).style('cursor', 'pointer').attr('class', w.st === 'now' ? 'qnext' : null);
    if (race) { gg.append('line').attr('y1', 0).attr('y2', -40).style('stroke', '#e2e8f0').style('stroke-width', 3); gg.append('path').attr('d', 'M0 -40 L24 -33 L0 -26 Z').style('fill', '#a78bfa').style('filter', 'drop-shadow(0 0 8px #a78bfa)'); }
    gg.append('circle').attr('r', race ? 15 : 13).style('fill', col[w.st]).style('stroke', '#0b1222').style('stroke-width', 2).style('filter', w.st !== 'future' ? 'drop-shadow(0 0 8px ' + col[w.st] + ')' : null);
    gg.append('text').attr('text-anchor', 'middle').attr('dy', '0.35em').style('font-size', '13px').text(race ? '🏁' : w.phase === 'הקלה' ? '⛺' : w.st === 'ok' ? '✓' : String(w.wk)).style('fill', '#fff').style('font-weight', 700);
    const side = x < cx ? -1 : 1;
    gg.append('text').attr('x', race ? 30 : side * 20).attr('y', race ? -30 : 4).attr('text-anchor', race ? 'start' : side < 0 ? 'end' : 'start').style('font-size', '11px').style('font-weight', 700).style('fill', race ? '#e9d5ff' : '#cbd5e1')
      .text(race ? 'פסגה 26.2' : 'שבוע ' + w.wk);
    if (m.sel === w.wk) gg.append('circle').attr('r', 19).style('fill', 'none').style('stroke', '#fff').style('stroke-width', 2);
    gg.on('click', () => { m.sel = w.wk; m.render(); });
  });
  if (shouldT > 0 && m.t == null) { const sp = tn.getPointAtLength(atT(shouldT)); const gh = svg.append('g').attr('transform', `translate(${sp.x},${sp.y})`).style('opacity', .55).style('pointer-events', 'none'); gh.append('circle').attr('r', 7).style('fill', 'none').style('stroke', '#fff').style('stroke-width', 2).style('stroke-dasharray', '3 3'); }
  const cp = tn.getPointAtLength(lenNow);
  const cr = svg.append('g').attr('transform', `translate(${cp.x},${cp.y - 22})`).style('pointer-events', 'none');
  cr.append('circle').attr('r', 15).style('fill', '#0b1222').style('stroke', '#22d3ee').style('stroke-width', 3).style('filter', 'drop-shadow(0 0 10px #22d3ee)');
  cr.append('circle').attr('cx', 1).attr('cy', -6).attr('r', 3).style('fill', '#e0f2fe');
  cr.append('path').attr('d', 'M0 -2 L-2 5 M-2 5 L-6 10 M-2 5 L3 9 M0 0 L5 -3 M0 0 L-5 2').style('stroke', '#e0f2fe').style('stroke-width', 2.2).style('stroke-linecap', 'round').style('fill', 'none');
  m.h1.textContent = '⛰️ ' + Math.round(realT * 100) + '% מהטיפוס';
  m.h2.textContent = '🏃 ' + Math.round(doneKm) + ' / ' + Math.round(total) + ' ק"מ' + (shouldKm - doneKm > 3 ? ' · מאחור ב-' + Math.round(shouldKm - doneKm) : '');
  const w = weeks.find(x => x.wk === m.sel) || weeks.find(x => x.st === 'now') || weeks[0];
  m.pop.replaceChildren();
  const h = document.createElement('div'); h.className = 'qh'; h.textContent = (w.st === 'race' ? '🏁 הפסגה' : '⛺ מחנה ' + w.wk + ' · ' + w.phase) + ' · ' + AM.fmt(AM.dt(w.start));
  const txt = document.createElement('div'); txt.textContent = AMC.phase[w.phase] || '';
  const km = document.createElement('div'); km.className = 'qkm';
  const kv = document.createElement('b'); kv.textContent = w.done;
  km.append(kv, document.createTextNode(' מתוך ' + Math.round(w.planned) + ' ק"מ'));
  m.pop.append(h, txt, km);
  w.ses.forEach(x => {
    const gr = grades.find(q => q.plan_date === x.date);
    const row = document.createElement('div'); row.className = 'qrow';
    const a = document.createElement('span'); a.textContent = (gr ? ({ok: '✅', warn: '🟡', bad: '❌'})[gr.grade] : x.date < today && x.optional !== 'yes' ? '✖' : '⏳') + ' ' + AM.ticon[x.type] + ' ' + AM.dayn[AM.dt(x.date).getUTCDay()] + ' · ' + x.title + (x.optional === 'yes' ? ' (רשות)' : '');
    const b = document.createElement('span'); b.className = 'gk'; b.textContent = (gr ? gr.km + ' / ' : '') + x.km + ' ק"מ';
    row.append(a, b); m.pop.append(row);
  });
  if (s.status === 'ok' && s.data) m.stats.replaceChildren(...s.data.map(q => { const c = document.createElement('div'); c.className = 'stat';
    const nn = document.createElement('div'); nn.className = 'sn'; const a1 = document.createElement('span'); a1.textContent = AMG.icons[q.stat] + ' ' + q.name; const v = document.createElement('span'); v.textContent = q.value; nn.append(a1, v);
    const bb = document.createElement('div'); bb.className = 'sb'; const ii = document.createElement('i'); ii.style.width = q.value + '%'; ii.style.background = AMG.colors[q.stat]; ii.style.color = AMG.colors[q.stat]; bb.append(ii);
    const hh = document.createElement('div'); hh.className = 'sh'; hh.textContent = q.hint; c.append(nn, bb, hh); return c; }));
};

dash.draw('badges', el => {
  const r = dash.data('runs'); el.replaceChildren();
  if (r.status !== 'ok') return;
  const R = r.data, mx = Math.max(0, ...R.map(x => +x.km));
  const wk = d3.rollup(R, v => ({km: d3.sum(v, x => +x.km), n: v.length}), x => AM.monday(x.date));
  let streak = 0; for (let w = AM.dt(AM.monday(AM.today())); ; w.setUTCDate(w.getUTCDate() - 7)) { const o = wk.get(AM.iso(w)); if (o && o.n >= 2) streak++; else if (AM.iso(w) !== AM.monday(AM.today())) break; if (streak > 60) break; }
  const easy = R.filter(x => +x.avg_hr <= 145).length;
  [
    ['🥈', 'חצי מרתון', mx >= 21], ['🏔️', 'ארוכה 25+', mx >= 25], ['🧱', 'שוברי קיר 30+', mx >= 30], ['👑', 'שיא 32', mx >= 32], ['🏅', 'מרתון!', mx >= 42],
    ['🐢', 'ריצה קלה אמיתית', easy >= 1], ['🧘', '10 ריצות קלות', easy >= 10], ['📦', 'שבוע 40+', [...wk.values()].some(o => o.km >= 40)], ['🔥', 'רצף ' + streak + ' שבועות', streak >= 3]
  ].forEach(([ic, n, ok]) => { const b = document.createElement('div'); b.className = 'badge' + (ok ? ' got' : ''); const i = document.createElement('span'); i.textContent = ic; const t = document.createElement('small'); t.textContent = n; b.append(i, t); el.append(b); });
});

/* ---------- body (illustrated figure, no photos) ---------- */
window.AMB = {
  names: {heart:'לב וריאות', shoulders:'כתפיים', chest:'חזה', arms:'ידיים', core:'בטן וליבה', hipflex:'מכופפי ירך', quads:'ארבע ראשי', shins:'שוקיים קדמיות', feet:'כפות רגליים וגידים', upperback:'גב עליון', lowerback:'גב תחתון', glutes:'ישבן', hams:'ירך אחורית', calves:'תאומים (שוקיים)'},
  heat: ['rgba(148,163,184,.18)', '#facc15', '#f97316', '#ef4444'],
  w: {
    easy: {t:'🟢 ריצה קלה', d:'בונה את המנוע: יותר נימי דם ומיטוכונדריה, לב שפועם ביעילות. כמעט בלי עייפות, ולכן אפשר הרבה ממנה.', m:{heart:3, quads:1, glutes:1, hams:1, calves:1, feet:1}},
    long: {t:'🟠 ריצה ארוכה', d:'מלמדת את הרגליים להחזיק 3+ שעות, משפרת שריפת שומן וחוסכת גליקוגן. זה מה שמזיז את "הקיר" מק"מ 21 לק"מ 42.', m:{heart:3, quads:3, glutes:2, hams:2, calves:3, feet:3, core:2, lowerback:1, hipflex:1}},
    quality: {t:'🔴 אימון איכות', d:'מעלה את סף הלקטט: אתה רץ מהר יותר לפני שהחומצה נערמת. מגייס יותר סיבי שריר ומשפר את הכלכליות.', m:{heart:3, quads:2, glutes:3, hams:3, calves:2, hipflex:2, core:1, arms:1, feet:1}},
    mp: {t:'🎯 קצב מרתון', d:'מלמד את הגוף ואת הראש את הקצב של יום המרוץ, ואת שילוב השתייה והג\'לים.', m:{heart:2, quads:2, glutes:2, hams:2, calves:2, feet:2, core:1}},
    legs: {t:'🦵 כוח רגליים', d:'מחזק שרירים וגידים כך שהם עמידים לאלפי צעדים. מונע פציעות ושומר על מסת השריר בזמן שהנפח עולה.', m:{quads:3, glutes:3, hams:3, calves:2, core:2, lowerback:2, hipflex:1}},
    upper: {t:'🏋️ עליון + ליבה', d:'יציבה ותנועת ידיים חזקה בקילומטרים האחרונים, ושמירה על מסת שריר בפלג הגוף העליון.', m:{chest:3, shoulders:3, arms:3, upperback:3, core:3, lowerback:2}},
    race: {t:'🏁 יום המרוץ', d:'הכול עובד. 42.2 ק"מ שבהם כל מה שבנית ב-11 שבועות נכנס לפעולה.', m:{heart:3, quads:3, glutes:3, hams:3, calves:3, feet:3, core:2, hipflex:2, lowerback:2, arms:1, shoulders:1}}
  },
  order: ['easy','long','quality','mp','legs','upper','race'],
  front: [
    ['shoulders','ellipse',{cx:62,cy:96,rx:17,ry:14}],['shoulders','ellipse',{cx:138,cy:96,rx:17,ry:14}],
    ['chest','ellipse',{cx:86,cy:116,rx:15,ry:12}],['chest','ellipse',{cx:114,cy:116,rx:15,ry:12}],
    ['arms','ellipse',{cx:50,cy:140,rx:10,ry:28}],['arms','ellipse',{cx:150,cy:140,rx:10,ry:28}],
    ['arms','ellipse',{cx:44,cy:196,rx:8,ry:26}],['arms','ellipse',{cx:156,cy:196,rx:8,ry:26}],
    ['core','rect',{x:84,y:132,width:32,height:58,rx:10}],
    ['hipflex','ellipse',{cx:88,cy:204,rx:10,ry:9}],['hipflex','ellipse',{cx:112,cy:204,rx:10,ry:9}],
    ['quads','ellipse',{cx:86,cy:256,rx:14,ry:40}],['quads','ellipse',{cx:114,cy:256,rx:14,ry:40}],
    ['shins','ellipse',{cx:86,cy:338,rx:9,ry:30}],['shins','ellipse',{cx:114,cy:338,rx:9,ry:30}],
    ['feet','ellipse',{cx:84,cy:404,rx:13,ry:7}],['feet','ellipse',{cx:116,cy:404,rx:13,ry:7}],
    ['heart','path',{d:'M110 108c-3-5-10-3-9 3 1 4 9 9 9 9s8-5 9-9c1-6-6-8-9-3z'}]
  ],
  back: [
    ['shoulders','ellipse',{cx:62,cy:96,rx:17,ry:14}],['shoulders','ellipse',{cx:138,cy:96,rx:17,ry:14}],
    ['upperback','path',{d:'M74 92 L126 92 L132 150 L100 168 L68 150 Z'}],
    ['arms','ellipse',{cx:50,cy:140,rx:10,ry:28}],['arms','ellipse',{cx:150,cy:140,rx:10,ry:28}],
    ['arms','ellipse',{cx:44,cy:196,rx:8,ry:26}],['arms','ellipse',{cx:156,cy:196,rx:8,ry:26}],
    ['lowerback','rect',{x:80,y:166,width:40,height:32,rx:10}],
    ['glutes','ellipse',{cx:88,cy:216,rx:16,ry:16}],['glutes','ellipse',{cx:112,cy:216,rx:16,ry:16}],
    ['hams','ellipse',{cx:86,cy:270,rx:14,ry:38}],['hams','ellipse',{cx:114,cy:270,rx:14,ry:38}],
    ['calves','ellipse',{cx:86,cy:340,rx:12,ry:30}],['calves','ellipse',{cx:114,cy:340,rx:12,ry:30}],
    ['feet','rect',{x:82,y:370,width:8,height:28,rx:4}],['feet','rect',{x:110,y:370,width:8,height:28,rx:4}],
    ['feet','ellipse',{cx:84,cy:404,rx:13,ry:7}],['feet','ellipse',{cx:116,cy:404,rx:13,ry:7}]
  ],
  silhouette: 'M100 10c14 0 24 11 24 25s-8 24-14 27v10c14 2 34 6 44 14 10 8 10 30 12 48 3 24 6 50 8 76 1 8-8 9-10 2l-12-74c-2 30-4 50-6 66 3 40 6 70 6 104 0 28-4 54-6 82 6 4 10 10 0 12l-24-1c-2-30-4-60-6-92-1-26-2-46-4-66h-4c-2 20-3 40-4 66-2 32-4 62-6 92l-24 1c-10-2-6-8 0-12-2-28-6-54-6-82 0-34 3-64 6-104-2-16-4-36-6-66l-12 74c-2 7-11 6-10-2 2-26 5-52 8-76 2-18 2-40 12-48 10-8 30-12 44-14V62c-6-3-14-13-14-27s10-25 24-25z',
  figure: (NS, svg) => {
    const sil = document.createElementNS(NS, 'path'); sil.setAttribute('d', AMB.silhouette); sil.setAttribute('class', 'skin'); svg.append(sil);
    const head = document.createElementNS(NS, 'circle'); head.setAttribute('cx', 100); head.setAttribute('cy', 35); head.setAttribute('r', 21); head.setAttribute('class', 'skin'); svg.append(head);
  }
};
window.AMX = {
  fresh: ['#22c55e', '#facc15', '#f97316', '#ef4444'],
  kind: r => +r.km >= 18 ? 'long' : +r.avg_hr > 160 ? 'quality' : 'easy',
  getStr: () => { try { return JSON.parse(localStorage.getItem('am_strength') || '[]'); } catch (e) { return []; } },
  setStr: v => { try { localStorage.setItem('am_strength', JSON.stringify(v)); } catch (e) {} }
};

dash.draw('body', {
  mount: (el) => {
    el.replaceChildren();
    const st = {w: null, back: false, sel: null};
    const wrap = document.createElement('div'); wrap.className = 'bm';
    const left = document.createElement('div'); left.style.width = '100%'; left.style.display = 'flex'; left.style.flexDirection = 'column'; left.style.alignItems = 'center';
    const stage = document.createElement('div'); stage.className = 'stage';
    const sway = document.createElement('div'); sway.className = 'sway'; sway.style.transformStyle = 'preserve-3d';
    const fig = document.createElement('div'); fig.className = 'fig';
    const NS = 'http://www.w3.org/2000/svg', shapes = [];
    [['f', AMB.front], ['b', AMB.back]].forEach(([k, parts]) => {
      const face = document.createElement('div'); face.className = 'face ' + k;
      const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 200 420'); svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', k === 'f' ? 'מפת שרירים מלפנים' : 'מפת שרירים מאחור');
      AMB.figure(NS, svg);
      parts.forEach(([id, tag, at]) => {
        const s = document.createElementNS(NS, tag); Object.entries(at).forEach(([a, v]) => s.setAttribute(a, v));
        s.setAttribute('class', 'mus' + (id === 'heart' ? ' beat' : '')); s.dataset.m = id;
        s.addEventListener('click', ev => { ev.stopPropagation(); st.sel = id; paint(); });
        svg.append(s); shapes.push(s);
      });
      face.append(svg); fig.append(face);
    });
    const shine = document.createElement('div'); shine.className = 'shine';
    sway.append(fig, shine); stage.append(sway);
    stage.addEventListener('click', () => { st.back = !st.back; paint(); });
    const tilt = (dx, dy) => { sway.style.animation = 'none'; sway.style.transform = 'rotateY(' + (dx * 22).toFixed(1) + 'deg) rotateX(' + (-dy * 14).toFixed(1) + 'deg)';
      shine.style.background = 'radial-gradient(circle at ' + (50 + dx * 50) + '% ' + (50 + dy * 50) + '%, rgba(255,255,255,.28), transparent 55%)'; shine.style.opacity = 1; };
    stage.addEventListener('pointermove', ev => { const r = stage.getBoundingClientRect(); tilt((ev.clientX - r.left) / r.width - .5, (ev.clientY - r.top) / r.height - .5); });
    stage.addEventListener('pointerleave', () => { sway.style.animation = ''; sway.style.transform = ''; shine.style.opacity = 0; });
    const fb = document.createElement('div'); fb.className = 'flipbtns';
    const bF = document.createElement('button'); bF.className = 'btn'; bF.textContent = 'מלפנים';
    const bB = document.createElement('button'); bB.className = 'btn'; bB.textContent = 'מאחור';
    bF.onclick = () => { st.back = false; paint(); }; bB.onclick = () => { st.back = true; paint(); };
    fb.append(bF, bB); left.append(stage, fb);
    const right = document.createElement('div'); right.className = 'bpanel';
    const chips = document.createElement('div'); chips.className = 'wchips';
    const cbtn = {};
    AMB.order.forEach(k => { const b = document.createElement('button'); b.className = 'btn'; b.textContent = AMB.w[k].t; b.onclick = () => { st.w = k; st.sel = null; paint(); }; cbtn[k] = b; chips.append(b); });
    const title = document.createElement('div'); title.className = 'btitle';
    const text = document.createElement('div'); text.className = 'btext';
    const mlist = document.createElement('div'); mlist.className = 'mlist';
    const info = document.createElement('div'); info.className = 'minfo';
    const heat = document.createElement('div'); heat.className = 'heat';
    [['קל', 1], ['בינוני', 2], ['חזק', 3]].forEach(([n, i]) => { const s = document.createElement('span'); const sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = AMB.heat[i]; s.append(sw, document.createTextNode(n)); heat.append(s); });
    const tip = document.createElement('div'); tip.className = 'muted'; tip.style.fontSize = '14px'; tip.textContent = 'לחץ על שריר כדי לראות אילו אימונים בונים אותו, ועל הדמות כדי לסובב אותה.';
    right.append(chips, title, text, heat, mlist, info, tip);
    wrap.append(left, right); el.append(wrap);
    function paint() {
      const w = AMB.w[st.w] || AMB.w.easy;
      fig.classList.toggle('back', st.back); bF.classList.toggle('on', !st.back); bB.classList.toggle('on', st.back);
      Object.entries(cbtn).forEach(([k, b]) => b.classList.toggle('on', k === st.w));
      shapes.forEach(s => { const v = w.m[s.dataset.m] || 0; s.style.fill = AMB.heat[v]; s.style.filter = v ? 'drop-shadow(0 0 6px ' + AMB.heat[v] + ')' : '';
        s.style.opacity = st.sel && st.sel !== s.dataset.m ? 0.35 : 1; });
      title.textContent = w.t; text.textContent = w.d;
      mlist.replaceChildren(...Object.entries(w.m).sort((a, b) => b[1] - a[1]).map(([m, v]) => { const t = document.createElement('span'); t.className = 'mtag'; t.style.background = AMB.heat[v]; t.style.color = v === 1 ? '#111' : '#fff'; t.textContent = AMB.names[m]; return t; }));
      if (st.sel) { const hits = AMB.order.filter(k => AMB.w[k].m[st.sel] >= 2).map(k => AMB.w[k].t); info.textContent = '👉 ' + AMB.names[st.sel] + ' נבנים בעיקר מ: ' + (hits.length ? hits.join(', ') : 'אף אימון בתוכנית כרגע'); }
      else info.textContent = '💡 ' + Object.keys(w.m).length + ' אזורים עובדים באימון הזה.';
    }
    return {st, paint};
  },
  update: (el, made) => {
    if (!made.st.w) {
      const d = dash.data('plan');
      if (d.status === 'ok') { const today = AM.today(); const x = d.data.filter(r => r.date >= today).sort((a, b) => a.date < b.date ? -1 : 1)[0]; made.st.w = x ? x.type : 'easy'; }
    }
    made.paint();
  }
});

dash.draw('fatigue', {
  mount: (el) => {
    el.replaceChildren();
    const NS = 'http://www.w3.org/2000/svg', shapes = [];
    const wrap = document.createElement('div'); wrap.className = 'fat';
    const figs = document.createElement('div'); figs.className = 'fatfigs';
    [['f', AMB.front], ['b', AMB.back]].forEach(([k, parts]) => {
      const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 200 420'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', k === 'f' ? 'עייפות שרירים מלפנים' : 'עייפות שרירים מאחור');
      AMB.figure(NS, svg);
      parts.forEach(([id, tag, at]) => { if (id === 'heart') return; const s = document.createElementNS(NS, tag); Object.entries(at).forEach(([a, v]) => s.setAttribute(a, v)); s.setAttribute('class', 'mus'); s.dataset.m = id; svg.append(s); shapes.push(s); });
      figs.append(svg);
    });
    const side = document.createElement('div'); side.className = 'bpanel';
    const head = document.createElement('div'); head.className = 'btitle';
    const list = document.createElement('div'); list.className = 'flist';
    const log = document.createElement('div'); log.className = 'wchips';
    const lt = document.createElement('div'); lt.className = 'muted'; lt.style.fontSize = '14px'; lt.textContent = 'אימוני כוח מגרמין נספרים אוטומטית (כגוף מלא). כדי לדייק, סמן אם היום היה רגליים או עליון (נשמר בטלפון הזה בלבד):';
    [['legs', '🦵 עשיתי רגליים'], ['upper', '🏋️ עשיתי עליון + ליבה']].forEach(([k, t]) => { const b = document.createElement('button'); b.className = 'btn'; b.textContent = t;
      b.onclick = () => { const v = AMX.getStr(); const today = AM.today(); const i = v.findIndex(x => x.date === today && x.k === k); if (i >= 0) v.splice(i, 1); else v.push({date: today, k}); AMX.setStr(v.filter(x => (Date.now() - AM.dt(x.date)) < 7 * 864e5)); paint(); };
      b.dataset.k = k; log.append(b); });
    const leg = document.createElement('div'); leg.className = 'heat';
    [['רענן', 0], ['קל', 1], ['עייף', 2], ['עייף מאוד', 3]].forEach(([n, i]) => { const s = document.createElement('span'); const sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = AMX.fresh[i]; s.append(sw, document.createTextNode(n)); leg.append(s); });
    side.append(head, leg, list, lt, log);
    wrap.append(figs, side); el.append(wrap);
    function paint() {
      const rn = dash.data('runs'); const runs = rn.status === 'ok' ? rn.data : [];
      const now = Date.now(), f = {};
      const addW = (w, load, ageH) => Object.entries(AMB.w[w].m).forEach(([mus, v]) => { if (mus === 'heart') return; f[mus] = (f[mus] || 0) + v * load * Math.exp(-ageH / 30); });
      runs.forEach(r => { const ageH = (now - (AM.dt(r.date).getTime() + 18 * 36e5)) / 36e5; if (ageH < 0 || ageH > 96) return; addW(AMX.kind(r), (+r.km / 10) * (+r.avg_hr > 160 ? 1.4 : +r.avg_hr > 150 ? 1.15 : 1), ageH); });
      const strs = AMX.getStr();
      strs.forEach(s => { const ageH = (now - (AM.dt(s.date).getTime() + 12 * 36e5)) / 36e5; if (ageH < -12 || ageH > 96) return; addW(s.k, 1.3, Math.max(0, ageH)); });
      const gs = dash.data('strength'); (gs.status === 'ok' && gs.data ? gs.data : []).forEach(s => { if (strs.some(x => x.date === s.date)) return; const ageH = (now - (AM.dt(s.date).getTime() + 12 * 36e5)) / 36e5; if (ageH < -12 || ageH > 96) return; const L = Math.max(0.6, Math.min(1.4, +s.minutes / 40)); addW('legs', L * 0.7, Math.max(0, ageH)); addW('upper', L * 0.7, Math.max(0, ageH)); });
      const lvl = v => v >= 3 ? 3 : v >= 1.6 ? 2 : v >= 0.6 ? 1 : 0;
      shapes.forEach(s => { const L = lvl(f[s.dataset.m] || 0); s.style.fill = AMX.fresh[L]; s.style.filter = L ? 'drop-shadow(0 0 6px ' + AMX.fresh[L] + ')' : ''; });
      [...log.children].forEach(b => b.classList.toggle('on', strs.some(x => x.date === AM.today() && x.k === b.dataset.k)));
      const ranked = Object.entries(AMB.names).filter(([k]) => k !== 'heart').map(([k, n]) => ({k, n, L: lvl(f[k] || 0)})).sort((a, b) => b.L - a.L);
      const tired = ranked.filter(r => r.L >= 2);
      head.textContent = tired.length ? '🔥 עייפים עכשיו: ' + tired.map(r => r.n).join(', ') : '✅ השרירים רעננים. אפשר אימון איכות או רגליים.';
      list.replaceChildren(...ranked.map(r => { const t = document.createElement('span'); t.className = 'mtag'; t.style.background = AMX.fresh[r.L]; t.style.color = r.L === 1 ? '#111' : '#fff'; t.textContent = r.n; return t; }));
    }
    return {paint};
  },
  update: (el, made) => made.paint()
});

/* ---------- data ---------- */
dash.draw('score', el => {
  const d = dash.data('scorecard'); el.replaceChildren();
  if (d.status !== 'ok' || !d.data) { el.textContent = '—'; return; }
  const cw = AM.monday(AM.today());
  d.data.slice().reverse().forEach(r => {
    const row = document.createElement('div'); row.className = 'scr';
    const w = document.createElement('div'); w.className = 'w'; w.textContent = 'שבוע ' + r.week;
    const sm = document.createElement('small'); sm.textContent = AM.fmt(AM.dt(r.start)) + (r.start === cw ? ' · בתהליך' : ''); w.append(sm);
    const mid = document.createElement('div');
    const pb = document.createElement('div'); pb.className = 'pbar'; const fill = document.createElement('i');
    const p = r.pct || 0, color = p >= 90 ? '#22c55e' : p >= 70 ? '#f59e0b' : (r.start === cw ? '#3b82f6' : '#ef4444');
    fill.style.width = Math.min(100, p) + '%'; fill.style.background = color; fill.style.color = color; pb.append(fill);
    const meta = document.createElement('div'); meta.className = 'meta';
    meta.textContent = r.done_km + ' מתוך ' + r.planned_km + ' ק"מ · ' + r.done_runs + '/' + r.planned_runs + ' ריצות · ארוכה ' + r.long_km;
    mid.append(pb, meta);
    const pc = document.createElement('div'); pc.className = 'pct'; pc.style.color = color; pc.textContent = r.pct == null ? '—' : r.pct + '%';
    row.append(w, mid, pc); el.append(row);
  });
});

dash.draw('grades', el => {
  const d = dash.data('grades'); el.replaceChildren();
  if (d.status !== 'ok' || !d.data) { el.textContent = '—'; return; }
  if (!d.data.length) { el.textContent = 'עוד אין ריצות מאז תחילת התוכנית.'; return; }
  const ic = {ok: '✅', warn: '🟡', bad: '❌'}, col = {ok: '#22c55e', warn: '#f59e0b', bad: '#ef4444'};
  const n = d.data.length, okN = d.data.filter(x => x.grade === 'ok').length;
  const sum = document.createElement('div'); sum.className = 'gsum';
  const b = document.createElement('b'); b.textContent = Math.round(100 * okN / n) + '%'; const s = document.createElement('span'); s.textContent = 'מהריצות לפי התוכנית (' + okN + ' מתוך ' + n + ')'; sum.append(b, s); el.append(sum);
  d.data.slice().reverse().slice(0, 10).forEach(r => {
    const c = document.createElement('div'); c.className = 'grun'; c.style.borderInlineStartColor = col[r.grade];
    const top = document.createElement('div'); top.className = 'gt';
    const t = document.createElement('span'); t.textContent = ic[r.grade] + ' ' + (AM.ticon[r.type] || '⚪') + ' ' + r.title + ' · ' + AM.fmt(AM.dt(r.date));
    const k = document.createElement('span'); k.className = 'gk'; k.textContent = r.km + ' ק"מ';
    top.append(t, k);
    const m = document.createElement('div'); m.className = 'gm'; m.textContent = '⏱️ ' + r.pace + ' · 💓 ' + r.hr + ' · 🎯 ' + r.target;
    const nt = document.createElement('div'); nt.className = 'gn'; nt.textContent = r.note;
    c.append(top, m, nt); el.append(c);
  });
});

dash.draw('readiness', el => {
  const d = dash.data('readiness'); el.replaceChildren();
  if (d.status !== 'ok' || !d.data || !d.data.length) { el.textContent = '—'; return; }
  const tot = d.data[0], parts = d.data.slice(1);
  const col = tot.score >= 75 ? '#22c55e' : tot.score >= 55 ? '#f59e0b' : '#ef4444';
  const wrap = document.createElement('div'); wrap.className = 'rd';
  const g = document.createElement('div'); g.className = 'gauge';
  const S = 200, R = 80;
  const svg = d3.select(g).append('svg').attr('width', S).attr('height', 120).attr('role', 'img').attr('aria-label', 'מוכנות ' + tot.score + ' מתוך 100');
  const gg = svg.append('g').attr('transform', `translate(${S / 2},110)`);
  const arc = d3.arc().innerRadius(R - 16).outerRadius(R).cornerRadius(8);
  gg.append('path').attr('d', arc({startAngle: -Math.PI / 2, endAngle: Math.PI / 2})).style('fill', 'var(--color-border-line)');
  gg.append('path').attr('d', arc({startAngle: -Math.PI / 2, endAngle: -Math.PI / 2 + Math.PI * tot.score / 100})).style('fill', col);
  const num = document.createElement('b'); num.textContent = tot.score; num.style.color = col; g.append(num);
  const side = document.createElement('div'); side.className = 'rside';
  const msg = document.createElement('div'); msg.className = 'rmsg';
  msg.textContent = tot.score >= 75 ? '🟢 מוכן לאימון איכות. זה יום טוב ללחוץ.' : tot.score >= 55 ? '🟡 מוכנות בינונית. האימון המתוכנן בסדר, בלי להוסיף.' : '🔴 הגוף עייף. ריצה קלה או מנוחה, ולישון מוקדם.';
  side.append(msg);
  parts.forEach(p => { const r = document.createElement('div'); r.className = 'rpart';
    const n = document.createElement('span'); n.textContent = p.name;
    const b = document.createElement('div'); b.className = 'pbar'; const i = document.createElement('i'); const c = p.score >= 75 ? '#22c55e' : p.score >= 55 ? '#f59e0b' : '#ef4444'; i.style.width = p.score + '%'; i.style.background = c; i.style.color = c; b.append(i);
    const v = document.createElement('b'); v.textContent = p.score;
    r.append(n, b, v); side.append(r); });
  wrap.append(g, side); el.append(wrap);
});

dash.draw('pmc', el => {
  const d = dash.data('pmc');
  if (d.status !== 'ok' || !d.data || !d.data.length) { el.textContent = '—'; return; }
  el.replaceChildren();
  const rows = d.data.map(r => ({...r, dt: AM.dt(r.date)})), today = AM.today();
  const W = el.clientWidth || 320, H = 300, m = {t: 16, r: 10, b: 28, l: 34};
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'כושר, עייפות ורעננות לאורך הזמן ועד המרוץ');
  const x = d3.scaleUtc(d3.extent(rows, r => r.dt), [m.l, W - m.r]);
  const y = d3.scaleLinear([Math.min(-30, d3.min(rows, r => r.tsb)), d3.max(rows, r => Math.max(r.ctl, r.atl)) * 1.08], [H - m.b, m.t]).nice();
  y.ticks(5).forEach(t => { svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(t)).attr('y2', y(t)).style('stroke', t === 0 ? 'var(--color-fg-muted)' : 'var(--cds-chart-grid)'); svg.append('text').attr('x', m.l - 6).attr('y', y(t) + 4).attr('text-anchor', 'end').text(t); });
  x.ticks(Math.max(2, Math.floor(W / 90))).forEach(t => svg.append('text').attr('x', x(t)).attr('y', H - 8).attr('text-anchor', 'middle').text(AM.fmt(t)));
  svg.append('rect').attr('x', x(AM.dt(today))).attr('width', Math.max(0, W - m.r - x(AM.dt(today)))).attr('y', m.t).attr('height', H - m.b - m.t).style('fill', 'var(--color-fg)').style('opacity', .04);
  svg.append('path').attr('d', d3.area().x(r => x(r.dt)).y0(y(0)).y1(r => y(r.tsb)).curve(d3.curveMonotoneX)(rows)).style('fill', '#facc15').style('opacity', .3);
  const line = (k, c, w) => ['done', 'plan'].forEach(kind => { const part = rows.filter((r, i) => r.kind === kind || (kind === 'plan' && rows[i - 1] && rows[i - 1].kind === 'done' && r.kind === 'plan') || (kind === 'done' && rows[i + 1] && rows[i + 1].kind === 'plan' && r.kind === 'done'));
    svg.append('path').attr('d', d3.line().x(r => x(r.dt)).y(r => y(r[k])).curve(d3.curveMonotoneX)(part)).style('fill', 'none').style('stroke', c).style('stroke-width', w).style('stroke-dasharray', kind === 'plan' ? '6 5' : null); });
  line('ctl', '#3b82f6', 3.5); line('atl', '#ec4899', 2); line('tsb', '#facc15', 2);
  const tx = x(AM.dt(today)); svg.append('line').attr('x1', tx).attr('x2', tx).attr('y1', m.t).attr('y2', H - m.b).style('stroke', 'var(--color-fg)').style('stroke-width', 1.5);
  svg.append('text').attr('x', tx).attr('y', m.t + 10).attr('text-anchor', 'middle').style('fill', 'var(--color-fg)').text('היום');
  const last = rows[rows.length - 1];
  svg.append('text').attr('x', x(last.dt) - 4).attr('y', y(last.tsb) - 8).attr('text-anchor', 'end').style('fill', 'var(--color-fg)').style('font-weight', 700).text('🏁 ' + (last.tsb > 0 ? '+' : '') + Math.round(last.tsb));
  const tip = d3.select(el).append('div').attr('class', 'tip');
  const dot = svg.append('line').style('stroke', 'var(--color-fg-muted)').style('opacity', 0).attr('y1', m.t).attr('y2', H - m.b);
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).style('fill', 'transparent')
    .on('pointerenter pointermove', ev => { const [mx, my] = d3.pointer(ev, el); const t = x.invert(mx); const r = rows[Math.max(0, Math.min(rows.length - 1, d3.bisector(q => q.dt).center(rows, t)))];
      dot.attr('x1', x(r.dt)).attr('x2', x(r.dt)).style('opacity', 1);
      tip.style('opacity', 1).style('left', Math.max(0, Math.min(mx - 90, W - 230)) + 'px').style('top', Math.max(0, my - 60) + 'px').text(AM.fmt(r.dt) + (r.kind === 'plan' ? ' (תחזית)' : '') + ' · כושר ' + Math.round(r.ctl) + ' · עייפות ' + Math.round(r.atl) + ' · רעננות ' + Math.round(r.tsb)); })
    .on('pointerleave', () => { tip.style('opacity', 0); dot.style('opacity', 0); });
});

dash.draw('pmcsum', el => {
  const d = dash.data('pmc'); el.replaceChildren();
  if (d.status !== 'ok' || !d.data || !d.data.length) return;
  const today = AM.today(), now = d.data.filter(r => r.date <= today).slice(-1)[0], race = d.data[d.data.length - 1];
  const peak = d.data.slice(0, -1).reduce((a, r) => r.ctl > a.ctl ? r : a, d.data[0]);
  [['💙 כושר היום', now.ctl], ['💗 עייפות היום', now.atl], ['💛 רעננות היום', now.tsb], ['🏔️ שיא כושר צפוי', peak.ctl], ['🏁 רעננות ביום המרוץ', race.tsb]].forEach(([n, v]) => {
    const t = document.createElement('div'); t.className = 'mini';
    const a = document.createElement('span'); a.textContent = n;
    const b = document.createElement('b'); b.textContent = Math.round(v);
    t.append(a, b); el.append(t); });
});

dash.draw('donuts', el => {
  const d = dash.data('intensity'); el.replaceChildren();
  if (d.status !== 'ok' || !d.data) { el.textContent = '—'; return; }
  const col = {easy:'var(--z-e)', mod:'var(--z-m)', hard:'var(--z-t)'};
  [{name:'עכשיו', data:d.data, big: d.data[0].share + '%'}, {name:'היעד', data:[{zone:'easy',share:80},{zone:'mod',share:10},{zone:'hard',share:10}], big:'80%'}].forEach(st => {
    const w = document.createElement('div'); w.className = 'dn-w';
    const S = 150, R = 66;
    const svg = d3.select(w).append('svg').attr('width', S).attr('height', S).attr('role','img').attr('aria-label', st.name + ': ' + st.data.map(x => x.share + '%').join(' / '));
    const g = svg.append('g').attr('transform', `translate(${S/2},${S/2})`);
    const pie = d3.pie().sort(null).value(x => x.share)(st.data);
    g.selectAll('path').data(pie).join('path').attr('d', d3.arc().innerRadius(R - 20).outerRadius(R).padAngle(0.03).cornerRadius(4)).style('fill', x => col[x.data.zone]);
    g.append('text').attr('text-anchor','middle').attr('dy','0.1em').style('font-size','26px').style('font-weight','700').style('fill', 'var(--color-fg)').text(st.big);
    g.append('text').attr('text-anchor','middle').attr('dy','1.6em').style('font-size','12px').style('fill','var(--color-fg-muted)').text('קל');
    const lab = document.createElement('div'); lab.textContent = st.name; w.append(lab); el.append(w);
  });
});

dash.draw('icallout', el => {
  const d = dash.data('intensity');
  if (d.status !== 'ok' || !d.data) { el.textContent = '—'; return; }
  const e = d.data[0].share;
  el.textContent = e < 50 ? '⚠️ רק ' + e + '% מהריצות שלך קלות. להאט את הריצות הקלות והארוכות זה השיפור הכי גדול שמחכה לך.' : e < 75 ? '👍 בכיוון הנכון. עוד קצת ריצות קלות ואתה שם.' : '✅ מצוין! החלוקה שלך מאוזנת.';
});

dash.draw('metric', el => {
  const d = dash.data('metrics');
  if (d.status !== 'ok') { el.textContent = '—'; return; }
  const r = d.data.find(x => x.metric === el.dataset.key);
  el.textContent = r ? r.value : '—';
});

/* ---------- history ---------- */
dash.draw('sharecard', el => {
  const d = dash.data('history'); el.replaceChildren();
  if (d.status !== 'ok' || !d.data || !d.data.length) { el.textContent = '—'; return; }
  const v = k => d.data.find(x => x.key === k) || {};
  const head = document.createElement('div'); head.className = 'shh';
  const t = document.createElement('b'); t.textContent = '🏃 המסע שלי למרתון תל אביב';
  const sub = document.createElement('span'); sub.textContent = 'מאז ' + AM.fmt(AM.dt(v('since').value)) + ' · יעד 26.2.2027 · 3:50';
  head.append(t, sub); el.append(head);
  const grid = document.createElement('div'); grid.className = 'shg';
  [['km', '🛣️'], ['runs', '👟'], ['hours', '⏱️'], ['longest', '🏔️'], ['fastest', '⚡'], ['weekly', '📅']].forEach(([k, ic]) => {
    const r = v(k), c = document.createElement('div'); c.className = 'shc';
    const b = document.createElement('b'); b.textContent = r.value;
    const l = document.createElement('span'); l.textContent = ic + ' ' + r.label + (k === 'longest' || k === 'weekly' ? ' (ק"מ)' : k === 'fastest' ? ' (לק"מ)' : '');
    c.append(b, l); grid.append(c);
  });
  el.append(grid);
  const days = Math.max(0, Math.ceil((AM.race - Date.now()) / 864e5));
  const f = document.createElement('div'); f.className = 'shf'; f.textContent = '⏳ עוד ' + days + ' ימים לקו הזינוק'; el.append(f);
  if (navigator.share) {
    const btn = document.createElement('button'); btn.className = 'btn on'; btn.style.alignSelf = 'center'; btn.textContent = '📤 שתף את המסע';
    btn.onclick = () => navigator.share({title: 'המסע שלי למרתון תל אביב', text: '🏃 ' + v('km').value + ' ק"מ, ' + v('runs').value + ' ריצות, עוד ' + days + ' ימים למרתון תל אביב', url: location.href}).catch(() => {});
    el.append(btn);
  }
});

dash.draw('monthly', el => {
  const d = dash.data('monthly');
  if (d.status !== 'ok' || !d.data) { el.textContent = '—'; return; }
  el.replaceChildren();
  const rows = d.data, W = el.clientWidth || 300, H = 200, m = {t: 22, r: 6, b: 26, l: 6};
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'ק"מ לפי חודש');
  const x = d3.scaleBand(rows.map(r => r.month), [W - m.r, m.l]).padding(0.25);
  const y = d3.scaleLinear([0, d3.max(rows, r => r.km) * 1.15 || 1], [H - m.b, m.t]);
  const mn = ['ינו', 'פבר', 'מרץ', 'אפר', 'מאי', 'יוני', 'יולי', 'אוג', 'ספט', 'אוק', 'נוב', 'דצמ'];
  const lg = svg.append('defs').append('linearGradient').attr('id', 'mgrad').attr('x1', 0).attr('y1', 1).attr('x2', 0).attr('y2', 0);
  lg.append('stop').attr('offset', 0).attr('stop-color', '#8b5cf6'); lg.append('stop').attr('offset', 1).attr('stop-color', '#22d3ee');
  const tip = d3.select(el).append('div').attr('class', 'tip');
  rows.forEach(r => {
    svg.append('rect').attr('x', x(r.month)).attr('width', x.bandwidth()).attr('y', y(r.km)).attr('height', y(0) - y(r.km)).attr('rx', Math.min(8, x.bandwidth() / 2)).style('fill', 'url(#mgrad)').style('filter', 'drop-shadow(0 0 6px rgba(34,211,238,.45))');
    svg.append('text').attr('x', x(r.month) + x.bandwidth() / 2).attr('y', y(r.km) - 6).attr('text-anchor', 'middle').style('fill', 'var(--color-fg)').style('font-weight', 700).text(Math.round(r.km));
    svg.append('text').attr('x', x(r.month) + x.bandwidth() / 2).attr('y', H - 8).attr('text-anchor', 'middle').text(mn[+r.month.slice(5) - 1]);
    svg.append('rect').attr('x', x(r.month)).attr('width', x.bandwidth()).attr('y', m.t).attr('height', H - m.t - m.b).style('fill', 'transparent')
      .on('pointerenter pointermove', ev => { const [mx, my] = d3.pointer(ev, el); tip.style('opacity', 1).style('left', Math.max(0, Math.min(mx - 60, W - 160)) + 'px').style('top', (my - 46) + 'px').text(mn[+r.month.slice(5) - 1] + ' · ' + r.km + ' ק"מ · ' + r.runs + ' ריצות'); })
      .on('pointerleave', () => tip.style('opacity', 0));
  });
});

dash.draw('runlist', el => {
  const r = dash.data('runs'), g = dash.data('grades'); el.replaceChildren();
  if (r.status !== 'ok') { el.textContent = '—'; return; }
  const grades = g.status === 'ok' && g.data ? g.data : [];
  const ic = {ok: '✅', warn: '🟡', bad: '❌'};
  const tbl = document.createElement('table'); tbl.className = 'rtab';
  const th = document.createElement('tr'); ['תאריך', 'ק"מ', 'קצב', 'דופק', ''].forEach(t => { const c = document.createElement('th'); c.textContent = t; th.append(c); });
  const thead = document.createElement('thead'); thead.append(th); tbl.append(thead);
  const tb = document.createElement('tbody');
  r.data.slice().sort((a, b) => a.date < b.date ? 1 : -1).forEach(x => {
    const tr = document.createElement('tr');
    const z = +x.avg_hr <= 145 ? '#22c55e' : +x.avg_hr <= 160 ? '#f59e0b' : '#ef4444';
    const gr = grades.find(q => q.date === x.date);
    [AM.dayShort[AM.dt(x.date).getUTCDay()] + "' " + AM.fmt(AM.dt(x.date)), (+x.km).toFixed(1), x.pace, x.avg_hr, (+x.km >= 18 ? '🏔️ ' : '') + (gr ? ic[gr.grade] : '')].forEach((v, i) => { const c = document.createElement('td'); c.textContent = v; if (i === 3) { c.style.color = z; c.style.fontWeight = 700; } tr.append(c); });
    tb.append(tr);
  });
  tbl.append(tb); el.append(tbl);
});

/* ---------- plan ---------- */
dash.draw('plan', {
  mount: (el) => {
    el.replaceChildren();
    const grid = document.createElement('div'); grid.className = 'wkgrid';
    const det = document.createElement('div'); det.className = 'wkdet';
    el.append(grid, det);
    const m = {grid, det, sel: null};
    m.render = () => {
      const d = dash.data('plan');
      if (d.status !== 'ok') { grid.textContent = '—'; det.replaceChildren(); return; }
      const today = AM.today(), cw = AM.monday(today);
      const weeks = [...d3.group(d.data, r => r.week)];
      if (m.sel == null) { const cur = weeks.find(([, s]) => s[0].week_start === cw); m.sel = cur ? cur[0] : weeks[0][0]; }
      const tot = ses => Math.round(ses.filter(x => x.optional !== 'yes').reduce((a, x) => a + +x.km, 0));
      grid.replaceChildren(...weeks.map(([wk, ses]) => {
        const start = ses[0].week_start, end = AM.dt(start); end.setUTCDate(end.getUTCDate() + 6);
        const race = ses.some(x => x.type === 'race');
        const b = document.createElement('button'); b.type = 'button';
        b.className = 'wkt' + (wk === m.sel ? ' on' : '') + (start === cw ? ' now' : '') + (AM.iso(end) < today ? ' past' : '') + (race ? ' race' : '');
        const n = document.createElement('span'); n.className = 'n'; n.textContent = race ? '🏁 מרוץ' : 'שבוע ' + wk;
        const k = document.createElement('span'); k.className = 'k'; k.textContent = tot(ses);
        const p = document.createElement('span'); p.className = 'p'; p.textContent = ses[0].phase;
        b.append(n, k, p);
        b.onclick = () => { m.sel = wk; m.render(); };
        return b;
      }));
      const ses = (weeks.find(([w]) => w === m.sel) || weeks[0])[1];
      const hd = document.createElement('div'); hd.className = 'h';
      hd.textContent = 'שבוע ' + m.sel + ' · ' + ses[0].phase + ' · ' + AM.fmt(AM.dt(ses[0].week_start)) + ' · ' + tot(ses) + ' ק"מ';
      const body = document.createElement('div'); body.style.display = 'flex'; body.style.flexDirection = 'column'; body.style.gap = '12px';
      ses.forEach(x => {
        const s = document.createElement('div'); s.className = 'ses';
        const t = document.createElement('div'); t.className = 't';
        const n = document.createElement('span'); n.textContent = AM.ticon[x.type] + ' ' + AM.dayn[AM.dt(x.date).getUTCDay()] + ' · ' + x.title + (x.optional === 'yes' ? ' (רשות)' : '');
        const k = document.createElement('span'); k.className = 'k'; k.textContent = x.km + ' ק"מ';
        t.append(n, k);
        const dd = document.createElement('div'); dd.className = 'd'; dd.textContent = x.detail;
        s.append(t, AM.sbar(x.structure), dd); body.append(s);
      });
      det.replaceChildren(hd, body);
    };
    return m;
  },
  update: (el, m) => m.render()
});
