// Permission and journey tests against the real HTTP API. Run: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createServer } = require('../server');
const policy = require('../lib/policy');

const file = path.join(os.tmpdir(), 'apms-test-' + process.pid + '.json');
let server, base, db;
const USERS = { SEC: 'U-SEC', SA: 'U-SA', DO: 'U-DO-HGL', NAD: 'U-DO-NAD', FO: 'U-FO-HGL', AUD: 'U-AUD', OCC: 'U-OCC', APP: 'U-APP' };
const cookie = {};
const A102 = 'HGL-KB03-A-102', B107 = 'HGL-KB03-B-107';
const PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 demo identity proof').toString('base64');
const keepCookie = r => r.headers.get('set-cookie').split(';')[0];

async function req(who, url, body, headers) {
  const res = await fetch(base + url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(who ? { Cookie: cookie[who] } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = null; }
  return { status: res.status, json, text, headers: res.headers };
}
const page = (who, name, arg = '') => req(who, `/api/page?name=${name}&arg=${encodeURIComponent(arg)}`);
const act = (who, name, params) => req(who, '/api/action', { name, params });
const ok = async p => { const r = await p; assert.equal(r.status, 200, r.text); return r.json; };
const denied = async p => assert.equal((await p).status, 403);

test.before(async () => {
  server = createServer(file);
  db = server.db;
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://localhost:' + server.address().port;
  for (const [who, userId] of Object.entries(USERS)) {
    const account = db.s.users.find(u => u.id === userId);
    const r = who === 'OCC' || who === 'APP'
      ? await req(null, '/api/portal/login', { mobile: account.mobile, password: 'Demo@1234' })
      : await req(null, '/api/login', { mobile: account.mobile, otp: '123456' });
    assert.equal(r.status, 200, who + ' ' + r.text);
    cookie[who] = r.headers.get('set-cookie').split(';')[0];
  }
});
test.after(() => { server.close(); fs.rmSync(file, { force: true }); });

test('no session means no data, and sample data is not served as a file', async () => {
  assert.equal((await page(null, 'dashboard')).status, 401);
  assert.equal((await act(null, 'recordPayment', { assetId: A102 })).status, 401);
  assert.equal((await req(null, '/data.js')).status, 404);
  assert.equal((await req(null, '/..%2Flib%2Fseed.js')).status, 403);
  assert.notEqual((await req(null, '/../data/state.json')).status, 200);
});

test('each persona lands on its own screen and can open every item in its menu', async () => {
  for (const who of Object.keys(USERS)) {
    const me = await ok(req(who, '/api/me'));
    assert.equal(me.landing, policy.LANDING[me.user.role]);
    for (const [, items] of me.menu) for (const [name] of items) await ok(page(who, name));
    await ok(page(who, me.landing));
  }
});

test('every page outside a role is refused', async () => {
  for (const who of Object.keys(USERS)) {
    const role = (await ok(req(who, '/api/me'))).user.role;
    for (const name of Object.keys(policy.PAGES)) if (!policy.PAGES[name].includes(role)) await denied(page(who, name));
  }
});

test('view-only and field roles cannot change money or records', async () => {
  for (const who of ['SEC', 'AUD', 'FO', 'APP', 'OCC']) await denied(act(who, 'recordPayment', { assetId: A102 }));
  for (const who of ['SEC', 'AUD']) {
    await denied(act(who, 'vacate', { assetId: A102, reason: 'x' }));
    await denied(act(who, 'raiseNotice', { assetId: B107, step: 1, reason: 'x' }));
  }
  await denied(act('DO', 'saveSettings', { 'rent.dueDay': '12' }));
  await denied(act('DO', 'confirmBatch', { id: 'x' }));
  const sec = JSON.stringify((await ok(page('SEC', 'asset', B107))).page);
  assert.ok(!sec.includes('"type":"form"') && !sec.includes('"action"'), 'Secretary sees no forms or action buttons');
});

test('district officers see and change only their own district', async () => {
  for (const [name, arg] of [['asset', A102], ['mandi', 'HGL-KB03']]) await denied(page('NAD', name, arg));
  await denied(act('NAD', 'recordPayment', { assetId: A102 }));
  await denied(act('NAD', 'vacate', { assetId: A102, reason: 'x' }));
  const all = ['dashboard', 'mandis', 'mandimanage', 'assets', 'occupants', 'licences', 'rent', 'dues', 'allreceipts', 'renewals', 'applications', 'allotment', 'auctions', 'risk', 'notices', 'audit', 'messages', 'street', 'photos'];
  for (const name of all) assert.ok(!(await ok(page('NAD', name))).page.sections.some(s => JSON.stringify(s).includes('HGL-')), name + ' leaks Hooghly data');
  assert.ok(!(await page('NAD', 'search', 'ramesh saha')).text.includes('Saha Vegetable'));
});

test('field officer: assigned Mandis only and no money anywhere', async () => {
  await denied(page('FO', 'mandi', 'HGL-KB05'));
  for (const [name, arg] of [['mandi', 'HGL-KB03'], ['assets', ''], ['asset', B107], ['occupants', ''], ['occupant', db.A[B107].occupantId], ['today', ''], ['map', '']]) {
    const r = await page('FO', name, arg);
    assert.equal(r.status, 200);
    assert.ok(!r.text.includes('₹'), name + ' shows an amount');
    assert.ok(!/Months overdue|Rent ledger|Risk profile|Collection/.test(r.text), name + ' shows financial or risk data');
  }
});

test('occupant sees own records only; applicant sees no occupant data', async () => {
  await denied(page('OCC', 'document', 'notice.NT-1'));
  await denied(act('OCC', 'pay', { assetId: B107, mode: 'UPI' }));
  await denied(act('OCC', 'ackNotice', { id: 'NT-1' }));
  assert.ok(!(await page('OCC', 'home')).text.includes('Bikash'));
  for (const name of ['start', 'vacancies', 'bidding', 'results', 'payments']) assert.ok(!/Ramesh|Bikash|HGL-KB03-A-/.test((await page('APP', name)).text));
  await denied(page('APP', 'asset', A102));
});

test('rent cycle: occupant pays, ledger and officer are updated', async () => {
  const before = db.dues(db.A[A102]).total;
  assert.equal(before, 5000);
  const r = await ok(act('OCC', 'pay', { assetId: A102, mode: 'UPI' }));
  assert.match(r.goto, /^document\/receipt\./);
  assert.equal(db.dues(db.A[A102]).total, 0);
  await ok(page('OCC', r.goto.split('/')[0], r.goto.split('/')[1]));
  assert.ok((await page('DO', 'notifications')).text.includes(A102));
  assert.equal((await act('OCC', 'pay', { assetId: A102, mode: 'UPI' })).status, 400);
});

test('field capture: geofence, district approval, encroachment case', async () => {
  const capture = { assetId: 'HGL-KB03-A-105', samplePhoto: true, present: 'Yes', areaOk: 'No', encType: 'Aisle or common passage', extra: 40, location: 'outside' };
  assert.equal((await act('FO', 'capture', capture)).status, 400);
  await ok(act('FO', 'capture', { ...capture, location: 'inside' }));
  const ph = db.s.photos[0];
  await denied(act('NAD', 'reviewPhoto', { id: ph.id, decision: 'Approved' }));
  await denied(act('SA', 'reviewPhoto', { id: ph.id, decision: 'Approved' })); // not escalated
  await ok(act('DO', 'reviewPhoto', { id: ph.id, decision: 'Approved' }));
  assert.equal(db.A['HGL-KB03-A-105'].status, 'Encroached');
  assert.ok(db.s.cases.some(k => k.assetId === 'HGL-KB03-A-105' && k.status === 'Open'));
});

test('enforcement: approval, acknowledgement, waiver, auditor verification', async () => {
  await ok(act('SA', 'decideNotice', { id: 'NT-3', decision: 'approve' }));
  await denied(act('DO', 'waive', { id: 'NT-2', reason: 'x' }));
  await ok(act('SA', 'waive', { id: 'NT-2', reason: 'First year hardship' }));
  await denied(act('SA', 'verifyWaiver', { id: 'NT-2' }));
  await ok(act('AUD', 'verifyWaiver', { id: 'NT-2' }));
  assert.ok(db.s.audit.some(e => e.entity === 'Waiver verification'));
});

test('import: 3 errors, 2 duplicates, hidden until the State Admin confirms', async () => {
  const csv = (await req('DO', '/api/sample.csv')).text;
  const v = (await ok(act('DO', 'previewImport', { csv }))).preview;
  assert.equal(v.rows.filter(r => r.errors.length).length, 3);
  assert.equal(v.rows.filter(r => r.duplicate && !r.errors.length).length, 2);
  await ok(act('DO', 'commitImport', { csv }));
  assert.ok(!db.M['HGL-KB09']);
  const batch = db.s.batches[0];
  await denied(act('DO', 'confirmBatch', { id: batch.id }));
  await ok(act('SA', 'confirmBatch', { id: batch.id }));
  assert.ok(db.M['HGL-KB09']);
  await ok(page('DO', 'mandi', 'HGL-KB09'));
  await denied(page('NAD', 'mandi', 'HGL-KB09'));
});

test('application to licence: profile, documents, scrutiny, draw, e-sign, licence', async () => {
  const stall = 'HGL-KB03-C-101';
  const application = { choice: 'AN-1.' + stall, business: 'Annapurna SHG', trade: 'Vegetables', address: 'Chinsurah, Hooghly', declare: true, identity: { name: 'id.pdf', data: PDF } };
  assert.equal((await act('APP', 'submitApplication', application)).status, 400); // profile not set up
  await ok(act('APP', 'saveProfile', { consent: true, category: 'SHG', districtId: 'HGL', trade: 'Vegetables', address: 'Chinsurah, Hooghly' }));
  assert.equal((await act('APP', 'submitApplication', { ...application, identity: null })).status, 400);
  assert.equal((await act('APP', 'submitApplication', { ...application, identity: { name: 'x.pdf', data: 'data:application/pdf;base64,' + Buffer.from('<script>').toString('base64') } })).status, 400, 'content is checked, not the name');
  await ok(act('APP', 'submitApplication', application));
  assert.equal((await act('APP', 'submitApplication', application)).status, 400); // once only
  const mine = db.s.applications.find(a => a.applicantId === 'U-APP');
  const doc = db.s.files.find(x => x.applicationId === mine.id);
  assert.equal((await req('APP', '/api/file?id=' + doc.id)).status, 200);
  assert.equal((await req('DO', '/api/file?id=' + doc.id)).status, 200);
  for (const who of ['NAD', 'FO', 'OCC', 'SEC']) assert.equal((await req(who, '/api/file?id=' + doc.id)).status, 403, who);
  assert.equal((await req(null, '/api/file?id=' + doc.id)).status, 401);
  assert.ok((await page('DO', 'applications')).text.includes(mine.id));
  await ok(page('DO', 'application', mine.id));
  await denied(page('NAD', 'application', mine.id));
  await ok(page('APP', 'myapp', mine.id));
  await ok(page('APP', 'document', 'fee.' + mine.id));

  assert.equal((await act('DO', 'runLottery', { id: 'AN-1' })).status, 400); // scrutiny pending
  // only three others stay eligible, so with four stalls the demo applicant is certain to win
  const others = db.s.applications.filter(a => a.noticeId === 'AN-1' && a.applicantId !== 'U-APP');
  for (const [i, a] of others.entries()) await ok(act('DO', 'scrutinise', { id: a.id, decision: i < 3 ? 'Eligible' : 'Ineligible', reason: 'Documents incomplete' }));
  await ok(act('DO', 'scrutinise', { id: mine.id, decision: 'Eligible' }));
  await ok(act('DO', 'runLottery', { id: 'AN-1' }));
  assert.equal(mine.result, 'Won');
  const won = db.s.applications.filter(a => a.noticeId === 'AN-1' && a.result === 'Won');
  assert.equal(new Set(won.map(a => a.stall)).size, won.length, 'no stall is given twice');
  await ok(act('APP', 'esign', { kind: 'lottery', id: mine.id, otp: '222222' }));
  const asset = db.A[mine.stall];
  assert.equal(asset.status, 'Occupied');
  assert.ok((await page('DO', 'licences')).text.includes('Issue licence'));
  assert.equal((await act('DO', 'issueLicence', { assetId: asset.id, licenceNo: 'abc' })).status, 400);
  await ok(act('DO', 'issueLicence', { assetId: asset.id, licenceNo: 'WB-AGM-TL-2026-000123' }));
  assert.equal(asset.licenceNo, 'WB-AGM-TL-2026-000123');

  // the new allottee gets a linked stall-holder view over the same record
  const sw = await req('APP', '/api/action', { name: 'switchAccount' });
  assert.equal(sw.status, 200);
  assert.equal(sw.json.user.role, 'OCC');
  cookie.WINNER = keepCookie(sw);
  assert.ok((await page('WINNER', 'home')).text.includes(asset.block + '-' + asset.no));
  cookie.APP = keepCookie(await req(null, '/api/portal/login', { mobile: '9000000008', password: 'Demo@1234' }));

  const au = db.s.auctions.find(a => a.noticeId === 'AN-2');
  assert.equal((await act('APP', 'bid', { id: au.id, amount: au.reserve })).status, 400); // no EMD yet
  await ok(act('APP', 'payEmd', { id: au.id }));
  assert.equal((await act('APP', 'bid', { id: au.id, amount: au.reserve - 1 })).status, 400);
  await ok(act('APP', 'bid', { id: au.id, amount: au.reserve }));
  await ok(act('DO', 'closeAuction', { id: au.id }));
  const occupants = db.s.occupants.length;
  await ok(act('APP', 'esign', { kind: 'auction', id: au.id, otp: '333333' }));
  assert.equal(db.A[au.assetId].status, 'Occupied');
  assert.equal(db.s.occupants.length, occupants, 'the same person is not recorded twice');
  await ok(page('APP', 'results'));
  await ok(page('APP', 'payments'));
  await ok(page('APP', 'document', 'letter.lottery-' + mine.id));
  await ok(page('APP', 'document', 'emd.' + au.id));
});

test('requests reach the district officer and the reply reaches the occupant', async () => {
  await ok(act('OCC', 'request', { assetId: A102, type: 'Complaint', text: 'Drain is blocked' }));
  const r = db.s.requests[0];
  assert.ok((await page('DO', 'messages')).text.includes('Drain is blocked'));
  await ok(act('DO', 'replyRequest', { id: r.id, reply: 'Work order raised' }));
  assert.ok((await page('OCC', 'requests')).text.includes('Work order raised'));
});

test('outbox entries stay within their district', async () => {
  await ok(act('DO', 'broadcast', { audience: 'All occupants', message: 'Hooghly only notice' }));
  assert.ok((await page('DO', 'messages')).text.includes('Hooghly only notice'));
  assert.ok(!(await page('NAD', 'messages')).text.includes('Hooghly only notice'));
});

test('every link on every screen opens for the role that sees it', async () => {
  const dead = [];
  for (const who of Object.keys(USERS)) {
    const me = await ok(req(who, '/api/me'));
    const seen = new Set(), queue = me.menu.flatMap(g => g[1].map(i => '#/' + i[0])).concat('#/notifications');
    const perPage = {};
    const collect = node => {
      if (Array.isArray(node)) return node.forEach(collect);
      if (!node || typeof node !== 'object') return;
      for (const [k, v] of Object.entries(node)) {
        if ((k === 'href' || k === 'base') && typeof v === 'string' && v.startsWith('#/')) queue.push(k === 'base' ? v : v);
        else collect(v);
      }
    };
    while (queue.length) {
      const href = queue.shift();
      const [name, ...rest] = href.slice(2).split('/');
      const arg = decodeURIComponent(rest.join('/'));
      const key = name + '/' + arg;
      // a few records of each screen type are enough
      if (seen.has(key) || (perPage[name] = (perPage[name] || 0) + 1) > 6) continue;
      seen.add(key);
      const r = await page(who, name, arg);
      if (r.status !== 200) dead.push(`${who} ${href} -> ${r.status}`);
      else collect(r.json.page);
    }
    assert.ok(seen.size >= me.menu.flatMap(g => g[1]).length);
  }
  assert.deepEqual(dead, []);
});

test('portal: register, sign in with password, reset it; public vacancies need no sign-in', async () => {
  const guest = await req(null, '/api/public/vacancies');
  assert.equal(guest.status, 200);
  assert.ok(!/Ramesh|Bikash|OCC-/.test(guest.text), 'public list carries no private data');

  const form = { name: 'Sima Das', mobile: '9812345678', password: 'Stall2026x', otp: '123456', consent: true };
  for (const wrong of [{ name: 'ab' }, { mobile: '12345' }, { password: 'short' }, { password: 'lettersonly' }, { otp: '1' }, { consent: false }, { name: '<b>x</b>' }])
    assert.ok((await req(null, '/api/portal/register', { ...form, ...wrong })).status >= 400, JSON.stringify(wrong));
  const r = await req(null, '/api/portal/register', form);
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.app, 'portal');
  assert.equal(r.json.landing, 'profile');
  assert.equal((await req(null, '/api/portal/register', form)).status, 409);
  cookie.NEW = keepCookie(r);
  await ok(page('NEW', 'start'));
  await denied(page('NEW', 'dashboard'));
  assert.ok(!fs.readFileSync(file, 'utf8').includes(form.password), 'password is not stored in clear');

  // a registered person cannot be entered with an OTP alone
  assert.equal((await req(null, '/api/login', { mobile: form.mobile, otp: '123456' })).status, 401);
  assert.equal((await req(null, '/api/portal/login', { mobile: form.mobile, password: 'Wrong12345' })).status, 401);
  assert.equal((await req(null, '/api/portal/login', { mobile: form.mobile, password: form.password })).status, 200);
  assert.equal((await req(null, '/api/portal/reset', { mobile: form.mobile, otp: '111111', password: 'NewPass2026' })).status, 200);
  assert.equal((await req(null, '/api/portal/login', { mobile: form.mobile, password: form.password })).status, 401);
  assert.equal((await req(null, '/api/portal/login', { mobile: form.mobile, password: 'NewPass2026' })).status, 200);
  assert.equal((await page('NEW', 'start')).status, 401, 'old sessions end on password change');
  assert.equal((await req(null, '/api/portal/reset', { mobile: '9000000008', otp: '111111', password: 'NewPass2026' })).status, 403);
  assert.equal((await req(null, '/api/portal/login', { mobile: '9000000008', password: 'Demo@1234' })).status, 200);
  assert.equal((await req(null, '/api/portal/login', { mobile: '9000000002', password: 'Demo@1234' })).status, 401, 'staff cannot sign in at the portal');
  assert.equal((await req(null, '/api/login', { mobile: '9000000008', otp: '123456' })).status, 401, 'portal accounts cannot enter the Admin Panel');
  for (let i = 0; i < 5; i++) await req(null, '/api/portal/login', { mobile: '9777777777', password: 'Wrong12345' });
  assert.equal((await req(null, '/api/portal/login', { mobile: '9777777777', password: 'Wrong12345' })).status, 429);
});

test('custom roles narrow a template and are enforced on pages and actions', async () => {
  await denied(act('DO', 'createRole', { name: 'X', template: 'DO' }));
  const made = await ok(act('SA', 'createRole', { name: 'Rent Clerk', template: 'DO' }));
  const roleId = made.goto.split('/')[1];
  await ok(page('SA', 'role', roleId));
  // asking for more than the template allows is dropped
  await ok(act('SA', 'saveRole', { id: roleId, modules: ['dashboard', 'assets', 'rent', 'users', 'nonsense'], actions: ['recordPayment', 'saveSettings', 'addUser', 'vacate'] }));
  const role = db.s.roles.find(r => r.id === roleId);
  assert.deepEqual(role.modules, ['dashboard', 'assets', 'rent']);
  assert.deepEqual(role.actions.sort(), ['recordPayment', 'vacate']);
  await ok(act('SA', 'saveRole', { id: roleId, modules: ['dashboard', 'assets', 'rent'], actions: ['recordPayment'] }));

  const invite = await ok(act('SA', 'addUser', { name: 'Nilima Roy', mobile: '9811111111', roleKey: roleId, districtId: 'HGL' }));
  const token = invite.link.value.split('/').pop();
  assert.equal((await req(null, '/api/login', { mobile: '9811111111', otp: '123456' })).status, 401, 'not active before accepting');
  assert.equal((await req(null, '/api/invite?token=' + token)).json.name, 'Nilima Roy');
  const accepted = await req(null, '/api/invite', { token, otp: '123456' });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.json.user.roleName, 'Rent Clerk');
  assert.equal((await req(null, '/api/invite', { token, otp: '123456' })).status, 404, 'link works once');
  cookie.CLERK = keepCookie(accepted);

  const menu = accepted.json.menu.flatMap(g => g[1].map(i => i[0]));
  assert.deepEqual(menu.sort(), ['assets', 'dashboard', 'rent']);
  await denied(page('CLERK', 'occupants'));
  await denied(page('CLERK', 'users'));
  await denied(act('CLERK', 'vacate', { assetId: 'HGL-KB03-A-104', reason: 'x' }));
  await denied(act('CLERK', 'raiseNotice', { assetId: B107, step: 1, reason: 'x' }));
  const asset = (await ok(page('CLERK', 'asset', B107))).page;
  const text = JSON.stringify(asset);
  assert.ok(text.includes('"action":"recordPayment"'), 'granted action is offered');
  assert.ok(!text.includes('"action":"vacate"') && !text.includes('"action":"editAsset"'), 'other actions are removed from the page');
  assert.ok(!text.includes('#/occupant/'), 'no links to screens the role cannot open');
  await ok(act('CLERK', 'recordPayment', { assetId: B107, mode: 'Cash' }));
  await denied(page('CLERK', 'asset', 'NAD-KB01-A-101'));

  assert.equal((await act('SA', 'deleteRole', { id: roleId })).status, 400, 'role in use');
  const user = db.s.users.find(u => u.mobile === '9811111111');
  await ok(act('SA', 'toggleUser', { id: user.id }));
  assert.equal((await page('CLERK', 'dashboard')).status, 401, 'deactivated at once');
});

test('Excel import and approval workflow settings', async () => {
  const book = await fetch(base + '/api/sample.xlsx', { headers: { Cookie: cookie.DO } });
  assert.equal(book.status, 200);
  const xlsx = Buffer.from(await book.arrayBuffer()).toString('base64');
  const r = await ok(act('DO', 'previewImport', { xlsx }));
  assert.equal(r.preview.rows.length, 27);
  assert.equal(r.preview.rows.filter(x => x.errors.length).length, 3);
  assert.equal((await act('DO', 'previewImport', { xlsx: Buffer.from('not a workbook').toString('base64') })).status, 400);

  await ok(act('SA', 'saveSettings', { 'approval.allotmentNotice': 'No' }));
  const vacant = db.s.assets.find(a => a.mandiId === 'HGL-KB02' && a.status === 'Vacant');
  if (vacant) {
    await ok(act('DO', 'createAllotNotice', { mandiId: vacant.mandiId, title: 'Direct publish', stalls: [vacant.id], mode: 'Lottery', closes: '2026-12-20', fee: 100 }));
    assert.equal(db.s.allotNotices[0].status, 'Published');
  }
  await ok(act('SA', 'saveSettings', { 'approval.allotmentNotice': 'Yes' }));
});

test('role cards open demo accounts only; real accounts need their own sign-in', async () => {
  const cards = (await req(null, '/api/accounts')).json;
  assert.equal(cards.length, 8);
  assert.equal((await req(null, '/api/login', { userId: 'U-SA', otp: '123456' })).status, 200);
  assert.equal((await req(null, '/api/login', { userId: 'U-SA' })).status, 401, 'OTP still required');
  const real = db.s.users.filter(u => !u.demo && u.active);
  assert.ok(real.length, 'there are real accounts to protect');
  for (const u of real) {
    assert.equal((await req(null, '/api/login', { userId: u.id, otp: '123456' })).status, 401, u.id);
    assert.ok(!cards.some(c => c.id === u.id));
  }
});

test('both applications and static files are served', async () => {
  assert.ok((await req(null, '/')).text.includes('data-app="admin"'));
  assert.ok((await req(null, '/portal')).text.includes('data-app="portal"'));
  const f = await fetch(base + '/fonts/public-sans-latin-400-normal.woff2');
  assert.equal(f.headers.get('content-type'), 'font/woff2');
  assert.match((await fetch(base + '/logo.svg')).headers.get('content-type'), /^image\/svg\+xml/);
  assert.equal((await fetch(base + '/img/mandi.jpg')).headers.get('content-type'), 'image/jpeg');
});

test('cross-site posts and foreign host names are refused; data survives restart', async () => {
  assert.equal((await req('DO', '/api/action', { name: 'markRead' }, { Origin: 'http://evil.example' })).status, 403);
  const form = await fetch(base + '/api/action', { method: 'POST', headers: { Cookie: cookie.DO, 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(form.status, 415);
  const status = await new Promise(resolve => require('http').get({ port: server.address().port, path: '/health', headers: { host: 'evil.example' } }, r => resolve(r.statusCode)));
  assert.equal(status, 421);
  assert.ok(JSON.parse(fs.readFileSync(file, 'utf8')).requests.some(r => r.text === 'Drain is blocked'));
});

test('open demo: any dummy details sign in or register, but role permissions still apply', async t => {
  const other = path.join(os.tmpdir(), 'apms-open-' + process.pid + '.json');
  const demo = createServer(other, { open: true });
  await new Promise(r => demo.listen(0, '127.0.0.1', r));
  t.after(() => { demo.close(); fs.rmSync(other, { force: true }); });
  const root = 'http://localhost:' + demo.address().port;
  const post = (url, body, c) => fetch(root + url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(c ? { Cookie: c } : {}) }, body: JSON.stringify(body) });
  const call = async (url, body) => { const r = await post(url, body); return { status: r.status, json: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };

  assert.equal((await (await fetch(root + '/api/mode')).json()).open, true);
  assert.equal((await call('/api/login', { mobile: '1234', otp: '1' })).json.user.role, 'SA');
  assert.equal((await call('/api/login', { mobile: '9000000005', otp: 'x' })).json.user.role, 'FO', 'a known number keeps its role');
  const anyone = await call('/api/portal/login', { mobile: '5551234', password: 'x' });
  assert.equal(anyone.json.user.role, 'APP');
  const made = await call('/api/portal/register', { name: 'ab', mobile: '777', password: '1', otp: '1' });
  assert.equal(made.status, 200);
  assert.equal(made.json.landing, 'profile');
  assert.equal((await call('/api/portal/register', { name: '', mobile: '', password: '', otp: '' })).status, 200);
  assert.equal((await call('/api/portal/register', { name: '<img>', mobile: '888', password: 'x' })).json.user.name, 'img', 'markup is stripped');
  assert.equal((await fetch(root + '/api/page?name=dashboard&arg=', { headers: { Cookie: anyone.cookie } })).status, 403);
  assert.equal((await post('/api/action', { name: 'saveSettings', params: {} }, anyone.cookie)).status, 403);
  demo.db.s.users.find(u => u.id === 'U-AUD').active = false;
  assert.equal((await call('/api/login', { mobile: '9000000006', otp: '1' })).status, 401, 'switched-off accounts stay off');
});
