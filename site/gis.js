// GIS Map: every Mandi on one full-width map, narrowed by a filter bar.
// Mandi Overview (wbmap.js) is the district-by-district drill-down; the two share pins, cards and controls.
// Loaded after sections.js; it adds the "gis" section type.
(function () {
  const U = window.UI;
  const { t, T, esc, icon } = U;
  let spec = null, view = null;

  const LAYERS = [['occupied', 'Occupied'], ['vacant', 'Vacant'], ['overdue', 'Overdue rent'], ['expiring', 'Expiring licence'], ['encroached', 'Encroachment'], ['land', 'Vacant land'], ['repairPriority', 'Repair priority']];
  const BANDS = { low: m => m.f.occ < 50, mid: m => m.f.occ >= 50 && m.f.occ <= 80, high: m => m.f.occ > 80 };

  const passes = m => {
    const p = view.picked, f = m.f;
    return (!p.d || f.d === p.d) && (!p.type || f.type === p.type) && (!p.cat || f.cat === p.cat) && (!p.occ || BANDS[p.occ](m))
      && (!p.rent || (p.rent === 'overdue') === (f.n.overdue > 0)) && (!p.trade || f.trades.includes(p.trade))
      && (!view.layers.size || [...view.layers].some(k => f.n[k] > 0));
  };

  const uniq = list => [...new Set(list)].sort();
  const choice = (name, label, options) => `<label><span>${T(label)}</span><select data-gis="${name}"><option value="">${T('All')}</option>${options.map(([v, l]) => `<option value="${esc(v)}" ${v === view.picked[name] ? 'selected' : ''}>${T(l)}</option>`).join('')}</select></label>`;

  const bar = s => `<section class="card gisbar" data-gisbar>
    <div class="gis-selects">
      ${choice('d', 'District', s.districts.map(d => [d.id, d.name]))}
      ${choice('type', 'Market type', uniq(s.markers.map(m => m.f.type)).map(v => [v, v]))}
      ${choice('cat', 'Category', uniq(s.markers.map(m => m.f.cat)).map(v => [v, v]))}
      ${choice('occ', 'Occupancy', [['low', 'Below 50%'], ['mid', '50 to 80%'], ['high', 'Above 80%']])}
      ${s.money ? choice('rent', 'Rent status', [['overdue', 'Has overdue rent'], ['clear', 'No overdue rent']]) : ''}
      ${choice('trade', 'Trade', uniq(s.markers.flatMap(m => m.f.trades)).map(v => [v, v]))}
    </div>
    <div class="gis-foot"><div class="gis-layers"><span>${T('Show only Mandis with')}</span>
      ${LAYERS.filter(([k]) => k !== 'overdue' || s.money).map(([k, l]) => `<button type="button" data-gislayer="${k}" aria-pressed="false">${T(l)}</button>`).join('')}
    </div>
    <p data-giscount aria-live="polite"></p><button type="button" class="btn small ghost" data-gisclear hidden>${icon('rotate-ccw')}${T('Clear filters')}</button></div>
  </section>`;

  function count(list) {
    const total = list.reduce((n, m) => n + m.f.n.total, 0);
    view.root.querySelector('[data-giscount]').textContent = list.length
      ? t({ k: 'Showing {a} of {b} Mandis · {c} stalls', p: { a: list.length, b: spec.markers.length, c: total.toLocaleString('en-IN') } })
      : t('Nothing matches these filters.');
    view.root.querySelector('[data-gisclear]').hidden = !(view.layers.size || Object.values(view.picked).some(Boolean));
  }

  function apply() {
    const list = spec.markers.filter(passes);
    if (view.entry && view.entry.show) view.entry.show(list);
    count(list);
  }

  const section = U.section;
  U.section = s => {
    if (s.type !== 'gis') return section(s);
    spec = s;
    view = { picked: { d: s.selected || '' }, layers: new Set(), entry: null, root: null };
    const map = section({ type: 'map', legend: s.legend, markers: s.markers, districts: s.districts, height: 600, fill: true });
    view.entry = U.state.maps[U.state.maps.length - 1];
    return bar(s) + map;
  };
  const drawMaps = U.drawMaps;
  U.drawMaps = root => {
    drawMaps(root);
    const box = root.querySelector('[data-gisbar]');
    if (box && view && view.root !== box) { view.root = box; apply(); }
  };
  const reset = U.reset;
  U.reset = key => { view = null; reset(key); };

  document.addEventListener('change', e => {
    const name = view && e.target.dataset && e.target.dataset.gis;
    if (!name) return;
    view.picked[name] = e.target.value;
    apply();
  });
  document.addEventListener('click', e => {
    if (!view || !view.root) return;
    const layer = e.target.closest('[data-gislayer]');
    if (layer) {
      const k = layer.dataset.gislayer;
      if (view.layers.has(k)) view.layers.delete(k); else view.layers.add(k);
      layer.setAttribute('aria-pressed', String(view.layers.has(k)));
      return apply();
    }
    if (e.target.closest('[data-gisclear]')) {
      view.picked = {}; view.layers.clear();
      view.root.querySelectorAll('select').forEach(x => { x.value = ''; });
      view.root.querySelectorAll('[data-gislayer]').forEach(x => x.setAttribute('aria-pressed', 'false'));
      apply();
    }
  });
})();
