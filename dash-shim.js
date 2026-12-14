// Minimal stand-in for the Claude Data dashboard runtime, so the page runs as a normal website.
(function () {
  const sources = {runs: 'data/runs.csv', metrics: 'data/metrics.csv', plan: 'data/plan.csv', strength: 'data/strength.csv'};
  const raw = {}, calcs = {}, draws = {}, memo = {}, made = new Map();
  let ready = false;
  const dash = {
    calc: (id, def) => { calcs[id] = def; },
    loader: () => {},
    draw: (id, def) => { draws[id] = def; },
    data: (id) => {
      if (!ready) return {status: 'loading', data: calcs[id] ? null : [], columns: []};
      if (raw[id]) return {status: 'ok', data: raw[id], columns: raw[id].columns || []};
      if (calcs[id]) {
        if (!(id in memo)) { try { memo[id] = calcs[id].fn(...calcs[id].inputs.map(i => dash.data(i).data)); } catch (e) { console.error(id, e); memo[id] = null; return {status: 'error', data: null, message: String(e)}; } }
        return {status: 'ok', data: memo[id]};
      }
      return {status: 'missing', data: []};
    },
    onData: (fn) => { window.addEventListener('dash:update', fn); fn(); },
    params: () => ({}), setParams: () => {}, resetParams: () => {}, setLink: () => {}, refresh: () => {},
    colors: ['#22d3ee', '#a78bfa', '#34d399', '#f472b6', '#fb923c']
  };
  window.dash = dash;
  function runAll() {
    document.querySelectorAll('[data-draw]').forEach(el => {
      const d = draws[el.dataset.draw]; if (!d) return;
      try {
        if (typeof d === 'function') d(el);
        else { if (!made.has(el)) made.set(el, d.mount ? d.mount(el) : {}); d.update && d.update(el, made.get(el)); }
      } catch (e) { console.error(el.dataset.draw, e); }
    });
    window.dispatchEvent(new Event('dash:update'));
  }
  async function load() {
    await Promise.all(Object.entries(sources).map(async ([id, url]) => {
      const t = await (await fetch(url + '?v=' + Date.now(), {cache: 'no-store'})).text();
      raw[id] = d3.csvParse(t);
    }));
    ready = true; runAll();
  }
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(runAll, 200); });
  window.addEventListener('DOMContentLoaded', () => { runAll(); load().catch(e => console.error(e)); });
})();
