// A second demo applicant (mobile 9000000009) with a complete profile, documents, one application
// and one auction bid, so the portal screens have content. Added when the server is started by hand;
// the tests build their server without it. All details are made up.
const path = require('path');
const { DEMO_PASSWORD, hashPassword, saveUpload } = require('./accounts');
const { TODAY, addDays, m } = require('./db');

const ID = 'U-APP-SAMPLE';
const MOBILE = '9000000009';

/** a tiny, valid one-line PDF used as a stand-in document */
function pdf(title) {
  const stream = `BT /F1 16 Tf 40 780 Td (${title} - sample document for the demo) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((o, i) => { const at = body.length; body += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(n => String(n).padStart(10, '0') + ' 00000 n ').join('\n')}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

function addSampleApplicant(db) {
  const { s } = db;
  const already = s.users.find(u => u.id === ID);
  if (already) { already.demo = true; return db.save(); }
  if (s.users.some(u => u.mobile === MOBILE)) return;
  const user = {
    id: ID, name: 'Rina Mondal', role: 'APP', mobile: MOBILE, active: true, demo: true, registered: true, pass: hashPassword(DEMO_PASSWORD),
    category: 'Women', districtId: 'HGL', business: 'Rina Fresh Produce', trade: 'Vegetables', address: 'Station Road, Chinsurah, Hooghly',
    guardian: 'Gopal Mondal', dob: '1991-04-12', gender: 'Female', email: 'rina.mondal@example.com', pin: '712101',
    bankName: 'State Bank of India', ifsc: 'SBIN0000001', accountLast4: '4321'
  };
  s.users.push(user);

  const dir = path.join(path.dirname(db.file), 'uploads');
  const files = ['Identity proof', 'Address proof', 'Photograph', 'Category certificate', 'Bank passbook'].map((type, i) => {
    const buf = pdf(type);
    const id = saveUpload(dir, { buf, ext: 'pdf' });
    const file = { id, owner: ID, type, name: type.toLowerCase().replace(/ /g, '-') + '.pdf', ext: 'pdf', mime: 'application/pdf', size: buf.length, at: addDays(TODAY, -6 + i), vault: true };
    s.files.push(file);
    return file;
  });

  const lottery = s.allotNotices.find(n => n.id === 'AN-1' && n.status === 'Published');
  const stall = lottery && lottery.stalls.find(id => db.A[id].status === 'Vacant');
  if (stall) {
    const ap = { id: db.id('AP'), noticeId: lottery.id, applicantId: ID, name: user.name, category: user.category, stall, scrutiny: 'Pending', result: '', fee: lottery.fee, paidAt: addDays(TODAY, -2), at: addDays(TODAY, -2), business: user.business, trade: user.trade, address: user.address };
    s.applications.push(ap);
    files.filter(f => ['Identity proof', 'Address proof', 'Category certificate'].includes(f.type))
      .forEach(f => s.files.push({ ...f, id: db.id('F'), src: f.id, vault: false, applicationId: ap.id }));
    s.notifications.unshift({ id: db.id('NF'), to: ID, text: m('Your application {id} was submitted.', { id: ap.id }), at: ap.at, read: [] });
  }

  const auction = s.auctions.find(a => a.status === 'Live');
  if (auction) {
    auction.emd ||= {};
    auction.emd[ID] = { amount: Math.round(auction.reserve * 12 * s.settings['auction.emdPct'] / 100), status: 'Paid' };
    if (!auction.bids.length) auction.bids.unshift({ who: ID, amount: auction.reserve, at: Date.now() });
  }
  db.save();
}

module.exports = { addSampleApplicant, MOBILE };
