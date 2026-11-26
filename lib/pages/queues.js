// "What is waiting for me" for officers and the auditor.
const { days, m } = require('../db');

function dutyQueue(c) {
  const { db, sc, user } = c;
  const s = db.s, items = [];
  const add = (n, key, href, tone = 'amber') => { if (n) items.push({ t: m(key, { n }), href, tone }); };
  const inScope = x => sc.hasAsset(x.assetId);
  const photos = s.photos.filter(p => p.status === 'Pending' && inScope(p));
  const old = x => days(x.at) <= -s.settings['alert.escalationDays'];
  const requests = s.requests.filter(r => r.status === 'Open' && inScope(r)).length;
  const repair = sc.assets.filter(a => a.unbid >= s.settings['allotment.unbidRoundsForRepair']).length;
  const cases = s.cases.filter(k => k.status !== 'Resolved' && inScope(k)).length;

  if (user.role === 'SA') {
    add(s.batches.filter(b => b.status === 'Pending confirmation').length, '{n} import batches to confirm', '#/import');
    add(s.notices.filter(n => n.status === 'Pending approval' && !old(n)).length, '{n} penalties or notices to approve', '#/risk');
    add(s.allotNotices.filter(n => n.status === 'Pending approval').length, '{n} allotment notices to approve', '#/allotment');
    add(photos.filter(old).length, '{n} escalated photo reviews', '#/photos', 'red');
    add(s.notices.filter(n => n.status === 'Pending approval' && old(n)).length, '{n} approvals pending beyond the escalation limit', '#/risk', 'red');
    add(s.cases.filter(k => k.status === 'Escalated').length, '{n} escalated encroachment cases', '#/encroachments', 'red');
  }
  if (user.role === 'DO') {
    add(photos.length, '{n} field photos to approve', '#/photos');
    add(requests, '{n} occupant requests to answer', '#/messages');
    add(cases, '{n} encroachment cases to act on', '#/encroachments', 'red');
    add(sc.assets.filter(a => a.occupantId && days(a.tenureEnd) <= 90).length, '{n} renewals within 90 days', '#/renewals');
    add(sc.assets.filter(a => a.overdue).length, '{n} stalls with overdue rent', '#/rent', 'red');
    add(s.applications.filter(a => a.scrutiny === 'Pending' && s.allotNotices.some(n => n.id === a.noticeId && n.status === 'Published' && sc.hasMandi(n.mandiId))).length, '{n} applications to scrutinise', '#/allotment');
    add(s.batches.filter(b => b.status === 'Pending confirmation' && b.districtId === user.districtId).length, '{n} import batches awaiting state confirmation', '#/import', 'blue');
    add(repair, '{n} stalls flagged for repair priority', '#/repair', 'purple');
  }
  if (user.role === 'AUD') {
    add(s.notices.filter(n => n.status === 'Waived' && !n.verifiedBy).length, '{n} waivers to verify', '#/risk');
    add(cases, '{n} open encroachment cases', '#/encroachments', 'red');
    add(sc.occupants.filter(o => o.litigation).length, '{n} occupants with open litigation', '#/occupants', 'amber');
    add(sc.occupants.filter(o => sc.held(o.id).length > s.settings['risk.concentrationMaxStalls']).length, '{n} occupants above the stall limit', '#/report/concentration', 'purple');
  }
  return items;
}

module.exports = { dutyQueue };
