// Shared front-end helpers: language, escaping, icons, server calls, dialogs and toasts.
(function () {
  const U = window.UI = {};
  U.$ = id => document.getElementById(id);
  U.lang = localStorage.getItem('apms.lang') === 'bn' ? 'bn' : 'en';

  // ---------- language ----------
  const MONTHS = { Jan: 'জানু', Feb: 'ফেব্রু', Mar: 'মার্চ', Apr: 'এপ্রিল', May: 'মে', Jun: 'জুন', Jul: 'জুলাই', Aug: 'আগস্ট', Sep: 'সেপ্টে', Oct: 'অক্টো', Nov: 'নভে', Dec: 'ডিসে' };
  U.MONTHS = MONTHS;
  window.APMS_MISSING = new Set();
  const fill = (s, p) => s.replace(/\{(\w+)\}/g, (_, k) => p && p[k] !== undefined ? U.t(p[k]) : '{' + k + '}');
  function lookup(key) {
    const hit = Object.hasOwn(window.I18N, key) ? window.I18N[key] : undefined;
    if (key.startsWith('set.')) return hit ? hit[U.lang === 'bn' ? 1 : 0] : key.slice(4);
    if (U.lang === 'en') return key;
    if (hit) return hit;
    let x = /^(.+) (Krishak Bazar|Regulated Market|Sub-Market Yard) (\d+)$/.exec(key);
    if (x) return `${lookup(x[1])} ${lookup(x[2])} ${x[3]}`;
    x = /^(\d\d)[- ](Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[- ](\d{4})(.*)$/.exec(key);
    if (x) return `${x[1]}-${MONTHS[x[2]]}-${x[3]}${x[4]}`;
    x = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{2,4})$/.exec(key);
    if (x) return `${MONTHS[x[1]]} ${x[2]}`;
    x = /^RMC (.+) collection account$/.exec(key);
    if (x) return `আরএমসি ${lookup(x[1])} সংগ্রহ অ্যাকাউন্ট`;
    x = /^Waitlist (\d+)$/.exec(key);
    if (x) return `অপেক্ষমাণ ${x[1]}`;
    if (/[A-Za-z]{3}/.test(key)) window.APMS_MISSING.add(key);
    return key;
  }
  /** translate a string or a {k, p} message; other values pass through */
  U.t = v => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'object') return v.k !== undefined ? fill(lookup(v.k), v.p) : String(v.v ?? '');
    return typeof v === 'string' ? lookup(v) : String(v);
  };
  U.esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.T = v => U.esc(U.t(v));
  U.safeHref = h => /^(#|https:\/\/www\.google\.com\/maps|\/api\/)/.test(String(h)) ? U.esc(h) : '#';
  U.icon = (name, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${window.ICONS[name] || window.ICONS['circle-dot']}</svg>`;
  U.setLang = lang => { U.lang = lang; localStorage.setItem('apms.lang', lang); document.documentElement.lang = lang; };

  // ---------- server ----------
  U.call = async (url, body) => {
    let res;
    try { res = await fetch(url, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
    catch { throw Object.assign(new Error('Cannot reach the server. Check that it is running.'), { status: 0 }); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: res.status });
    return data;
  };

  // ---------- toasts and dialogs ----------
  U.toast = (msg, bad) => {
    const box = U.$('toasts');
    const el = document.createElement('div');
    el.className = 'toast' + (bad ? ' bad' : '');
    el.innerHTML = U.icon(bad ? 'triangle-alert' : 'circle-check') + `<span>${U.T(msg)}</span>`;
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => el.remove(), 4500);
  };
  /** resolves to false on cancel, true on confirm, or the typed text when a prompt label is given */
  U.dialog = ({ title, message, input, choose, copy, confirm = 'Confirm' }) => new Promise(resolve => {
    const d = document.createElement('dialog');
    d.innerHTML = `<form method="dialog"><h2>${U.T(title)}</h2>${message ? `<p>${U.T(message)}</p>` : ''}
      ${input ? `<div class="field"><label for="dlg-input">${U.T(input)} <em>*</em></label><textarea id="dlg-input" rows="3" maxlength="300"></textarea><small class="error" hidden>${U.T('This field is required.')}</small></div>` : ''}
      ${choose ? `<div class="field"><label for="dlg-select">${U.T(choose.label)}</label><select id="dlg-select">${choose.options.map(([v, l]) => `<option value="${U.esc(v)}">${U.T(l)}</option>`).join('')}</select></div>` : ''}
      ${copy ? `<div class="field"><label for="dlg-copy">${U.T(copy.label)}</label><input id="dlg-copy" readonly value="${U.esc(copy.value)}"></div>` : ''}
      <div class="dialog-actions">${copy ? '' : `<button type="button" class="btn ghost" data-no>${U.T('Cancel')}</button>`}<button type="button" class="btn" data-yes>${U.T(copy ? 'Done' : confirm)}</button></div></form>`;
    document.body.appendChild(d);
    const done = v => { d.close(); d.remove(); resolve(v); };
    if (!copy) d.querySelector('[data-no]').onclick = () => done(false);
    if (copy) d.querySelector('#dlg-copy').onfocus = e => e.target.select();
    d.querySelector('[data-yes]').onclick = () => {
      if (choose) return done(d.querySelector('select').value);
      if (!input) return done(true);
      const box = d.querySelector('textarea');
      if (!box.value.trim()) { d.querySelector('.error').hidden = false; box.focus(); return; }
      done(box.value.trim());
    };
    d.addEventListener('cancel', e => { e.preventDefault(); done(false); });
    d.showModal();
    (d.querySelector('textarea') || d.querySelector('[data-yes]')).focus();
  });

  /** inline validation; returns true when every visible control is valid */
  U.validate = form => {
    let first = null;
    form.querySelectorAll('input, select, textarea').forEach(el => {
      const field = el.closest('.field');
      if (!field || field.closest('[hidden]')) return;
      const v = el.type === 'checkbox' ? (el.checked ? 'on' : '') : el.type === 'file' ? (el.dataset.data ? 'ok' : '') : el.value.trim();
      let problem = '';
      // open demo: sign-in screens only ask for something to be typed
      const relaxed = U.openDemo && !!el.closest('.signin');
      if (el.required && !v) problem = 'This field is required.';
      else if (relaxed) problem = '';
      else if (v && el.dataset.rule === 'mobile' && !/^[6-9]\d{9}$/.test(v)) problem = 'Enter a 10-digit mobile number starting with 6 to 9.';
      else if (v && el.dataset.rule === 'otp' && !/^\d{6}$/.test(v)) problem = 'Enter any 6 digits as the OTP (demo).';
      else if (v && el.dataset.rule === 'name' && v.length < 3) problem = 'Enter your full name (3 to 60 characters).';
      else if (v && el.dataset.rule === 'password' && !(v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v))) problem = 'Use 8 or more characters with at least one letter and one number.';
      else if (v && el.dataset.rule === 'again' && v !== form.elements.password.value) problem = 'The two passwords do not match.';
      else if (el.type === 'number' && el.validity.badInput) problem = 'Please enter a valid number.';
      let note = field.querySelector('.error');
      if (!note) { note = document.createElement('small'); note.className = 'error'; field.appendChild(note); }
      if (el.dataset.problem) problem = el.dataset.problem;
      note.textContent = U.t(problem); note.hidden = !problem;
      field.classList.toggle('invalid', !!problem);
      if (problem && !first) first = el;
    });
    if (first) first.focus();
    return !first;
  };
})();
