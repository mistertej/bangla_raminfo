// Mandi Overview map: West Bengal, then a district, then a Mandi on satellite imagery.
// Loaded after sections.js; it adds the "wbmap" section type without changing the other renderers.
(function () {
  const U = window.UI;
  const { t, T, esc, icon, safeHref } = U;

  Object.assign(window.I18N, {
    'West Bengal': 'পশ্চিমবঙ্গ', 'All districts': window.I18N['All districts'] || 'সব জেলা',
    'Find a district': 'জেলা খুঁজুন', 'Find a Mandi': 'মান্ডি খুঁজুন', '{n} Mandis': '{n}টি মান্ডি', 'Choose a district on the map or in the list.': 'মানচিত্রে বা তালিকায় একটি জেলা বেছে নিন।',
    'Choose a Mandi to zoom in.': 'কাছে দেখতে একটি মান্ডি বেছে নিন।', 'Open Mandi': 'মান্ডি খুলুন', 'Vacant stalls: {n}': 'খালি স্টল: {n}', 'Category {c}': 'শ্রেণি {c}',
    'Boundaries: geoBoundaries (ODbL)': 'সীমানা: geoBoundaries (ODbL)', 'Back to district': 'জেলায় ফিরুন', 'Occupancy {o}%': 'দখল {o}%', 'Collection {c}%': 'আদায় {c}%'
  });

  const COLOUR = { 'Performing': '#16A34A', 'Needs attention': '#F59E0B', 'Non-performing': '#DC2626' };
  const BLUE = '#2F6FD6';
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let spec = null, view = null; // view: { map, ... }

  const html = s => `<section class="card wb ${s.compact ? 'compact' : ''}" data-wb>
    <div class="wb-head"><div class="wb-trail" data-trail></div>
    ${s.money ? `<div class="legend wb-legend">${Object.entries(COLOUR).map(([n, c]) => `<span><i style="background:${c}"></i>${T(n)}</span>`).join('')}</div>` : ''}</div>
    <div class="wb-body">
      <aside class="wb-side"><label class="searchbox">${icon('search')}<input type="search" data-wbsearch></label><div class="wb-list" data-wblist></div></aside>
      <div class="wb-stage"><div class="wb-map" data-wbmap></div><div class="wb-info" data-wbinfo hidden></div></div>
    </div></section>`;

  const dName = id => (spec.districts.find(d => d.id === id) || {}).name || '';
  const inDistrict = id => spec.mandis.filter(m => m.d === id);
  const dot = m => spec.money ? COLOUR[m.perf] : BLUE;

  // ---------- panel, trail and card ----------
  function panel() {
    const { district, mandi, root, query } = view;
    const trail = root.querySelector('[data-trail]');
    trail.innerHTML = `<button type="button" data-wbgo="state" ${district ? '' : 'aria-current="true"'}>${icon('map')}${T('West Bengal')}</button>` +
      (district ? `${icon('chevron-right')}<button type="button" data-wbgo="district" ${mandi ? '' : 'aria-current="true"'}>${T(dName(district))}</button>` : '') +
      (mandi ? `${icon('chevron-right')}<button type="button" aria-current="true">${T(mandi.name)}</button>` : '');
    const q = query.toLowerCase();
    const match = name => !q || name.toLowerCase().includes(q) || t(name).toLowerCase().includes(q);
    const input = root.querySelector('[data-wbsearch]');
    input.placeholder = t(district ? 'Find a Mandi' : 'Find a district');
    input.setAttribute('aria-label', input.placeholder);
    const list = root.querySelector('[data-wblist]');
    if (!district) {
      list.innerHTML = `<p class="note">${T('Choose a district on the map or in the list.')}</p>` + spec.districts.filter(d => match(d.name)).map(d =>
        `<button type="button" data-wbdistrict="${esc(d.id)}"><i style="background:${spec.money ? COLOUR[d.perf] : BLUE}"></i><span>${T(d.name)}</span><small>${T({ k: '{n} Mandis', p: { n: d.count } })}</small></button>`).join('');
    } else {
      list.innerHTML = `<p class="note">${T('Choose a Mandi to zoom in.')}</p>` + inDistrict(district).filter(m => match(m.name)).map(m =>
        `<button type="button" data-wbmandi="${esc(m.id)}" class="${mandi && mandi.id === m.id ? 'on' : ''}"><i style="background:${dot(m)}"></i><span>${T(m.name)}</span><small>${m.occ}%</small></button>`).join('');
    }
    const info = root.querySelector('[data-wbinfo]');
    info.hidden = !district;
    if (!district) return;
    const d = spec.districts.find(x => x.id === district);
    info.innerHTML = mandi
      ? `<b>${T(mandi.name)}</b><small>${T({ k: 'Category {c}', p: { c: mandi.cat } })}${spec.money ? ' · ' + T(mandi.perf) : ''}</small>
         <p>${T({ k: 'Occupancy {o}%', p: { o: mandi.occ } })}${spec.money ? ' · ' + T({ k: 'Collection {c}%', p: { c: mandi.col } }) : ''}<br>${T({ k: 'Vacant stalls: {n}', p: { n: mandi.vacant } })}</p>
         <a class="btn small" href="${safeHref(mandi.href)}">${T('Open Mandi')}${icon('arrow-right')}</a> ${U.directions(mandi.lat, mandi.lng)}`
      : `<b>${T(d.name)}</b><small>${T({ k: '{n} Mandis', p: { n: d.count } })}</small>
         <p>${T({ k: 'Occupancy {o}%', p: { o: d.occ } })}${spec.money ? ' · ' + T({ k: 'Collection {c}%', p: { c: d.col } }) : ''}</p>`;
    info.classList.remove('in'); void info.offsetWidth; info.classList.add('in');
  }

  /** keep the table under the map on the same district */
  function filterTable() {
    const i = U.state.tables.findIndex(x => x.title === 'Mandis');
    const box = i >= 0 && document.querySelector(`[data-table="${i}"]`);
    if (!box) return;
    const table = U.state.tables[i];
    if (view.district) table.filters[1] = t(dName(view.district)); else delete table.filters[1];
    table.page = 0;
    const select = box.querySelector('[data-colfilter="1"]');
    if (select) select.value = table.filters[1] || '';
    U.redrawTable(box);
  }

  // ---------- map ----------
  const style = id => {
    const known = spec.districts.find(d => d.id === id);
    const base = { color: '#fff', weight: 1.5, fillColor: !known ? '#CBD3E1' : spec.money ? COLOUR[known.perf] : BLUE, fillOpacity: known ? 0.34 : 0.55 };
    if (!view.district) return base;
    if (view.mandi) return { ...base, weight: id === view.district ? 2 : 0, color: '#fff', fillOpacity: 0 };
    return id === view.district ? { color: '#1B3A8C', weight: 3.5, fillColor: base.fillColor, fillOpacity: 0.07 } : { color: '#fff', weight: 1, fillColor: '#8B97B4', fillOpacity: 0.45 };
  };

  function markers() {
    const { map, pins, district, mandi } = view;
    pins.clearLayers();
    if (!district) {
      spec.mandis.forEach(m => L.circleMarker([m.lat, m.lng], { radius: 3, color: '#fff', weight: 1, fillColor: dot(m), fillOpacity: 1, interactive: false }).addTo(pins));
      return;
    }
    inDistrict(district).forEach((m, i) => {
      const on = mandi && mandi.id === m.id;
      const pin = L.marker([m.lat, m.lng], {
        keyboard: true, title: t(m.name), alt: t(m.name),
        icon: U.pin(dot(m), { A: 30, B: 26, C: 22 }[m.cat] || 26, on, still() || mandi ? 0 : 500 + i * 70)
      }).addTo(pins);
      pin.bindTooltip(esc(t(m.name)), { direction: 'top', offset: [0, -32], permanent: on });
      pin.on('click', () => choose(district, m.id));
    });
    map.closePopup();
  }

  function move(instant) {
    const { map, layers, district, mandi, all } = view;
    const quick = instant || still();
    if (mandi) {
      if (quick) map.setView([mandi.lat, mandi.lng], 17, { animate: false });
      else map.flyTo([mandi.lat, mandi.lng], 17, { duration: 2.4, easeLinearity: 0.2 });
    } else {
      const bounds = district ? layers[district].getBounds() : all;
      if (quick) map.fitBounds(bounds, { padding: [24, 24], animate: false });
      else map.flyToBounds(bounds, { padding: [24, 24], duration: 1.5, easeLinearity: 0.2 });
    }
  }

  function paint() {
    const { map, layers, mask, satellite, mandi } = view;
    const aerial = view.satelliteOn();
    Object.entries(layers).forEach(([id, layer]) => layer.setStyle(style(id)));
    if (view.district) layers[view.district].bringToFront();
    mask.setStyle({ fillOpacity: mandi ? 0 : 0.86 });
    // the satellite picture fades in as the camera arrives at a Mandi
    satellite.setOpacity(aerial ? 1 : 0);
    if (aerial && !map.hasLayer(satellite)) satellite.addTo(map);
    view.showBase();
    markers();
  }

  function choose(district, mandiId, instant) {
    if (!view || !view.map) return;
    if (district && !view.layers[district]) return;
    view.district = district || '';
    view.mandi = mandiId ? spec.mandis.find(m => m.id === mandiId) : null;
    view.query = '';
    view.root.querySelector('[data-wbsearch]').value = '';
    view.root.classList.toggle('deep', !!view.mandi);
    paint();
    move(instant);
    panel();
    filterTable();
    // remember the district in the address so a reload or language change keeps it
    if (!spec.compact) history.replaceState(null, '', '#/' + (spec.base || 'mandis') + (view.district ? '/' + view.district : ''));
  }

  function start(root) {
    const el = root.querySelector('[data-wbmap]');
    view = { root, district: '', mandi: null, query: '' };
    if (!window.L) { el.innerHTML = `<p class="note">${T('The map needs an internet connection.')}</p>`; panelOffline(); return; }
    const map = L.map(el, { zoomSnap: 0.25, minZoom: 6, scrollWheelZoom: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors · ' + t('Boundaries: geoBoundaries (ODbL)') }).addTo(map);
    const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagery © Esri', className: 'wb-satellite', opacity: 0, zIndex: 2 });
    const shapes = window.WB_DISTRICTS;
    // everything outside West Bengal is washed out so the state stands clear
    const world = [[-85, -180], [-85, 180], [85, 180], [85, -180]];
    const mask = L.polygon([world, ...Object.values(shapes).flat()], { stroke: false, fillColor: '#EEF3FB', fillOpacity: 0.86, interactive: false, fillRule: 'evenodd' }).addTo(map);
    const layers = {};
    Object.entries(shapes).forEach(([id, rings]) => {
      const layer = L.polygon(rings.map(r => [r]), { smoothFactor: 0.6 }).addTo(map);
      layers[id] = layer;
      const known = spec.districts.find(d => d.id === id);
      if (!known) return;
      layer.bindTooltip(esc(t(known.name)), { sticky: true });
      layer.on('mouseover', () => { if (view.district !== id && !view.mandi) layer.setStyle({ fillOpacity: 0.58, weight: 2.5 }); });
      layer.on('mouseout', () => layer.setStyle(style(id)));
      layer.on('click', () => { if (view.district !== id) choose(id); });
    });
    let all = null;
    Object.values(layers).forEach(l => { all = all ? all.extend(l.getBounds()) : L.latLngBounds(l.getBounds().getSouthWest(), l.getBounds().getNorthEast()); });
    Object.assign(view, { map, satellite, mask, layers, all, pins: L.layerGroup().addTo(map) });
    const current = view;
    current.satelliteOn = () => current.base === undefined ? !!current.mandi : current.base;
    current.showBase = U.mapSwitch(map, current.satelliteOn, on => { current.base = on; paint(); });
    U.mapReset(map, () => choose(''));
    map.fitBounds(all, { padding: [24, 24], animate: false });
    paint();
    panel();
    const first = spec.selected || (spec.districts.length === 1 ? spec.districts[0].id : '');
    // open on the whole state, then glide into the chosen district
    if (first) view.timer = setTimeout(() => choose(first), 650);
    else filterTable();
  }
  function panelOffline() {
    view.root.querySelector('[data-wblist]').innerHTML = spec.mandis.map(m => `<a href="${safeHref(m.href)}">${T(m.name)}</a>`).join('');
  }

  // ---------- hook into the renderer ----------
  const section = U.section;
  U.section = s => { if (s.type !== 'wbmap') return section(s); spec = s; return html(s); };
  const draw = U.drawMaps;
  U.drawMaps = root => {
    draw(root);
    const box = root.querySelector('[data-wb]');
    if (box && (!view || view.root !== box)) start(box);
    else if (view && view.map) view.map.invalidateSize();
  };
  const reset = U.reset;
  U.reset = key => {
    if (view) { clearTimeout(view.timer); if (view.map) view.map.remove(); view = null; }
    reset(key);
  };

  document.addEventListener('click', e => {
    if (!view) return;
    const go = e.target.closest('[data-wbgo]');
    if (go) return choose(go.dataset.wbgo === 'state' ? '' : view.district);
    const d = e.target.closest('[data-wbdistrict]');
    if (d) return choose(d.dataset.wbdistrict);
    const m = e.target.closest('[data-wbmandi]');
    if (m) return choose(view.district, m.dataset.wbmandi);
  });
  document.addEventListener('input', e => {
    if (view && e.target.matches('[data-wbsearch]')) { view.query = e.target.value; panel(); }
  });
})();
