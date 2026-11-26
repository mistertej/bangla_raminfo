// Admin Panel screens that organise existing records under the module structure.
const path = require('path');
const { TODAY, days, date, inr, money } = require('../db');
const ui = require('../ui');
const { m, link, chip, status, kpis, table, facts, list, buttons, tabs, steps, text, act, actions, form, field, select, page } = ui;
const { Fail } = require('../actions');
const { MODULES, ACTION_LABELS, ROLE_NAMES, INTERNAL_ROLES, ADMIN_MENU, canOpen } = require('../policy');

const outside = () => { throw new Fail(403, 'This record is outside your access.'); };
const aLink = a => link(a.id, '#/asset/' + a.id);
const mLink = (c, id) => link(c.db.M[id].name, '#/mandi/' + id);
const oLink = (c, id) => id && c.db.O[id] ? link(c.db.O[id].name, '#/occupant/' + id) : '—';

function mandimanage(c) {
  const { db, sc, user } = c;
  return page('Mandi Management', 'The master record of every market: codes, type, category, officer and location', [
    table('Mandi records', ['Code', 'Mandi', 'District', 'Market type', 'Category', 'Contact officer', 'Stalls', 'Location'],
      sc.mandis.map(x => [x.id, link(x.name, '#/mandi/' + x.id), db.D[x.districtId].name, x.type, x.category, x.officer || '—', (db.byMandi[x.id] || []).length, x.lat.toFixed(4) + ', ' + x.lng.toFixed(4)]), { export: true }),
    user.role === 'SA' && form('Add a Mandi', 'addMandi', [
      select('districtId', 'District', db.s.districts.map(x => [x.id, x.name])), field('name', 'Mandi name'),
      select('type', 'Market type', db.s.marketTypes),
      field('lat', 'Latitude', 'number'), field('lng', 'Longitude', 'number'), field('officer', 'Contact officer', 'text', { required: false })
    ], { collapsed: true }),
    text('Open a Mandi to edit its contact officer or add stalls.')
  ]);
}

function assets(c) {
  const { db, sc } = c;
  return page('Asset & Stall Registry', m('{n} shops, stalls and godowns', { n: sc.assets.length.toLocaleString('en-IN') }), [
    table('Asset register', ['Stall', 'Mandi', 'District', 'Type', 'Size (sq ft)', 'Status', 'Occupant', ...(sc.money ? ['Rent / month'] : [])],
      sc.assets.map(a => [aLink(a), db.M[a.mandiId].name, db.D[a.districtId].name, a.type, a.size, status(a.status), a.occupantId ? db.O[a.occupantId].name : '—', ...(sc.money ? [a.rent ? inr(a.rent) : '—'] : [])]), { export: sc.money })
  ]);
}

function dues(c) {
  const { db, sc } = c;
  const s = db.stats(sc.assets);
  const late = sc.assets.filter(a => a.overdue).sort((a, b) => b.rent * b.overdue - a.rent * a.overdue);
  const ageing = [['1 month', 1, 1], ['2 months', 2, 2], ['3 months', 3, 3], ['Over 3 months', 4, 999]].map(([label, lo, hi]) => {
    const x = late.filter(a => a.overdue >= lo && a.overdue <= hi);
    return [label, x.length, inr(x.reduce((t, a) => t + a.rent * a.overdue, 0))];
  });
  return page('Dues & Outstanding', 'Who has not paid, how much and for how long', [
    kpis([['Outstanding dues', money(s.outstanding)], ['Defaulters', late.length], ['Over 3 months', late.filter(a => a.overdue > 3).length]]),
    table('Ageing of dues', ['Overdue by', 'Stalls', 'Amount'], ageing),
    table('Defaulters', ['Stall', 'Occupant', 'Mandi', 'Months', 'Amount due'], late.map(a => [aLink(a), oLink(c, a.occupantId), db.M[a.mandiId].name, a.overdue, inr(a.rent * a.overdue)]), { export: true })
  ]);
}

function allreceipts(c) {
  const { db, sc } = c;
  const rent = db.s.payments.filter(p => sc.hasAsset(p.assetId));
  const fees = db.s.applications.filter(a => a.paidAt && sc.hasAsset(a.stall));
  return page('Receipts', 'Every payment received through this system (demo)', [
    tabs([
      ['Rent receipts', table('Rent receipts', ['Receipt', 'Date', 'Occupant', 'Stall', 'Amount', 'Mode', 'Credited to'],
        rent.map(p => [link(p.id, '#/document/receipt.' + p.id), date(p.at), db.O[p.occupantId] ? db.O[p.occupantId].name : '—', p.assetId, inr(p.amount), p.mode, p.account]), { export: true, empty: 'No payments recorded in this demo yet.' })],
      ['Application fees', table('Application fees', ['Receipt', 'Date', 'Applicant', 'Notice', 'Amount'],
        fees.map(a => [link('FEE-' + a.id, '#/document/fee.' + a.id), date(a.paidAt), a.name, a.noticeId, inr(a.fee || 0)]), { export: true, empty: 'No application fees yet.' })]
    ])
  ]);
}

const appsInScope = c => c.db.s.applications.filter(a => { const n = c.db.s.allotNotices.find(x => x.id === a.noticeId); return n && c.sc.hasMandi(n.mandiId); });
const stage = a => a.signed ? 'Allotted' : a.result === 'Won' ? 'Awaiting e-sign' : a.result || (a.scrutiny === 'Pending' ? 'Under scrutiny' : a.scrutiny);

function applications(c) {
  const { db } = c;
  const rows = appsInScope(c);
  return page('Applications', 'Check each application before the lottery draw', [
    kpis([['Applications', rows.length], ['Under scrutiny', rows.filter(a => a.scrutiny === 'Pending' && !a.result).length], ['Eligible', rows.filter(a => a.scrutiny === 'Eligible').length], ['Allotted', rows.filter(a => a.signed).length]]),
    table('All applications', ['Application', 'Applicant', 'Category', 'Notice', 'Stall', 'Mandi', 'Stage', 'Actions'],
      rows.map(a => {
        const n = db.s.allotNotices.find(x => x.id === a.noticeId);
        return [link(a.id, '#/application/' + a.id), a.name, a.category, link(n.id, '#/notice/' + n.id), a.stall, db.M[n.mandiId].name, status(stage(a)),
          n.status === 'Published' ? actions(act('Eligible', 'scrutinise', { id: a.id, decision: 'Eligible' }), act('Ineligible', 'scrutinise', { id: a.id, decision: 'Ineligible' }, { ghost: true, prompt: ['reason', 'Reason'] })) : '—'];
      }), { export: true, empty: 'No applications yet.' })
  ]);
}

function application(c, id) {
  const a = appsInScope(c).find(x => x.id === id) || outside();
  const { db } = c;
  const n = db.s.allotNotices.find(x => x.id === a.noticeId);
  const files = db.s.files.filter(f => f.applicationId === id);
  const done = a.signed ? 4 : a.result ? 3 : a.scrutiny !== 'Pending' ? 2 : 1;
  return page(m('Application {id}', { id: a.id }), a.name, [
    buttons([
      n.status === 'Published' && act('Eligible', 'scrutinise', { id, decision: 'Eligible' }),
      n.status === 'Published' && act('Ineligible', 'scrutinise', { id, decision: 'Ineligible' }, { ghost: true, prompt: ['reason', 'Reason'] }),
      { label: 'Open notice', href: '#/notice/' + n.id }
    ]),
    steps(['Submitted', 'Scrutiny', 'Draw', 'e-Sign'], done),
    facts('Application', [['Applicant', a.name], ['Category', a.category], ['Business', a.business || '—'], ['Trade', a.trade || '—'], ['Address', a.address || '—'], ['Stall', aLink(db.A[a.stall])], ['Notice', n.title], ['Submitted on', date(a.at)], ['Stage', status(stage(a))], a.reason && ['Reason', a.reason], a.paidAt && ['Application fee', inr(a.fee)]]),
    table('Documents', ['Type', 'File', 'Size'], files.map(f => [f.type, link(f.name, '/api/file?id=' + f.id), Math.ceil(f.size / 1024) + ' KB']), { empty: 'No documents attached.' })
  ], [['Applications', '#/applications'], [a.id]]);
}

function auctions(c) {
  const { db, sc } = c;
  const lotteries = db.s.allotNotices.filter(n => n.mode === 'Lottery' && sc.hasMandi(n.mandiId));
  return page('Lottery & E-Auction', 'Run public draws and live auctions', [
    tabs([
      ['Lottery draws', table('Lottery notices', ['Notice', 'Title', 'Stalls', 'Applications', 'Closes', 'Draw seed', 'Status', 'Actions'],
        lotteries.map(n => [link(n.id, '#/notice/' + n.id), n.title, n.stalls.length, db.s.applications.filter(a => a.noticeId === n.id).length, date(n.closes), n.seed || '—', status(n.status),
          n.status === 'Published' ? actions(act('Run lottery draw', 'runLottery', { id: n.id }, { confirm: true })) : '—']), { empty: 'No notices yet.' })],
      ['e-Auctions', table('Auctions', ['Auction', 'Stall', 'Reserve price', 'Highest bid', 'Bids', 'Status'],
        db.s.auctions.filter(a => sc.hasAsset(a.assetId)).map(a => [link(a.id, '#/auction/' + a.id), a.assetId, inr(a.reserve), a.bids[0] ? inr(a.bids[0].amount) : '—', a.bids.length, status(a.status)]), { empty: 'No auctions.' })]
    ])
  ]);
}

/** Google Street View: a link that needs no key, and the embedded panorama when GOOGLE_MAPS_KEY is set */
function streetView(x) {
  const at = x.lat.toFixed(6) + ',' + x.lng.toFixed(6), key = process.env.GOOGLE_MAPS_KEY;
  return [
    text('Street View imagery comes from Google and may not exist at this spot. Mandi locations are sample points, not surveyed coordinates.'),
    key && { type: 'panorama', title: 'Street View panorama', src: 'https://www.google.com/maps/embed/v1/streetview?key=' + encodeURIComponent(key) + '&location=' + at },
    buttons([{ label: 'Open in Google Street View', external: 'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=' + at }])
  ].filter(Boolean);
}

/** the lanes of a Mandi for the 360° view: blocks face each other in pairs */
function tour(c, mandiId) {
  const { db, sc } = c;
  const stalls = db.byMandi[mandiId] || [];
  const blocks = [...new Set(stalls.map(a => a.block))].sort();
  const view = a => {
    const o = a.occupantId && db.O[a.occupantId];
    const cls = a.status === 'Encroached' ? 'encroached' : a.status === 'Under repair' ? 'repair' : a.status === 'Vacant' ? 'vacant' : sc.money && a.overdue ? 'overdue' : 'occupied';
    return { id: a.id, label: a.block + '-' + a.no, cls, state: a.status, href: '#/asset/' + a.id,
      facts: [['Status', a.status], ['Size (sq ft)', a.size], ['Occupant', o ? o.name : '—'], ['Trade', a.trade || '—'],
        ...(o && sc.money ? [['Monthly rent', inr(a.rent)], ['Months overdue', a.overdue || '—']] : [])] };
  };
  const side = b => stalls.filter(a => a.block === b).sort((p, q) => p.no - q.no).slice(0, 14).map(view);
  const lanes = [];
  for (let i = 0; i < blocks.length; i += 2) {
    const pair = blocks.slice(i, i + 2);
    lanes.push({ name: m(pair.length > 1 ? 'Blocks {a} and {b}' : 'Block {a}', { a: pair[0], b: pair[1] }), left: side(pair[0]), right: pair[1] ? side(pair[1]) : [] });
  }
  return lanes.length > 0 && { type: 'tour', title: 'Walk through the lane', lanes };
}

function street(c, id) {
  const { db, sc } = c;
  if (!id) return page('Mandi 360° View', 'Choose a Mandi', [
    table('Mandis', ['Mandi', 'District', '360° capture', 'Actions'], sc.mandis.map(x => [mLink(c, x.id), db.D[x.districtId].name, chip('Sample view', 'amber'), link('Open 360° view', '#/street/' + x.id)]))
  ]);
  if (!sc.hasMandi(id)) outside();
  return page('Mandi 360° View', db.M[id].name, [
    tour(c, id),
    ...streetView(db.M[id]),
    table('Stalls in this Mandi', ['Stall', 'Status'], (db.byMandi[id] || []).map(a => [aLink(a), status(a.status)]))
  ], [['Mandi 360° View', '#/street'], [db.M[id].name]]);
}

// ---------- users and roles ----------
const templateOf = (db, u) => u.roleId ? (db.s.roles.find(r => r.id === u.roleId) || {}).name || '—' : ROLE_NAMES[u.role];
const roleOptions = db => [...INTERNAL_ROLES.map(r => [r, ROLE_NAMES[r]]), ...db.s.roles.map(r => [r.id, r.name])];

function users(c) {
  const { db, user } = c;
  const own = u => user.role !== 'DO' || u.districtId === user.districtId;
  const internal = db.s.users.filter(u => INTERNAL_ROLES.includes(u.role) && own(u));
  const portal = db.s.users.filter(u => !INTERNAL_ROLES.includes(u.role));
  const state = u => u.invite ? chip('Invited', 'amber') : status(u.active ? 'Active' : 'Closed');
  return page('User Management', user.role === 'SA' ? 'Invite staff, give them a role and a data scope, and switch accounts on or off' : 'Read only', [
    tabs([
      ['Department users', table('Department users', ['Name', 'Mobile', 'Role', 'District', 'Assigned Mandis', 'Status', 'Actions'],
        internal.map(u => [u.name, u.mobile || '—', templateOf(db, u), u.districtId ? db.D[u.districtId].name : 'All districts', u.mandis ? u.mandis.join(', ') : '—', state(u),
          u.id === user.id ? '—' : actions(
            u.invite ? act('Get access link', 'inviteLink', { id: u.id }) : act(u.active ? 'Deactivate' : 'Activate', 'toggleUser', { id: u.id }, { ghost: true, confirm: true }),
            act('Change role', 'setUserRole', { id: u.id }, { ghost: true, choose: ['roleKey', 'Role', roleOptions(db).filter(([k]) => ['DO', 'FO'].includes((db.s.roles.find(r => r.id === k) || { template: k }).template) ? !!u.districtId : true)] }))]), { export: true }),
      form('Invite a user', 'addUser', [
        field('name', 'Name'), field('mobile', 'Mobile (10 digits)'),
        select('roleKey', 'Role', roleOptions(db)),
        select('districtId', 'District', [['', '—'], ...db.s.districts.map(d => [d.id, d.name])], { required: false }),
        field('mandis', 'Assigned Mandis (field officer)', 'multi', { required: false, options: db.s.mandis.map(x => [x.id, x.id]) })
      ], { submit: 'Send invitation' })],
      user.role !== 'DO' && ['Applicants and occupants', table('Portal accounts', ['Name', 'Mobile', 'Role', 'Status', 'Actions'],
        portal.map(u => [u.name, u.mobile || '—', ROLE_NAMES[u.role], state(u), actions(act(u.active ? 'Deactivate' : 'Activate', 'toggleUser', { id: u.id }, { ghost: true, confirm: true }))]))]
    ])
  ]);
}

const moduleRows = template => Object.entries(MODULES).filter(([, [, pages]]) => pages.some(p => require('../policy').PAGES[p].includes(template)));
const templateActions = (template, names) => names.filter(a => require('../actions').allows(template, a));

function roles(c) {
  const { db } = c;
  const count = pred => db.s.users.filter(pred).length;
  return page('Role & Permission Management', 'The seven personas are the starting templates. Custom roles can only narrow a template, never exceed it.', [
    table('Role templates', ['Role', 'Data scope', 'Users', 'Permissions'],
      ['SA', 'DO', 'FO', 'AUD', 'OCC', 'APP'].map(r => [ROLE_NAMES[r], { SA: 'All districts', DO: 'Own district', FO: 'Assigned Mandis', AUD: 'All districts', OCC: 'Own stalls', APP: 'Public vacancies' }[r],
        count(u => u.role === r && !u.roleId), INTERNAL_ROLES.includes(r) ? link('View permissions', '#/role/' + r) : 'Applicant and occupant portal'])),
    table('Custom roles', ['Role', 'Based on', 'Modules', 'Actions allowed', 'Users', 'Permissions'],
      db.s.roles.map(r => [r.name, ROLE_NAMES[r.template], r.modules.length, r.actions.length, count(u => u.roleId === r.id), link('Edit permissions', '#/role/' + r.id)]), { empty: 'No custom roles yet. Create one below.' }),
    form('Create a custom role', 'createRole', [field('name', 'Role name'), select('template', 'Based on', INTERNAL_ROLES.map(r => [r, ROLE_NAMES[r]]))], { submit: 'Create role' })
  ]);
}

function role(c, id) {
  const { db } = c;
  const custom = db.s.roles.find(r => r.id === id);
  const template = custom ? custom.template : INTERNAL_ROLES.includes(id) ? id : null;
  if (!template) throw new Fail(404, 'Record not found.');
  const chosenModules = new Set(custom ? custom.modules : moduleRows(template).map(([k]) => k));
  const chosenActions = new Set(custom ? custom.actions : moduleRows(template).flatMap(([, [, , a]]) => templateActions(template, a)));
  return page(custom ? custom.name : ROLE_NAMES[template], custom ? m('Custom role based on {t}', { t: ROLE_NAMES[template] }) : 'Built-in template (read only)', [
    custom && buttons([act('Delete role', 'deleteRole', { id }, { ghost: true, confirm: true })]),
    {
      type: 'permissions', title: 'Module and action permissions', action: custom ? 'saveRole' : '', args: { id },
      modules: moduleRows(template).map(([key, [label, , acts]]) => ({ key, label, on: chosenModules.has(key), actions: templateActions(template, acts).map(a => ({ key: a, label: ACTION_LABELS[a] || a, on: chosenActions.has(a) })) }))
    }
  ], [['Role & Permission Management', '#/roles'], [custom ? custom.name : ROLE_NAMES[template]]]);
}

module.exports = { mandimanage, assets, dues, allreceipts, applications, application, auctions, street, users, roles, role };
