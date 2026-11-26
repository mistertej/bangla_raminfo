// Dashboard, map, Mandis, stalls, occupants, licences.
const { TODAY, days, addDays, date, inr, money, MON } = require('../db');
const ui = require('../ui');
const { m, link, chip, status, kpis, table, facts, list, buttons, row, tabs, act, actions, form, field, select, page, perfTone, riskTone } = ui;
const { Fail, TRADES } = require('../actions');
const { dutyQueue } = require('./queues');

const outside = () => { throw new Fail(403, 'This record is outside your access.'); };
const mLink = (c, id) => link(c.db.M[id].name, '#/mandi/' + id);
const aLink = a => link(a.id, '#/asset/' + a.id);
const oLink = (c, id) => id ? link(c.db.O[id].name, '#/occupant/' + id) : '—';
const where = c => c.user.role === 'DO' ? m('{d} district', { d: c.db.D[c.user.districtId].name })
  : c.user.role === 'FO' ? 'Your assigned Mandis' : 'West Bengal · all 22 districts';

function mandiRows(c, mandis) {
  return mandis.map(x => {
    const s = c.db.stats(c.db.byMandi[x.id] || []);
    return [mLink(c, x.id), c.db.D[x.districtId].name, x.category, s.total, s.occupied, s.vacant, s.occPct + '%',
      ...(c.sc.money ? [s.colPct + '%', inr(s.outstanding), chip(s.perf, perfTone[s.perf])] : [])];
  });
}
const mandiTable = (c, title, mandis) => table(title,
  ['Mandi', 'District', 'Category', 'Assets', 'Occupied', 'Vacant', 'Occupancy', ...(c.sc.money ? ['Collection', 'Outstanding', 'Performance'] : [])],
  mandiRows(c, mandis), { export: c.sc.money });

function trends(c, s) {
  const labels = [];
  for (let i = 12; i >= 1; i--) { const mon = (10 - i + 12) % 12; labels.push(MON[mon] + ' ' + (i >= 11 ? '25' : '26')); }
  const col = [-7, -6, -8, -4, -1, -5, -4, -3, -4, -2, -1, 0], occ = [-6, -5, -5, -4, -4, -3, -3, -2, -2, -1, -1, 0];
  return row(
    { type: 'bars', title: 'Rent collection %, last 12 months', note: 'Illustrative sample trend', data: col.map((o, i) => [labels[i], Math.max(0, s.colPct + o)]) },
    { type: 'bars', title: 'Occupancy %, last 12 months', note: 'Illustrative sample trend', data: occ.map((o, i) => [labels[i], Math.max(0, s.occPct + o)]) });
}

function mapSection(c, mandis, height) {
  return {
    type: 'map', height, legend: c.sc.money ? [['Performing', '#16A34A'], ['Needs attention', '#F59E0B'], ['Non-performing', '#DC2626']] : [['Assigned Mandi', '#2F6FD6']],
    markers: mandis.map(x => {
      const s = c.db.stats(c.db.byMandi[x.id] || []);
      return { lat: x.lat, lng: x.lng, r: { A: 9, B: 7, C: 5 }[x.category], color: c.sc.money ? { 'Performing': '#16A34A', 'Needs attention': '#F59E0B', 'Non-performing': '#DC2626' }[s.perf] : '#2F6FD6', title: x.name, href: '#/mandi/' + x.id, info: m('Category {c} · Occupancy {o}%', { c: x.category, o: s.occPct }) };
    })
  };
}

function dashboard(c) {
  const { db, sc, user } = c;
  const s = db.stats(sc.assets);
  const risks = sc.occupants.map(o => db.risk(o, sc.held(o.id)));
  const red = risks.filter(r => r.tier === 'High').length;
  const cases = db.s.cases.filter(k => sc.hasAsset(k.assetId) && k.status !== 'Resolved').length;
  const to = (page, href) => ui.PAGE_OK(user, page) ? href : undefined;
  const moneyTiles = [['Monthly demand', money(s.demand), '#/rent'], ['Collected (Oct)', money(s.collected), '#/rent'], ['Collection', s.colPct + '%', '#/report/dcb'], ['Outstanding dues', money(s.outstanding), '#/rent']];
  const estateTiles = [['Mandis', sc.mandis.length, '#/mandis'], ['Total assets', s.total.toLocaleString('en-IN'), '#/report/assets'], ['Occupied', s.occupied.toLocaleString('en-IN'), '#/occupants'], ['Vacant', s.vacant.toLocaleString('en-IN'), '#/report/vacancy'], ['Occupancy', s.occPct + '%', '#/report/occupancy']];
  const renewHref = to('renewals', '#/renewals') || '#/report/renewals';
  const riskHref = to('risk', '#/risk') || '#/occupants';
  const caseHref = to('encroachments', '#/encroachments') || '#/report/encroachment';
  const riskTiles = [['Renewals ≤ 30 days', s.renewals, renewHref], ['High-risk occupants', red, riskHref], ['Encroachment cases', cases, caseHref], ['Photo refresh overdue', s.photos, to('reports', '#/report/photos')]];

  const exceptions = list('Alerts', [
    red && { t: m('{n} high-risk occupants', { n: red }), tone: 'red', href: riskHref },
    s.renewals && { t: m('{n} renewals due within 30 days or lapsed', { n: s.renewals }), tone: 'amber', href: renewHref },
    cases && { t: m('{n} open encroachment cases', { n: cases }), tone: 'red', href: caseHref },
    s.photos && { t: m('{n} stalls with overdue photos', { n: s.photos }), tone: 'purple', href: to('reports', '#/report/photos') },
    ...(db.s.vacantLand.some(v => sc.hasMandi(v.mandiId)) ? [{ t: m('{n} vacant land parcels with expansion potential', { n: db.s.vacantLand.filter(v => sc.hasMandi(v.mandiId)).length }), tone: 'green', href: to('vacantland', '#/vacantland') || '#/mandi/' + db.s.vacantLand.find(v => sc.hasMandi(v.mandiId)).mandiId }] : [])
  ], 'Nothing needs attention.');
  const stack = {
    type: 'stack', title: 'Asset status',
    parts: [['Occupied', s.occupied - s.encroach, 'var(--blue)'], ['Vacant', s.vacant, 'var(--grey)'], ['Under repair', s.repair, 'var(--purple)'], ['Encroached', s.encroach, 'var(--red)']]
  };
  const league = user.role === 'DO' ? mandiTable(c, m('Mandis in {d}', { d: db.D[user.districtId].name }), sc.mandis)
    : table('District league table', ['District', 'Mandis', 'Assets', 'Occupancy', 'Collection', 'Outstanding', 'Performance'],
      db.s.districts.map(d => {
        const x = db.stats(sc.assets.filter(a => a.districtId === d.id));
        return [link(d.name, '#/mandis/' + d.id), sc.mandis.filter(y => y.districtId === d.id).length, x.total, x.occPct + '%', x.colPct + '%', inr(x.outstanding), chip(x.perf, perfTone[x.perf])];
      }), { export: true });

  const queue = dutyQueue(c);
  const sections = [];
  if (user.role === 'SA') sections.push(list('Waiting for you', queue, 'Your queue is clear.'));
  if (user.role === 'DO') sections.push(list("Today's work", queue, 'Your queue is clear.'));
  if (user.role === 'AUD') sections.push(list('For audit review', queue, 'Your queue is clear.'));
  const key = user.role === 'SEC'
    ? ['Monthly demand', 'Collection', 'Outstanding dues', 'Occupancy', 'Renewals ≤ 30 days', 'High-risk occupants']
    : ['Total assets', 'Occupancy', 'Collection', 'Outstanding dues', 'Renewals ≤ 30 days', 'High-risk occupants'];
  const names = tiles => tiles.map(t => t[0]);
  const all = [...estateTiles, ...moneyTiles, ...riskTiles];
  sections.push({ type: 'kpiboard', items: all, groups: [['Key figures', key], ['Assets and occupancy', names(estateTiles)], ['Money', names(moneyTiles)], ['Follow-up', names(riskTiles)], ['All figures', names(all)]] });
  sections.push(row(stack, exceptions), mapSection(c, sc.mandis, 340), trends(c, s), league);
  if (user.role === 'AUD') sections.push(table('Recent changes', ['When', 'User', 'Action', 'Record', 'Detail'],
    db.s.audit.slice(0, 10).map(a => [date(a.at), a.user, a.action, a.entity + ' ' + a.entityId, a.detail]), { empty: 'No changes recorded yet.' }));

  const title = { SEC: 'State dashboard', SA: 'State administration dashboard', DO: 'District dashboard', AUD: 'Audit dashboard' }[user.role];
  return page(title, where(c), sections);
}

function mapPage(c) {
  return page('GIS map', where(c), [{ ...mapSection(c, c.sc.mandis, 600), fill: true }, ui.text('Sample locations, not surveyed coordinates. Click a pin to open the Mandi.')]);
}

function mandis(c, district) {
  const d = c.sc.districts.some(x => x.id === district) ? district : '';
  // drill-down map data: only what this user may see
  const money = c.sc.money;
  const view = x => {
    const st = c.db.stats(c.db.byMandi[x.id] || []);
    return { id: x.id, name: x.name, d: x.districtId, lat: x.lat, lng: x.lng, cat: x.category, occ: st.occPct, vacant: st.vacant, href: '#/mandi/' + x.id, ...(money ? { col: st.colPct, perf: st.perf } : {}) };
  };
  const districts = c.sc.districts.map(x => {
    const inside = c.sc.mandis.filter(y => y.districtId === x.id);
    const st = c.db.stats(c.sc.assets.filter(a => a.districtId === x.id));
    return { id: x.id, name: x.name, count: inside.length, occ: st.occPct, ...(money ? { col: st.colPct, perf: st.perf } : {}) };
  });
  return page('Mandi Overview', where(c), [
    { type: 'wbmap', selected: d, money, districts, mandis: c.sc.mandis.map(view) },
    mandiTable(c, 'Mandis', c.sc.mandis)
  ]);
}

function mandi(c, id) {
  if (!c.sc.hasMandi(id)) outside();
  const { db, sc, user } = c;
  const x = db.M[id], stalls = db.byMandi[id] || [], s = db.stats(stalls);
  const canEdit = user.role === 'SA' || user.role === 'DO';
  const cls = a => a.status === 'Encroached' ? 'encroached' : a.status === 'Under repair' ? 'repair' : a.status === 'Vacant' ? 'vacant' : sc.money && a.overdue ? 'overdue' : 'occupied';
  const blocks = [...new Set(stalls.map(a => a.block))].sort();
  const apps = a => db.s.applications.filter(p => p.stall === a.id).length;
  // stall pins are laid out on a grid around the Mandi centre (sample positions)
  const cos = Math.cos(x.lat * Math.PI / 180);
  const pos = a => [x.lat + (blocks.indexOf(a.block) - (blocks.length - 1) / 2) * 0.0004, x.lng + ((a.no % 100) - 7) * 0.00022];
  const colour = { occupied: '#2F6FD6', overdue: '#F59E0B', vacant: '#94A3B8', repair: '#7C3AED', encroached: '#DC2626' };
  const w = 0.0022 / cos, h = 0.0014;
  const land = db.s.vacantLand.filter(v => v.mandiId === id);

  const stallGrid = {
    type: 'stalls', title: 'Stall grid',
    legend: [['Occupied', 'occupied'], sc.money && ['Rent overdue', 'overdue'], ['Vacant', 'vacant'], ['Under repair', 'repair'], ['Encroached', 'encroached']].filter(Boolean),
    blocks: blocks.map(b => [b, stalls.filter(a => a.block === b).sort((p, q) => p.no - q.no).map(a => ({ label: b + '-' + a.no, href: '#/asset/' + a.id, cls: cls(a), tip: a.occupantId ? db.O[a.occupantId].name : a.status }))])
  };
  const mapView = {
    type: 'map', title: 'Mandi map and geofence', height: 400, satellite: true,
    polygons: [[[x.lat - h, x.lng - w], [x.lat - h, x.lng + w], [x.lat + h, x.lng + w], [x.lat + h, x.lng - w]], ...land.filter(v => v.points && v.points.length > 2).map(v => ({ points: v.points, color: '#16A34A' }))],
    markers: stalls.map(a => { const [la, ln] = pos(a); return { lat: la, lng: ln, r: 6, color: colour[cls(a)], title: a.id, href: '#/asset/' + a.id, info: a.occupantId ? db.O[a.occupantId].name : a.status }; })
  };
  const register = table('Stall register', ['Stall', 'Type', 'Size (sq ft)', 'Status', 'Occupant', ...(sc.money ? ['Rent / month', 'Months overdue'] : []), 'Applications', 'Photo due'],
    stalls.map(a => [aLink(a), a.type, a.size, status(a.status), oLink(c, a.occupantId), ...(sc.money ? [a.rent ? inr(a.rent) : '—', a.overdue || '—'] : []), apps(a) || '—',
      a.photoDue < TODAY ? chip('Overdue', 'red') : date(a.photoDue)]), { export: sc.money });
  const vacancies = table('Vacant stalls', ['Stall', 'Size (sq ft)', ...(sc.money ? ['Base rent'] : []), 'Applications'],
    stalls.filter(a => a.status === 'Vacant').map(a => [aLink(a), a.size, ...(sc.money ? [inr(a.baseRent)] : []), apps(a)]), { empty: 'No vacant stalls.' });
  const dues = sc.money && table('Dues', ['Stall', 'Occupant', 'Months overdue', 'Amount due'],
    stalls.filter(a => a.overdue).map(a => [aLink(a), oLink(c, a.occupantId), a.overdue, inr(a.rent * a.overdue)]), { empty: 'No overdue rent.', export: true });
  const stallIds = new Set(stalls.map(a => a.id));
  const photoList = table('Field photos', ['Stall', 'Date', 'Status'],
    db.s.photos.filter(p => stallIds.has(p.assetId)).map(p => [aLink(db.A[p.assetId]), date(p.at), status(p.status)]), { empty: 'No photo captured yet.' });
  const landList = table('Vacant land', ['Area (sq ft)', 'Remarks', 'Potential use', 'Captured'], land.map(v => [v.area, v.remarks, v.use || '—', date(v.at)]), { empty: 'No vacant land recorded.' });
  const details = facts('Mandi details', [['Contact officer', x.officer || '—'], ['District', db.D[x.districtId].name], ['Location', link(x.lat.toFixed(5) + ', ' + x.lng.toFixed(5), 'https://www.google.com/maps?q=' + x.lat.toFixed(5) + ',' + x.lng.toFixed(5))]]);

  return page(x.name, m('{id} · {type} · Category {c}', { id: x.id, type: x.type, c: x.category }), [
    buttons([
      { label: '360° view', href: '#/street/' + id },
      user.role === 'FO' && { label: 'Report vacant space', href: '#/vacant/' + id },
      canEdit && s.vacant > 0 && { label: 'Create allotment notice', href: '#/allotment/' + id }
    ]),
    kpis([['Assets', s.total], ['Occupied', s.occupied], ['Vacant', s.vacant], ['Occupancy', s.occPct + '%'],
      sc.money && ['Collection', s.colPct + '%'], sc.money && ['Outstanding', money(s.outstanding)], sc.money && ['Performance', s.perf]]),
    tabs([
      ['Stall grid', stallGrid, register],
      ['Map', mapView],
      ['Vacancies', vacancies],
      sc.money && ['Dues', dues],
      ['Photos', photoList],
      ['Vacant land', landList],
      ['Details', details,
        canEdit && form('Edit Mandi details', 'editMandi', [field('officer', 'Contact officer', 'text', { value: x.officer })], { args: { mandiId: id }, collapsed: true }),
        canEdit && form('Add a stall', 'addStall', [field('block', 'Block'), field('no', 'Stall number', 'number'), select('type', 'Type', ['Stall', 'Shop', 'Godown', 'Platform', 'Other']), field('size', 'Size (sq ft)', 'number')], { args: { mandiId: id }, collapsed: true })]
    ])
  ], [['State', ui.PAGE_OK(user, 'dashboard') ? '#/dashboard' : '#/mandis'], [db.D[x.districtId].name, '#/mandis/' + x.districtId], [x.name]]);
}

function asset(c, id) {
  const a = c.sc.asset(id) || outside();
  const { db, sc, user } = c;
  const x = db.M[a.mandiId], o = a.occupantId && db.O[a.occupantId];
  const officer = user.role === 'SA' || user.role === 'DO';
  const photos = db.s.photos.filter(p => p.assetId === id);
  const cases = db.s.cases.filter(k => k.assetId === id);
  const notices = db.s.notices.filter(n => n.assetId === id);
  const history = a.history || [];
  const risk = o && sc.money && db.risk(o, sc.held(o.id));
  const dues = db.dues(a);
  const held = a.since ? -days(a.since) : 0;

  const ledger = o && sc.money && table('Rent ledger', ['Month', 'Demand', 'Due date', 'Status'],
    ['Nov 2026', 'Oct 2026', 'Sep 2026', 'Aug 2026', 'Jul 2026', 'Jun 2026', 'May 2026'].map((p, i) => {
      const st = i === 0 ? (a.paidNov ? 'Paid' : 'Due') : i <= a.overdue ? 'Overdue' : 'Paid';
      return [p, inr(a.rent), String(db.s.settings['rent.dueDay']).padStart(2, '0') + '-' + p.replace(' ', '-'), status(st)];
    }));
  const receipts = db.s.payments.filter(p => p.assetId === id);

  return page(m('{type} {no}', { type: a.type, no: a.block + '-' + a.no }), a.id, [
    user.role === 'FO' && buttons([{ label: 'Capture photo and verify', href: '#/capture/' + id }]),
    officer && o && buttons([
      dues.total > 0 && { label: 'Record offline payment', href: '#form-pay' },
      { label: 'Raise notice', href: '#/notices/' + id },
      days(a.tenureEnd) <= 90 && act('Renew now', 'renew', { assetId: id }, { confirm: true })
    ]),
    tabs([
      ['Overview',
    row(
      facts('Asset', [['Status', status(a.status)], ['Size (sq ft)', a.size], ['Corner / prime', a.corner ? 'Yes' : 'No'], ['Trade', a.trade || '—'], ['Condition', a.status === 'Under repair' ? 'Needs repair' : 'Good'],
        ['Mandi', mLink(c, a.mandiId)], ['Photo due', date(a.photoDue)], a.unbid >= db.s.settings['allotment.unbidRoundsForRepair'] && ['Flag', chip('Repair priority', 'purple')],
        ['Directions', link('Open in Google Maps', 'https://www.google.com/maps?q=' + x.lat.toFixed(5) + ',' + x.lng.toFixed(5))]]),
      o ? facts('Who occupies it, on what terms', [['Occupant', oLink(c, o.id)], ['Business', o.business], ['eKYC (demo)', status(o.ekyc)],
        ['Occupied for', m('{y} yrs {mo} mths', { y: Math.floor(held / 365), mo: Math.floor((held % 365) / 30) })],
        sc.money && ['Monthly rent', inr(a.rent)], sc.money && ['Security deposit', inr(a.rent * 3)], ['Tenure ends', date(a.tenureEnd)], ['Licence', a.licenceNo], ['Licence valid till', date(a.licenceValid)],
        risk && ['Risk', chip(m('{tier} · {score}/100', { tier: risk.tier, score: risk.score }), riskTone[risk.tier])],
        sc.money && ['Total due now', inr(dues.total)]])
        : facts('Who occupies it, on what terms', [['Occupant', 'No current occupant'], sc.money && ['Indicative base rent', inr(a.baseRent)], a.unbid && ['Unbid rounds', a.unbid]])
    )],
      ['Photos and inspections',
    { type: 'photos', title: 'Geo-tagged photographs', empty: 'No photo captured yet.', items: photos.map(p => ({ data: p.data, caption: `${a.id} · ${date(p.at)}${p.lat ? ' · ' + p.lat + ', ' + p.lng : ''}`, status: p.status })) },
    photos.some(p => p.present) && table('Inspections', ['Date', 'Occupant present', 'Trade seen', 'Area as allotted', 'Remarks'], photos.filter(p => p.present).map(p => [date(p.at), p.present, p.trade || '—', p.areaOk ? 'Yes' : 'No', p.remarks || '—']))],
      sc.money && ['Rent',
    officer && o && dues.total > 0 && form(m('Record offline payment of {amt}', { amt: inr(dues.total) }), 'recordPayment', [select('mode', 'Payment mode', ['Cash', 'Challan', 'UPI', 'Net banking'])], { args: { assetId: id }, submit: 'Record payment', anchor: 'form-pay' }),
    ledger,
    sc.money && receipts.length > 0 && table('Receipts', ['Receipt', 'Date', 'Amount', 'Mode'], receipts.map(p => [link(p.id, '#/document/receipt.' + p.id), date(p.at), inr(p.amount), p.mode]))],
      ['History',
    history.length > 0 && table('Occupancy history', ['Past occupant', 'From', 'To', 'Reason'], history.map(h => [db.O[h.occupantId] ? db.O[h.occupantId].name : '—', date(h.from), date(h.to), h.reason])),
    ['SA', 'AUD', 'SEC', 'DO'].includes(user.role) && table('History of changes', ['When', 'User', 'Action', 'Detail'],
      db.s.audit.filter(e => e.entityId === id || e.detail.includes(id)).slice(0, 20).map(e => [date(e.at), e.user, e.action, e.detail || e.entity]), { empty: 'No changes recorded yet.' })],
      ['Cases and notices',
    cases.length > 0 && table('Encroachment cases', ['Case', 'Type', 'Extra area (sq ft)', 'Status'], cases.map(k => [k.id, k.type, k.extra, status(k.status)])),
    sc.money && notices.length > 0 && table('Notices', ['Step', 'Type', 'Date', 'Status'], notices.map(n => [n.step, n.type, date(n.at), status(n.status)]))],
      officer && ['Edit',
    officer && form('Edit stall record', 'editAsset', [
      field('size', 'Size (sq ft)', 'number', { value: a.size }), select('type', 'Type', ['Stall', 'Shop', 'Godown', 'Platform', 'Other'], { value: a.type }),
      o ? select('trade', 'Trade', TRADES, { value: a.trade }) : select('status', 'Status', ['Vacant', 'Under repair'], { value: a.status })
    ], { args: { assetId: id }, collapsed: true }),
    officer && o && form('Mark stall vacant', 'vacate', [field('reason', 'Reason', 'textarea')], { args: { assetId: id }, collapsed: true, submit: 'Mark vacant', confirm: true })]
    ])
  ], [[db.D[a.districtId].name, '#/mandis/' + a.districtId], [x.name, '#/mandi/' + a.mandiId], [a.block + '-' + a.no]]);
}

function occupants(c) {
  const { db, sc } = c;
  const rows = sc.occupants.map(o => ({ o, held: sc.held(o.id) })).map(r => ({ ...r, risk: db.risk(r.o, r.held) })).sort((a, b) => b.risk.score - a.risk.score);
  return page('Occupant Management', m('{n} occupants', { n: rows.length.toLocaleString('en-IN') }), [
    table('Occupants', ['Name', 'Business', 'Mobile', 'Category', 'eKYC', 'Stalls', ...(sc.money ? ['Risk'] : [])],
      rows.map(r => [oLink(c, r.o.id), r.o.business, r.o.mobile, r.o.category, status(r.o.ekyc), r.held.length, ...(sc.money ? [chip(m('{tier} · {score}/100', { tier: r.risk.tier, score: r.risk.score }), riskTone[r.risk.tier])] : [])]),
      { export: sc.money })
  ]);
}

function occupant(c, id) {
  const o = c.sc.occupant(id) || outside();
  const { db, sc, user } = c;
  const held = sc.held(id), risk = db.risk(o, held);
  const officer = user.role === 'SA' || user.role === 'DO';
  const docs = db.s.documents.filter(d => d.occupantId === id);
  const notices = db.s.notices.filter(n => n.occupantId === id && sc.hasAsset(n.assetId));
  return page(o.name, m('{id} · {b}', { id: o.id, b: o.business }), [
    held.length > db.s.settings['risk.concentrationMaxStalls'] && ui.list('Warning', [{ t: m('Holds {n} stalls, above the limit', { n: held.length }), tone: 'amber' }]),
    tabs([
      ['Overview',
    row(
      facts('Profile', [['Mobile', o.mobile], ['Category', o.category], ['eKYC (demo)', status(o.ekyc)], ['Aadhaar reference', o.aadhaar || '—'], ['Litigation', o.litigation || 'None']]),
      sc.money && facts(m('Risk profile: {tier} · {score}/100', { tier: risk.tier, score: risk.score }), risk.why.length ? risk.why.map(([why, pts]) => [why, m('+{n} points', { n: pts })]) : [['Result', 'No risk signals']])
    )],
      ['Stalls and licences',
    table('Stalls held', ['Stall', 'Mandi', ...(sc.money ? ['Rent / month', 'Months overdue'] : []), 'Licence', 'Licence valid till', 'Tenure ends'],
      held.map(a => [aLink(a), mLink(c, a.mandiId), ...(sc.money ? [inr(a.rent), a.overdue || '—'] : []), a.licenceNo, date(a.licenceValid), date(a.tenureEnd)]))],
      sc.money && ['Documents and notices',
    docs.length > 0 && sc.money && table('Documents', ['Type', 'Name', 'Expiry'], docs.map(d => [d.type, d.name, date(d.expiry)])),
    sc.money && notices.length > 0 && table('Notices and penalties', ['Stall', 'Type', 'Date', 'Amount', 'Status'], notices.map(n => [n.assetId, n.type, date(n.at), n.amount ? inr(n.amount) : '—', status(n.status)]))],
      officer && ['Edit',
    officer && form('Edit occupant', 'editOccupant', [
      field('mobile', 'Mobile', 'text', { value: o.mobile }), select('ekyc', 'eKYC (demo)', ['Verified', 'Pending', 'Failed'], { value: o.ekyc }),
      field('litigation', 'Litigation case (blank if none)', 'text', { value: o.litigation, required: false })
    ], { args: { occupantId: id }, collapsed: true })]
    ])
  ], [['Occupants', '#/occupants'], [o.name]]);
}

function licences(c, filter) {
  const { sc, user } = c;
  const f = ['expired', 'soon'].includes(filter) ? filter : '';
  const state = a => days(a.licenceValid) < 0 ? 'Expired' : days(a.licenceValid) <= 90 ? 'Expiring soon' : 'Active';
  const shown = sc.assets.filter(a => a.occupantId && (!f || state(a) === (f === 'expired' ? 'Expired' : 'Expiring soon')))
    .sort((a, b) => a.licenceValid.localeCompare(b.licenceValid));
  const held = sc.assets.filter(a => a.occupantId);
  const pending = held.filter(a => a.licenceNo === 'Applied (pending)');
  return page('Licences & Allotments', where(c), [
    tabs([
    ['Licence register',
    { type: 'filter', label: 'Status', value: f, base: '#/licences/', options: [['', 'All'], ['expired', 'Expired'], ['soon', 'Expiring soon']] },
    (user.role === 'SA' || user.role === 'DO') && buttons([act('Sync from licence portal (demo)', 'syncLicences')]),
    table('Licence register', ['Licence no.', 'Holder', 'Stall', 'Valid till', 'Status'],
      shown.map(a => [a.licenceNo, oLink(c, a.occupantId), aLink(a), date(a.licenceValid), status(state(a))]), { export: true })],
    ['Allotment records', table('Allotment records', ['Stall', 'Occupant', 'Mode', 'Since', 'Tenure ends', ...(sc.money ? ['Rent / month'] : []), 'Status'],
      held.map(a => [aLink(a), c.db.O[a.occupantId].name, a.allotMode || 'Legacy', date(a.since), date(a.tenureEnd), ...(sc.money ? [inr(a.rent)] : []), status(days(a.tenureEnd) < 0 ? 'Expired' : days(a.tenureEnd) <= 90 ? 'Expiring soon' : 'Active')]), { export: true })],
    ['Licences to issue', table('New allotments waiting for a licence', ['Stall', 'Occupant', 'Allotted on', 'Actions'],
      pending.map(a => [aLink(a), oLink(c, a.occupantId), date(a.since), actions(act('Issue licence', 'issueLicence', { assetId: a.id }, { prompt: ['licenceNo', 'Licence number (WB-AGM-TL-2026-000123)'] }))]), { empty: 'No licences are waiting to be issued.' })]
    ])
  ]);
}

function street(c, id) {
  if (!c.sc.hasMandi(id)) outside();
  return page('360° view', c.db.M[id].name, [
    ui.text('360° capture is scheduled for this Mandi. No panorama is available yet.'),
    table('Stalls in this Mandi', ['Stall', 'Status'], (c.db.byMandi[id] || []).map(a => [aLink(a), status(a.status)]))
  ], [[c.db.M[id].name, '#/mandi/' + id], ['360° view']]);
}

function search(c, q) {
  const t = String(q || '').toLowerCase().slice(0, 60);
  const has = s => String(s || '').toLowerCase().includes(t);
  const stalls = t ? c.sc.assets.filter(a => has(a.id) || has(a.licenceNo)) : [];
  const people = t ? c.sc.occupants.filter(o => has(o.name) || has(o.business) || has(o.mobile)) : [];
  return page('Search results', m('Results for “{q}”', { q: t }), [
    table('Stalls', ['Stall', 'Mandi', 'Status', 'Occupant'], stalls.map(a => [aLink(a), mLink(c, a.mandiId), status(a.status), oLink(c, a.occupantId)])),
    table('Occupants', ['Name', 'Business'], people.map(o => [oLink(c, o.id), o.business])),
    mandiTable(c, 'Mandis', t ? c.sc.mandis.filter(x => has(x.id) || has(x.name)) : [])
  ]);
}

module.exports = { dashboard, map: mapPage, mandis, mandi, asset, occupants, occupant, licences, search };
