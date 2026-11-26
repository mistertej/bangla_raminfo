// APMS local server: the Admin Panel (/) and the Applicant Portal (/portal) share this one data layer.
// No dependencies. Run: node server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { open, TODAY, date, asOf } = require('./lib/db');
const policy = require('./lib/policy');
const actions = require('./lib/actions');
const importer = require('./lib/importer');
const xlsx = require('./lib/xlsx');
const accounts = require('./lib/accounts');
const ui = require('./lib/ui');
ui.PAGE_OK = (user, page) => policy.canOpen(user, page);

const portalPages = require('./lib/pages/portal');
const PAGES = Object.assign({}, require('./lib/pages/registry'), require('./lib/pages/operations'), require('./lib/pages/admin'), require('./lib/pages/self'), require('./lib/pages/manage'), portalPages);
const ROOT = path.join(__dirname, 'site');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
const BINARY = new Set(['font/woff2', 'image/jpeg', 'image/png']);
const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY' };
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** options.open: any dummy details can sign in or register (local demos only). Role permissions still apply. */
function createServer(stateFile, options = {}) {
  const openDemo = !!options.open;
  const db = open(stateFile);
  const sessions = new Map(), attempts = new Map();
  const Fail = actions.Fail;

  const send = (res, status, body, type = 'application/json', extra) => {
    const cache = BINARY.has(type) ? { 'Cache-Control': 'max-age=86400' } : {};
    res.writeHead(status, { ...HEADERS, 'Content-Type': BINARY.has(type) ? type : type + '; charset=utf-8', ...cache, ...extra });
    res.end(type === 'application/json' ? JSON.stringify(body) : body);
  };
  const tokenOf = req => (/(?:^|;\s*)apms=([a-f0-9]+)/.exec(req.headers.cookie || '') || [])[1];
  const sessionUser = req => {
    const user = db.s.users.find(u => u.id === sessions.get(tokenOf(req)));
    return user && user.active ? policy.withGrant(db, user) : null;
  };
  const portal = user => policy.PORTAL_ROLES.includes(user.role);
  const roleName = user => user.grant ? user.grant.name : policy.ROLE_NAMES[user.role];
  const linked = user => db.s.users.some(u => u.active && (u.linkedTo === user.id || u.id === user.linkedTo));
  const me = user => ({
    user: { name: user.name, role: user.role, roleName: roleName(user), district: user.districtId && !portal(user) ? db.D[user.districtId].name : '' },
    app: portal(user) ? 'portal' : 'admin', demo: !!user.demo, menu: policy.menuFor(user), landing: policy.landingFor(user), today: date(TODAY), linked: portal(user) && linked(user),
    unread: db.s.notifications.filter(n => policy.isFor(n, user) && !n.read.includes(user.id)).length
  });
  const readBody = req => new Promise((resolve, reject) => {
    let size = 0; const parts = [];
    req.on('data', d => { size += d.length; if (size > 3e6) { reject(new Fail(413, 'The upload is too large.')); req.destroy(); } else parts.push(d); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}') || {}); } catch { reject(new Fail(400, 'Bad request.')); } });
  });
  const signIn = (res, user, extra) => {
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, user.id);
    policy.withGrant(db, user);
    db.audit(user, 'LOGIN', 'Session', user.id, user.districtId); db.save();
    return send(res, 200, { ...me(user), ...extra }, 'application/json', { 'Set-Cookie': `apms=${token}; HttpOnly; SameSite=Strict; Path=/` });
  };
  const checkOtp = v => { if (!/^\d{6}$/.test(String(v))) throw new Fail(401, 'Enter any 6 digits as the OTP (demo).'); };
  const checkMobile = v => { if (!/^[6-9]\d{9}$/.test(String(v))) throw new Fail(400, 'Enter a 10-digit mobile number starting with 6 to 9.'); return String(v); };
  const checkPassword = v => { if (!accounts.strongEnough(v)) throw new Fail(400, 'Use 8 or more characters with at least one letter and one number.'); return v; };
  const portalAccount = mobile => ['APP', 'OCC'].map(r => db.s.users.find(u => u.role === r && u.mobile === mobile)).find(Boolean);
  const invited = token => {
    const hash = crypto.createHash('sha256').update(String(token)).digest('hex');
    const user = db.s.users.find(u => u.invite && u.invite.hash === hash && u.invite.expires > Date.now());
    if (!user) throw new Fail(404, 'This access link is not valid or has expired.');
    return user;
  };

  // open demo: accept whatever was typed, filling gaps with dummy values
  const anyMobile = v => String(v || '').replace(/\D/g, '').slice(0, 15) || '9' + String(crypto.randomInt(1e8, 1e9));
  const anyName = v => String(v || '').replace(/[<>]/g, '').trim().slice(0, 60) || 'Demo Applicant';
  function addApplicant(name, mobile, password, extra) {
    if (db.s.users.length > 500) throw new Fail(429, 'The demo has reached its limit of accounts.');
    const user = { id: db.id('U'), name, role: 'APP', mobile, registered: false, active: true, pass: accounts.hashPassword(password || accounts.DEMO_PASSWORD), ...extra };
    db.s.users.push(user);
    db.audit(user, 'CREATE', 'Applicant', user.id, '', 'Self-registration');
    return user;
  }

  /** the open demo's version of the sign-in routes; returns false when the route is not one of them */
  async function demoSignIn(req, res, route) {
    if (req.method !== 'POST' || !['login', 'portal/login', 'portal/register', 'portal/reset'].includes(route)) return false;
    const body = await readBody(req);
    const mobile = anyMobile(body.mobile);
    const use = user => { if (!user.active) throw new Fail(401, 'This account is switched off.'); signIn(res, user); };
    if (route === 'login') {
      const named = body.userId && db.s.users.find(u => u.id === body.userId && u.demo);
      const known = named || db.s.users.find(u => !portal(u) && u.mobile === mobile) || portalAccount(mobile);
      // any other number opens the demo Admin account
      use(known || db.s.users.find(u => u.id === 'U-SA'));
    } else if (route === 'portal/login') {
      use(portalAccount(mobile) || addApplicant('Demo Applicant', mobile, body.password, { registered: true, category: 'General', districtId: 'HGL', trade: 'Vegetables', address: 'Demo address' }));
    } else if (route === 'portal/register') {
      const existing = portalAccount(mobile);
      if (existing) use(existing);
      else signIn(res, addApplicant(anyName(body.name), mobile, body.password), { landing: 'profile' });
    } else send(res, 200, { message: 'If the number is registered, the password has been changed. Please sign in.' });
    return true;
  }

  /** routes that work without a session */
  async function open_(req, res, route, url) {
    if (req.method === 'GET' && route === 'mode') { send(res, 200, { open: openDemo }); return true; }
    if (openDemo && await demoSignIn(req, res, route)) return true;
    if (req.method === 'GET' && route === 'accounts') {
      // the demo accounts behind the role cards; real accounts are never listed
      send(res, 200, db.s.users.filter(u => u.active && u.demo).map(u => ({ id: u.id, name: u.name, role: u.role, roleName: policy.ROLE_NAMES[u.role], district: u.districtId && !portal(u) ? db.D[u.districtId].name : '', app: portal(u) ? 'portal' : 'admin' })));
    } else if (req.method === 'GET' && route === 'public/vacancies') {
      // published vacancy notices only; no occupant data
      actions.tick(db);
      send(res, 200, { items: portalPages.vacancyItems(db, true) });
    } else if (req.method === 'GET' && route === 'invite') {
      const user = invited(url.searchParams.get('token'));
      send(res, 200, { name: user.name, roleName: policy.ROLE_NAMES[user.role], mobile: user.mobile });
    } else if (req.method === 'POST' && route === 'invite') {
      const body = await readBody(req);
      if (!openDemo) checkOtp(body.otp);
      const user = invited(body.token);
      delete user.invite; user.active = true;
      db.audit(user, 'APPROVE', 'Invitation', user.id, user.districtId, 'Accepted');
      signIn(res, user);
    } else if (req.method === 'POST' && route === 'login') {
      // staff sign-in with OTP. Portal accounts use their password at /portal.
      const body = await readBody(req);
      checkOtp(body.otp);
      // a role card names a demo account; any other account needs its own mobile number
      const user = body.userId
        ? db.s.users.find(u => u.id === body.userId && u.active && u.demo)
        : db.s.users.find(u => u.active && !portal(u) && u.mobile && u.mobile === String(body.mobile));
      if (!user) throw new Fail(401, 'No staff account uses this number. For the demo, enter 9000000002 or choose a demo role.');
      signIn(res, user);
    } else if (req.method === 'POST' && route === 'portal/login') {
      const body = await readBody(req);
      const mobile = checkMobile(body.mobile);
      const recent = (attempts.get(mobile) || []).filter(t => t > Date.now() - 5 * 60000);
      if (recent.length >= 5) throw new Fail(429, 'Too many attempts. Wait a few minutes and try again.');
      const user = portalAccount(mobile);
      if (!user || !user.active || !accounts.checkPassword(user, body.password)) {
        attempts.set(mobile, [...recent, Date.now()]);
        throw new Fail(401, 'Mobile number or password is not correct.');
      }
      attempts.delete(mobile);
      signIn(res, user);
    } else if (req.method === 'POST' && route === 'portal/register') {
      const body = await readBody(req);
      const name = String(body.name || '').trim().replace(/\s+/g, ' ');
      if (name.length < 3 || name.length > 60 || /[<>]/.test(name)) throw new Fail(400, 'Enter your full name (3 to 60 characters).');
      const mobile = checkMobile(body.mobile);
      checkPassword(body.password); checkOtp(body.otp);
      if (body.consent !== true) throw new Fail(400, 'Please accept the terms to continue.');
      if (db.s.users.some(u => u.mobile === mobile)) throw new Fail(409, 'This mobile number is already registered. Please sign in.');
      if (db.s.users.length > 500) throw new Fail(429, 'The demo has reached its limit of accounts.');
      const user = { id: db.id('U'), name, role: 'APP', mobile, registered: false, active: true, pass: accounts.hashPassword(body.password) };
      db.s.users.push(user);
      db.audit(user, 'CREATE', 'Applicant', user.id, '', 'Self-registration');
      signIn(res, user, { landing: 'profile' });
    } else if (req.method === 'POST' && route === 'portal/reset') {
      const body = await readBody(req);
      const mobile = checkMobile(body.mobile);
      checkOtp(body.otp); checkPassword(body.password);
      const user = portalAccount(mobile);
      // the published demo accounts keep their password so the demo keeps working
      if (user && user.demo) throw new Fail(403, 'The password of a demo account cannot be changed.');
      if (user) {
        const hash = accounts.hashPassword(body.password);
        db.s.users.filter(u => portal(u) && u.mobile === mobile).forEach(u => { u.pass = hash; });
        sessions.forEach((id, token) => { if (id === user.id) sessions.delete(token); });
        db.audit(user, 'UPDATE', 'Password', user.id, '', 'Reset with OTP (demo)'); db.save();
      }
      // same answer whether or not the number exists
      send(res, 200, { message: 'If the number is registered, the password has been changed. Please sign in.' });
    } else if (req.method === 'POST' && route === 'logout') {
      sessions.delete(tokenOf(req));
      send(res, 200, {}, 'application/json', { 'Set-Cookie': 'apms=; Max-Age=0; Path=/' });
    } else return false;
    return true;
  }

  function download(res, user, id) {
    const file = db.s.files.find(f => f.id === id);
    if (!file) throw new Fail(404, 'Record not found.');
    const sc = policy.scope(db, user);
    let allowed = file.owner === (user.occupantId || user.id);
    if (!allowed && !portal(user)) {
      if (file.applicationId) {
        const ap = db.s.applications.find(a => a.id === file.applicationId);
        const notice = ap && db.s.allotNotices.find(n => n.id === ap.noticeId);
        allowed = !!notice && sc.hasMandi(notice.mandiId) && policy.canOpen(user, 'application');
      } else allowed = !!sc.occupant(file.owner) && sc.money && policy.canOpen(user, 'occupant');
    }
    if (!allowed) throw new Fail(403, 'This record is outside your access.');
    const body = fs.readFileSync(path.join(path.dirname(stateFile), 'uploads', (file.src || file.id) + '.' + file.ext));
    res.writeHead(200, { ...HEADERS, 'Content-Type': file.mime, 'Content-Disposition': `attachment; filename="document-${file.id}.${file.ext}"`, 'Content-Security-Policy': 'sandbox' });
    res.end(body);
  }

  async function api(req, res, url) {
    const route = url.pathname.slice(5);
    if (req.method === 'POST') {
      // JSON only: a plain cross-site form cannot send it
      if (!String(req.headers['content-type']).startsWith('application/json')) throw new Fail(415, 'Bad request.');
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new Fail(403, 'Bad request.');
    }
    if (await open_(req, res, route, url)) return;

    const user = sessionUser(req);
    if (!user) throw new Fail(401, 'Please sign in.');
    actions.tick(db);
    if (req.method === 'GET' && route === 'me') return send(res, 200, me(user));
    if (req.method === 'GET' && (route === 'sample.csv' || route === 'sample.xlsx')) {
      if (!policy.canOpen(user, 'import')) throw new Fail(403, 'Your role is not allowed to do this.');
      const csv = importer.sample();
      const attach = { 'Content-Disposition': `attachment; filename="import_sample_hooghly${route.slice(6)}"` };
      if (route === 'sample.csv') return send(res, 200, csv, 'text/csv', attach);
      res.writeHead(200, { ...HEADERS, 'Content-Type': XLSX_TYPE, ...attach });
      return res.end(xlsx.write('Import', importer.parseCsv(csv)));
    }
    if (req.method === 'GET' && route === 'file') return download(res, user, url.searchParams.get('id'));
    if (req.method === 'GET' && route === 'page') {
      const name = url.searchParams.get('name') || '';
      if (!Object.hasOwn(PAGES, name) || !Object.hasOwn(policy.PAGES, name)) throw new Fail(404, 'Page not found.');
      if (!policy.canOpen(user, name)) throw new Fail(403, 'Your role does not include this screen.');
      const ctx = { db, user, sc: policy.scope(db, user) };
      // The date can be changed only on screens whose figures depend on it, and only by department users.
      const arg = url.searchParams.get('arg') || '';
      const dated = !portal(user) && (name === 'report' ? ['renewals', 'licences', 'photos'].includes(arg) : ['dashboard', 'renewals', 'licences', 'risk'].includes(name));
      const [page, shown] = asOf(dated ? url.searchParams.get('asof') || '' : '', day => [PAGES[name](ctx, arg), day]);
      return send(res, 200, { page: policy.prune(page, user, a => actions.can(user, a)), unread: me(user).unread, today: TODAY, asOf: shown, dated });
    }
    if (req.method === 'POST' && route === 'action') {
      const body = await readBody(req);
      const result = actions.run(db, user, String(body.name), body.params);
      if (result.switchTo) { sessions.delete(tokenOf(req)); return signIn(res, db.s.users.find(u => u.id === result.switchTo), { switched: true }); }
      return send(res, 200, result);
    }
    throw new Fail(404, 'Not found.');
  }

  const server = http.createServer(async (req, res) => {
    try {
      // refuse requests addressed to any other host name (DNS rebinding)
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) return send(res, 421, 'Wrong host', 'text/plain');
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/health') return send(res, 200, { status: 'ok', districts: db.s.districts.length, mandis: db.s.mandis.length, assets: db.s.assets.length });
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      const name = url.pathname === '/' ? 'index.html' : /^\/portal\/?$/.test(url.pathname) ? 'portal.html' : decodeURIComponent(url.pathname);
      const file = path.join(ROOT, name);
      if (!file.startsWith(ROOT + path.sep)) return send(res, 403, 'Forbidden', 'text/plain');
      fs.readFile(file, (err, body) => err ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, body, TYPES[path.extname(file)] || 'application/octet-stream'));
    } catch (e) {
      if (!(e instanceof Fail)) console.error(e);
      send(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong.' });
    }
  });
  server.db = db;
  return server;
}

module.exports = { createServer };

if (require.main === module) {
  const state = process.env.APMS_STATE || path.join(__dirname, 'data', 'state.json');
  if (process.argv.includes('--reset')) { fs.rmSync(state, { force: true }); fs.rmSync(path.join(path.dirname(state), 'uploads'), { recursive: true, force: true }); }
  const port = Number(process.env.PORT) || 3000;
  // set APMS_STRICT=1 to require real registered numbers, passwords and 6-digit OTPs
  const server = createServer(state, { open: process.env.APMS_STRICT !== '1' });
  // a second, fully filled-in applicant so the portal screens have something to show
  require('./lib/sample').addSampleApplicant(server.db);
  server.listen(port, '127.0.0.1', () => console.log(`APMS Admin Panel: http://localhost:${port}\nApplicant Portal:  http://localhost:${port}/portal\n(test page: /status.html, reset data: node server.js --reset)`));
}
