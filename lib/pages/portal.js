// Applicant portal screens. Published vacancy data and the applicant's own records only.
const { TODAY, days, date, inr } = require('../db');
const ui = require('../ui');
const { m, link, chip, status, kpis, table, facts, list, buttons, row, tabs, steps, text, act, form, field, select, page } = ui;
const { Fail, TRADES } = require('../actions');
const { isFor } = require('../policy');

const missing = () => { throw new Fail(404, 'Record not found.'); };
const open = db => db.s.allotNotices.filter(n => n.status === 'Published' && days(n.closes) >= 0);
const mine = c => c.db.s.applications.filter(a => a.applicantId === c.user.id);
const myAuctions = c => c.db.s.auctions.filter(a => (a.emd && a.emd[c.user.id]) || a.bids.some(b => b.who === c.user.id));
const auctionOf = (db, n) => db.s.auctions.find(a => a.noticeId === n.id);

// documents an applicant keeps on file: type, icon, what is accepted
const DOCS = [
  ['Identity proof', 'id-card', 'Voter ID, PAN or driving licence. Hide the Aadhaar number if it shows.', () => true],
  ['Address proof', 'map-pin', 'Ration card, electricity bill or residence certificate.', () => true],
  ['Photograph', 'user', 'A recent passport-size photograph.', () => true],
  ['Category certificate', 'file-badge', 'Needed for SHG, women, farmer and FPO quota.', u => !!u.category && u.category !== 'General'],
  ['Bank passbook', 'landmark', 'Passbook page or cancelled cheque, for EMD refunds.', () => false],
  ['Business registration', 'building-2', 'Trade licence, SHG or FPO registration, if you have one.', () => false]
];
const vault = (db, user) => db.s.files.filter(f => f.vault && !f.applicationId && f.owner === user.id);
const docState = (db, user) => {
  const have = vault(db, user);
  const items = DOCS.map(([type, ico, note, required]) => {
    const f = have.find(x => x.type === type);
    return { type, icon: ico, note, required: required(user), file: f ? { id: f.id, name: f.name, size: Math.ceil(f.size / 1024) + ' KB', at: date(f.at) } : null };
  });
  const required = items.filter(i => i.required);
  return { items, need: required.length, done: required.filter(i => i.file).length };
};
const documentsPage = c => {
  const d = docState(c.db, c.user);
  return page('My Documents', 'Upload once. They are attached to your applications automatically.', [
    { type: 'doclist', items: d.items, need: d.need, done: d.done },
    d.done === d.need && c.user.registered && buttons([{ label: 'Browse vacancies', href: '#/vacancies' }]),
    !c.user.registered && buttons([{ label: 'Set up profile', href: '#/profile' }])
  ]);
};

const DEFAULT_ELIGIBILITY = 'Resident of West Bengal, 18 years or above, with a mobile number and identity proof.';
const DEFAULT_CONDITIONS = 'One stall per applicant. Rent is payable monthly. Sub-letting and change of trade need approval.';

function vacancyItems(db, guest) {
  return open(db).flatMap(n => n.stalls.filter(id => db.A[id].status === 'Vacant').map(id => {
    const a = db.A[id], x = db.M[a.mandiId], au = auctionOf(db, n);
    return {
      id, stall: a.block + '-' + a.no, mandi: x.name, district: db.D[a.districtId].name, mode: n.mode, size: a.size, corner: a.corner,
      price: inr(au ? au.reserve : a.baseRent), priceLabel: au ? 'Reserve price / month' : 'Base rent / month', fee: n.mode === 'Lottery' ? inr(n.fee) : '', closes: date(n.closes), left: days(n.closes),
      href: guest ? '' : `#/vacancy/${n.id}.${id}`
    };
  }));
}
const cards = (db, guest) => ({ type: 'vcards', items: vacancyItems(db, guest), empty: 'No stalls are open for application right now.' });

/** progress of one application: step labels and the index reached */
const progress = a => ({ items: ['Submitted', 'Scrutiny', 'Draw', 'e-Sign', 'Allotted'], current: a.signed ? 5 : a.result === 'Won' ? 3 : a.result ? 3 : a.scrutiny !== 'Pending' ? 2 : 1 });
const stage = a => a.signed ? 'Allotted' : a.result === 'Won' ? 'Awaiting e-sign' : a.result || (a.scrutiny === 'Pending' ? 'Under scrutiny' : a.scrutiny);

function start(c) {
  const { db, user } = c;
  const apps = mine(c), auctions = myAuctions(c);
  const toSign = [...apps.filter(a => a.result === 'Won' && !a.signed), ...auctions.filter(a => a.winner === user.id && !a.signed)].length;
  const allotted = [...apps.filter(a => a.signed), ...auctions.filter(a => a.winner === user.id && a.signed)].length;
  const docs = docState(db, user);
  const applied = apps.length + auctions.length > 0;
  const notes = db.s.notifications.filter(n => isFor(n, user)).slice(0, 5);
  const deadlines = open(db).map(n => ({ t: n.title, sub: m('Closes {d} · days left: {n}', { d: date(n.closes), n: days(n.closes) }), href: '#/vacancies', tone: days(n.closes) <= 3 ? 'red' : 'amber' }));
  const journey = [
    { title: 'Create your account', note: 'Mobile number verified.', done: true },
    { title: 'Complete your profile', note: 'Personal, address, business and bank details.', done: !!user.registered, label: 'Set up profile', href: '#/profile' },
    { title: 'Upload documents', note: m('{done} of {need} required documents uploaded', { done: docs.done, need: docs.need }), done: docs.done === docs.need, label: 'Upload now', href: '#/documents' },
    { title: 'Apply or bid', note: 'Choose a vacant stall for lottery or e-auction.', done: applied, label: 'Browse vacancies', href: '#/vacancies' },
    { title: 'e-Sign and get your stall', note: toSign ? 'You have an allotment to sign' : 'After the draw or auction, sign the agreement.', done: allotted > 0, label: toSign ? 'Sign now' : '', href: '#/results' }
  ];
  return page(m('Welcome, {name}', { name: user.name }), 'Your applications, deadlines and updates in one place', [
    { type: 'journey', items: journey },
    kpis([['Open vacancies', vacancyItems(db).length, '#/vacancies'], ['My applications', apps.length, '#/myapps'], ['Auctions joined', auctions.length, '#/bidding'], ['To sign', toSign, '#/results']]),
    row(
      list('Application status', apps.map(a => ({ t: m('{id} · stall {stall}', { id: a.id, stall: a.stall }), sub: stage(a), href: '#/myapp/' + a.id, tone: a.result === 'Won' ? 'green' : 'blue' })), 'You have not applied yet.'),
      list('Upcoming deadlines', deadlines, 'No open deadlines.')
    ),
    list('Latest notifications', notes.map(n => ({ t: n.text, sub: date(n.at), href: '#/notifications', tone: 'blue' })), 'No notifications.')
  ]);
}

function vacancies(c) {
  return page('Vacancies', 'Stalls open for lottery or e-auction across West Bengal Mandis', [cards(c.db, c.user.guest)]);
}

function vacancy(c, ref) {
  const { db, user } = c;
  const [noticeId, stallId] = String(ref).split(/\.(.+)/);
  const n = open(db).find(x => x.id === noticeId);
  if (!n || !n.stalls.includes(stallId) || db.A[stallId].status !== 'Vacant') missing();
  const a = db.A[stallId], x = db.M[a.mandiId], au = auctionOf(db, n);
  const applied = db.s.applications.some(p => p.noticeId === n.id && p.applicantId === user.id);
  const s = db.s.settings;
  return page(m('Stall {id}', { id: a.block + '-' + a.no }), x.name, [
    buttons([au ? { label: 'Open e-auction', href: '#/auction/' + au.id } : !applied && { label: 'Start application', href: `#/apply/${n.id}.${stallId}` }, applied && { label: 'View my application', href: '#/myapps' }]),
    row(
      facts('Stall details', [['Stall', a.id], ['Mandi', x.name], ['District', db.D[a.districtId].name], ['Type', a.type], ['Size (sq ft)', a.size], ['Corner / prime', a.corner ? 'Yes' : 'No'], ['Condition', 'Good']]),
      facts('Fees and dates', [['Allotment by', n.mode], au ? ['Reserve price / month', inr(au.reserve)] : ['Base rent / month', inr(a.baseRent)], n.mode === 'Lottery' && ['Application fee', inr(n.fee)], au && ['EMD', inr(Math.round(au.reserve * 12 * s['auction.emdPct'] / 100))], ['Opens', date(n.opens)], ['Closes', date(n.closes)], ['Days left', days(n.closes)]])
    ),
    row(text(n.eligibility || DEFAULT_ELIGIBILITY, 'Eligibility'), text(n.conditions || DEFAULT_CONDITIONS, 'Conditions')),
    { type: 'map', title: 'Location', height: 300, markers: [{ lat: x.lat, lng: x.lng, r: 9, color: '#16A34A', title: x.name, href: `#/vacancy/${n.id}.${stallId}`, info: a.id }] }
  ], [['Vacancies', '#/vacancies'], [a.block + '-' + a.no]]);
}

function apply(c, ref) {
  const { db, user } = c;
  if (!user.registered) return page('New application', 'Complete your profile first', [text('Your profile and eKYC are needed before you can apply.'), buttons([{ label: 'Set up profile', href: '#/profile' }])]);
  const lots = open(db).filter(n => n.mode === 'Lottery' && !db.s.applications.some(a => a.noticeId === n.id && a.applicantId === user.id));
  if (!lots.length) return page('New application', 'No lottery is open to you', [text('No lottery is open for applications.'), buttons([{ label: 'My applications', href: '#/myapps' }])]);
  const options = lots.flatMap(n => n.stalls.filter(id => db.A[id].status === 'Vacant').map(id => [`${n.id}.${id}`, `${id} · ${db.M[n.mandiId].name}`]));
  const chosen = options.some(o => o[0] === ref) ? ref : options[0][0];
  const fees = Object.fromEntries(lots.map(n => [n.id, inr(n.fee)]));
  const have = Object.fromEntries(vault(db, user).map(f => [f.type, f.name]));
  const upload = (name, type, label, required) => field(name, label, 'upload', { required: required && !have[type], saved: have[type] || '' });
  return page('New application', 'Four short steps: choose a stall, add your details, attach documents, then review', [
    {
      type: 'wizard', action: 'submitApplication', submit: 'Pay fee and submit (demo)', fees,
      steps: [
        { title: 'Choose stall', fields: [select('choice', 'Stall you want', options, { value: chosen })] },
        { title: 'Your details', fields: [field('business', 'Business or group name', 'text', { value: user.business || user.name }), select('trade', 'Trade you plan', TRADES, { value: user.trade || 'Vegetables' }), field('address', 'Address', 'textarea', { value: user.address || '' })] },
        { title: 'Documents', note: 'Saved documents are attached automatically. Choose a file only to add or replace one.', fields: [upload('identity', 'Identity proof', 'Identity proof', true), upload('addressProof', 'Address proof', 'Address proof', false), upload('categoryProof', 'Category certificate', 'Category certificate (if any)', false)] },
        { title: 'Review and submit', review: true, fields: [field('declare', 'I declare that the information given is true and I accept the conditions.', 'checkbox')] }
      ]
    }
  ], [['My applications', '#/myapps'], ['New application']]);
}

function myapps(c) {
  const { db } = c;
  const apps = mine(c);
  return page('My Applications', 'Follow each application from submission to allotment', [
    buttons([{ label: 'New application', href: '#/apply' }]),
    ...apps.map(a => {
      const n = db.s.allotNotices.find(x => x.id === a.noticeId), p = progress(a);
      return { type: 'appcard', id: a.id, title: m('Stall {id}', { id: a.stall }), sub: n.title, state: status(stage(a)), items: p.items, current: p.current, href: '#/myapp/' + a.id };
    }),
    !apps.length && text('You have not applied yet. Browse the vacancies to start.')
  ]);
}

function myapp(c, id) {
  const { db } = c;
  const a = mine(c).find(x => x.id === id) || missing();
  const n = db.s.allotNotices.find(x => x.id === a.noticeId), p = progress(a);
  const files = db.s.files.filter(f => f.applicationId === id);
  return page(m('Application {id}', { id: a.id }), n.title, [
    steps(p.items, p.current),
    a.result === 'Won' && !a.signed && buttons([{ label: 'Sign agreement', href: '#/results' }]),
    facts('Application', [['Stall', a.stall], ['Stage', status(stage(a))], ['Submitted on', date(a.at)], a.reason && ['Reason', a.reason], ['Business', a.business || '—'], ['Trade', a.trade || '—'], ['Address', a.address || '—'], a.paidAt && ['Application fee', link(inr(a.fee) + ' · FEE-' + a.id, '#/document/fee.' + a.id)]]),
    table('Documents', ['Type', 'File', 'Size'], files.map(f => [f.type, link(f.name, '/api/file?id=' + f.id), Math.ceil(f.size / 1024) + ' KB']), { empty: 'No documents attached.' })
  ], [['My applications', '#/myapps'], [a.id]]);
}

function bidding(c) {
  const { db, user } = c;
  return page('e-Auction', 'Pay the EMD, then bid before the timer ends', [
    table('Auctions', ['Stall', 'Mandi', 'Reserve price', 'Highest bid', 'My status', 'Status', 'Actions'],
      db.s.auctions.map(a => {
        const top = a.bids[0], joined = a.emd && a.emd[user.id];
        return [a.assetId, db.M[db.A[a.assetId].mandiId].name, inr(a.reserve), top ? inr(top.amount) : '—',
          a.winner === user.id ? chip('Won', 'green') : top && top.who === user.id ? chip('Leading', 'green') : joined ? chip(top ? 'Outbid' : 'EMD paid', top ? 'red' : 'blue') : '—', status(a.status), link('Open auction', '#/auction/' + a.id)];
      }), { empty: 'No auctions.' })
  ]);
}

function payments(c) {
  const { db, user } = c;
  const fees = mine(c).filter(a => a.paidAt);
  const emds = db.s.auctions.filter(a => a.emd && a.emd[user.id]);
  return page('Payments', 'Application fees, earnest money and refunds (demo payments)', [
    table('Application fees', ['Receipt', 'Date', 'Stall', 'Amount', 'Status'], fees.map(a => [link('FEE-' + a.id, '#/document/fee.' + a.id), date(a.paidAt), a.stall, inr(a.fee), status('Paid')]), { empty: 'No application fees yet.' }),
    table('Earnest money (EMD)', ['Receipt', 'Stall', 'Amount', 'Status'], emds.map(a => [link('EMD-' + a.id, '#/document/emd.' + a.id), a.assetId, inr(a.emd[user.id].amount), status(a.emd[user.id].status)]), { empty: 'No EMD paid yet.' }),
    text('EMD is refunded to everyone who does not win. The winner’s EMD is held against the allotment.')
  ]);
}

const profileSteps = (db, u) => [
  { title: 'Personal', fields: [
    field('guardian', "Father's, mother's or spouse's name", 'text', { value: u.guardian || '', required: false }),
    field('dob', 'Date of birth', 'date', { value: u.dob || '' }),
    select('gender', 'Gender', ['Female', 'Male', 'Other'], { value: u.gender }),
    field('email', 'Email', 'text', { value: u.email || '', required: false })
  ] },
  { title: 'Address and business', fields: [
    select('category', 'Category', ['General', 'SHG', 'Women', 'Farmer', 'FPO'], { value: u.category }),
    select('districtId', 'District', db.s.districts.map(d => [d.id, d.name]), { value: u.districtId }),
    field('pin', 'PIN code', 'text', { value: u.pin || '' }),
    field('business', 'Business or group name', 'text', { value: u.business || '', required: false }),
    select('trade', 'Trade you are interested in', TRADES, { value: u.trade }),
    field('address', 'Address', 'textarea', { value: u.address || '' })
  ] },
  { title: 'Bank for refunds', note: 'Used to refund your earnest money. Demo only: do not enter real bank details.', fields: [
    field('bankName', 'Bank name', 'text', { value: u.bankName || '', required: false }),
    field('ifsc', 'IFSC code', 'text', { value: u.ifsc || '', required: false }),
    field('accountLast4', 'Last 4 digits of account number', 'text', { value: u.accountLast4 || '', required: false })
  ] }
];
const consent = () => field('consent', 'I consent to eKYC verification (simulated). Aadhaar numbers are not stored.', 'checkbox');

function profile(c) {
  const { db, user } = c;
  const steps_ = profileSteps(db, user);
  if (!user.registered) {
    return page('My Profile', 'Set up your profile to apply or bid', [
      { type: 'wizard', action: 'saveProfile', submit: 'Complete profile', demofill: true, steps: [...steps_, { title: 'Review and submit', review: true, fields: [consent()] }] }
    ]);
  }
  const d = docState(db, user);
  const district = db.D[user.districtId];
  return page('My Profile', 'Keep your details up to date', [
    row(
      facts('Personal', [['Name', user.name], ['Mobile', user.mobile], ['Email', user.email || '—'], ['Date of birth', user.dob ? date(user.dob) : '—'], ['Gender', user.gender || '—'], ["Father's, mother's or spouse's name", user.guardian || '—']]),
      facts('Address and business', [['Category', user.category || '—'], ['District', district ? district.name : '—'], ['PIN code', user.pin || '—'], ['Address', user.address || '—'], ['Business', user.business || '—'], ['Trade', user.trade || '—']])
    ),
    row(
      facts('Bank for refunds', [['Bank name', user.bankName || '—'], ['IFSC code', user.ifsc || '—'], ['Account', user.accountLast4 ? '•••• ' + user.accountLast4 : '—']]),
      facts('Verification', [['eKYC (demo)', status('Verified')], ['Documents', link(m('{done} of {need} required documents uploaded', { done: d.done, need: d.need }), '#/documents')]])
    ),
    user.occupantId && buttons([act('Open my stall-holder view', 'switchAccount', {})]),
    form('Update profile', 'saveProfile', [...steps_.flatMap(s => s.fields), consent()], { submit: 'Save profile', collapsed: true })
  ]);
}

module.exports = { documentsPage, start, vacancies, vacancy, apply, myapps, myapp, bidding, payments, profile, vacancyItems };
