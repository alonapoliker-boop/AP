window.AMK = {
  tgt: {
    easy: ['🟢 קצב 5:55–6:20', '💓 דופק עד 145'],
    long: ['🟢 החלק הקל 6:00–6:15, דופק עד 145', '🟠 קצב מרתון 5:20–5:27, דופק 150–158'],
    quality: ['🔴 קטעים 4:15–4:40', '💓 דופק 165–176', '🟢 חימום ושחרור קלים'],
    race: ['🎯 5:27 לק"מ (3:50)', '🔥 שאפתני 5:20 (3:45)', '⛽ ג\'ל כל 7 ק"מ']
  },
  tcol: {easy: '#22c55e', long: '#f59e0b', quality: '#ef4444', race: '#a855f7'}
};

dash.draw('coach', el => {
  const p = dash.data('plan'), rn = dash.data('runs'), g = dash.data('grades'), sd = dash.data('strength');
  el.replaceChildren();
  if (p.status !== 'ok') { el.textContent = '—'; return; }
  const today = AM.today(), cw = AM.monday(today);
  const runs = rn.status === 'ok' ? rn.data : [], grades = g.status === 'ok' && g.data ? g.data : [];
  const strength = sd.status === 'ok' && sd.data ? sd.data : [];
  const weeks = [...d3.group(p.data, r => r.week)];
  const idx = Math.max(0, weeks.findIndex(([, s]) => s[0].week_start === cw));
  const cur = weeks.find(([, s]) => s[0].week_start === cw) || weeks.find(([, s]) => s[0].week_start > today) || weeks[weeks.length - 1];
  const [wk, ses] = cur;
  const mk = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  // header
  const hd = mk('div', 'chd'); const hb = mk('b', null, ses.some(x => x.type === 'race') ? '🏁 שבוע המרוץ' : '📋 שבוע ' + wk + ' מתוך 11');
  const wkm = Math.round(ses.filter(x => x.optional !== 'yes').reduce((a, x) => a + +x.km, 0));
  const doneW = Math.round(runs.filter(r => AM.monday(r.date) === ses[0].week_start).reduce((a, r) => a + +r.km, 0) * 10) / 10;
  hd.append(hb, mk('span', null, ses[0].phase + ' · ' + doneW + ' מתוך ' + wkm + ' ק"מ'));
  const bar = mk('div', 'wkbar'); weeks.forEach(([w]) => { const i = mk('i'); if (+w < +wk) i.className = 'd'; else if (w === wk) i.className = 'n'; bar.append(i); });
  el.append(hd, bar);
  // today + next
  const runOn = d => runs.find(r => r.date === d);
  const card = (x, label, small) => {
    const c = mk('div', 'tw' + (small ? ' small' : '')); c.style.setProperty('--tc', AMK.tcol[x.type] || '#22d3ee');
    c.append(mk('div', 'lbl', label));
    const row = mk('div', 'row'); const t = mk('div', 'tt', AM.ticon[x.type] + ' ' + x.title + (x.optional === 'yes' ? ' (רשות)' : ''));
    const k = mk('div', 'km', x.km); k.append(mk('small', null, 'ק"מ'));
    if (p.status === 'ok') { k.dataset.source = 'plan'; k.dataset.field = 'km'; k.dataset.where = 'date=' + x.date; }
    row.append(t, k); c.append(row, AM.sbar(x.structure));
    if (!small) { c.append(mk('div', 'dt', x.detail)); const tg = mk('div', 'tgt'); (AMK.tgt[x.type] || []).forEach(s => tg.append(mk('span', null, s))); c.append(tg); }
    const r = runOn(x.date); if (r) c.append(mk('div', 'dt', '✅ בוצע: ' + (+r.km).toFixed(1) + ' ק"מ ב-' + r.pace + ', דופק ' + r.avg_hr));
    return c;
  };
  const todays = p.data.find(x => x.date === today);
  const upcoming = p.data.filter(x => x.date > today).sort((a, b) => a.date < b.date ? -1 : 1);
  const dname = d => AM.dayn[AM.dt(d).getUTCDay()] + ' ' + AM.fmt(AM.dt(d));
  if (todays) el.append(card(todays, '⚡ היום · ' + dname(today)));
  else { const rc = mk('div', 'tw rest'); rc.append(mk('div', 'lbl', '😌 היום · ' + dname(today)), mk('div', 'tt', 'אין ריצה בתוכנית. יום כוח או מנוחה.')); el.append(rc); }
  const nx = upcoming[0];
  if (nx) el.append(card(nx, '⏭️ הבא · ' + dname(nx.date), !!todays));
  // week list
  const wl = mk('div', 'wlist');
  ses.forEach(x => {
    const gr = grades.find(q => q.plan_date === x.date), r = runOn(x.date) || (gr ? {km: gr.km} : null);
    const st = gr ? ({ok: '✅', warn: '🟡', bad: '❌'})[gr.grade] : x.date < today ? (x.optional === 'yes' ? '➖' : '✖') : x.date === today ? '⚡' : '⏳';
    const row = mk('div', 'wl' + (x.date === today ? ' today' : '') + (x.date < today ? ' done' : ''));
    const mid = mk('div', null, AM.ticon[x.type] + ' ' + x.title + (x.optional === 'yes' ? ' (רשות)' : '')); mid.append(mk('small', null, dname(x.date)));
    row.append(mk('span', null, st), mid, mk('b', null, (r ? r.km + ' / ' : '') + x.km + ' ק"מ')); wl.append(row);
  });
  el.append(wl);
  // strength this week
  const sw = strength.filter(s => AM.monday(s.date) === ses[0].week_start).length;
  const sr = mk('div', 'strrow'); sr.append(mk('span', null, '🏋️ כוח השבוע:'));
  for (let i = 0; i < 4; i++) { const b = mk('i', i < sw ? 'on' : null, i < sw ? '✓' : ''); sr.append(b); }
  sr.append(mk('span', 'muted', sw + ' מתוך 4 (מגרמין)'));
  el.append(sr);
  const a = mk('a', 'btn clink', '🗺️ לכל התוכנית'); a.href = '#plan'; a.style.textDecoration = 'none'; el.append(a);
});
