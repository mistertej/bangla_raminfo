// Reports, messages, settings, users, audit log, roadmap, phase plan, notifications.
const { days, date, inr, money } = require('../db');
const { STEPS } = require('../actions');
const ui = require('../ui');
const { m, link, chip, status, table, facts, list, buttons, kpis, tabs, act, actions, form, field, select, page, text } = ui;
const { Fail } = require('../actions');
const { ROLE_NAMES, isFor, canOpen } = require('../policy');

// id -> [title, columns, rows(c)]
const held = c => c.sc.assets.filter(a => a.occupantId);
const mn = (c, a) => c.db.M[a.mandiId].name;
const REPORTS = {
  assets: ['Asset register', ['Stall', 'Mandi', 'Type', 'Size (sq ft)', 'Status'], c => c.sc.assets.map(a => [a.id, mn(c, a), a.type, a.size, a.status])],
  occupancy: ['Occupancy', ['Mandi', 'Assets', 'Occupied', 'Occupancy'], c => c.sc.mandis.map(x => { const s = c.db.stats(c.db.byMandi[x.id] || []); return [x.name, s.total, s.occupied, s.occPct + '%']; })],
  vacancy: ['Vacancy', ['Stall', 'Mandi', 'Base rent'], c => c.sc.assets.filter(a => a.status === 'Vacant').map(a => [a.id, mn(c, a), inr(a.baseRent)])],
  dcb: ['Demand, collection and balance', ['Mandi', 'Demand', 'Collected', 'Balance'], c => c.sc.mandis.map(x => { const s = c.db.stats(c.db.byMandi[x.id] || []); return [x.name, inr(s.demand), inr(s.collected), inr(s.outstanding)]; })],
  defaulters: ['Defaulters', ['Stall', 'Occupant', 'Months', 'Amount'], c => held(c).filter(a => a.overdue).map(a => [a.id, c.db.O[a.occupantId].name, a.overdue, inr(a.rent * a.overdue)])],
  renewals: ['Renewals due', ['Stall', 'Occupant', 'Tenure ends'], c => held(c).filter(a => days(a.tenureEnd) <= 90).map(a => [a.id, c.db.O[a.occupantId].name, date(a.tenureEnd)])],
  licences: ['Licence expiry', ['Licence no.', 'Stall', 'Valid till'], c => held(c).filter(a => days(a.licenceValid) <= 90).map(a => [a.licenceNo, a.id, date(a.licenceValid)])],
  encroachment: ['Encroachment cases', ['Case', 'Stall', 'Type', 'Status'], c => c.db.s.cases.filter(k => c.sc.hasAsset(k.assetId)).map(k => [k.id, k.assetId, k.type, k.status])],
  photos: ['Photo compliance', ['Stall', 'Mandi', 'Photo due'], c => c.sc.assets.filter(a => days(a.photoDue) < 0).map(a => [a.id, mn(c, a), date(a.photoDue)])],
  concentration: ['Lease concentration by category', ['Occupant', 'Category', 'Stalls held'], c => c.sc.occupants.map(o => [o.name, o.category, c.sc.held(o.id).length]).filter(r => r[2] > 1).sort((a, b) => b[2] - a[2])],
  harmonisation: ['Rent harmonisation', ['Stall', 'Mandi', 'Rate per sq ft'], c => held(c).map(a => [a.id, mn(c, a), '₹' + (a.rent / a.size).toFixed(1)])],
  repair: ['Unbid and repair priority', ['Stall', 'Mandi', 'Unbid rounds'], c => c.sc.assets.filter(a => a.unbid).map(a => [a.id, mn(c, a), a.unbid])],
  penalties: ['Penalties and waivers', ['Notice', 'Stall', 'Type', 'Amount', 'Status', 'Waiver reason'], c => c.db.s.notices.filter(n => c.sc.hasAsset(n.assetId)).map(n => [n.id, n.assetId, n.type, inr(n.amount), n.status, n.waiverReason || '—'])],
  audit: ['Audit trail', ['When', 'User', 'Action', 'Record', 'Detail'], c => auditRows(c)]
};

function reports(c) {
  const s = c.db.stats(c.sc.assets);
  return page('Reports & Analytics', 'View, export to spreadsheet (CSV) or print to PDF', [
    kpis([['Total assets', s.total.toLocaleString('en-IN')], ['Occupancy', s.occPct + '%'], ['Collection', s.colPct + '%'], ['Outstanding dues', money(s.outstanding)]]),
    { type: 'cards', items: Object.entries(REPORTS).map(([id, [title]]) => ({ title, href: '#/report/' + id })) }
  ]);
}
function report(c, id) {
  if (!Object.hasOwn(REPORTS, id)) throw new Fail(404, 'Record not found.');
  const [title, cols, rows] = REPORTS[id];
  return page(title, 'Report', [
    buttons([{ label: 'Print / save as PDF', print: true }]),
    table(title, cols, rows(c), { export: true, report: id, empty: 'No records found.' })
  ], [['Reports & Analytics', '#/reports'], [title]]);
}

const auditList = c => c.db.s.audit.filter(e => c.user.role !== 'DO' || e.districtId === c.user.districtId);
const auditRows = c => auditList(c).slice(0, 500).map(e => [date(e.at) + ' ' + e.at.slice(11, 16) + ' UTC', e.user, ROLE_NAMES[e.role] || e.role, e.action, e.entity + ' ' + e.entityId, e.detail || '—']);
function audit(c) {
  return page('Audit Trail', c.user.role === 'DO' ? 'Actions in your district' : 'Who did what, and when', [
    table('Audit trail', ['When', 'User', 'Role', 'Action', 'Record', 'Detail'], auditRows(c), { export: true, filter: true, empty: 'No actions recorded yet.' })
  ]);
}

function messageSections(c) {
  const { db, sc, user } = c;
  const requests = db.s.requests.filter(r => sc.hasAsset(r.assetId));
  return [
    table('Occupant requests', ['Request', 'Stall', 'Occupant', 'Type', 'Message', 'Date', 'Status', 'Actions'],
      requests.map(r => [r.id, link(r.assetId, '#/asset/' + r.assetId), db.O[r.occupantId] ? db.O[r.occupantId].name : '—', r.type, r.text, date(r.at), status(r.status),
        r.status === 'Open' ? actions(act('Reply and close', 'replyRequest', { id: r.id }, { prompt: ['reply', 'Reply'] })) : r.reply]), { empty: 'No requests.' }),
    form('Send a broadcast message (demo SMS)', 'broadcast', [
      select('audience', 'Audience', ['All occupants', 'Occupants of one Mandi', ...(user.role === 'SA' ? ['All applicants'] : [])]),
      select('mandiId', 'Mandi', sc.mandis.map(x => [x.id, x.name]), { required: false }),
      field('message', 'Message (up to 160 characters)', 'textarea', { max: 160 })
    ], { submit: 'Send', confirm: true }),
    table('Outbox (simulated)', ['When', 'To', 'Channel', 'Message'],
      db.s.outbox.filter(o => user.role === 'SA' || o.districtId === user.districtId).slice(0, 100).map(o => [date(o.at), o.audience, o.channel, o.text]), { empty: 'Nothing sent yet.' })
  ];
}
const messages = c => page('Messages & requests', 'Occupant requests and broadcast messages', messageSections(c));

const GROUPS = [['Approval workflows', 'approval.'], ['Rent', 'rent.'], ['Renewal', 'renewal.'], ['Photos and geofence', 'photo.'], ['Geofence', 'geo.'], ['Risk', 'risk.'], ['Penalties', 'penalty.'], ['Alerts', 'alert.'], ['e-Auction', 'auction.'], ['Allotment', 'allotment.'], ['Performance', 'performance.'], ['Category rule', 'category.']];
function settings(c) {
  const s = c.db.s.settings, edit = c.user.role === 'SA';
  const sections = GROUPS.map(([title, prefix]) => {
    const keys = Object.keys(s).filter(k => k.startsWith(prefix));
    const show = v => typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v;
    return edit
      ? form(title, 'saveSettings', keys.map(k => typeof s[k] === 'boolean' ? select(k, 'set.' + k, ['Yes', 'No'], { value: show(s[k]) }) : field(k, 'set.' + k, 'number', { value: s[k] })), { collapsed: true })
      : facts(title, keys.map(k => ['set.' + k, show(s[k])]));
  });
  const accounts = c.sc.money && table('District collection accounts', ['District', 'Account'], c.sc.districts.map(d => [d.name, 'RMC ' + d.name + ' collection account']));
  const penalties = table('Penalty master', ['Offence', 'Basis', 'Value', 'Action'],
    c.db.s.penaltyMaster.map(x => [x.offence, x.basis, x.key ? s[x.key] : x.value, x.action]));
  const penaltyForm = edit && form('Add or change a penalty', 'savePenalty', [field('offence', 'Offence'), select('basis', 'Basis', ['Amount', 'Percent per month']), field('value', 'Value', 'number'), select('action', 'Action', STEPS)], { collapsed: true });
  const types = table('Market types', ['Market type', 'Mandis'], c.db.s.marketTypes.map(v => [v, c.sc.mandis.filter(x => x.type === v).length]));
  const typeForm = edit && form('Add a market type', 'addMarketType', [field('name', 'Market type')], { collapsed: true });
  const pick = (...names) => GROUPS.map(([t], i) => names.includes(t) ? sections[i] : null).filter(Boolean);
  return page('Settings & Rules', edit ? 'The Department defines the rules, the system enforces them. All values are samples.' : 'Read only. All values are samples.', [tabs([
    ['Approvals', ...pick('Approval workflows')], ['Rent and renewal', ...pick('Rent', 'Renewal', 'Alerts')], ['Photos and geofence', ...pick('Photos and geofence', 'Geofence')],
    ['Risk and penalties', ...pick('Risk', 'Penalties'), penalties, penaltyForm], ['Market types', types, typeForm], ['Allotment and auction', ...pick('e-Auction', 'Allotment')],
    ['Performance', ...pick('Performance', 'Category rule')], accounts && ['Accounts', accounts]
  ])]);
}

function roadmapSections(c) {
  const s = c.db.stats(c.sc.assets);
  return [
    ui.text('Preview of future intelligence features. Figures are illustrative, not predictions.'),
    { type: 'cards', items: [
      { title: 'Default prediction', tag: 'Roadmap', text: 'Flag occupants likely to miss payments.' },
      { title: 'Rent harmonisation recommendations', tag: 'Roadmap', text: 'Suggest fair rent bands by district and trade.' },
      { title: 'Mandi ranking trend', tag: 'Roadmap', text: 'Track category A, B and C movement over time.' },
      { title: 'AI encroachment detection', tag: 'Roadmap', text: 'Compare satellite images before and after.' },
      { title: 'Drone survey scheduling', tag: 'Roadmap', text: 'Plan periodic aerial surveys.' },
      { title: 'State command centre', tag: 'Roadmap', text: 'Wall view of key figures.' },
      { title: 'Links to other systems', tag: 'Roadmap', text: 'Sufal Bangla outlets and mandi transaction systems.' }
    ] },
    { type: 'simulator', title: 'Policy simulator (illustrative)', base: s.collected }
  ];
}
const roadmap = c => page('Roadmap', 'Future intelligence features', roadmapSections(c));

function phases(c) {
  const plan = [
    { type: 'cards', items: [
      { tag: 'Current focus', title: 'Digital Asset Registry', text: 'Know every asset, every occupant, every rupee, on one map', list: ['Asset & Mandi registry', 'Occupant, licence & eKYC', 'Geo-tagged photos & GIS view', 'Rent, dues & alerts', 'Dashboards, roles & audit trail'] },
      { tag: 'Roadmap', title: 'Digital Allotment & Revenue Control', text: 'Allot transparently, collect online, enforce fairly', list: ['Online applications & lottery', 'e-Auction & digital agreements', 'Online rent & reconciliation', 'Risk, penalties & notices', 'Occupant self-service & geofencing'] },
      { tag: 'Roadmap', title: 'Intelligent Asset Governance', text: 'Move from visibility to prediction and optimisation', list: ['Occupancy & demand intelligence', 'Revenue forecasting', 'Geo & encroachment intelligence', 'AI recommendations & policy simulation', 'State command & control centre'] }
    ] },
    text('DIGITISE → CONTROL → OPTIMISE')
  ];
  return page('Phase Plan & Roadmap', 'Rollout labels only. Register every asset. Control every allotment. Optimise every rupee.', [
    tabs([['Phase plan', ...plan], canOpen(c.user, 'roadmap') && ['Roadmap', ...roadmapSections(c)]])
  ]);
}

/** where a notification leads: only to a screen and record this user may open */
function target(c, n) {
  const k = n.text.k, p = n.text.p || {}, { user, sc } = c;
  const to = (name, arg) => canOpen(user, name) ? '#/' + name + (arg ? '/' + arg : '') : undefined;
  if (user.role === 'OCC') return k.startsWith('Payment') ? '#/receipts' : /rent of|renewed/.test(k) ? '#/renew' : /rent/.test(k) ? '#/pay' : /expires/.test(k) ? '#/documents' : /request/.test(k) ? '#/requests' : '#/mynotices';
  if (user.role === 'APP') return /notice published/.test(k) ? '#/vacancies' : '#/results';
  if (/Import batch/.test(k)) return to('import');
  if (/waiver/.test(k)) return to('risk');
  if (/Field photos/.test(k)) return to('photos');
  if (/Vacant space/.test(k)) return to('vacantland');
  if (/application received|Allotment notice/.test(k)) return to('notice', p.id);
  if (/request for/.test(k)) return to('messages');
  if (p.id && sc.hasAsset(p.id)) return /rejected\. Please capture/.test(k) && to('capture', p.id) || to('asset', p.id);
  return undefined;
}
function notifications(c) {
  const mine = c.db.s.notifications.filter(n => isFor(n, c.user));
  return page('Notifications', 'Messages addressed to you', [
    mine.some(n => !n.read.includes(c.user.id)) && buttons([act('Mark all as read', 'markRead')]),
    list('Inbox', mine.slice(0, 100).map(n => ({ t: n.text, sub: date(n.at), tone: n.read.includes(c.user.id) ? 'grey' : 'blue', href: target(c, n) })), 'No notifications.')
  ]);
}

module.exports = { reports, report, audit, messages, messageSections, settings, roadmap, phases, notifications };
