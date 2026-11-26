// Field officer, occupant and applicant screens, plus printable documents.
const { TODAY, today: viewDay, days, date, inr } = require('../db');
const ui = require('../ui');
const { m, link, chip, status, kpis, table, facts, list, buttons, row, tabs, steps, text, act, actions, form, field, select, page, riskTone } = ui;
const { Fail, TRADES, autoEligible } = require('../actions');
const { vacantForm } = require('./operations');
const { isFor } = require('../policy');

const outside = () => { throw new Fail(403, 'This record is outside your access.'); };
const aLink = a => link(a.id, '#/asset/' + a.id);

// ---------- field officer ----------
function today(c) {
  const { db, sc, user } = c;
  const due = sc.assets.filter(a => a.photoDue < viewDay() && !db.s.photos.some(p => p.assetId === a.id && p.status === 'Pending'));
  const cases = db.s.cases.filter(k => k.status !== 'Resolved' && sc.hasAsset(k.assetId));
  const sent = db.s.photos.filter(p => p.by === user.id && p.status === 'Pending').length;
  return page('Today', m('{d} district', { d: db.D[user.districtId].name }), [
    kpis([['Photos due', due.length], ['Inspections to follow up', cases.length], ['Waiting for approval', sent, '#/submitted'], ['Sync status', 'Online']]),
    table('Assigned Mandis', ['Mandi', 'Stalls', 'Photos due'], sc.mandis.map(x => [link(x.name, '#/mandi/' + x.id), (db.byMandi[x.id] || []).length, due.filter(a => a.mandiId === x.id).length])),
    table('Photo tasks', ['Stall', 'Mandi', 'Due since', 'Actions'], due.map(a => [aLink(a), db.M[a.mandiId].name, date(a.photoDue), link('Capture', '#/capture/' + a.id)]), { empty: 'No photos due.' }),
    table('Encroachment follow-ups', ['Stall', 'Type', 'Status', 'Actions'], cases.map(k => [aLink(db.A[k.assetId]), k.type, status(k.status), link('Capture', '#/capture/' + k.assetId)]), { empty: 'No follow-ups.' })
  ]);
}
function capture(c, id) {
  const a = c.sc.asset(id) || outside();
  const x = c.db.M[a.mandiId];
  return page(m('Capture {id}', { id: a.id }), x.name, [
    text('Photo and location are checked against the Mandi boundary. Outside it, capture is blocked.'),
    form('Capture and verify', 'capture', [
      select('location', 'Location', [['gps', 'Use phone GPS'], ['inside', 'Simulate: inside Mandi (demo)'], ['outside', 'Simulate: outside Mandi (demo)']], { value: 'inside' }),
      field('photo', 'Live photo', 'camera', { required: false, stamp: a.id }),
      field('samplePhoto', 'Use a sample photo instead (demo)', 'checkbox', { required: false }),
      select('present', 'Is the occupant present?', ['Yes', 'No', 'Someone else']),
      select('trade', 'Trade observed', TRADES, { value: a.trade }),
      select('areaOk', 'Is the area as allotted?', ['Yes', 'No']),
      select('encType', 'If not: encroachment type', ['Aisle or common passage', 'Adjoining stall', 'Outside Mandi'], { required: false, showIf: ['areaOk', 'No'] }),
      field('extra', 'If not: extra area (sq ft)', 'number', { required: false, showIf: ['areaOk', 'No'] }),
      select('subletting', 'Sub-letting suspected?', ['No', 'Yes']), select('merged', 'Merged stalls suspected?', ['No', 'Yes']),
      select('condition', 'Condition', ['Good', 'Needs repair', 'Unusable']),
      field('remarks', 'Remarks', 'textarea', { required: false })
    ], { args: { assetId: id }, submit: 'Submit' })
  ], [['Today', '#/today'], [a.id, '#/asset/' + a.id], ['Capture']]);
}
const vacant = (c, mandiId) => page('Vacant space', 'Mark open ground that could take a new structure', [vacantForm(c, mandiId)]);
function submitted(c) {
  const { db, user } = c;
  return page('Submitted', 'Your captures and their approval status', [
    table('Photos and inspections', ['Stall', 'Date', 'Area as allotted', 'Status'], db.s.photos.filter(p => p.by === user.id).map(p => [aLink(db.A[p.assetId]), date(p.at), p.areaOk ? 'Yes' : 'No', status(p.status)]), { empty: 'Nothing submitted yet.' }),
    table('Vacant space', ['Mandi', 'Area (sq ft)', 'Remarks', 'Date'], db.s.vacantLand.filter(v => v.by === user.id).map(v => [db.M[v.mandiId].name, v.area, v.remarks, date(v.at)]), { empty: 'Nothing submitted yet.' })
  ]);
}

// ---------- occupant ----------
const mine = c => c.sc.assets;
const myNotices = c => c.db.s.notices.filter(n => n.occupantId === c.user.occupantId && !['Pending approval', 'Rejected'].includes(n.status));

function home(c) {
  const { db, user } = c;
  const o = db.O[user.occupantId];
  const risk = o && db.risk(o, mine(c));
  const unread = db.s.notifications.filter(n => isFor(n, user) && !n.read.includes(user.id)).length;
  if (!mine(c).length) return page('Home', user.name, [text('You do not hold a stall at present.')]);
  return page('Home', user.name, [
    ...mine(c).map(a => {
      const d = db.dues(a);
      return row(
        { type: 'hero', title: m('Stall {id}', { id: a.block + '-' + a.no }), sub: db.M[a.mandiId].name, label: d.total ? 'Amount due' : 'No dues. Thank you!', value: inr(d.total), note: d.total ? m('Due date: {d}', { d: String(db.s.settings['rent.dueDay']).padStart(2, '0') + '-Nov-2026' }) : '', button: d.total ? { label: 'Pay now', href: '#/pay' } : { label: 'View receipts', href: '#/receipts' } },
        facts('Validity', [['Licence valid till', date(a.licenceValid)], ['Tenure ends', date(a.tenureEnd)], ['Monthly rent', inr(a.rent)], ['Standing', chip(risk.tier === 'Low' ? 'Good standing' : risk.tier === 'Medium' ? 'Needs attention' : 'Action required', riskTone[risk.tier])], ['Notices', link(m('{n} notices', { n: myNotices(c).length }), '#/mynotices')]]));
    }),
    list('Latest messages', db.s.notifications.filter(n => isFor(n, user)).slice(0, 4).map(n => ({ t: n.text, sub: date(n.at), tone: 'blue' })), 'No notifications.'),
    unread > 0 && buttons([{ label: 'Open all notifications', href: '#/notifications' }])
  ]);
}
function pay(c) {
  const { db } = c;
  const due = mine(c).filter(a => db.dues(a).total > 0);
  return page('Pay', 'Money goes to your district RMC account', due.length ? due.flatMap(a => {
    const d = db.dues(a);
    return [
      facts(m('Stall {id}', { id: a.id }), [[m('Rent ({n} months)', { n: d.months }), inr(d.rent)], d.penalty && ['Late fee and penalty', inr(d.penalty)], ['Total due now', inr(d.total)], ['Credited to', 'RMC ' + db.D[a.districtId].name + ' collection account']]),
      form('Payment (demo gateway)', 'pay', [select('mode', 'Payment mode', ['UPI', 'Net banking'])], { args: { assetId: a.id }, submit: m('Pay {amt}', { amt: inr(d.total) }), confirm: true })
    ];
  }) : [text('No dues. Thank you!'), buttons([{ label: 'View receipts', href: '#/receipts' }])]);
}
function receipts(c) {
  const { db, user } = c;
  const done = db.s.payments.filter(p => p.occupantId === user.occupantId);
  return page('Receipts', 'Payments and month-wise ledger', [
    table('Receipts', ['Receipt', 'Date', 'Amount', 'Mode'], done.map(p => [link(p.id, '#/document/receipt.' + p.id), date(p.at), inr(p.amount), p.mode]), { empty: 'No receipts yet.' }),
    ...mine(c).map(a => table(m('Ledger for {id}', { id: a.id }), ['Month', 'Demand', 'Status'], ['Nov 2026', 'Oct 2026', 'Sep 2026', 'Aug 2026', 'Jul 2026', 'Jun 2026'].map((p, i) => [p, inr(a.rent), status(i === 0 ? (a.paidNov ? 'Paid' : 'Due') : i <= a.overdue ? 'Overdue' : 'Paid')])))
  ]);
}
function renew(c) {
  const { db } = c;
  return page('Renew', 'Renewal opens 90 days before your tenure ends', mine(c).flatMap(a => {
    const open = days(a.tenureEnd) <= 90, ok = autoEligible(db, a);
    const rent = Math.round(a.rent * (1 + db.s.settings['rent.escalationPct'] / 100) / 10) * 10;
    return [
      facts(m('Stall {id}', { id: a.id }), [['Tenure ends', date(a.tenureEnd)], ['Days left', days(a.tenureEnd)], ['Current rent', inr(a.rent)], ['Revised rent on renewal', inr(rent)], ['Eligibility', !open ? chip('Not yet open', 'grey') : ok ? chip('Auto-renew eligible', 'green') : chip('Manual review', 'amber')]]),
      open && ok && form('e-Sign renewal (demo)', 'occRenew', [field('otp', 'OTP (any 6 digits)')], { args: { assetId: a.id }, submit: 'Sign and renew' }),
      open && !ok && form('Ask for manual review', 'request', [field('text', 'Message', 'textarea')], { args: { assetId: a.id, type: 'Renewal review' }, submit: 'Send' })
    ];
  }));
}
function documents(c) {
  if (c.user.role === 'APP') return require('./portal').documentsPage(c);
  const docs = c.db.s.documents.filter(d => d.occupantId === c.user.occupantId);
  const files = Object.fromEntries(c.db.s.files.map(f => [f.id, f]));
  return page('Documents', 'Your documents and expiry reminders', [
    table('My documents', ['Type', 'Name', 'Expiry', 'Status'], docs.map(d => [d.type, files[d.fileId] ? link(d.name, '/api/file?id=' + d.fileId) : d.name, date(d.expiry), status(!d.expiry || days(d.expiry) > 30 ? 'Active' : days(d.expiry) < 0 ? 'Expired' : 'Expiring soon')]), { empty: 'No documents yet.' }),
    form('Upload a document', 'uploadDoc', [select('type', 'Type', ['Identity', 'Business', 'Licence', 'Agreement', 'NOC', 'Other']), field('name', 'Name'), field('file', 'File (PDF, JPG or PNG)', 'upload', { required: false, fills: 'name' }), field('expiry', 'Expiry date', 'date', { required: false })])
  ]);
}
function mynotices(c) {
  return page('Notices', 'Read and acknowledge', [
    table('My notices', ['Notice', 'Stall', 'Type', 'Date', 'Amount', 'Status', 'Actions'],
      myNotices(c).map(n => [link(n.id, '#/document/notice.' + n.id), n.assetId, n.type, date(n.at), n.amount ? inr(n.amount) : '—', status(n.status), n.ack ? chip('Acknowledged', 'green') : actions(act('Acknowledge', 'ackNotice', { id: n.id }))]), { empty: 'You have no notices.' })
  ]);
}
function permit(c) {
  return page('e-Permit', 'Issued only for a valid licence and active tenure', mine(c).flatMap(a => {
    const ok = days(a.licenceValid) >= 0 && days(a.tenureEnd) >= 0 && /^WB-/.test(a.licenceNo);
    return ok ? [
      { type: 'doc', title: 'Stall e-Permit (demo)', code: `APMS|${a.id}|${a.licenceNo}`, lines: [['Permit holder', c.user.name], ['Stall', a.id], ['Mandi', c.db.M[a.mandiId].name], ['Licence', a.licenceNo], ['Valid till', date(a.licenceValid < a.tenureEnd ? a.licenceValid : a.tenureEnd)]], note: 'The scannable QR code is not generated in this demo.' },
      buttons([{ label: 'Print / save as PDF', print: true }])
    ] : [text('No permit: the licence or tenure is not currently valid.')];
  }));
}
function requests(c) {
  const rows = c.db.s.requests.filter(r => r.occupantId === c.user.occupantId);
  return page('Requests', 'Repair, transfer or complaint', [
    mine(c).length > 0 && form('New request', 'request', [select('assetId', 'Stall', mine(c).map(a => [a.id, a.id])), select('type', 'Type', ['Repair', 'Transfer', 'Complaint']), field('text', 'Message', 'textarea')], { submit: 'Send' }),
    table('My requests', ['Request', 'Type', 'Message', 'Date', 'Status', 'Reply'], rows.map(r => [r.id, r.type, r.text, date(r.at), status(r.status), r.reply || '—']), { empty: 'No requests.' })
  ]);
}

function results(c) {
  const { db, user } = c;
  const apps = db.s.applications.filter(a => a.applicantId === user.id);
  const won = db.s.auctions.filter(a => a.status === 'Closed' && a.emd && a.emd[user.id]);
  const sign = (kind, id, stall, signed) => signed
    ? [facts(m('Allotment of {id}', { id: stall }), [['Status', chip('Agreement signed', 'green')], ['Letter', link('Open allotment letter', `#/document/letter.${kind}-${id}`)]])]
    : [form(m('e-Sign agreement for {id} (demo)', { id: stall }), 'esign', [field('otp', 'OTP (any 6 digits)')], { args: { kind, id }, submit: 'Sign agreement' })];
  return page('Results', 'Lottery and auction outcomes', [
    table('My applications', ['Application', 'Notice', 'Stall', 'Scrutiny', 'Result'], apps.map(a => [a.id, a.noticeId, a.stall, status(a.scrutiny), a.result ? status(a.result) : 'Awaiting draw']), { empty: 'No applications yet.' }),
    table('My auctions', ['Auction', 'Stall', 'Result', 'EMD'], won.map(a => [a.id, a.assetId, a.winner === user.id ? chip('Won', 'green') : chip('Not selected', 'grey'), a.emd[user.id].status]), { empty: 'No closed auctions yet.' }),
    ...apps.filter(a => a.result === 'Won').flatMap(a => sign('lottery', a.id, a.stall, a.signed)),
    ...won.filter(a => a.winner === user.id).flatMap(a => sign('auction', a.id, a.assetId, a.signed))
  ]);
}

// ---------- printable documents ----------
function document_(c, ref) {
  const { db, sc, user } = c;
  const [kind, id] = String(ref).split('.');
  let title, lines, note;
  if (kind === 'fee' || kind === 'emd') {
    const inScope = n => n && sc.hasMandi(n.mandiId);
    if (kind === 'fee') {
      const a = db.s.applications.find(x => x.id === id && x.paidAt);
      if (!a || !(a.applicantId === user.id || inScope(db.s.allotNotices.find(n => n.id === a.noticeId)))) outside();
      title = 'Application fee receipt (demo)';
      lines = [['Receipt', 'FEE-' + a.id], ['Date', date(a.paidAt)], ['Applicant', a.name], ['Stall', a.stall], ['Amount paid', inr(a.fee)]];
    } else {
      const au = db.s.auctions.find(x => x.id === id);
      if (!au || !au.emd || !au.emd[user.id]) outside();
      title = 'EMD receipt (demo)';
      lines = [['Receipt', 'EMD-' + au.id], ['Applicant', user.name], ['Stall', au.assetId], ['Amount paid', inr(au.emd[user.id].amount)], ['Status', au.emd[user.id].status]];
    }
    note = 'Simulated payment. Not a financial document.';
  } else if (kind === 'receipt') {
    const r = db.s.payments.find(p => p.id === id);
    if (!r || !sc.hasAsset(r.assetId) || (user.role === 'OCC' && r.occupantId !== user.occupantId)) outside();
    title = 'Rent receipt (demo)';
    lines = [['Receipt', r.id], ['Date', date(r.at)], ['Occupant', db.O[r.occupantId].name], ['Stall', r.assetId], ['Rent', inr(r.rent)], ['Late fee and penalty', inr(r.penalty)], ['Amount paid', inr(r.amount)], ['Payment mode', r.mode], ['Credited to', r.account]];
    note = 'Simulated payment. Not a financial document.';
  } else if (kind === 'notice') {
    const n = db.s.notices.find(x => x.id === id);
    const visible = n && user.role !== 'SEC' && (user.role === 'OCC' ? n.occupantId === user.occupantId && !['Pending approval', 'Rejected'].includes(n.status) : sc.hasAsset(n.assetId));
    if (!visible) outside();
    title = n.type;
    lines = [['Notice', n.id], ['Date', date(n.at)], ['To', db.O[n.occupantId].name], ['Stall', n.assetId], ['Reason', n.reason], ['Amount', n.amount ? inr(n.amount) : '—'], ['Status', n.status]];
    note = 'Please respond to the district office. Demo notice, not legally valid.';
  } else if (kind === 'letter') {
    const [type, ref2] = String(id).split(/-(.+)/);
    const item = type === 'lottery' ? db.s.applications.find(a => a.id === ref2 && a.applicantId === user.id && a.signed) : db.s.auctions.find(a => a.id === ref2 && a.winner === user.id && a.signed);
    if (!item) outside();
    const stall = item.stall || item.assetId;
    title = 'Allotment letter (demo)';
    lines = [['Allottee', user.name], ['Stall', stall], ['Mandi', db.M[db.A[stall].mandiId].name], ['Mode', type === 'lottery' ? 'Lottery' : 'e-Auction'], ['e-Signed on', date(item.signed)]];
    note = 'Demo document, not legally valid.';
  } else outside();
  return page(title, 'Department of Agricultural Marketing · Government of West Bengal', [
    { type: 'doc', title, lines, note },
    buttons([{ label: 'Print / save as PDF', print: true }])
  ]);
}

module.exports = { today, capture, vacant, submitted, home, pay, receipts, renew, documents, mynotices, permit, requests, results, document: document_ };
