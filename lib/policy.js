// The single place that says who may open what, see what, and do what.
const ALL_INTERNAL = ['SEC', 'SA', 'DO', 'FO', 'AUD'];
const INTERNAL_ROLES = ALL_INTERNAL;
const PORTAL_ROLES = ['OCC', 'APP'];

const ROLE_NAMES = {
  SEC: 'Secretary', SA: 'State Admin', DO: 'District Officer', FO: 'Field Officer',
  AUD: 'Auditor', OCC: 'Occupant', APP: 'Applicant'
};
const LANDING = { SEC: 'dashboard', SA: 'dashboard', DO: 'dashboard', FO: 'today', AUD: 'dashboard', OCC: 'home', APP: 'start' };

// page id -> role templates that may open it
const PAGES = {
  dashboard: ['SEC', 'SA', 'DO', 'AUD'], today: ['FO'], map: ALL_INTERNAL, mandis: ALL_INTERNAL, mandi: ALL_INTERNAL,
  mandimanage: ['SA', 'DO'], assets: ALL_INTERNAL, asset: ALL_INTERNAL, occupants: ALL_INTERNAL, occupant: ALL_INTERNAL,
  licences: ['SA', 'DO', 'AUD'], photos: ['SA', 'DO'], vacantland: ['SA', 'DO'], capture: ['FO'], vacant: ['FO'], submitted: ['FO'],
  encroachments: ['SA', 'DO', 'AUD'], encroachment: ['SA', 'DO', 'AUD'],
  rent: ['SEC', 'SA', 'DO', 'AUD'], dues: ['SEC', 'SA', 'DO', 'AUD'], renewals: ['SA', 'DO'], allreceipts: ['SEC', 'SA', 'DO', 'AUD'],
  allotment: ['SA', 'DO'], notice: ['SA', 'DO'], applications: ['SA', 'DO'], application: ['SA', 'DO'],
  auctions: ['SA', 'DO'], auction: ['SA', 'DO', 'APP'], risk: ['SA', 'DO', 'AUD'], notices: ['SA', 'DO', 'AUD'], messages: ['SA', 'DO'],
  repair: ['SA', 'DO'], street: ALL_INTERNAL,
  users: ['SA'], roles: ['SA'], role: ['SA'], reports: ['SEC', 'SA', 'DO', 'AUD'], report: ['SEC', 'SA', 'DO', 'AUD'],
  audit: ['SEC', 'SA', 'DO', 'AUD'], import: ['SA', 'DO'], settings: ['SEC', 'SA', 'DO', 'AUD'], phases: ALL_INTERNAL, roadmap: ['SEC', 'SA'],
  search: ALL_INTERNAL, document: ['SEC', 'SA', 'DO', 'AUD', 'OCC', 'APP'],
  home: ['OCC'], pay: ['OCC'], receipts: ['OCC'], renew: ['OCC'], documents: ['OCC', 'APP'], mynotices: ['OCC'], permit: ['OCC'], requests: ['OCC'],
  start: ['APP'], vacancies: ['APP'], vacancy: ['APP'], apply: ['APP'], myapps: ['APP'], myapp: ['APP'], bidding: ['APP'], results: ['APP'], payments: ['APP'], profile: ['APP'],
  notifications: ['SEC', 'SA', 'DO', 'FO', 'AUD', 'OCC', 'APP']
};

// Permission modules: what a custom role can be given. id -> [label, pages, actions]
const MODULES = {
  dashboard: ['Dashboard', ['dashboard', 'today'], []],
  map: ['GIS Map', ['map'], []],
  mandis: ['Mandi Overview', ['mandis', 'mandi'], []],
  mandimanage: ['Mandi Management', ['mandimanage'], ['addMandi', 'editMandi']],
  assets: ['Asset & Stall Registry', ['assets', 'asset'], ['addStall', 'editAsset', 'vacate', 'linkStalls']],
  occupants: ['Occupant Management', ['occupants', 'occupant'], ['editOccupant']],
  licences: ['Licences & Allotments', ['licences'], ['syncLicences', 'issueLicence']],
  verification: ['Field Verification', ['photos', 'vacantland', 'capture', 'vacant', 'submitted'], ['capture', 'reviewPhoto', 'addVacantLand']],
  encroachments: ['Encroachment Management', ['encroachments', 'encroachment'], ['caseAction']],
  rent: ['Rent & Payments', ['rent'], ['recordPayment']],
  dues: ['Dues & Outstanding', ['dues'], []],
  renewals: ['Renewals & Expiry Alerts', ['renewals'], ['renew', 'renewEligible', 'escalationNotice']],
  allreceipts: ['Receipts', ['allreceipts'], []],
  vacancies: ['Vacancies', ['allotment', 'notice'], ['createAllotNotice', 'publishNotice']],
  applications: ['Applications', ['applications', 'application'], ['scrutinise']],
  lottery: ['Lottery & E-Auction', ['auctions', 'auction'], ['runLottery', 'closeAuction']],
  risk: ['Risk & Enforcement', ['risk'], ['decideNotice', 'waive', 'verifyWaiver']],
  notices: ['Notices & Messaging', ['notices', 'messages'], ['raiseNotice', 'replyRequest', 'broadcast']],
  repair: ['Repair Priority', ['repair'], []],
  street: ['Mandi 360° View', ['street'], []],
  users: ['User Management', ['users'], ['addUser', 'toggleUser', 'inviteLink', 'setUserRole']],
  roles: ['Role & Permission Management', ['roles', 'role'], ['createRole', 'saveRole', 'deleteRole']],
  reports: ['Reports & Analytics', ['reports', 'report'], ['logExport']],
  audit: ['Audit Trail', ['audit'], []],
  import: ['Excel Import', ['import'], ['previewImport', 'commitImport', 'confirmBatch']],
  settings: ['Settings & Rules', ['settings'], ['saveSettings', 'savePenalty', 'addMarketType']],
  phases: ['Phase Plan & Roadmap', ['phases', 'roadmap'], []]
};
const MODULE_OF = {};
Object.entries(MODULES).forEach(([id, [, pages]]) => pages.forEach(p => { MODULE_OF[p] = id; }));
const ACTION_LABELS = {
  addMandi: 'Add a Mandi', editMandi: 'Edit Mandi details', addStall: 'Add a stall', editAsset: 'Edit stall record', vacate: 'Mark stall vacant',
  editOccupant: 'Edit occupant', syncLicences: 'Sync licences', issueLicence: 'Issue licence', capture: 'Capture field photos', reviewPhoto: 'Approve field photos',
  addVacantLand: 'Record vacant space', caseAction: 'Act on encroachment cases', recordPayment: 'Record payments', renew: 'Renew allotments', renewEligible: 'Bulk renew',
  escalationNotice: 'Send rent revision notices', createAllotNotice: 'Create allotment notices', publishNotice: 'Approve and publish notices',
  scrutinise: 'Scrutinise applications', runLottery: 'Run lottery draws', closeAuction: 'Close auctions', decideNotice: 'Approve penalties and notices',
  waive: 'Waive penalties', verifyWaiver: 'Verify waivers', raiseNotice: 'Raise notices', replyRequest: 'Answer occupant requests', broadcast: 'Send broadcasts',
  addUser: 'Invite users', toggleUser: 'Activate and deactivate accounts', inviteLink: 'Send access links', setUserRole: 'Change user roles',
  createRole: 'Create roles', saveRole: 'Edit role permissions', deleteRole: 'Delete roles', logExport: 'Export reports', previewImport: 'Check import files',
  commitImport: 'Import records', confirmBatch: 'Confirm import batches', saveSettings: 'Change rules and approval workflows', savePenalty: 'Change the penalty master', addMarketType: 'Add market types', linkStalls: 'Link merged or split stalls'
};

// Admin Panel menu, shared by every internal role and filtered by permission.
const ADMIN_MENU = [
  ['Overview', [['dashboard', 'Dashboard', 'P1'], ['today', 'Today', 'P1'], ['map', 'GIS Map', 'P1'], ['mandis', 'Mandi Overview', 'P1']]],
  ['Asset Management', [['mandimanage', 'Mandi Management', 'P1'], ['assets', 'Asset & Stall Registry', 'P1'], ['occupants', 'Occupant Management', 'P1'], ['licences', 'Licences & Allotments', 'P1'], ['photos', 'Field Verification', 'P1'], ['submitted', 'Field Verification', 'P1'], ['vacant', 'Vacant Space', 'P1'], ['encroachments', 'Encroachment Management', 'P1']]],
  ['Financial Management', [['rent', 'Rent & Payments', 'P1'], ['dues', 'Dues & Outstanding', 'P1'], ['renewals', 'Renewals & Expiry Alerts', 'P1'], ['allreceipts', 'Receipts', 'P1']]],
  ['Operations', [['allotment', 'Vacancies', 'P2'], ['applications', 'Applications', 'P2'], ['auctions', 'Lottery & E-Auction', 'P2'], ['risk', 'Risk & Enforcement', 'P2'], ['notices', 'Notices & Messaging', 'P1'], ['repair', 'Repair Priority', 'P2'], ['street', 'Mandi 360° View', 'P2']]],
  ['Administration', [['users', 'User Management', 'P1'], ['roles', 'Role & Permission Management', 'P1'], ['reports', 'Reports & Analytics', 'P1'], ['audit', 'Audit Trail', 'P1'], ['import', 'Excel Import', 'P1'], ['settings', 'Settings & Rules', 'P1'], ['phases', 'Phase Plan & Roadmap', '']]]
];
const PORTAL_MENUS = {
  OCC: [
    ['', [['home', 'Home', 'P2']]],
    ['My stall', [['permit', 'e-Permit', 'P2'], ['renew', 'Renew', 'P2'], ['requests', 'Requests', 'P2']]],
    ['Money', [['pay', 'Pay', 'P2'], ['receipts', 'Receipts', 'P2']]],
    ['My account', [['documents', 'Documents', 'P2'], ['mynotices', 'Notices', 'P2']]]
  ],
  APP: [
    ['', [['start', 'Dashboard', 'P2']]],
    ['Apply for a stall', [['vacancies', 'Vacancies', 'P2'], ['myapps', 'My Applications', 'P2'], ['bidding', 'e-Auction', 'P2'], ['results', 'Results', 'P2']]],
    ['Money', [['payments', 'Payments', 'P2']]],
    ['My account', [['documents', 'My Documents', 'P2'], ['profile', 'My Profile', 'P2']]]
  ]
};

const CORE_ACTIONS = ['markRead'];
/** user.grant is set for custom roles: a subset of what the role template allows, never more */
const canOpen = (user, page) => Object.hasOwn(PAGES, page) && PAGES[page].includes(user.role) &&
  (!user.grant || !MODULE_OF[page] || user.grant.modules.has(MODULE_OF[page]));
const granted = (user, action) => !user.grant || CORE_ACTIONS.includes(action) || user.grant.actions.has(action);

function menuFor(user) {
  if (PORTAL_MENUS[user.role]) return PORTAL_MENUS[user.role];
  return ADMIN_MENU.map(([group, items]) => [group, items.filter(([p]) => canOpen(user, p))]).filter(([, items]) => items.length);
}
function landingFor(user) {
  const first = LANDING[user.role];
  if (canOpen(user, first)) return first;
  const menu = menuFor(user);
  return menu.length ? menu[0][1][0][0] : 'notifications';
}

/** Attach the custom-role permissions to the signed-in user (not saved with the user record). */
function withGrant(db, user) {
  const role = user.roleId && db.s.roles.find(r => r.id === user.roleId);
  const value = !user.roleId ? null : role ? { name: role.name, modules: new Set(role.modules), actions: new Set(role.actions) } : { name: '—', modules: new Set(), actions: new Set() };
  Object.defineProperty(user, 'grant', { value, writable: true, configurable: true, enumerable: false });
  return user;
}

/** Everything a user may read. Pages and actions must go through this, never the raw state. */
function scope(db, user) {
  const { s } = db;
  const role = user.role;
  let mandiOk;
  if (role === 'DO') mandiOk = x => x.districtId === user.districtId;
  else if (role === 'FO') mandiOk = x => user.mandis.includes(x.id);
  else if (role === 'OCC') { const own = new Set((db.byOcc[user.occupantId] || []).map(a => a.mandiId)); mandiOk = x => own.has(x.id); }
  else if (role === 'APP') mandiOk = () => false;
  else mandiOk = () => true;

  const sc = {
    money: ['SEC', 'SA', 'DO', 'AUD', 'OCC'].includes(role),
    mandis: s.mandis.filter(mandiOk)
  };
  const ids = new Set(sc.mandis.map(x => x.id));
  sc.hasMandi = id => ids.has(id);
  sc.assets = s.assets.filter(a => ids.has(a.mandiId) && (role !== 'OCC' || a.occupantId === user.occupantId));
  const assetIds = new Set(sc.assets.map(a => a.id));
  sc.hasAsset = id => assetIds.has(id);
  sc.asset = id => assetIds.has(id) ? db.A[id] : null;
  sc.held = occupantId => (db.byOcc[occupantId] || []).filter(a => assetIds.has(a.id));
  const occIds = new Set(sc.assets.map(a => a.occupantId).filter(Boolean));
  sc.occupants = s.occupants.filter(o => occIds.has(o.id));
  sc.occupant = id => occIds.has(id) ? db.O[id] : null;
  sc.districts = s.districts.filter(d => role === 'DO' || role === 'FO' ? d.id === user.districtId : true);
  return sc;
}

/** does a notification address this user? */
const isFor = (n, user) => n.to === user.id || n.to === 'role:' + user.role ||
  (user.role === 'DO' && n.to === 'role:DO:' + user.districtId) ||
  (user.role === 'OCC' && n.to === 'occ:' + user.occupantId);

/** Remove every button, form and link the user is not allowed to use, whatever built the page. */
function prune(page, user, canAct) {
  const linkOk = h => {
    if (!String(h).startsWith('#/')) return true;
    const name = h.slice(2).split('/')[0];
    return !Object.hasOwn(PAGES, name) || canOpen(user, name);
  };
  const cell = c => {
    if (!c || typeof c !== 'object') return c;
    if (c.actions) return { ...c, actions: c.actions.filter(a => canAct(a.action)) };
    if (c.href && !linkOk(c.href)) return c.v;
    return c;
  };
  const section = s => {
    switch (s.type) {
      case 'buttons': { const items = s.items.filter(i => i.action ? canAct(i.action) : !i.href || linkOk(i.href)); return items.length ? { ...s, items } : null; }
      case 'form': case 'wizard': case 'permissions': return !s.action || canAct(s.action) ? s : s.type === 'permissions' ? { ...s, action: '' } : null;
      case 'table': return { ...s, rows: s.rows.map(r => r.map(cell)) };
      case 'facts': return { ...s, items: s.items.map(([k, v]) => [k, cell(v)]) };
      case 'kpiboard': return { ...s, items: s.items.map(([l, v, h]) => [l, cell(v), h && linkOk(h) ? h : undefined]) };
      case 'kpis': return { ...s, items: s.items.map(([l, v, h]) => [l, cell(v), h && linkOk(h) ? h : undefined]) };
      case 'list': return { ...s, items: s.items.map(i => i.href && !linkOk(i.href) ? { ...i, href: undefined } : i) };
      case 'cards': return { ...s, items: s.items.filter(i => !i.href || linkOk(i.href)) };
      case 'row': return { ...s, sections: s.sections.map(section).filter(Boolean) };
      case 'tabs': { const tabs = s.tabs.map(t => ({ ...t, sections: t.sections.map(section).filter(Boolean) })).filter(t => t.sections.length); return tabs.length ? { ...s, tabs } : null; }
      default: return s;
    }
  };
  return { ...page, sections: page.sections.map(section).filter(Boolean), crumbs: page.crumbs && page.crumbs.map(([l, h]) => h && !linkOk(h) ? [l] : [l, h]) };
}

module.exports = { PAGES, MODULES, MODULE_OF, ACTION_LABELS, ADMIN_MENU, ROLE_NAMES, LANDING, INTERNAL_ROLES, PORTAL_ROLES, canOpen, granted, menuFor, landingFor, withGrant, scope, isFor, prune };
