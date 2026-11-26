// Data store: one JSON state file, built from the sample data on first run.
const fs = require('fs');
const path = require('path');
const seedData = require('./seed');
const geo = require('./geo');
const { DEMO_PASSWORD, hashPassword } = require('./accounts');

const TODAY = '2026-11-26'; // fixed demo date
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const toDate = iso => new Date(iso.slice(0, 10) + 'T00:00:00Z');
// Pages can be viewed as of another date. Only reading is affected: writes always use TODAY,
// because the date is set just while a page is being built (which is synchronous).
let viewing = TODAY;
const today = () => viewing;
const days = iso => Math.round((toDate(iso) - toDate(viewing)) / 864e5);
const isDate = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso) && !isNaN(toDate(iso)) && toDate(iso).toISOString().slice(0, 10) === iso && iso >= '2020-01-01' && iso <= '2035-12-31';
function asOf(iso, build) {
  viewing = isDate(iso) ? iso : TODAY;
  try { return build(viewing); } finally { viewing = TODAY; }
}
const addDays = (iso, n) => new Date(toDate(iso).getTime() + n * 864e5).toISOString().slice(0, 10);
const addMonths = (iso, n) => { const d = toDate(iso); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
const date = iso => iso ? iso.slice(8, 10) + '-' + MON[+iso.slice(5, 7) - 1] + '-' + iso.slice(0, 4) : '—';
const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
const money = n => n >= 1e7 ? '₹' + (n / 1e7).toFixed(2) + ' Cr' : n >= 1e5 ? '₹' + (n / 1e5).toFixed(2) + ' L' : inr(n);
/** translatable string with parameters; the browser looks `k` up in the Bengali dictionary */
const m = (k, p) => ({ k, p });

const DEFAULT_SETTINGS = {
  'rent.dueDay': 10, 'rent.lateFeePctPerMonth': 2, 'rent.escalationPct': 5, 'rent.escalationEveryYears': 3,
  'rent.harmonisationOutlierPct': 30, 'renewal.autoRenewDefault': true, 'renewal.maxDuesForAuto': 0,
  'photo.refreshMonths': 6, 'geo.geofenceBufferMeters': 50,
  'risk.rentDefault': 30, 'risk.expiry': 15, 'risk.litigation': 15, 'risk.encroachment': 15, 'risk.unauthorisedUse': 10, 'risk.auditFlags': 10, 'risk.concentration': 5,
  'risk.amber': 40, 'risk.red': 70, 'risk.concentrationMaxStalls': 2,
  'penalty.firstOffenceWarningOnly': true, 'penalty.merging': 5000, 'penalty.subletting': 10000, 'penalty.encroachment': 2000, 'penalty.tradeChange': 1000,
  'alert.escalationDays': 15, 'auction.markupPct': 12.5, 'auction.primePremiumPct': 20, 'auction.minIncrement': 100,
  'auction.autoExtendMinutes': 2, 'auction.emdPct': 10, 'allotment.unbidRoundsForRepair': 3,
  'category.aMinStalls': 60, 'category.bMinStalls': 25,
  'allotment.quotaSHG': 10, 'allotment.quotaWomen': 10, 'allotment.quotaFarmerFPO': 20,
  'approval.noticeFromStep': 3, 'approval.allotmentNotice': true,
  'performance.occupancyMin': 80, 'performance.collectionMin': 85, 'performance.occupancyFloor': 50, 'performance.collectionFloor': 60
};

/** rows with a key take their value from Settings, so there is one place the amount is stored */
const DEFAULT_PENALTIES = [
  { offence: 'Merging stalls', basis: 'Amount', key: 'penalty.merging', action: 'Show-cause notice' },
  { offence: 'Sub-letting', basis: 'Amount', key: 'penalty.subletting', action: 'Show-cause notice' },
  { offence: 'Encroachment', basis: 'Amount', key: 'penalty.encroachment', action: 'Show-cause notice' },
  { offence: 'Change of trade', basis: 'Amount', key: 'penalty.tradeChange', action: 'Reminder' },
  { offence: 'Late rent', basis: 'Percent per month', key: 'rent.lateFeePctPerMonth', action: 'Late fee' }
];
const MARKET_TYPES = ['Krishak Bazar', 'Regulated Market', 'Sub-Market Yard'];

function build() {
  const { districts, mandis, assets, occupants } = seedData();
  const s = {
    districts, mandis, assets, occupants, seq: 1000, settings: { ...DEFAULT_SETTINGS },
    users: [
      { id: 'U-SA', name: "Director's Office (Admin)", role: 'SA' },
      { id: 'U-DO-HGL', name: 'Subhasis Ghosh', role: 'DO', districtId: 'HGL' },
      { id: 'U-DO-NAD', name: 'Mitali Sen', role: 'DO', districtId: 'NAD' },
      { id: 'U-FO-HGL', name: 'Arup Mondal', role: 'FO', districtId: 'HGL', mandis: ['HGL-KB01', 'HGL-KB02', 'HGL-KB03'] },
      { id: 'U-AUD', name: 'Audit Cell', role: 'AUD' },
      { id: 'U-OCC', name: 'Ramesh Saha', role: 'OCC' },
      { id: 'U-APP', name: 'Pampa Das (Annapurna SHG)', role: 'APP', registered: false, category: 'SHG' }
    ],
    notices: [], payments: [], photos: [], cases: [], vacantLand: [], allotNotices: [], applications: [], auctions: [],
    requests: [], documents: [], notifications: [], outbox: [], audit: [], batches: []
  };
  s.users.forEach(u => { u.active = true; });

  const byId = Object.fromEntries(assets.map(a => [a.id, a]));
  const ramesh = byId['HGL-KB03-A-102'], bikash = byId['HGL-KB03-B-107'];
  s.users.find(u => u.id === 'U-OCC').occupantId = ramesh.occupantId;

  // photo due dates
  assets.forEach((a, i) => { a.photoDue = addDays(TODAY, (i % 23 === 0 ? -1 : 1) * (1 + (i % 150))); a.paidNov = false; });
  s.mandis.filter(x => ['HGL-KB01', 'HGL-KB02', 'HGL-KB03'].includes(x.id)).forEach(mandi =>
    assets.filter(a => a.mandiId === mandi.id && a.occupantId).slice(0, 4).forEach(a => { a.photoDue = addDays(TODAY, -3); }));
  ramesh.photoDue = addDays(TODAY, -2);

  // a few holders of more than one stall (lease concentration)
  ['HGL', 'NAD', 'BNK'].forEach(d => {
    const own = assets.filter(a => a.districtId === d && a.occupantId && a.mandiId !== 'HGL-KB03');
    [own[11], own[17]].forEach(a => { if (a) a.occupantId = own[5].occupantId; });
  });
  const used = new Set(assets.map(a => a.occupantId));
  s.occupants = occupants.filter(o => used.has(o.id));

  assets.filter(a => a.status === 'Encroached').forEach((a, i) => s.cases.push({
    id: 'ENC-' + (i + 1), assetId: a.id, type: 'Aisle or common passage', extra: 30 + (i % 5) * 10, status: 'Open', at: addDays(TODAY, -(5 + i % 40))
  }));

  s.vacantLand.push({ id: 'VL-1', mandiId: 'HGL-KB03', area: 4200, remarks: 'Open ground behind Block D', use: 'New stall block', by: 'U-FO-HGL', at: addDays(TODAY, -40) });

  // pending field submissions
  ['HGL-KB03-A-103', 'HGL-KB03-A-104', 'HGL-KB01-A-101'].forEach((id, i) => {
    if (byId[id]) s.photos.push({ id: 'PH-' + (i + 1), assetId: id, by: 'U-FO-HGL', at: addDays(TODAY, -(i * 9 + 1)), inside: true, status: 'Pending', present: 'Yes', trade: 'Vegetables', areaOk: true, remarks: 'Routine periodic photo' });
  });

  // enforcement history for the high-risk demo occupant
  s.notices.push({ id: 'NT-1', occupantId: bikash.occupantId, assetId: bikash.id, step: 1, type: 'Reminder', status: 'Issued', amount: 0, reason: 'Rent overdue', at: '2026-08-15', by: 'U-DO-HGL' });
  s.notices.push({ id: 'NT-2', occupantId: bikash.occupantId, assetId: bikash.id, step: 2, type: 'Late fee', status: 'Levied', amount: 252, reason: 'Rent overdue', at: '2026-09-20', by: 'U-DO-HGL' });
  s.notices.push({ id: 'NT-3', occupantId: bikash.occupantId, assetId: bikash.id, step: 3, type: 'Show-cause notice', status: 'Pending approval', amount: 0, reason: 'Encroachment beyond allotted area', at: '2026-11-05', by: 'U-DO-HGL' });
  const other = assets.find(a => a.districtId === 'NAD' && a.occupantId && a.overdue);
  if (other) s.notices.push({ id: 'NT-4', occupantId: other.occupantId, assetId: other.id, step: 2, type: 'Late fee', status: 'Waived', amount: 400, reason: 'Rent overdue', waiverReason: 'Flood damage to stall in September', waivedBy: 'U-SA', at: '2026-10-02', by: 'U-DO-NAD' });

  s.documents.push(
    { id: 'DOC-1', occupantId: ramesh.occupantId, type: 'Identity', name: 'Identity proof (masked)', expiry: '' },
    { id: 'DOC-2', occupantId: ramesh.occupantId, type: 'Agreement', name: 'Allotment agreement A-102', expiry: '2028-03-31' },
    { id: 'DOC-3', occupantId: ramesh.occupantId, type: 'NOC', name: 'Fire safety NOC', expiry: addDays(TODAY, 21) });
  s.requests.push({ id: 'RQ-1', occupantId: ramesh.occupantId, assetId: ramesh.id, type: 'Repair', text: 'Shutter is jammed and needs repair', status: 'Open', at: addDays(TODAY, -4) });

  // two published allotment notices: one lottery, one live e-auction
  const lotteryStalls = ['101', '102', '103', '104'].map(n => 'HGL-KB03-C-' + n);
  s.allotNotices.push({ id: 'AN-1', title: 'Vacant stalls, Block C, Hooghly Krishak Bazar 03', mandiId: 'HGL-KB03', mode: 'Lottery', stalls: lotteryStalls, status: 'Published', opens: addDays(TODAY, -10), closes: addDays(TODAY, 5), fee: 500, emd: 0 });
  const people = [['Rina Bag', 'Women'], ['Tapan Giri', 'Farmer'], ['Sabuj Sathi SHG', 'SHG'], ['Montu Dey', 'General'], ['Sukanta Jana', 'General'], ['Nasrin Sheikh', 'Women'],
    ['Dilip Santra', 'Farmer'], ['Mamata Sasya FPO', 'FPO'], ['Joba Murmu', 'Women'], ['Haradhan Pal', 'General'], ['Alo Mahila SHG', 'SHG'], ['Sajal Kar', 'General'], ['Fatema Bibi', 'Women'], ['Nitai Bera', 'Farmer']];
  people.forEach(([name, category], i) => s.applications.push({ id: 'AP-' + (i + 1), noticeId: 'AN-1', applicantId: null, name, category, stall: lotteryStalls[i % 4], scrutiny: i < 3 ? 'Eligible' : 'Pending', result: '' }));
  const corner = 'HGL-KB03-D-101';
  s.allotNotices.push({ id: 'AN-2', title: 'e-Auction of corner stall D-101', mandiId: 'HGL-KB03', mode: 'e-Auction', stalls: [corner], status: 'Published', opens: addDays(TODAY, -3), closes: addDays(TODAY, 1), fee: 0, emd: 0 });

  const note = (to, k, p, ago) => s.notifications.push({ id: 'NF-' + (s.notifications.length + 1), to, text: m(k, p), at: addDays(TODAY, -ago), read: [] });
  note('U-OCC', 'November 2026 rent of {amt} is due.', { amt: inr(ramesh.rent) }, 3);
  note('U-OCC', 'Fire safety NOC expires on {date}. Please upload the renewed copy.', { date: date(addDays(TODAY, 21)) }, 1);
  note('role:DO:HGL', 'Field photos are waiting for approval.', {}, 1);
  note('role:SA', 'Show-cause notice for {id} is waiting for approval.', { id: bikash.id }, 21);
  note('role:AUD', 'A penalty waiver is waiting for verification.', {}, 12);
  return s;
}

function open(file) {
  let s;
  try { s = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) {
    if (e.code !== 'ENOENT') throw e; // never silently overwrite a damaged state file
    s = build();
  }
  s.settings = { ...DEFAULT_SETTINGS, ...s.settings };
  s.roles ||= []; s.files ||= [];
  s.penaltyMaster ||= DEFAULT_PENALTIES.map(x => ({ ...x }));
  s.marketTypes ||= [...MARKET_TYPES];
  // the Secretary and State Admin roles are one role, Admin; saved data is brought in line
  s.users = s.users.filter(u => u.id !== 'U-SEC');
  s.users.forEach(u => {
    if (u.role === 'SEC') u.role = 'SA';
    if (u.id === 'U-SA' && u.name === "Director's Office (State Admin)") u.name = "Director's Office (Admin)";
  });
  s.roles.forEach(r => { if (r.template === 'SEC') r.template = 'SA'; });
  const demoMobiles = { 'U-SA': '9000000002', 'U-DO-HGL': '9000000003', 'U-DO-NAD': '9000000004', 'U-FO-HGL': '9000000005', 'U-AUD': '9000000006', 'U-OCC': '9000000007', 'U-APP': '9000000008' };
  s.users.forEach(u => { if (demoMobiles[u.id]) { u.demo = true; u.mobile ||= demoMobiles[u.id]; } });
  // demo portal accounts get a published demo password (stored only as a salted hash)
  s.users.forEach(u => { if (u.demo && (u.role === 'APP' || u.role === 'OCC') && !u.pass) u.pass = hashPassword(DEMO_PASSWORD); });
  s.applications.forEach(a => { a.at ||= addDays(TODAY, -3); });
  geo.settle(s.mandis); // keep sample positions inside their district outline
  const db = { s, file };

  db.reindex = () => {
    db.D = Object.fromEntries(s.districts.map(x => [x.id, x]));
    db.M = Object.fromEntries(s.mandis.map(x => [x.id, x]));
    db.A = Object.fromEntries(s.assets.map(x => [x.id, x]));
    db.O = Object.fromEntries(s.occupants.map(x => [x.id, x]));
    db.byMandi = {}; db.byOcc = {};
    s.assets.forEach(a => {
      (db.byMandi[a.mandiId] ||= []).push(a);
      if (a.occupantId) (db.byOcc[a.occupantId] ||= []).push(a);
    });
  };
  db.save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(s));
    fs.renameSync(file + '.tmp', file);
  };
  db.id = prefix => prefix + '-' + (++s.seq);
  db.audit = (user, action, entity, entityId, districtId, detail) =>
    s.audit.unshift({ at: new Date().toISOString(), user: user.name, role: user.role, action, entity, entityId, districtId: districtId || '', detail: detail || '' });
  /** to: user id, 'occ:<occupantId>', 'role:<ROLE>' or 'role:DO:<district>' */
  db.notify = (to, k, p) => s.notifications.unshift({ id: db.id('NF'), to, text: m(k, p || {}), at: TODAY, read: [] });
  db.sms = (audience, text, districtId) => s.outbox.unshift({ at: new Date().toISOString(), audience, channel: 'SMS', text, districtId: districtId || '' });

  /** apply the category rule to one Mandi */
  db.categorise = mandi => {
    const n = (db.byMandi[mandi.id] || []).length;
    mandi.category = n >= s.settings['category.aMinStalls'] ? 'A' : n >= s.settings['category.bMinStalls'] ? 'B' : 'C';
  };
  /** rent, late fee and penalties still to be paid on one stall */
  db.dues = a => {
    if (!a.occupantId) return { months: 0, rent: 0, penalty: 0, total: 0 };
    const months = a.overdue + (a.paidNov ? 0 : 1);
    const penalty = s.notices.filter(n => n.assetId === a.id && n.occupantId === a.occupantId && n.status === 'Levied').reduce((t, n) => t + n.amount, 0);
    return { months, rent: months * a.rent, penalty, total: months * a.rent + penalty };
  };
  db.stats = list => {
    const r = { total: list.length, occupied: 0, vacant: 0, repair: 0, demand: 0, collected: 0, outstanding: 0, renewals: 0, encroach: 0, photos: 0 };
    list.forEach(a => {
      if (a.status === 'Vacant') r.vacant++;
      if (a.status === 'Under repair') r.repair++;
      if (a.status === 'Encroached') r.encroach++;
      if (a.photoDue < today()) r.photos++;
      if (!a.occupantId) return;
      r.occupied++; r.demand += a.rent;
      if (!a.overdue) r.collected += a.rent;
      r.outstanding += a.rent * a.overdue;
      if (days(a.tenureEnd) <= 30) r.renewals++;
    });
    r.occPct = r.total > r.repair ? Math.round(100 * r.occupied / (r.total - r.repair)) : 0;
    r.colPct = r.demand ? Math.round(100 * r.collected / r.demand) : 0;
    const c = s.settings;
    r.perf = r.occPct >= c['performance.occupancyMin'] && r.colPct >= c['performance.collectionMin'] ? 'Performing'
      : r.occPct < c['performance.occupancyFloor'] || r.colPct < c['performance.collectionFloor'] ? 'Non-performing' : 'Needs attention';
    return r;
  };
  /** score computed only from the stalls the viewer is allowed to see */
  db.risk = (o, held) => {
    const c = s.settings;
    const months = Math.max(0, ...held.map(a => a.overdue));
    const left = Math.min(9999, ...held.map(a => days(a.licenceValid)));
    const why = [
      [months ? m('Rent overdue ({n} months)', { n: months }) : '', Math.min(months * 8, c['risk.rentDefault'])],
      ['Licence expired or expiring', left < 0 ? c['risk.expiry'] : left < 30 ? Math.round(c['risk.expiry'] / 2) : 0],
      ['Open litigation', o.litigation ? c['risk.litigation'] : 0],
      ['Open encroachment case', held.some(a => a.status === 'Encroached') ? c['risk.encroachment'] : 0],
      ['Sub-letting or merging reported', s.photos.some(p => p.status === 'Approved' && (p.subletting || p.merged) && held.some(a => a.id === p.assetId)) ? c['risk.unauthorisedUse'] : 0],
      ['Holds more stalls than the limit', held.length > c['risk.concentrationMaxStalls'] ? c['risk.concentration'] : 0],
      ['Audit flags', o.auditPoints ? c['risk.auditFlags'] : 0]
    ].filter(r => r[1]);
    const score = Math.min(100, why.reduce((t, r) => t + r[1], 0));
    return { score, why, tier: score >= c['risk.red'] ? 'High' : score >= c['risk.amber'] ? 'Medium' : 'Low' };
  };
  db.reserve = a => {
    const c = s.settings;
    const comparable = db.byMandi[a.mandiId].filter(x => x.occupantId && x.type === a.type);
    const avg = comparable.length ? comparable.reduce((t, x) => t + x.rent, 0) / comparable.length : a.baseRent;
    const price = avg * (1 + c['auction.markupPct'] / 100) * (a.corner ? 1 + c['auction.primePremiumPct'] / 100 : 1);
    return { avg: Math.round(avg), price: Math.round(price / 100) * 100 };
  };
  db.reindex();

  // keep the demo auction live: 30 minutes from server start
  let au = s.auctions.find(x => x.noticeId === 'AN-2');
  if (!au) {
    au = { id: 'AU-1', noticeId: 'AN-2', assetId: 'HGL-KB03-D-101', reserve: db.reserve(db.A['HGL-KB03-D-101']).price, status: 'Live', bids: [], endsAt: 0 };
    s.auctions.push(au);
  }
  if (au.status === 'Live') au.endsAt = Date.now() + 30 * 60000;
  db.save();
  return db;
}

module.exports = { open, TODAY, today, asOf, MON, days, addDays, addMonths, date, inr, money, m, DEFAULT_SETTINGS };
