// Rent, renewals, import, verification, enforcement, allotment.
const { TODAY, days, addDays, date, inr, money } = require('../db');
const ui = require('../ui');
const { m, link, chip, status, kpis, table, facts, list, buttons, row, tabs, steps, text, act, actions, form, field, select, page, riskTone } = ui;
const { Fail, STEPS, autoEligible } = require('../actions');
const importer = require('../importer');
const { canOpen } = require('../policy');

const outside = () => { throw new Fail(403, 'This record is outside your access.'); };
const aLink = a => link(a.id, '#/asset/' + a.id);
const oLink = (c, id) => id ? link(c.db.O[id].name, '#/occupant/' + id) : '—';
const officer = c => c.user.role === 'SA' || c.user.role === 'DO';
const median = v => { const x = v.slice().sort((a, b) => a - b); return x.length ? x[Math.floor(x.length / 2)] : 0; };

function rent(c) {
  const { db, sc, user } = c;
  const s = db.stats(sc.assets);
  const late = sc.assets.filter(a => a.overdue).sort((a, b) => b.rent * b.overdue - a.rent * a.overdue);
  const ageing = [['1 month', 1, 1], ['2 months', 2, 2], ['3 months', 3, 3], ['Over 3 months', 4, 999]].map(([label, lo, hi]) => {
    const x = late.filter(a => a.overdue >= lo && a.overdue <= hi);
    return [label, x.length, inr(x.reduce((t, a) => t + a.rent * a.overdue, 0))];
  });
  const pays = db.s.payments.filter(p => sc.hasAsset(p.assetId));
  const rate = a => a.rent / a.size;
  const outliers = [];
  const limit = db.s.settings['rent.harmonisationOutlierPct'];
  sc.districts.forEach(d => {
    const held = sc.assets.filter(a => a.districtId === d.id && a.occupantId);
    const mid = median(held.map(rate));
    held.forEach(a => { const gap = mid ? Math.round(100 * (rate(a) - mid) / mid) : 0; if (Math.abs(gap) > limit) outliers.push([aLink(a), d.name, a.trade, '₹' + rate(a).toFixed(1), '₹' + mid.toFixed(1), gap + '%']); });
  });
  return page('Rent & Payments', 'Monthly demand, collection and reconciliation', [
    kpis([['Monthly demand', money(s.demand)], ['Collected (Oct)', money(s.collected)], ['Collection', s.colPct + '%'], ['Outstanding dues', money(s.outstanding)], ['Defaulters', late.length]]),
    tabs([
      ['Collections', table('Demand and collection by Mandi', ['Mandi', 'District', 'Demand', 'Collected', 'Collection', 'Outstanding'],
        sc.mandis.map(x => { const t = db.stats(db.byMandi[x.id] || []); return [link(x.name, '#/mandi/' + x.id), db.D[x.districtId].name, inr(t.demand), inr(t.collected), t.colPct + '%', inr(t.outstanding)]; }), { export: true }),
        buttons([{ label: 'Dues & Outstanding', href: '#/dues' }, { label: 'Receipts', href: '#/allreceipts' }])],
      ['Reconciliation',
    table('Gateway reconciliation (demo)', ['Receipt', 'Stall', 'Date', 'Amount', 'Mode', 'Credited to', 'Match'],
      pays.map(p => [link(p.id, '#/document/receipt.' + p.id), p.assetId, date(p.at), inr(p.amount), p.mode, p.account, status(p.reconciled ? 'Matched' : 'Pending')]), { empty: 'No payments recorded in this demo yet.' })],
      ['Harmonisation',
    table('Rent harmonisation: outliers in ₹ per sq ft', ['Stall', 'District', 'Trade', 'Rate', 'District median', 'Difference'], outliers, { export: true })]
    ])
  ]);
}

function renewals(c) {
  const { db, sc } = c;
  const due = sc.assets.filter(a => a.occupantId && days(a.tenureEnd) <= 90).sort((a, b) => a.tenureEnd.localeCompare(b.tenureEnd));
  const count = (lo, hi) => due.filter(a => days(a.tenureEnd) >= lo && days(a.tenureEnd) <= hi).length;
  const expiring = sc.assets.filter(a => a.occupantId && days(a.licenceValid) <= 90).sort((a, b) => a.licenceValid.localeCompare(b.licenceValid));
  return page('Renewals & Expiry Alerts', 'Tenure and licences lapsed or ending within 90 days', [
    kpis([['Lapsed', count(-9999, -1)], ['0–7 days', count(0, 7)], ['0–30 days', count(0, 30)], ['31–60 days', count(31, 60)], ['61–90 days', count(61, 90)], ['Auto-renew eligible', due.filter(a => autoEligible(db, a)).length]]),
    buttons([due.some(a => autoEligible(db, a)) && act('Renew all eligible', 'renewEligible', {}, { confirm: true })]),
    tabs([['Tenure renewals', table('Renewals', ['Stall', 'Occupant', 'Tenure ends', 'Days left', 'Rent / month', 'Route', 'Actions'],
      due.map(a => [aLink(a), oLink(c, a.occupantId), date(a.tenureEnd), days(a.tenureEnd), inr(a.rent), autoEligible(db, a) ? chip('Auto-renew', 'green') : chip('Manual review', 'amber'),
        actions(act('Renew', 'renew', { assetId: a.id }, { confirm: true }), act('Send rent notice', 'escalationNotice', { assetId: a.id }, { ghost: true }))]), { export: true }),
    text('Manual review applies when there are unpaid dues, high risk or open litigation.')],
    ['Licence expiry', table('Licences expiring', ['Licence no.', 'Stall', 'Occupant', 'Valid till', 'Status'],
      expiring.map(a => [a.licenceNo, aLink(a), oLink(c, a.occupantId), date(a.licenceValid), status(days(a.licenceValid) < 0 ? 'Expired' : 'Expiring soon')]), { export: true, empty: 'No licences expiring.' })]])
  ]);
}

function importPage(c) {
  const { db, user } = c;
  const batches = db.s.batches.filter(b => user.role === 'SA' || b.districtId === user.districtId);
  return page('Excel Import', 'Bring district records in from an Excel or CSV file', [
    steps(['Template', 'Upload', 'Match columns', 'Validate', 'Import', 'State confirmation'], batches.some(b => b.status === 'Pending confirmation') ? 5 : 0),
    { type: 'importer', fields: importer.FIELDS, required: importer.REQUIRED, sample: '/api/sample.xlsx', sampleCsv: '/api/sample.csv' },
    table('Import history', ['Batch', 'District', 'File', 'Rows', 'By', 'Date', 'Status', 'Actions'],
      batches.map(b => [b.id, db.D[b.districtId].name, b.file, b.rows, b.by, date(b.at), status(b.status),
        user.role === 'SA' && b.status === 'Pending confirmation' ? actions(act('Confirm batch', 'confirmBatch', { id: b.id }, { confirm: true })) : '—']), { empty: 'No imports yet.' })
  ]);
}

function photos(c, id) {
  const { db, sc, user } = c;
  const limit = db.s.settings['alert.escalationDays'];
  const mine = db.s.photos.filter(p => sc.hasAsset(p.assetId));
  const pending = mine.filter(p => p.status === 'Pending');
  const canReview = p => user.role === 'DO' || days(p.at) <= -limit;
  const chosen = mine.find(p => p.id === id) || pending[0];
  return page('Field Verification', user.role === 'SA' ? 'District officers approve photos. You act only on escalated ones.' : 'Field submissions waiting for your decision', [
    tabs([['Review queue',
    { type: 'photos', title: 'Latest submissions', empty: 'No photos waiting.', items: pending.map(p => ({ data: p.data, caption: `${p.assetId} · ${date(p.at)}`, status: days(p.at) <= -limit ? 'Escalated' : 'Pending' })) },
    chosen && comparison(c, chosen.assetId, chosen.at),
    table('Review queue', ['Stall', 'Date', 'Officer', 'Geofence', 'Occupant present', 'Area as allotted', 'Remarks', 'Compare', 'Actions'],
      pending.map(p => [aLink(db.A[p.assetId]), date(p.at), (db.s.users.find(u => u.id === p.by) || {}).name || p.by, chip(p.accuracy ? m('Inside Mandi · ±{n} m', { n: p.accuracy }) : 'Inside Mandi', 'green'), p.present, p.areaOk ? 'Yes' : chip('No', 'red'), p.remarks || '—', link('Compare', '#/photos/' + p.id),
        canReview(p) ? actions(act('Approve', 'reviewPhoto', { id: p.id, decision: 'Approved' }), act('Reject', 'reviewPhoto', { id: p.id, decision: 'Rejected' }, { ghost: true, confirm: true })) : 'With district']), { empty: 'No photos waiting.' }),
    table('Reviewed', ['Stall', 'Date', 'Status'], mine.filter(p => p.status !== 'Pending').map(p => [p.assetId, date(p.at), status(p.status)]), { empty: 'Nothing reviewed yet.' })],
    ['Vacant land', ...vacantland(c).sections]])
  ]);
}

/** before = the oldest picture on record, after = the newest one */
function comparison(c, assetId, upTo) {
  const shots = c.db.s.photos.filter(p => p.assetId === assetId && (!upTo || p.at <= upTo)).sort((a, b) => a.at.localeCompare(b.at));
  const side = (p, none) => p ? { src: p.data || '', caption: date(p.at) } : { src: '', caption: none };
  return { type: 'compare', title: m('Before and after: {id}', { id: assetId }), before: side(shots.length > 1 ? shots[0] : null, 'No earlier photo'), after: side(shots[shots.length - 1], 'No photo captured yet.') };
}
const caseActions = (c, k) => officer(c) && k.status !== 'Resolved' ? [act('Send notice', 'caseAction', { id: k.id, what: 'notice' }), act('Resolve', 'caseAction', { id: k.id, what: 'resolve' }, { ghost: true, confirm: true }),
  c.user.role === 'DO' && act('Escalate', 'caseAction', { id: k.id, what: 'escalate' }, { ghost: true })].filter(Boolean) : [];

function encroachment(c, id) {
  const { db, sc } = c;
  const k = db.s.cases.find(x => x.id === id);
  if (!k || !sc.hasAsset(k.assetId)) outside();
  const a = db.A[k.assetId], x = db.M[a.mandiId];
  return page(m('Encroachment case {id}', { id: k.id }), x.name, [
    buttons(caseActions(c, k)),
    facts('Case', [['Stall', aLink(a)], ['Mandi', link(x.name, '#/mandi/' + x.id)], ['Occupant', oLink(c, a.occupantId)], ['Type', k.type], ['Extra area (sq ft)', k.extra], ['Reported', date(k.at)], ['Status', status(k.status)]]),
    comparison(c, a.id)
  ], [['Encroachment Management', '#/encroachments'], [k.id]]);
}

function encroachments(c) {
  const { db, sc } = c;
  const cases = db.s.cases.filter(k => sc.hasAsset(k.assetId));
  return page('Encroachment Management', 'Space used beyond the allotted area', [
    { type: 'map', height: 320, markers: cases.filter(k => k.status !== 'Resolved').map(k => { const x = db.M[db.A[k.assetId].mandiId]; return { lat: x.lat, lng: x.lng, r: 8, color: '#DC2626', title: k.assetId, href: '#/asset/' + k.assetId, info: k.type }; }) },
    table('Cases', ['Case', 'Stall', 'Type', 'Extra area (sq ft)', 'Reported', 'Status', 'Actions'],
      cases.map(k => [link(k.id, '#/encroachment/' + k.id), aLink(db.A[k.assetId]), k.type, k.extra, date(k.at), status(k.status),
        officer(c) && k.status !== 'Resolved' ? actions(act('Send notice', 'caseAction', { id: k.id, what: 'notice' }), act('Resolve', 'caseAction', { id: k.id, what: 'resolve' }, { ghost: true, confirm: true }),
          c.user.role === 'DO' && act('Escalate', 'caseAction', { id: k.id, what: 'escalate' }, { ghost: true })) : '—']), { export: true, empty: 'No cases.' })
  ]);
}

function vacantland(c) {
  const { db, sc } = c;
  const land = db.s.vacantLand.filter(v => sc.hasMandi(v.mandiId));
  return page('Vacant land', 'Open space with expansion potential', [
    table('Expansion potential', ['Mandi', 'Area (sq ft)', 'Remarks', 'Potential use', 'Captured'],
      land.map(v => [link(db.M[v.mandiId].name, '#/mandi/' + v.mandiId), v.area, v.remarks, v.use || '—', date(v.at)]), { export: true, empty: 'No vacant land recorded.' }),
    vacantForm(c, '')
  ]);
}
function vacantForm(c, mandiId) {
  const chosen = c.sc.hasMandi(mandiId) ? mandiId : (c.sc.mandis[0] || {}).id;
  return form('Record vacant space', 'addVacantLand', [
    select('mandiId', 'Mandi', c.sc.mandis.map(x => [x.id, x.name]), { value: chosen }),
    field('points', 'Tap the map to mark corners', 'polygon', { required: false, center: chosen && [c.db.M[chosen].lat, c.db.M[chosen].lng], centers: Object.fromEntries(c.sc.mandis.map(x => [x.id, [x.lat, x.lng]])) }),
    field('area', 'Or enter area (sq ft)', 'number', { required: false }),
    field('remarks', 'Remarks', 'textarea'), field('use', 'Potential use', 'text', { required: false })
  ]);
}

function risk(c) {
  const { db, sc, user } = c;
  const scored = sc.occupants.map(o => ({ o, held: sc.held(o.id) })).map(r => ({ ...r, risk: db.risk(r.o, r.held) }));
  const tiers = ['High', 'Medium', 'Low'].map((t, i) => [t, scored.filter(r => r.risk.tier === t).length, ['var(--red)', 'var(--amber)', 'var(--green)'][i]]);
  const notices = db.s.notices.filter(n => sc.hasAsset(n.assetId));
  const money = n => n.amount ? inr(n.amount) : '—';
  return page('Risk & enforcement', 'Benefit of doubt first, then penalise', [
    { type: 'stack', title: 'Risk tiers', parts: tiers },
    tabs([['Risk list', table('High and medium risk', ['Occupant', 'Stalls', 'Risk', 'Why', 'Actions'],
      scored.filter(r => r.risk.tier !== 'Low').sort((a, b) => b.risk.score - a.risk.score).map(r => [oLink(c, r.o.id), r.held.map(a => a.id).join(', '), chip(m('{tier} · {score}/100', { tier: r.risk.tier, score: r.risk.score }), riskTone[r.risk.tier]),
        { list: r.risk.why.map(w => w[0]) }, officer(c) ? link('Raise notice', '#/notices/' + r.held[0].id) : '—']), { export: true })],
    ['Penalty ladder', {
      type: 'board', title: 'Penalty ladder',
      columns: STEPS.map((name, i) => [name, notices.filter(n => n.step === i + 1 && n.status !== 'Rejected').map(n => ({ t: db.O[n.occupantId].name, sub: n.assetId, v: n.status, href: '#/document/notice.' + n.id }))])
    }],
    user.role === 'SA' && ['Approvals', table('Approval queue', ['Occupant', 'Stall', 'Type', 'Reason', 'Amount', 'Date', 'Actions'],
      notices.filter(n => n.status === 'Pending approval').map(n => [oLink(c, n.occupantId), n.assetId, n.type, n.reason, money(n), date(n.at),
        actions(act('Approve', 'decideNotice', { id: n.id, decision: 'approve' }, { confirm: true }), act('Reject', 'decideNotice', { id: n.id, decision: 'reject' }, { ghost: true, confirm: true }))]), { empty: 'Nothing waiting for approval.' }),
    table('Unpaid penalties', ['Occupant', 'Stall', 'Type', 'Amount', 'Actions'],
      notices.filter(n => n.status === 'Levied').map(n => [oLink(c, n.occupantId), n.assetId, n.type, money(n), actions(act('Waive', 'waive', { id: n.id }, { prompt: ['reason', 'Reason for waiver'] }))]), { empty: 'No unpaid penalties.' })],
    ['Waivers', table('Waivers', ['Occupant', 'Stall', 'Amount', 'Reason', 'Verification', 'Actions'],
      notices.filter(n => n.status === 'Waived').map(n => [oLink(c, n.occupantId), n.assetId, money(n), n.waiverReason, n.verifiedBy ? chip(m('Verified by {who}', { who: n.verifiedBy }), 'green') : chip('Not verified', 'amber'),
        user.role === 'AUD' && !n.verifiedBy ? actions(act('Mark verified', 'verifyWaiver', { id: n.id }, { confirm: true })) : '—']), { export: true, empty: 'No waivers.' })]])
  ]);
}

function notices(c, assetId) {
  const { db, sc } = c;
  const a = assetId ? sc.asset(assetId) || outside() : null;
  const all = db.s.notices.filter(n => sc.hasAsset(n.assetId));
  const { messageSections } = require('./admin');
  const own = [
    officer(c) && (a && a.occupantId ? form(m('Raise notice for {id}', { id: a.id }), 'raiseNotice', [
      select('step', 'Step', STEPS.map((s, i) => [String(i + 1), s])), field('reason', 'Reason', 'textarea'),
      field('amount', 'Penalty amount (step 4 only)', 'number', { required: false })
    ], { args: { assetId: a.id }, submit: 'Raise notice', confirm: true }) : text('To raise a notice, open a stall record or the risk list and choose “Raise notice”.')),
    table('All notices', ['Notice', 'Occupant', 'Stall', 'Type', 'Date', 'Amount', 'Status', 'Acknowledged'],
      all.map(n => [link(n.id, '#/document/notice.' + n.id), oLink(c, n.occupantId), n.assetId, n.type, date(n.at), n.amount ? inr(n.amount) : '—', status(n.status), n.ack ? date(n.ack) : '—']), { export: true, empty: 'No notices.' })
  ];
  return page('Notices & Messaging', 'Notices to occupants, their requests and broadcast messages', [
    tabs([['Notices', ...own], canOpen(c.user, 'messages') && ['Messages & requests', ...messageSections(c)]])
  ]);
}

const taken = db => new Set(db.s.allotNotices.filter(n => n.status !== 'Closed').flatMap(n => n.stalls));

function allotment(c, mandiId) {
  const { db, sc } = c;
  const used = taken(db);
  const pool = sc.assets.filter(a => a.status === 'Vacant' && !used.has(a.id));
  const mandisWith = sc.mandis.filter(x => pool.some(a => a.mandiId === x.id));
  const chosen = mandisWith.some(x => x.id === mandiId) ? mandiId : (mandisWith.find(x => x.id === 'HGL-KB03') || mandisWith[0] || {}).id;
  const noticesIn = db.s.allotNotices.filter(n => sc.hasMandi(n.mandiId));
  return page('Vacancies', 'Vacant stalls and the notices that offer them for lottery or e-auction', [
    table('Vacant stalls not yet offered', ['Stall', 'Mandi', 'Size (sq ft)', 'Base rent', 'Unbid rounds'], pool.map(a => [aLink(a), db.M[a.mandiId].name, a.size, inr(a.baseRent), a.unbid || '—']), { export: true, empty: 'No vacant stalls.' }),
    table('Allotment notices', ['Notice', 'Title', 'Mode', 'Stalls', 'Applications', 'Closes', 'Status'],
      noticesIn.map(n => [link(n.id, '#/notice/' + n.id), n.title, n.mode, n.stalls.length, db.s.applications.filter(a => a.noticeId === n.id).length, date(n.closes), status(n.status)]), { empty: 'No notices yet.' }),
    kpis([['Vacant stalls available', pool.length]]),
    chosen && { type: 'filter', label: 'Mandi', value: chosen, base: '#/allotment/', options: mandisWith.map(x => [x.id, x.name]) },
    chosen && form('Create an allotment notice', 'createAllotNotice', [
      field('title', 'Title', 'text', { value: 'Vacant stalls, ' + db.M[chosen].name }),
      field('stalls', 'Stalls', 'multi', { options: pool.filter(a => a.mandiId === chosen).map(a => [a.id, a.id]) }),
      select('mode', 'Mode', ['Lottery', 'e-Auction']), field('closes', 'Closing date', 'date', { value: addDays(TODAY, 15) }),
      field('fee', 'Application fee (lottery)', 'number', { required: false, value: 500 }),
      field('eligibility', 'Eligibility (shown to applicants)', 'textarea', { required: false }), field('conditions', 'Conditions (shown to applicants)', 'textarea', { required: false })
    ], { args: { mandiId: chosen }, submit: c.user.role === 'SA' || !db.s.settings['approval.allotmentNotice'] ? 'Publish notice' : 'Send for approval', confirm: true })
  ]);
}

function notice(c, id) {
  const { db, sc, user } = c;
  const n = db.s.allotNotices.find(x => x.id === id);
  if (!n || !sc.hasMandi(n.mandiId)) outside();
  const apps = db.s.applications.filter(a => a.noticeId === id);
  const au = db.s.auctions.find(x => x.noticeId === id);
  const signed = n.mode === 'Lottery' ? apps.some(a => a.signed) : !!(au && au.signed);
  const flow = n.mode === 'Lottery' ? ['Draft', 'State approval', 'Applications', 'Scrutiny', 'Draw', 'e-Sign'] : ['Draft', 'State approval', 'Live bidding', 'Result', 'e-Sign'];
  const stage = n.status === 'Pending approval' ? 1 : n.status === 'Published' ? (n.mode === 'Lottery' && apps.some(a => a.scrutiny !== 'Pending') ? 3 : 2) : signed ? flow.length : flow.length - 1;
  return page(n.title, m('{id} · {mode}', { id: n.id, mode: n.mode }), [
    steps(flow, stage),
    facts('Notice', [['Mandi', link(db.M[n.mandiId].name, '#/mandi/' + n.mandiId)], ['Status', status(n.status)], ['Opens', date(n.opens)], ['Closes', date(n.closes)], n.mode === 'Lottery' && ['Application fee', inr(n.fee)],
      ['Reservation', m('SHG {a}%, Women {b}%, Farmer/FPO {c}%', { a: db.s.settings['allotment.quotaSHG'], b: db.s.settings['allotment.quotaWomen'], c: db.s.settings['allotment.quotaFarmerFPO'] })], n.seed && ['Draw seed (for audit)', n.seed]]),
    buttons([
      user.role === 'SA' && n.status === 'Pending approval' && act('Approve and publish', 'publishNotice', { id }, { confirm: true }),
      n.mode === 'Lottery' && n.status === 'Published' && apps.some(a => a.scrutiny === 'Pending') && act('Mark all pending as eligible', 'scrutiniseAll', { id }, { confirm: true, ghost: true }),
      n.mode === 'Lottery' && n.status === 'Published' && act('Run lottery draw', 'runLottery', { id }, { confirm: true }),
      au && { label: 'Open auction', href: '#/auction/' + au.id }
    ]),
    table('Stalls in this notice', ['Stall', 'Size (sq ft)', 'Base rent'], n.stalls.map(s => [aLink(db.A[s]), db.A[s].size, inr(db.A[s].baseRent)])),
    n.mode === 'Lottery' && table(n.status === 'Closed' ? 'Draw results' : 'Applications', ['Application', 'Applicant', 'Category', 'Stall', 'Scrutiny', 'Result', 'Actions'],
      apps.map(a => [link(a.id, '#/application/' + a.id), a.name, a.category, a.stall, status(a.scrutiny), a.result ? status(a.result) : '—',
        n.status === 'Published' ? actions(act('Eligible', 'scrutinise', { id: a.id, decision: 'Eligible' }), act('Ineligible', 'scrutinise', { id: a.id, decision: 'Ineligible' }, { ghost: true, prompt: ['reason', 'Reason'] })) : '—']), { export: true, empty: 'No applications yet.' })
  ], [['Vacancies', '#/allotment'], [n.id]]);
}

function auctions(c) {
  const { db, sc } = c;
  return page('e-Auctions', 'Reserve price, live bids and results', [
    table('Auctions', ['Auction', 'Stall', 'Reserve price', 'Highest bid', 'Bids', 'Status'],
      db.s.auctions.filter(a => sc.hasAsset(a.assetId)).map(a => [link(a.id, '#/auction/' + a.id), a.assetId, inr(a.reserve), a.bids[0] ? inr(a.bids[0].amount) : '—', a.bids.length, status(a.status)]), { empty: 'No auctions.' })
  ]);
}

/** shared by officers and bidders; bidders see masked IDs and no internal data */
function auction(c, id) {
  const { db, sc, user } = c;
  const au = db.s.auctions.find(a => a.id === id);
  const bidder = user.role === 'APP';
  if (!au || (!bidder && !sc.hasAsset(au.assetId))) outside();
  const a = db.A[au.assetId], x = db.M[a.mandiId], s = db.s.settings;
  const price = db.reserve(a);
  const live = au.status === 'Live';
  const emd = au.emd && au.emd[user.id];
  const top = au.bids[0];
  const minimum = top ? top.amount + s['auction.minIncrement'] : au.reserve;
  const mask = who => who === user.id ? 'You' : m('Bidder ••{n}', { n: who.slice(-3) });
  return page(m('e-Auction for {id}', { id: a.id }), x.name, [
    kpis([['Reserve price', inr(au.reserve)], ['Highest bid', top ? inr(top.amount) : '—'], ['Status', au.status], live && ['Time left', { countdown: au.endsAt }]]),
    facts('Stall', [['Size (sq ft)', a.size], ['Corner / prime', a.corner ? 'Yes' : 'No'], ['Mandi', x.name], ['EMD', inr(Math.round(au.reserve * 12 * s['auction.emdPct'] / 100))]]),
    !bidder && facts('How the reserve price is computed', [['Average rent of comparable stalls', inr(price.avg)], ['Markup', s['auction.markupPct'] + '%'], ['Corner premium', a.corner ? s['auction.primePremiumPct'] + '%' : 'Not applicable'], ['Reserve price', inr(price.price)]], { note: 'Sample basis: comparable stalls in the same Mandi stand in for the 5-year legacy average.' }),
    bidder && live && (user.registered ? (emd
      ? row(facts('Your position', [['EMD', chip('Paid', 'green')], ['Standing', top && top.who === user.id ? chip('Leading', 'green') : top ? chip('Outbid', 'red') : 'No bids yet']]),
        form('Place a bid', 'bid', [field('amount', 'Bid amount (₹ per month)', 'number', { value: minimum })], { args: { id }, submit: 'Place bid', confirm: true }))
      : buttons([act('Pay EMD (demo)', 'payEmd', { id }, { confirm: true })])) : buttons([{ label: 'Complete profile to bid', href: '#/profile' }])),
    !bidder && live && buttons([act('Close auction now (demo)', 'closeAuction', { id }, { confirm: true })]),
    !live && facts('Result', [['Winner', au.winner ? mask(au.winner) : 'No bids received'], top && ['Winning bid', inr(top.amount)]]),
    table('Bid history', ['Bidder', 'Amount'], au.bids.map(b => [mask(b.who), inr(b.amount)]), { empty: 'No bids yet.' }),
    !bidder && au.emd && table('EMD', ['Bidder', 'Amount', 'Status'], Object.entries(au.emd).map(([who, e]) => [mask(who), inr(e.amount), status(e.status)]))
  ]);
}

function repair(c) {
  const { db, sc } = c;
  const flagged = sc.assets.filter(a => a.unbid >= db.s.settings['allotment.unbidRoundsForRepair']);
  return page('Repair priority', 'Stalls with no takers over repeated rounds', [
    buttons([{ label: 'Vacancies', href: '#/allotment' }]),
    table('Engineering report', ['Stall', 'Mandi', 'Unbid rounds', 'Condition', 'Last photo'],
      flagged.map(a => [aLink(a), db.M[a.mandiId].name, a.unbid, 'Needs repair', date(a.lastPhoto)]), { export: true, empty: 'No stalls are flagged.' })
  ]);
}

module.exports = { rent, renewals, import: importPage, photos, encroachments, encroachment, vacantland, vacantForm, risk, notices, allotment, notice, auction, repair };
