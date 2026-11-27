// Shells for the Admin Panel and the Applicant Portal, routing and interactions. The server decides what each role may see.
(function () {
  const U = window.UI;
  const { $, t, T, esc, icon, safeHref, call, toast, state: S } = U;
  const root = $('app');
  const PORTAL = U.APP === 'portal';
  let timers = [], renderNo = 0, accounts = [], shownHash = '';
  const closedGroups = new Set();
  // on wide screens the sidebar can be collapsed to icons; the choice is remembered
  let navCollapsed = localStorage.getItem('apms.nav') === 'collapsed';
  const WIDE = matchMedia('(min-width: 1100px)'), PHONE = matchMedia('(max-width: 767px)');
  // phone app bar: the page name, plus a back button on every screen that is not a bottom tab
  let barTitle = '';
  // the screens that led here, tab screen first, so Back goes where the person came from
  let trail = [], skipped = false;
  const FORMS = ['apply', 'capture']; // never go back into a form that has been left
  const showBarTitle = text => document.querySelectorAll('.mtitle').forEach(el => { el.textContent = text; });
  const pageOf = hash => hash.replace(/^#\//, '').split('/')[0];
  function setAppBar(page, arg, title) {
    // the map zooms into a district in place, so it stays a tab with or without one
    const tab = (!arg || page === 'map') && bottomTabs().find(i => i[0] === page);
    document.body.classList.toggle('sub-page', !tab);
    // the home screen is named after the application, not "Home"
    document.body.classList.toggle('home-screen', !!tab && page === U.me.landing);
    barTitle = tab && page === U.me.landing ? 'APMS' : t(tab ? SHORT[tab[0]] || tab[1] : title);
    showBarTitle(barTitle);

    const hash = location.hash, seen = trail.lastIndexOf(hash);
    if (seen >= 0) trail.length = seen + 1;
    else if (tab) { trail = [hash]; skipped = false; }
    else {
      skipped = trail.length > 0 && FORMS.includes(pageOf(trail[trail.length - 1]));
      if (skipped) trail.pop();
      trail.push(hash);
    }
  }
  function goBack() {
    const before = trail[trail.length - 2];
    if (before && !skipped) return history.back();
    skipped = false;
    // opened directly on this screen: go up to the menu item it belongs to
    const page = pageOf(location.hash), up = parentOf(page);
    location.replace(before || '#/' + (up !== page || location.hash.split('/').length > 2 ? up : U.me.landing));
  }
  function toggleSheet(open) {
    const sheet = $('more');
    if (!sheet) return;
    const show = open === undefined ? sheet.hidden : open;
    sheet.hidden = !show;
    document.body.classList.toggle('sheet-open', show);
    showBarTitle(show ? t('More') : barTitle);
    const b = root.querySelector('.bottomnav [data-menu]');
    if (b) b.setAttribute('aria-expanded', show);
  }
  function toggleMenu() {
    // on a phone the bottom bar opens the "More" sheet in both applications
    if (PHONE.matches) { toggleSheet(); return; }
    if (!WIDE.matches) { document.body.classList.toggle('menu-open'); return; }
    navCollapsed = !navCollapsed;
    localStorage.setItem('apms.nav', navCollapsed ? 'collapsed' : 'open');
    document.body.classList.toggle('nav-collapsed', navCollapsed);
    const b = root.querySelector('.side-toggle'), label = t(navCollapsed ? 'Expand menu' : 'Collapse menu');
    if (b) { b.setAttribute('aria-expanded', !navCollapsed); b.setAttribute('aria-label', label); b.title = label; }
    U.drawMaps($('view')); // maps need to learn their new width
  }
  U.me = null;

  const NAV_ICONS = {
    dashboard: 'layout-dashboard', today: 'list-todo', map: 'map', mandis: 'store', mandimanage: 'building-2', assets: 'circle-dot', occupants: 'users', licences: 'file-badge',
    photos: 'camera', submitted: 'camera', vacant: 'land-plot', encroachments: 'triangle-alert', rent: 'indian-rupee', dues: 'hourglass', renewals: 'calendar-clock', allreceipts: 'receipt',
    allotment: 'ticket', applications: 'clipboard-check', auctions: 'gavel', risk: 'shield-alert', notices: 'messages-square', repair: 'wrench', street: 'eye',
    users: 'user-cog', roles: 'lock', reports: 'chart-column', audit: 'scroll-text', import: 'upload', settings: 'settings', phases: 'layers',
    home: 'house', pay: 'wallet', receipts: 'receipt', mynotices: 'file-text', renew: 'calendar-clock', documents: 'folder-open', permit: 'shield-check', requests: 'clipboard-list',
    start: 'house', vacancies: 'store', myapps: 'clipboard-list', bidding: 'gavel', results: 'megaphone', payments: 'wallet', profile: 'user'
  };
  const MOBILE = {
    SA: ['dashboard', 'applications', 'risk', 'users'], DO: ['dashboard', 'mandis', 'photos', 'dues'],
    FO: ['today', 'assets', 'map', 'submitted'], AUD: ['dashboard', 'risk', 'audit', 'reports'], OCC: ['home', 'pay', 'receipts', 'documents'], APP: ['start', 'vacancies', 'myapps', 'documents']
  };
  // screens that are not menu items belong to a menu item
  const PARENT = {
    mandi: 'mandis', asset: 'assets', encroachment: 'encroachments', occupant: 'occupants', vacantland: 'photos', notice: 'allotment', application: 'applications', auction: 'auctions', messages: 'notices',
    roadmap: 'phases', role: 'roles', report: 'reports', capture: 'today', vacancy: 'vacancies', apply: 'myapps', myapp: 'myapps'
  };
  const PORTAL_PARENT = { auction: 'bidding' };

  const items = () => U.me.menu.flatMap(g => g[1]);
  const parentOf = page => (PORTAL ? PORTAL_PARENT[page] : '') || PARENT[page] || page;
  const initials = name => name.replace(/\(.*?\)/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const who = () => T(U.me.user.roleName) + (U.me.user.district ? ' · ' + T(U.me.user.district) : '');
  const brand = subtitle => `<a class="brand" href="#/${U.me.landing}">${U.logo(38)}<span><small>${T('Department of Agricultural Marketing · Government of West Bengal')}</small><strong>${T(subtitle)}</strong></span></a>`;
  const bell = () => `<a class="iconbtn bell" href="#/notifications" aria-label="${T('Notifications')}" title="${T('Notifications')}">${icon('bell')}${U.me.unread ? `<sup>${U.me.unread}</sup>` : ''}</a>`;
  const tool = (attr, name, label) => `<button type="button" class="iconbtn" ${attr} aria-label="${T(label)}" title="${T(label)}">${icon(name)}</button>`;

  const roleButtons = () => accounts.map(a => `<button type="button" data-persona="${esc(a.id)}" class="${a.name === U.me.user.name ? 'current' : ''}">${icon(U.ROLE_ICONS[a.role])}<span>${T(a.roleName)}${a.district ? ' · ' + T(a.district) : ''}</span>${a.name === U.me.user.name ? icon('check', 'tick') : ''}</button>`).join('');

  function userMenu() {
    const me = U.me;
    return `<div class="usermenu">
      <button type="button" data-usermenu aria-haspopup="true" aria-expanded="false" title="${T(me.user.name)} · ${who()}" aria-label="${T(me.user.name)} · ${who()}"><span class="avatar">${esc(initials(me.user.name))}</span><span class="who"><b>${PORTAL ? esc(me.user.name.split(' ')[0]) : T(me.user.roleName)}</b>${!PORTAL && me.user.district ? `<small>${T(me.user.district)}</small>` : ''}</span>${icon('chevron-down')}</button>
      <div class="dropdown" hidden>
        <p class="who-full"><b>${T(me.user.name)}</b><small>${who()}</small></p>
        ${PORTAL ? `<a href="#/${me.user.role === 'APP' ? 'profile' : 'documents'}">${icon('user')}${T(me.user.role === 'APP' ? 'My Profile' : 'Documents')}</a>
          ${me.linked ? `<button type="button" data-switch>${icon('refresh-cw')}${T(me.user.role === 'APP' ? 'Open my stall-holder view' : 'Open my applicant view')}</button>` : ''}` : ''}
        ${accounts.length ? `<h4>${T('Switch role (demo)')}</h4>
        <div class="switch">${roleButtons()}</div>` : ''}
        <button type="button" data-logout>${icon('log-out')}${T('Sign out')}</button>
      </div></div>`;
  }

  const HELP = {
    SA: ['Clear the “Needs action” list first.', 'Publish vacant stalls and approve notices.', 'Invite staff and set their permissions.', 'Change rules and approval workflows in Settings & Rules.'],
    DO: ['Start with the “Needs action” list.', 'Approve field photos and answer occupant requests.', 'Check applications, then run the lottery draw.', 'Issue licences for new allotments.'],
    FO: ['Pick a stall from Today.', 'Take the photo while standing inside the Mandi.', 'Answer the checks and submit for approval.'],
    AUD: ['Open the “Needs action” list on your dashboard.', 'Check waiver reasons, then mark them verified.', 'Use the audit log to see who changed what.'],
    OCC: ['Check the amount due on Home.', 'Pay by UPI or net banking and keep the receipt.', 'Renew within 90 days of tenure end.'],
    APP: ['Complete your profile.', 'Upload your documents once in My Documents.', 'Browse vacancies, open a stall and apply.', 'If you win, sign the agreement in Results.']
  };
  const faq = (q, a) => `<details><summary><span>${T(q)}</span>${icon('chevron-down')}</summary><p>${T(a)}</p></details>`;
  const helpDrawer = () => `<aside class="drawer" id="help" hidden aria-label="${T('Help')}">
    <div class="drawer-head">${tool('data-closehelp', 'arrow-left', 'Back').replace('class="iconbtn"', 'class="iconbtn mback"')}<span class="help-icon">${icon('circle-help')}</span><div><h2>${T('Help')}</h2><small>${who()}</small></div>${tool('data-closehelp', 'x', 'Close')}</div>
    <div class="drawer-body"><h3>${T('What to do here')}</h3><ol class="help-steps">${HELP[U.me.user.role].map(x => `<li>${T(x)}</li>`).join('')}</ol>
    <h3>${T('Common questions')}</h3><div class="help-faq">${faq('Why can I not see a screen?', 'Each role has its own screens and data.')}${faq('What does the Demo label mean?', 'Payments, SMS, eKYC and e-sign are simulated. Nothing leaves this computer.')}</div></div></aside>`;

  // short names for the narrow bottom bar
  const SHORT = { start: 'Home', myapps: 'Applications', documents: 'Documents', map: 'Map', mandis: 'Mandis', rent: 'Rent', risk: 'Risk', users: 'Users', photos: 'Photos', dues: 'Dues', assets: 'Assets', submitted: 'Submitted', audit: 'Audit log', reports: 'Reports' };
  const bottomTabs = () => MOBILE[U.me.user.role].map(k => items().find(i => i[0] === k)).filter(Boolean).slice(0, 4);
  const bottomNav = active => `<nav class="bottomnav" aria-label="${T('Main')}">${bottomTabs().map(([k, label]) => `<a href="#/${k}" class="${k === active ? 'active' : ''}">${icon(NAV_ICONS[k])}<span>${T(SHORT[k] || label)}</span></a>`).join('')}<button type="button" data-menu aria-expanded="false" aria-controls="more">${icon('menu')}<span>${T('More')}</span></button></nav>`;
  /** on a phone: the "More" screen, with everything that is not a bottom tab, plus account and display settings */
  function moreSheet() {
    const me = U.me, tabbed = bottomTabs().map(i => i[0]);
    const row = (ico, label, end = '') => `${icon(ico)}<span class="more-label">${T(label)}</span>${end}`;
    const groups = me.menu.map(([group, list]) => [group, list.filter(i => !tabbed.includes(i[0]))]).filter(([, list]) => list.length);
    const next = icon('chevron-right', 'go');
    const section = (title, rows) => `<section class="more-list">${title ? `<h3>${T(title)}</h3>` : ''}${rows}</section>`;
    // no close button: the "More" tab in the bottom bar closes the screen
    return `<div class="sheet" id="more" hidden><div class="sheet-panel" role="dialog" aria-label="${T('More')}">
        <div class="sheet-head"><span class="avatar">${esc(initials(me.user.name))}</span><div><b>${T(me.user.name)}</b><small>${who()}</small></div></div>
        ${groups.map(([group, list]) => section(group, list.map(([k, label]) => `<a href="#/${k}">${row(NAV_ICONS[k], label, next)}</a>`).join(''))).join('')}
        ${section('Support', `<button type="button" data-help>${row('circle-help', 'Help', next)}</button>
          <button type="button" data-font>${row('a-large-small', 'Text size')}</button>
          <div>${row('globe', 'Language', U.langs())}</div>
          ${me.linked ? `<button type="button" data-switch>${row('refresh-cw', me.user.role === 'APP' ? 'Open my stall-holder view' : 'Open my applicant view', next)}</button>` : ''}
          ${accounts.length ? `<details class="sheet-roles"><summary>${row('user-cog', 'Switch role (demo)', icon('chevron-down', 'go'))}</summary>${roleButtons()}</details>` : ''}
          <button type="button" class="more-out" data-logout>${row('log-out', 'Sign out')}</button>`)}
      </div></div>`;
  }

  /** The frame (top bar and menu) is built once and kept, so the menu never jumps or flickers.
      It is rebuilt only when something shown in it changes: person, menu, language or role list. */
  let frameKey = '';
  function shell(page) {
    const me = U.me, key = JSON.stringify([me.user, me.menu, me.linked, me.today, U.lang, accounts.map(a => a.id)]);
    if (key !== frameKey || !root.querySelector('#view')) {
      const scrolled = root.querySelector('.sidebar');
      const top = scrolled ? scrolled.scrollTop : 0;
      buildShell(page);
      frameKey = key;
      root.querySelector('.sidebar').scrollTop = top;
    } else markActive(page);
  }
  function markActive(page) {
    const active = parentOf(page);
    root.querySelectorAll('.sidebar a, .bottomnav a, .sheet .more-list a').forEach(a => {
      const on = a.getAttribute('href') === '#/' + active;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      // a link reached from elsewhere must not stay inside a closed group
      if (on && a.closest('.group')) a.closest('.group').classList.remove('closed');
    });
    const more = root.querySelector('.bottomnav [data-menu]');
    if (more) more.classList.toggle('active', !bottomTabs().some(i => i[0] === active));
    toggleSheet(false);
    document.body.classList.remove('search-open');
    const bellLink = root.querySelector('.bell');
    if (bellLink) bellLink.innerHTML = `${icon('bell')}${U.me.unread ? `<sup>${U.me.unread}</sup>` : ''}`;
    closeMenus();
    if ($('help')) $('help').hidden = true;
  }
  function buildShell(page) {
    const me = U.me, active = parentOf(page);
    const navLink = ([k, label]) => `<a href="#/${k}" class="${k === active ? 'active' : ''}" ${k === active ? 'aria-current="page"' : ''} title="${T(label)}">${icon(NAV_ICONS[k])}<span class="label">${T(label)}</span></a>`;
    const sidebar = `<nav class="sidebar" aria-label="${T('Main')}"><div class="side-head"><span class="side-title">${T('Menu')}</span><button type="button" class="iconbtn side-toggle" data-menu aria-expanded="${!navCollapsed}" aria-label="${T(navCollapsed ? 'Expand menu' : 'Collapse menu')}" title="${T(navCollapsed ? 'Expand menu' : 'Collapse menu')}">${icon('panel-left')}</button></div>${me.menu.map(([group, list]) => group ? `<div class="group ${closedGroups.has(group) && !list.some(i => i[0] === active) ? 'closed' : ''}"><button type="button" data-group="${esc(group)}" aria-expanded="${!closedGroups.has(group)}">${T(group)}${icon('chevron-down')}</button><div>${list.map(navLink).join('')}</div></div>` : list.map(navLink).join('')).join('')}</nav>`;
    if (PORTAL) {
      root.innerHTML = `<a class="skip" href="#view">${T('Skip to content')}</a>
        <header class="portal-bar">${barStart()}${brand(me.user.role === 'APP' ? 'Applicant Portal' : 'Stall Holder Portal')}${barName}<span class="spacer"></span>${tool('data-help', 'circle-help', 'Help')}${tool('data-font', 'a-large-small', 'Text size')}${U.langs()}${bell()}${userMenu()}</header>
        <div class="layout portal">${sidebar}<div class="backdrop" data-close></div><div class="content"><main id="view" tabindex="-1"></main><footer class="portal-foot">${U.footer()}</footer></div></div>
        ${bottomNav(active)}${moreSheet()}${helpDrawer()}`;
    } else {
      const searchable = items().some(i => i[0] === 'assets' || i[0] === 'mandis');
      root.innerHTML = `<a class="skip" href="#view">${T('Skip to content')}</a>
        <header class="appbar">${barStart()}${brand('Mandi Asset & Property Management System')}${barName}
          ${searchable ? `<form id="search" role="search"><label class="searchbox">${icon('search')}<input name="q" type="search" placeholder="${T('Search stall, occupant or Mandi')}" aria-label="${T('Search')}"></label></form>` : '<span class="spacer"></span>'}
          <div class="tools">${tool('data-help', 'circle-help', 'Help')}${tool('data-font', 'a-large-small', 'Text size')}${U.langs()}${searchable ? tool('data-searchtoggle', 'search', 'Search') : ''}${bell()}${userMenu()}</div></header>
        <div class="layout">${sidebar}<div class="backdrop" data-close></div><div class="content"><main id="view" tabindex="-1"></main><footer>${U.footer()}</footer></div></div>
        ${bottomNav(active)}${moreSheet()}${helpDrawer()}`;
    }
    document.body.dataset.role = me.user.role;
    document.body.classList.toggle('nav-collapsed', navCollapsed);
    document.body.classList.remove('sheet-open', 'search-open');
    const more = root.querySelector('.bottomnav [data-menu]');
    if (more) more.classList.toggle('active', !bottomTabs().some(i => i[0] === active));
  }

  const barStart = () => `<button type="button" class="iconbtn mback" data-mback aria-label="${T('Back')}">${icon('arrow-left')}</button>`;
  const barName = '<span class="mtitle"></span>';

  /** breadcrumbs only on detail pages: a screen opened from the menu needs none */
  function crumbs(page, p) {
    if (page === U.me.landing || items().some(i => i[0] === page)) return [];
    const parent = parentOf(page);
    const menu = U.me.menu.flatMap(([group, list]) => list.map(i => ({ group, key: i[0], label: i[1] })));
    const found = menu.find(i => i.key === parent);
    const up = found || menu.find(i => i.key === U.me.landing);
    const own = p.crumbs || [[p.title]];
    const trail = !up || own.some(c => c[1] === '#/' + up.key) ? own : [[up.label, '#/' + up.key], ...own];
    return !PORTAL && found && found.group ? [[found.group], ...trail] : trail;
  }

  const dayLabel = iso => iso.slice(8, 10) + '-' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+iso.slice(5, 7) - 1] + '-' + iso.slice(0, 4);
  const datePicker = r => `<span class="asofbox"><button type="button" class="asof ${r.asOf !== r.today ? 'other' : ''}" data-asofopen aria-label="${T('Choose the date to show')}" title="${T('Choose the date to show')}">${icon('calendar-clock')}${T(dayLabel(r.asOf))}${icon('chevron-down')}</button><input type="date" data-asof data-today="${r.today}" value="${r.asOf}" min="2020-01-01" max="2035-12-31" tabindex="-1" aria-hidden="true"></span>`;
  document.addEventListener('change', e => {
    if (!e.target.matches('[data-asof]')) return;
    const { value, dataset } = e.target;
    if (value && value !== dataset.today) sessionStorage.setItem('apms.asof', value); else sessionStorage.removeItem('apms.asof');
    render();
  });
  document.addEventListener('click', e => {
    const open = e.target.closest('[data-asofopen]');
    if (open) { const input = open.parentElement.querySelector('input'); try { input.showPicker(); } catch { input.focus(); input.click(); } return; }
    if (e.target.closest('[data-asofclear]')) { sessionStorage.removeItem('apms.asof'); render(); }
  });

  // ---------- routing ----------
  const PUBLIC = PORTAL ? ['login', 'register', 'forgot', 'public'] : ['home', 'login', 'demo', 'invite'];
  async function render() {
    const mine = ++renderNo;
    const [name, ...rest] = location.hash.replace(/^#\//, '').split('/');
    let arg = rest.join('/');
    try { arg = decodeURIComponent(arg); } catch { arg = ''; }
    timers.forEach(clearInterval); timers = [];
    $('tip').hidden = true;
    document.body.classList.remove('menu-open');

    if (!U.me || name === 'invite') {
      trail = [];
      const screen = PUBLIC.includes(name) ? name : PORTAL ? 'login' : 'home';
      document.body.dataset.role = '';
      try { await U.authScreen(screen, arg, root); } catch (e) { toast(e.message, true); }
      document.title = t('Sign in') + ' · APMS';
      return;
    }
    // each experience only serves its own roles
    if ((U.me.app === 'portal') !== PORTAL) { location.replace((U.me.app === 'portal' ? '/portal' : '/') + '#/' + U.me.landing); return; }
    if (PUBLIC.includes(name)) { location.hash = '#/' + U.me.landing; return; }
    const page = !name || name === 'view' ? U.me.landing : name;
    const moved = location.hash !== shownHash;
    if (!$('view')) shell(page);
    root.classList.add('loading');
    let result, error;
    const picked = PORTAL ? '' : sessionStorage.getItem('apms.asof') || '';
    try { result = await call(`/api/page?name=${encodeURIComponent(page)}&arg=${encodeURIComponent(arg)}${picked ? '&asof=' + encodeURIComponent(picked) : ''}`); }
    catch (e) { if (e.status === 401) { U.me = null; return render(); } error = e; }
    if (mine !== renderNo) return; // a newer navigation won
    root.classList.remove('loading');
    U.reset(page + '/' + arg);
    if (result) U.me.unread = result.unread;
    shell(page);
    const view = $('view');
    if (error) {
      setAppBar(page, arg, error.status === 403 ? 'Not permitted' : 'Not available');
      view.innerHTML = `<div class="page-state">${icon(error.status === 403 ? 'lock' : 'triangle-alert')}<h1>${T(error.status === 403 ? 'Not permitted' : 'Not available')}</h1><p>${T(error.message)}</p><a class="btn" href="#/${U.me.landing}">${T('Back to my home screen')}</a></div>`;
      return;
    }
    const p = result.page;
    setAppBar(page, arg, p.title);
    const sections = p.sections.slice();
    const actions = sections[0] && sections[0].type === 'buttons' ? sections.shift() : null;
    const crumbList = crumbs(page, p);
    view.innerHTML = `${crumbList.length ? `<nav class="crumbs" aria-label="${T('Breadcrumb')}">${crumbList.map(([l, h]) => h ? `<a href="${safeHref(h)}">${T(l)}</a>` : `<span>${T(l)}</span>`).join(icon('chevron-right'))}</nav>` : ''}
      <div class="page-head">
        <div class="page-title"><h1>${T(p.title)}</h1>${p.sub ? `<p>${T(p.sub)}</p>` : ''}</div>
        ${actions ? `<div class="page-actions">${U.section(actions)}</div>` : ''}
        ${result.dated ? datePicker(result) : ''}
      </div>${!PORTAL && result.asOf !== result.today ? `<div class="callout asofnote">${icon('info')}<p>${T({ k: 'Figures are calculated as of {d}. Recorded entries are unchanged. Go back to today to take actions.', p: { d: dayLabel(result.asOf) } })}</p><button type="button" class="btn small ghost" data-asofclear>${T('Back to today')}</button></div>` : ''}${sections.map(U.section).join('')}`;
    document.title = t(p.title) + ' · APMS';
    document.body.dataset.page = page;
    if (page === 'myapps') applicationTools(view);
    if (moved) window.scrollTo(0, 0);
    shownHash = location.hash;
    U.drawMaps(view);
    if (result.dated && result.asOf !== result.today) view.querySelectorAll('[data-act], form[data-form] [type=submit]').forEach(b => { b.disabled = true; b.title = t('Go back to today to take actions.'); });
    if (page === 'today' && myQueue().length) view.querySelector('.kpis').insertAdjacentHTML('afterend', `<div class="callout"><p>${T({ k: '{n} captures waiting to be sent', p: { n: myQueue().length } })}</p></div>`);
    sendQueue();
    view.querySelectorAll('[data-sim]').forEach(simulate);
    view.querySelectorAll('form[data-form]').forEach(applyShowIf);
    startCountdowns(view);
  }

  let openStalls = [];
  function applicationTools(view) {
    const label = T('Search stall or Mandi');
    view.querySelector('.page-head').insertAdjacentHTML('afterend', `<label class="searchbox appsearch">${icon('search')}<input type="search" data-appsearch placeholder="${label}" aria-label="${label}"></label><div class="appfound" data-appfound></div>`);
    // only offered when the server allows this person to apply
    if (view.querySelector('.page-actions [href="#/apply"]')) view.insertAdjacentHTML('beforeend', `<a class="fab" href="#/apply" aria-label="${T('New application')}" title="${T('New application')}">${icon('plus')}</a>`);
    openStalls = [];
    call('/api/page?name=vacancies&arg=').then(r => {
      const cards = r.page.sections.find(x => x.type === 'vcards');
      openStalls = cards ? cards.items : [];
      findStalls();
    }).catch(x => toast(x.message, true));
  }
  function findStalls() {
    const input = document.querySelector('[data-appsearch]'), box = document.querySelector('[data-appfound]');
    if (!input || !box) return;
    const q = input.value.trim().toLowerCase();
    $('view').querySelectorAll('.appcard').forEach(c => { c.hidden = !c.textContent.toLowerCase().includes(q); });
    const hits = q ? openStalls.filter(x => `${x.stall} ${x.id} ${x.mandi} ${t(x.mandi)} ${x.district} ${t(x.district)}`.toLowerCase().includes(q)) : [];
    box.innerHTML = !q ? '' : `<section class="card list"><h2>${T('Vacancies')}</h2>${hits.length
      ? `<ul class="alerts">${hits.map(x => `<li><a href="${safeHref(x.href)}"><span class="alert-icon blue">${icon('store')}</span><span class="alert-text">${T({ k: 'Stall {id}', p: { id: x.stall } })} · ${esc(x.price)}<small>${T(x.mandi)}, ${T(x.district)}</small></span>${icon('chevron-right', 'go')}</a></li>`).join('')}</ul>`
      : `<p class="note">${T('No stalls match your search or filters.')}</p>`}</section>`;
  }
  document.addEventListener('input', e => { if (e.target.matches('[data-appsearch]')) findStalls(); });

  function startCountdowns(view) {
    const els = view.querySelectorAll('[data-countdown]');
    if (!els.length) return;
    let ticks = 0;
    const tick = () => {
      els.forEach(el => { const s = Math.max(0, Math.round((+el.dataset.countdown - Date.now()) / 1000)); el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; });
      // refresh live bids, but never while someone is typing or a dialog is open
      if (++ticks % 10 === 0 && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) && !document.querySelector('dialog')) refresh();
    };
    tick(); timers.push(setInterval(tick, 1000));
  }
  async function refresh() { const y = window.scrollY; await render(); window.scrollTo(0, y); }
  const simulate = el => { el.closest('.card').querySelector('[data-simout]').textContent = t({ k: '{p}% change: projected monthly collection {amt}', p: { p: el.value, amt: '₹' + Math.round(+el.dataset.sim * (1 + el.value / 100 * 0.35)).toLocaleString('en-IN') } }); };
  const applyShowIf = form => form.querySelectorAll('[data-showif]').forEach(el => { const [n, v] = el.dataset.showif.split('='); el.hidden = form.elements[n].value !== v; });

  // ---------- sign in and out ----------
  const staffRoles = async () => !PORTAL && U.me && U.me.demo ? (await call('/api/accounts').catch(() => [])).filter(a => a.app === 'admin') : [];
  async function enter(me, target) {
    accounts = [];
    U.me = me;
    if ((me.app === 'portal') !== PORTAL) { location.assign((me.app === 'portal' ? '/portal' : '/') + '#/' + me.landing); return; }
    accounts = await staffRoles();
    S.tabMemory = {};
    const hash = '#/' + (target || me.landing);
    if (location.hash === hash) render(); else location.hash = hash;
    toast({ k: 'Signed in as {name}', p: { name: me.user.name } });
  }
  async function signOut() {
    await call('/api/logout', {}).catch(() => {});
    U.me = null;
    if (location.hash === '#/login') render(); else location.hash = '#/login';
  }

  // ---------- actions ----------
  async function runAction(name, params, ask) {
    if (ask && !(await U.dialog({ title: 'Please confirm this action.', message: ask === true ? '' : ask }))) return false;
    try {
      const r = await call('/api/action', { name, params });
      if (r.switched) { await enter(r); return true; }
      if (r.message) toast(r.message);
      if (r.link) await U.dialog({ title: 'Invitation created.', copy: { label: r.link.label, value: location.origin + r.link.value } });
      if (r.goto && location.hash !== '#/' + r.goto) { location.hash = '#/' + r.goto; return true; }
      await refresh();
      if (r.result) $('view').querySelector('.page-head').insertAdjacentHTML('afterend', U.section({ type: 'facts', title: 'Result', items: r.result }));
      return true;
    } catch (e) { if (e.status === 401) { U.me = null; render(); } toast(e.message, true); return false; }
  }

  // ---------- import wizard ----------
  async function preview() {
    const state = S.importer;
    if (!state.csv && !state.xlsx) return toast('Choose a file first.', true);
    try {
      const r = await call('/api/action', { name: 'previewImport', params: state.xlsx ? { xlsx: state.xlsx, mapping: state.mapping } : { csv: state.csv, mapping: state.mapping } });
      state.csv = r.csv; state.xlsx = '';
      const v = r.preview;
      const errors = v.rows.filter(x => x.errors.length), dups = v.rows.filter(x => x.duplicate && !x.errors.length), warn = v.rows.filter(x => x.warnings.length);
      const good = v.rows.length - errors.length - dups.length;
      const bad = v.rows.filter(x => x.errors.length || x.duplicate || x.warnings.length);
      $('preview').innerHTML =
        U.card('3. Match columns', `<div class="mapping">${state.spec.fields.map(f => `<label>${esc(f)}${state.spec.required.includes(f) ? ' *' : ''}<select data-mapfield="${esc(f)}"><option value="">—</option>${v.headers.map(h => `<option ${v.map[f] === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></label>`).join('')}</div><button type="button" class="btn ghost" data-preview>${T('Check again')}</button>`) +
        U.card('4. Validation result', U.kpiRow([['Rows', v.rows.length], ['Ready to import', good], ['Errors', errors.length], ['Duplicates', dups.length], ['Warnings', warn.length]]) +
          `<div class="scroll"><table><thead><tr><th>${T('Line')}</th><th>${T('Stall')}</th><th>${T('Problem')}</th></tr></thead><tbody>${bad.map(x => `<tr><td>${x.line}</td><td>${esc(x.key)}</td><td>${[...x.errors.map(e => `<span class="chip red">${T({ k: e[0], p: e[1] })}</span>`), x.duplicate ? `<span class="chip amber">${T('Duplicate')}</span>` : '', ...x.warnings.map(e => `<span class="chip grey">${T({ k: e[0], p: e[1] })}</span>`)].join(' ')}</td></tr>`).join('')}</tbody></table></div>
          <p class="note">${T('Rows with errors and duplicates are skipped. Fix them in your file and check again to include them.')}</p>
          <button type="button" class="btn" data-commit ${good ? '' : 'disabled'}>${T({ k: '5. Import {n} valid rows', p: { n: good } })}</button>`);
    } catch (e) { toast(e.message, true); }
  }
  const asBase64 = file => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = reject; r.readAsDataURL(file); });

  /** phone photos are far bigger than the upload limit: shrink images until they fit */
  async function shrink(file) {
    if (!/^image\//.test(file.type) || file.size <= LIMIT) return { name: file.name, size: file.size, data: await asBase64(file) };
    const img = await createImageBitmap(file);
    for (let side = 1600; side >= 640; side -= 240) {
      const k = Math.min(1, side / Math.max(img.width, img.height));
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
      const g = canvas.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', 0.8), size = Math.ceil((data.length - data.indexOf(',')) * 0.75);
      if (size <= LIMIT) return { name: file.name.replace(/\.\w+$/, '') + '.jpg', size, data };
    }
    return { name: file.name, size: file.size, data: '' };
  }
  const LIMIT = 600 * 1024;
  const accepted = file => /\.(pdf|png|jpe?g)$/i.test(file.name) || /^image\/(png|jpeg)$/.test(file.type);
  async function prepare(file) {
    if (!accepted(file)) return null;
    const ready = await shrink(file).catch(() => null);
    return ready && ready.data && ready.size <= LIMIT ? ready : null;
  }

  // ---------- events ----------
  const closeMenus = () => document.querySelectorAll('.dropdown').forEach(d => { d.hidden = true; d.previousElementSibling.setAttribute('aria-expanded', 'false'); });
  function selectTab(btn) {
    const box = btn.closest('[data-tabs]'), i = +btn.dataset.tab;
    S.tabMemory[box.dataset.tabs] = i;
    box.querySelectorAll(':scope > .tablist > [data-tab]').forEach(b => { const on = +b.dataset.tab === i; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
    box.querySelectorAll(':scope > [data-panel]').forEach(p => { p.hidden = +p.dataset.panel !== i; });
    U.drawMaps(box);
  }

  /** Demo OTP: check the mobile number first, fill the code, and on sign-in screens continue straight away. */
  function sendOtp(button) {
    const form = button.closest('form'), mobile = form.elements.mobile;
    const box = form.querySelector('.form-error');
    if (box) box.hidden = true;
    if (mobile && !U.validate(mobile.closest('.field'))) return;
    form.elements.otp.value = String(Math.floor(100000 + Math.random() * 900000));
    toast('Demo OTP filled in. No SMS was sent.');
    const submit = form.querySelector('[type=submit]');
    // sign-in and invitation need nothing else; other forms still have fields to complete
    if (form.id === 'login' || form.id === 'accept') form.requestSubmit(submit);
    else submit.focus();
  }

  /** dummy values for the empty fields of any other form, by field name */
  const DEMO_VALUES = {
    officer: 'Subrata Pal', lat: '22.9000', lng: '88.3900', block: 'E', size: '120', area: '1500', extra: '40', totalArea: '45000', address: 'Station Road, Chinsurah, Hooghly',
    remarks: 'Checked on site (demo)', use: 'New stall block', reason: 'Recorded during inspection (demo)', text: 'The shutter is jammed and needs repair (demo)',
    message: 'Rent for November is due. Please pay by the 10th.', otp: '123456', value: '500', amount: '500', fee: '500', licenceNo: 'WB-AGM-TL-2026-000123',
    eligibility: 'Resident of West Bengal, 18 years or above.', conditions: 'One stall per applicant. Rent is payable monthly.', offence: 'Late opening', litigation: 'Civil Court case (demo)',
    guardian: 'Gopal Das', email: 'rina@example.com', pin: '712101', business: 'Rina Stores', bankName: 'State Bank of India', ifsc: 'SBIN0000001', accountLast4: '4321', dob: '1990-04-12', expiry: '2027-12-31', closes: '2026-12-15'
  };
  const DEMO_NAMES = { addMandi: 'Hooghly Demo Krishak Bazar', addUser: 'Anita Roy', createRole: 'Rent Clerk', addMarketType: 'Rural Haat', uploadDoc: 'Fire safety NOC' };
  const DEMO_PROFILE = { guardian: 'Gopal Das', dob: '1990-04-12', gender: 'Female', email: 'rina@example.com', category: 'SHG', districtId: 'HGL', pin: '712101', business: 'Rina Stores', trade: 'Vegetables', address: 'Station Road, Chinsurah', bankName: 'State Bank of India', ifsc: 'SBIN0000001', accountLast4: '4321' };

  /** a small picture to stand in for a document upload */
  function sampleFile() {
    const canvas = document.createElement('canvas');
    canvas.width = 480; canvas.height = 320;
    const g = canvas.getContext('2d');
    g.fillStyle = '#E8F0FB'; g.fillRect(0, 0, 480, 320);
    g.fillStyle = '#1B3A8C'; g.font = 'bold 28px sans-serif'; g.textAlign = 'center';
    g.fillText('Sample document (demo)', 240, 165);
    return canvas.toDataURL('image/png');
  }

  function fillFields(form, spec) {
    const mobile = '98' + String(Math.floor(10000000 + Math.random() * 89999999));
    spec.fields.forEach(f => {
      const el = form.elements[f.name];
      if (f.type === 'multi') {
        const boxes = form.querySelectorAll(`[data-multi="${f.name}"] input`);
        if (![...boxes].some(x => x.checked)) [...boxes].slice(0, 2).forEach(x => { x.checked = true; });
        return;
      }
      if (!el || f.type === 'camera' || f.type === 'polygon') return;
      if (f.type === 'upload') {
        if (el.dataset.data) return;
        el.required = false;
        el.dataset.data = sampleFile(); el.dataset.name = 'sample-document.png';
        const label = el.parentElement.querySelector('[data-filename]');
        if (label) label.textContent = 'sample-document.png';
        return;
      }
      if (el.type === 'checkbox') el.checked = true;
      else if (el.tagName === 'SELECT') {
        const wanted = spec.action === 'saveProfile' ? DEMO_PROFILE[f.name] : f.name === 'districtId' ? 'HGL' : '';
        if (wanted && [...el.options].some(o => o.value === wanted)) el.value = wanted;
        else if (!el.value) el.value = ([...el.options].find(o => o.value) || el.options[0]).value;
      } else if (!el.value) {
        el.value = f.name === 'mobile' ? mobile : f.name === 'name' ? DEMO_NAMES[spec.action] || 'Rina Das' : f.name === 'title' ? 'Demo allotment notice'
          : f.name === 'no' ? String(200 + Math.floor(Math.random() * 700)) : DEMO_VALUES[f.name] || (el.type === 'number' ? '100' : el.type === 'date' ? '2026-12-15' : 'Demo entry');
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  /** one click fills a form with dummy values; the person still presses the button */
  function fillDemo(button) {
    const form = (button.closest('.signin') || button.closest('.card')).querySelector('form');
    const spec = form.dataset.form !== undefined && S.forms[form.dataset.form];
    const mobile = '98' + String(Math.floor(10000000 + Math.random() * 89999999));
    const values = spec ? {} : {
      login: { mobile: '9000000002', otp: '123456' },
      'portal-login': { mobile: '9000000009', password: 'Demo@1234' },
      register: { name: 'Rina Das', mobile, password: 'Demo@1234', again: 'Demo@1234', otp: '123456' },
      forgot: { mobile, password: 'Demo@1234', again: 'Demo@1234', otp: '123456' },
      accept: { otp: '123456' }
    }[form.id] || {};
    if (spec) fillFields(form, spec);
    Object.entries(values).forEach(([name, value]) => {
      const el = form.elements[name];
      if (!el) return;
      if (el.type === 'checkbox') el.checked = value; else el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const box = form.querySelector('.form-error');
    if (box) box.hidden = true;
    if (!button.closest('[data-wizard]')) form.querySelector('[type=submit]').focus();
  }

  document.addEventListener('click', e => {
    const hit = s => e.target.closest(s);
    if (hit('[data-demofill]')) return fillDemo(hit('[data-demofill]'));
    if (!hit('.usermenu')) closeMenus();
    if (hit('.skip')) { e.preventDefault(); $('view').focus(); return; }
    if (hit('a[href^="#form-"]')) {
      e.preventDefault();
      const f = $(hit('a').getAttribute('href').slice(1));
      if (!f) return;
      const panel = f.closest('[data-panel]');
      if (panel) selectTab(panel.parentElement.querySelector(`[data-tab="${panel.dataset.panel}"]`));
      f.scrollIntoView({ behavior: 'smooth', block: 'center' }); return;
    }
    if (hit('[data-lang]')) { const lang = hit('[data-lang]').dataset.lang; if (lang === U.lang) return; U.setLang(lang); return render(); }
    if (hit('[data-font]')) { document.documentElement.classList.toggle('large'); return; }
    if (hit('[data-menu]')) return toggleMenu();
    if (hit('.bottomnav a')) toggleSheet(false);
    if (hit('.sheet a, .sheet [data-help], .sheet [data-logout], .sheet [data-switch], .sheet [data-persona]')) toggleSheet(false);
    if (hit('[data-searchtoggle]')) { if (document.body.classList.toggle('search-open')) root.querySelector('#search input').focus(); return; }
    if (hit('[data-close]') || hit('.sidebar a')) document.body.classList.remove('menu-open');
    if (hit('[data-group]')) { const b = hit('[data-group]'), g = b.dataset.group, closed = !b.parentElement.classList.contains('closed'); if (closed) closedGroups.add(g); else closedGroups.delete(g); b.parentElement.classList.toggle('closed', closed); b.setAttribute('aria-expanded', !closed); return; }
    if (hit('[data-help]')) { $('help').hidden = !$('help').hidden; return; }
    if (hit('[data-closehelp]')) { $('help').hidden = true; return; }
    if (hit('[data-usermenu]')) { const b = hit('[data-usermenu]'), d = b.nextElementSibling; d.hidden = !d.hidden; b.setAttribute('aria-expanded', !d.hidden); return; }
    const persona = hit('[data-persona]');
    if (persona) { closeMenus(); return call('/api/login', { userId: persona.dataset.persona, otp: '000000' }).then(me => enter(me)).catch(x => toast(x.message, true)); }
    if (hit('[data-switch]')) { closeMenus(); return runAction('switchAccount', {}); }
    if (hit('[data-reveal]')) { const b = hit('[data-reveal]'), input = b.parentElement.querySelector('input'), show = input.type === 'password'; input.type = show ? 'text' : 'password'; b.setAttribute('aria-pressed', show); return; }
    if (hit('[data-sendotp]')) return sendOtp(hit('[data-sendotp]'));
    if (hit('[data-logout]')) { sessionStorage.removeItem('apms.asof'); return signOut(); }
    if (hit('[data-print]')) return window.print();
    if (hit('[data-mback]')) return goBack();
    if (hit('[data-tab]')) return selectTab(hit('[data-tab]'));
    if (hit('[data-kpiview]')) return U.showKpis(hit('[data-kpiview]'));
    if (hit('summary')) { setTimeout(() => U.drawMaps(root), 0); return; }

    const wizard = hit('[data-wizard]');
    if (wizard && hit('[data-wnext]')) { const at = +(wizard.dataset.at || 0); if (!U.validate(wizard.querySelector(`[data-step="${at}"]`))) return toast('Please correct the highlighted fields.', true); return U.wizardGo(wizard, at + 1); }
    if (wizard && hit('[data-wprev]')) return U.wizardGo(wizard, +(wizard.dataset.at || 0) - 1);

    const box = hit('[data-table]');
    if (box && hit('[data-sort]')) return U.sortTable(box, +hit('[data-sort]').dataset.sort);
    // scoped to the pager: <body data-page> names the screen and would otherwise match every click in a table
    if (box && hit('.pages [data-page]')) { S.tables[box.dataset.table].page += +hit('.pages [data-page]').dataset.page; return U.redrawTable(box); }
    if (box && hit('[data-filters]')) { const panel = box.querySelector('.filter-panel'); panel.hidden = !panel.hidden; hit('[data-filters]').setAttribute('aria-expanded', !panel.hidden); return; }
    if (box && hit('[data-clearfilters]')) { const st = S.tables[box.dataset.table]; st.filters = {}; st.page = 0; box.querySelectorAll('[data-colfilter]').forEach(x => { x.value = ''; }); box.querySelector('.count').hidden = true; return U.redrawTable(box); }
    if (box && hit('[data-csv]')) return U.exportCsv(box.dataset.table);
    if (hit('[data-clear]')) { const m = S.maps[hit('[data-clear]').dataset.clear]; if (m.clear) m.clear(); return; }
    if (hit('[data-preview]')) {
      const selects = root.querySelectorAll('[data-mapfield]');
      if (selects.length) S.importer.mapping = Object.fromEntries([...selects].map(x => [x.dataset.mapfield, x.value]));
      return preview();
    }
    if (hit('[data-commit]')) return runAction('commitImport', { csv: S.importer.csv, file: S.importer.file, mapping: S.importer.mapping }, true);
    const b = hit('[data-act]');
    if (b) {
      const spec = S.buttons[b.dataset.act], params = { ...spec.args };
      if (spec.prompt) return U.dialog({ title: spec.label, input: spec.prompt[1] }).then(v => { if (v) runAction(spec.action, { ...params, [spec.prompt[0]]: v }); });
      if (spec.choose) return U.dialog({ title: spec.label, choose: { label: spec.choose[1], options: spec.choose[2] } }).then(v => { if (v) runAction(spec.action, { ...params, [spec.choose[0]]: v }); });
      runAction(spec.action, params, spec.confirm && spec.label);
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { toggleSheet(false); closeMenus(); document.body.classList.remove('menu-open'); if ($('help')) $('help').hidden = true; }
    const tab = e.target.closest && e.target.closest('[data-tab]');
    if (tab && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const tabs = [...tab.parentElement.children];
      const next = tabs[(tabs.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      next.focus(); selectTab(next);
    }
  });

  document.addEventListener('input', e => {
    const el = e.target;
    if (el.matches('[data-search]')) { const box = el.closest('[data-table]'), st = S.tables[box.dataset.table]; st.query = el.value; st.page = 0; U.redrawTable(box); }
    if (el.matches('[data-vsearch]')) U.filterCards(el.closest('[data-vcards]'));
    if (el.matches('[data-sim]')) simulate(el);
    const field = el.closest('.field.invalid');
    if (field) { field.classList.remove('invalid'); field.querySelector('.error').hidden = true; }
  });

  document.addEventListener('change', async e => {
    const el = e.target;
    if (el.matches('[data-filter]')) { location.hash = el.dataset.filter + el.value; return; }
    if (el.matches('[data-vfilter]')) return U.filterCards(el.closest('[data-vcards]'));
    if (el.matches('[data-module]')) { el.closest('.perm').querySelectorAll('[data-action]').forEach(x => { x.disabled = !el.checked; if (!el.checked) x.checked = false; }); return; }
    if (el.matches('[data-colfilter]')) {
      const box = el.closest('[data-table]'), st = S.tables[box.dataset.table];
      if (el.value) st.filters[el.dataset.colfilter] = el.value; else delete st.filters[el.dataset.colfilter];
      st.page = 0;
      const count = box.querySelector('[data-filters] .count'), n = Object.keys(st.filters).length;
      count.textContent = n; count.hidden = !n;
      return U.redrawTable(box);
    }
    const form = el.closest('form[data-form]');
    if (form) applyShowIf(form);
    if (el.matches('[data-csvfile]') && el.files[0]) {
      const file = el.files[0];
      if (file.size > 1e6) return toast('The upload is too large.', true);
      Object.assign(S.importer, { file: file.name, mapping: undefined, csv: '', xlsx: '' });
      if (/\.xlsx$/i.test(file.name)) S.importer.xlsx = (await asBase64(file)).split(',')[1];
      else S.importer.csv = await file.text();
    }
    if (el.matches('[data-vault]') && el.files[0]) {
      const ready = await prepare(el.files[0]);
      el.value = '';
      if (!ready) return toast('Attach a PDF, JPG or PNG file of up to 600 KB.', true);
      return runAction('uploadMyDoc', { type: el.dataset.vault, file: { name: ready.name, data: ready.data } });
    }
    if (el.matches('[data-upload]')) {
      const file = el.files[0], label = el.parentElement.querySelector('[data-filename]');
      delete el.dataset.data; delete el.dataset.problem;
      const empty = () => el.dataset.saved ? t({ k: 'Saved: {name}', p: { name: el.dataset.saved } }) : t('Choose a file or take a photo');
      if (!file) { label.textContent = empty(); return; }
      const ready = await prepare(file);
      if (!ready) {
        el.value = ''; label.textContent = empty();
        return toast('Attach a PDF, JPG or PNG file of up to 600 KB.', true);
      }
      el.dataset.data = ready.data;
      el.dataset.name = ready.name;
      label.textContent = ready.name;
      const fills = el.dataset.fills && el.form.elements[el.dataset.fills];
      if (fills && !fills.value) fills.value = ready.name;
    }
    if (el.matches('[data-camera]') && el.files[0]) {
      const img = new Image();
      img.onload = () => {
        const canvas = el.parentElement.querySelector('canvas');
        const k = Math.min(1, 480 / Math.max(img.width, img.height));
        canvas.width = img.width * k; canvas.height = img.height * k; canvas.hidden = false;
        const g = canvas.getContext('2d');
        g.drawImage(img, 0, 0, canvas.width, canvas.height);
        g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, canvas.height - 24, canvas.width, 24);
        g.fillStyle = '#fff'; g.font = '12px sans-serif'; g.fillText(`${el.dataset.camera} · ${new Date().toLocaleString('en-IN')}`, 6, canvas.height - 8);
        el.dataset.photo = canvas.toDataURL('image/jpeg', 0.6);
        URL.revokeObjectURL(img.src);
      };
      img.src = URL.createObjectURL(el.files[0]);
    }
  });

  const AUTH_FORMS = {
    login: f => call('/api/login', { mobile: f.mobile.value.trim(), otp: f.otp.value }).then(me => enter(me)),
    accept: (f, form) => call('/api/invite', { token: form.dataset.token, otp: f.otp.value }).then(me => enter(me)),
    'portal-login': f => call('/api/portal/login', { mobile: f.mobile.value.trim(), password: f.password.value }).then(me => enter(me)),
    register: f => call('/api/portal/register', { name: f.name.value, mobile: f.mobile.value.trim(), password: f.password.value, otp: f.otp.value, consent: true }).then(me => enter(me, me.landing)),
    forgot: f => call('/api/portal/reset', { mobile: f.mobile.value.trim(), otp: f.otp.value, password: f.password.value }).then(r => { toast(r.message); location.hash = '#/login'; })
  };

  document.addEventListener('submit', async e => {
    const form = e.target;
    if (form.method === 'dialog') return;
    e.preventDefault();
    if (form.id === 'search') { const q = form.elements.q.value.trim(); if (q) location.hash = '#/search/' + encodeURIComponent(q); return; }
    const wizard = form.closest('[data-wizard]');
    if (wizard) {
      // pressing Enter on an earlier step only moves forward
      const at = +(wizard.dataset.at || 0), last = wizard.querySelectorAll('[data-step]').length - 1;
      if (at < last) { if (U.validate(wizard.querySelector(`[data-step="${at}"]`))) U.wizardGo(wizard, at + 1); return; }
      if (!U.validate(wizard.querySelector(`[data-step="${at}"]`))) return toast('Please correct the highlighted fields.', true);
    } else if (!U.validate(form)) return toast('Please correct the highlighted fields.', true);
    if (AUTH_FORMS[form.id]) {
      const button = form.querySelector('[type=submit]'), box = form.querySelector('.form-error');
      if (button.disabled) return;
      button.disabled = true; if (box) box.hidden = true;
      try { await AUTH_FORMS[form.id](form.elements, form); }
      catch (x) { if (box) { box.textContent = t(x.message); box.hidden = false; box.scrollIntoView({ block: 'nearest' }); } else toast(x.message, true); }
      finally { button.disabled = false; }
      return;
    }
    const spec = S.forms[form.dataset.form];
    if (!spec) return;
    const params = { ...spec.args };
    if (spec.permissions) {
      params.modules = [...form.querySelectorAll('[data-module]:checked')].map(x => x.dataset.module);
      params.actions = [...form.querySelectorAll('[data-action]:checked')].map(x => x.dataset.action);
      return runAction(spec.action, params, false);
    }
    spec.fields.forEach(f => {
      if (f.type === 'upload') { const el = form.elements[f.name]; params[f.name === 'file' ? 'file' : f.name] = el.dataset.data ? { name: el.dataset.name, data: el.dataset.data } : null; }
      else if (f.type === 'multi') params[f.name] = [...form.querySelectorAll(`[data-multi="${f.name}"] input:checked`)].map(x => x.value);
      else if (f.type === 'checkbox') params[f.name] = form.elements[f.name].checked;
      else if (f.type === 'camera') params[f.name] = form.querySelector(`[data-name="${f.name}"]`).dataset.photo || '';
      else if (f.type === 'polygon') params[f.name] = JSON.parse(form.elements[f.name].value || '[]');
      else params[f.name] = form.elements[f.name].value;
    });
    if (params.location === 'gps') {
      try {
        const pos = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 10000 }));
        params.lat = pos.coords.latitude; params.lng = pos.coords.longitude; params.accuracy = pos.coords.accuracy;
        toast(t({ k: 'GPS accuracy: ±{n} m', p: { n: Math.round(pos.coords.accuracy) } }));
      } catch { return toast('Location not available. Choose a simulated location (demo).', true); }
    }
    if (spec.action === 'capture' && !navigator.onLine) return keepCapture(params);
    runAction(spec.action, params, spec.confirm && spec.submit);
  });

  // ---------- field captures made without a connection wait on the phone and are sent later ----------
  const QUEUE = 'apms.queue';
  const queued = () => { try { return JSON.parse(localStorage.getItem(QUEUE)) || []; } catch { return []; } };
  const myQueue = () => queued().filter(x => U.me && x.who === U.me.user.name);
  function keepCapture(params) {
    try { localStorage.setItem(QUEUE, JSON.stringify([...queued(), { who: U.me.user.name, key: Date.now() + '-' + Math.random(), params }])); }
    catch { return toast('This phone has no room to save the capture.', true); }
    toast('Saved on this phone. It will be sent when you are online.');
  }
  let sending = false;
  async function sendQueue() {
    if (sending || !navigator.onLine || !myQueue().length) return;
    sending = true;
    for (const item of myQueue()) {
      try { await call('/api/action', { name: 'capture', params: item.params }); toast('A saved capture was sent.'); }
      catch (e) {
        if (!e.status || e.status === 401) break; // still offline or signed out: keep it
        toast(t(e.message), true);
      }
      localStorage.setItem(QUEUE, JSON.stringify(queued().filter(x => x.key !== item.key)));
    }
    sending = false;
  }
  window.addEventListener('online', sendQueue);

  const tip = $('tip');
  const showTip = e => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    tip.hidden = !el;
    if (!el) return;
    const r = el.getBoundingClientRect(), zoom = document.documentElement.classList.contains('large') ? 1.12 : 1;
    tip.textContent = el.dataset.tip;
    tip.style.left = Math.max(4, Math.min(r.left / zoom, innerWidth / zoom - tip.offsetWidth - 4)) + 'px';
    tip.style.top = Math.max(4, r.top / zoom - 34) + 'px';
  };
  document.addEventListener('mouseover', showTip);
  document.addEventListener('focusin', showTip);
  // text cut short by the truncation rule in styles.css: full text on hover, tap to expand
  const CLIPPED = '.tbl td li, .tbl td:not(.actions), .alert-text small, .alert-text, :not(.kpiboard) > .kpis .kpi small, .tile p, .vcard h2, .vcard > p, .board a b, .board small, .docitem-file span';
  const isClipped = el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
  document.addEventListener('mouseover', e => {
    const el = e.target.closest && e.target.closest(CLIPPED);
    if (el && isClipped(el)) el.title = el.innerText.trim();
  });
  document.addEventListener('click', e => {
    if (e.target.closest('a, button, label, input, select')) return;
    const el = e.target.closest(CLIPPED);
    if (el && (el.classList.contains('expanded') || isClipped(el))) el.classList.toggle('expanded');
  });
  window.addEventListener('hashchange', () => render());

  (async function start() {
    U.setLang(U.lang);
    U.openDemo = (await call('/api/mode').catch(() => ({}))).open === true;
    try { U.me = await call('/api/me'); accounts = await staffRoles(); } catch { U.me = null; }
    // signed-out visitors choose Admin or Applicant first
    if (!U.me && !PORTAL && !location.hash) history.replaceState(null, '', '#/home');
    render();
  })();
})();
