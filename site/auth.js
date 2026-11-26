// Signed-out screens: two entry points (Admin and Applicant), their sign-in forms and public vacancies.
(function () {
  const U = window.UI;
  const { T, esc, icon } = U;
  U.APP = document.body.dataset.app;
  U.ROLE_ICONS = { SA: 'shield-check', DO: 'map-pin', FO: 'camera', AUD: 'eye', OCC: 'store', APP: 'ticket' };

  U.logo = size => `<img class="logo" src="/logo.svg" width="${size}" height="${size}" alt="">`;
  U.langs = () => `<span class="langs" role="group" aria-label="${T('Language')}"><button type="button" data-lang="en" lang="en" aria-pressed="${U.lang === 'en'}">EN</button><button type="button" data-lang="bn" lang="bn" aria-pressed="${U.lang === 'bn'}">বাং</button></span>`;
  U.footer = () => `<p><span class="chip">${T('Demo')}</span> ${T('All records shown are synthetic sample data.')} <a href="/status.html">${T('System test page')}</a></p>`;

  // left panel of each sign-in screen: its own photograph, message and photo credit (see img/CREDITS.txt)
  const PANELS = {
    'admin-login': { img: 'admin', by: 'Jorge Royan · CC BY-SA 3.0', tag: 'APMS · One system', headline: 'Who occupies what, under which terms, and until when?', points: ['186 Mandis across 22 districts', 'Geo-verified stalls, occupants and rent', 'Each user sees only what their role allows'] },
    'admin-invite': { img: 'invite', by: 'Timothy A. Gonsalves · CC BY-SA 4.0', tag: 'Account activation', headline: 'You have been invited to APMS.', points: ['Verify your registered mobile number', 'Your role and district are already set', 'Sign in as soon as you activate'] },
    'portal-login': { img: 'applicant', by: 'Timothy A. Gonsalves · CC BY-SA 4.0', tag: 'Welcome back', headline: 'Pick up where you left off.', points: ['Check the status of your applications', 'Bid in open e-auctions', 'Pay rent and download receipts'] },
    'portal-register': { img: 'register', by: 'Timothy A. Gonsalves · CC BY-SA 4.0', tag: 'Stall allotment', headline: 'Find a Mandi stall and apply online.', points: ['Browse vacant stalls', 'Apply for a lottery or bid in an e-auction', 'Track every step on your phone'] },
    'portal-forgot': { img: 'forgot', by: 'Timothy A. Gonsalves · CC BY-SA 4.0', tag: 'Account recovery', headline: 'Get back into your account.', points: ['Verify your mobile number with an OTP', 'Choose a new password', 'Your applications stay as they are'] }
  };
  // sign-in screens: market photograph beside the form; the public vacancy list uses the full width
  const photo = key => {
    const p = PANELS[key];
    return `<aside class="auth-photo shot-${p.img}">
      <a class="photo-brand" href="/#/home">${U.logo(44)}<span><strong>APMS</strong><small>${T('Government of West Bengal')}</small></span></a>
      <div class="photo-text"><p class="tag">${T(p.tag)}</p><h2>${T(p.headline)}</h2><ul>${p.points.map(x => `<li>${icon('circle-check')}${T(x)}</li>`).join('')}</ul><small class="credit">${T('Photo')}: ${p.by} · Wikimedia Commons</small></div></aside>`;
  };
  const tools = () => `<div class="auth-tools"><button type="button" class="iconbtn" data-font aria-label="${T('Text size')}" title="${T('Text size')}">${icon('a-large-small')}</button>${U.langs()}</div>`;
  // panel: key of the left photograph panel, or true for a full-width page
  const shell = (inner, panel, extra = '', wide = panel === true) => `<div class="auth ${wide ? 'wide' : 'split'}">
    ${wide ? '' : photo(panel)}
    <div class="auth-side">
      <header class="auth-top">${wide ? `<a class="brand" href="/#/home">${U.logo(40)}<span><strong>APMS</strong><small>${T('Government of West Bengal')}</small></span></a>` : '<span></span>'}${tools()}</header>
      <main class="auth-main ${wide ? 'wide' : ''} ${extra}" id="view">${inner}</main>
      <footer class="auth-foot"><p>${T('Implemented by RailTel Corporation of India Ltd · Technology partner: Raminfo Ltd')}</p><p>${T('Demonstration with sample data')}</p></footer>
    </div></div>`;

  const identity = () => `<div class="identity">${U.logo(68)}<h1>${T('Mandi Asset & Property Management System')}</h1><p>${T('Department of Agricultural Marketing · Government of West Bengal')}</p></div>`;

  // ---------- form pieces ----------
  const field = (name, label, attrs, extra = '') => `<div class="field"><label for="a-${name}">${T(label)}</label>${extra ? `<div class="inline"><input id="a-${name}" name="${name}" required ${attrs}>${extra}</div>` : `<input id="a-${name}" name="${name}" required ${attrs}>`}</div>`;
  const mobileField = () => field('mobile', 'Mobile number', 'data-rule="mobile" inputmode="numeric" maxlength="10" autocomplete="tel" placeholder="9XXXXXXXXX"');
  const otpField = () => `<div class="field"><label for="a-otp">${T('One-time password (OTP)')}</label>
    <div class="inbox"><input id="a-otp" name="otp" data-rule="otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required><button type="button" class="inbox-btn" data-sendotp>${T('Send OTP')}</button></div>
    <small class="hint">${T('Demo: enter any 6 digits.')}</small></div>`;
  const password = (name, label, rule, hint) => `<div class="field"><label for="a-${name}">${T(label)}</label>
    <div class="inbox"><input id="a-${name}" name="${name}" type="password" required ${rule ? `data-rule="${rule}"` : ''} maxlength="64" autocomplete="${rule ? 'new-password' : 'current-password'}"><button type="button" class="inbox-btn reveal" data-reveal aria-pressed="false" aria-label="${T('Show password')}" title="${T('Show password')}">${icon('eye')}</button></div>
    ${hint ? `<small class="hint">${T(U.openDemo ? 'Demo only: do not use a real password.' : hint)}</small>` : ''}</div>`;
  const errorBox = '<p class="form-error" role="alert" hidden></p>';
  const demoFill = () => `<button type="button" class="demofill" data-demofill>${icon('sparkles')}<span>${T('Fill demo data')}</span></button>`;
  const back = (href, label) => `<a class="back" href="${href}">${icon('arrow-left')}${T(label)}</a>`;
  // the form starts right under its title; the demo helper is a quiet link after the form's own button
  const card = (kind, body) => `<section class="signin"><p class="signin-kind">${icon(kind === 'admin' ? 'shield-check' : 'store')}${T(kind === 'admin' ? 'Admin' : 'Applicant')}</p>${body.replace('</form>', () => demoFill() + '</form>')}</section>`;
  const portalTabs = active => `<nav class="segmented" aria-label="${T('Applicant access')}"><a href="#/login" ${active === 'login' ? 'aria-current="page"' : ''}>${T('Sign in')}</a><a href="#/register" ${active === 'register' ? 'aria-current="page"' : ''}>${T('Register')}</a></nav>`;

  function chooser(root) {
    const option = (href, ico, kind, who, cta) => `<a class="entry" href="${href}">
      <span class="entry-icon">${icon(ico)}</span><span class="entry-text"><h2>${T(kind)}</h2><p>${T(who)}</p><span class="entry-cta">${T(cta)}${icon('arrow-right')}</span></span></a>`;
    root.innerHTML = shell(`${identity()}<div class="entries">
      ${option('#/login', 'shield-check', 'Admin', 'Department staff and authorised administrators', 'Admin Login')}
      ${option('/portal', 'store', 'Applicant', 'Applicants, bidders and stall holders', 'Applicant Login / Register')}
    </div><a class="btn ghost homedemo" href="#/demo">${icon('users')}${T('Choose a demo role')}</a>`, true, 'centred home');
  }

  // role selection: its own centred page
  const ABOUT = {
    SA: 'Rules, approvals and users', DO: 'Daily records for one district',
    FO: 'Photos and inspections in assigned Mandis', AUD: 'Review and verify, read only', OCC: 'Pay rent, renew and raise requests', APP: 'Apply and bid for vacant stalls'
  };
  async function rolePage(root) {
    const list = await U.call('/api/accounts');
    root.innerHTML = shell(`<div class="rolepage">
      <div class="rolehead"><h1>${T('Choose a demo role')}</h1><p>${T('Each role sees only its own screens, data and actions.')}</p></div>
      <div class="personas">${list.map(a => `<button type="button" data-persona="${esc(a.id)}">
        <span class="p-icon">${icon(U.ROLE_ICONS[a.role])}</span><b>${T(a.roleName)}${a.district ? ' · ' + T(a.district) : ''}</b><span class="p-name">${T(a.name)}</span><small>${T(ABOUT[a.role])}</small></button>`).join('')}</div>
      <a class="back" href="#/login">${icon('arrow-left')}${T('Back to sign in')}</a></div>`, true, 'centred');
  }

  async function adminScreen(name, arg, root) {
    if (name === 'invite') {
      let who = null, problem = '';
      try { who = await U.call('/api/invite?token=' + encodeURIComponent(arg)); } catch (e) { problem = e.message; }
      root.innerHTML = shell(card('admin', who
        ? `<h1>${T('Activate your account')}</h1><p class="sub">${esc(who.name)} · ${T(who.roleName)} · ${esc(who.mobile)}</p><form id="accept" data-token="${esc(arg)}" novalidate>${errorBox}${otpField()}<button class="btn big block" type="submit">${T('Activate and sign in')}</button></form>`
        : `<h1>${T('Access link')}</h1><p class="sub">${T(problem)}</p><a class="btn block" href="#/login">${T('Admin Login')}</a>`), 'admin-invite');
      return;
    }
    if (name === 'login') {
      root.innerHTML = shell(`${back('#/home', 'Back')}${card('admin', `<h1>${T('Admin Login')}</h1><p class="sub">${T('Sign in with your registered mobile number.')}</p>
        <form id="login" novalidate>${errorBox}${mobileField()}${otpField()}<button class="btn big block" type="submit">${T('Sign in')}</button></form>
        <div class="divider"><span>${T('or')}</span></div>
        <a class="btn ghost block" href="#/demo">${icon('users')}${T('Choose a demo role')}</a>
        <p class="alt">${T('No account? Ask your administrator for an invitation.')}</p>`)}`, 'admin-login');
      return;
    }
    if (name === 'demo') return rolePage(root);
    chooser(root);
  }

  async function portalScreen(name, root) {
    if (name === 'register') {
      root.innerHTML = shell(`${back('/#/home', 'Back')}${card('applicant', `${portalTabs('register')}<h1>${T('Create your account')}</h1><p class="sub">${T('Step 1 of 2. You will set up your profile next.')}</p>
        <form id="register" novalidate>${errorBox}
          ${field('name', 'Full name or group name', 'data-rule="name" maxlength="60" autocomplete="name"')}
          ${mobileField()}
          ${password('password', 'Password', 'password', 'At least 8 characters with letters and numbers. Demo only: do not use a real password.')}
          ${password('again', 'Confirm password', 'again')}
          ${otpField()}
          <button class="btn big block" type="submit">${T('Create account')}</button>
          <p class="terms">${T('By creating an account you accept the terms of use of this demo portal.')}</p></form>`)}`, 'portal-register');
      return;
    }
    if (name === 'forgot') {
      root.innerHTML = shell(`${back('#/login', 'Back to sign in')}${card('applicant', `<h1>${T('Forgot password')}</h1><p class="sub">${T('Verify your mobile number and choose a new password.')}</p>
        <form id="forgot" novalidate>${errorBox}${mobileField()}${otpField()}${password('password', 'New password', 'password', 'At least 8 characters with letters and numbers. Demo only: do not use a real password.')}${password('again', 'Confirm password', 'again')}<button class="btn big block" type="submit">${T('Change password')}</button></form>`)}`, 'portal-forgot');
      return;
    }
    if (name === 'public') {
      const { items } = await U.call('/api/public/vacancies');
      U.reset('public');
      root.innerHTML = shell(`${back('#/login', 'Back to sign in')}<h1>${T('Vacant stalls open for allotment')}</h1><p class="sub">${T('Register to apply in a lottery or bid in an e-auction.')}</p>
        ${U.section({ type: 'vcards', items, empty: 'No stalls are open for application right now.' })}`, true);
      return;
    }
    root.innerHTML = shell(`${back('/#/home', 'Back')}${card('applicant', `${portalTabs('login')}<h1>${T('Welcome back')}</h1><p class="sub">${T('Sign in to apply, bid, pay and track your applications.')}</p>
      <form id="portal-login" novalidate>${errorBox}${mobileField()}${password('password', 'Password')}
        <p class="forgot"><a href="#/forgot">${T('Forgot password?')}</a></p><button class="btn big block" type="submit">${T('Sign in')}</button></form>
      <p class="alt"><a href="#/public">${T('Browse vacant stalls without signing in')}</a></p>`)}`, 'portal-login');
  }

  U.authScreen = (name, arg, root) => U.APP === 'portal' ? portalScreen(name, root) : adminScreen(name, arg, root);
})();
