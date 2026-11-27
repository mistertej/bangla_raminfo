// Turns the server's page description into HTML. No data or permission logic lives here.
(function () {
  const U = window.UI;
  const { t, T, esc, icon, safeHref } = U;
  let pageSize = 15;
  const S = U.state = { tables: [], forms: [], maps: [], buttons: [], importer: null, tabKey: '', tabMemory: {}, tabSet: 0 };
  U.reset = key => {
    S.maps.forEach(m => m.map && m.map.remove());
    Object.assign(S, { tables: [], forms: [], maps: [], buttons: [], importer: null, tabKey: key, tabSet: 0 });
  };

  const KPI_ICONS = {
    'Under scrutiny': 'hourglass', 'Eligible': 'circle-check', 'Allotted': 'user-check', 'Applications': 'clipboard-check', 'Open vacancies': 'store', 'Auctions joined': 'gavel', 'To sign': 'send', 'Over 3 months': 'triangle-alert',
    'Mandis': 'store', 'Total assets': 'building-2', 'Assets': 'building-2', 'Occupied': 'user-check', 'Vacant': 'circle-dot', 'Occupancy': 'percent',
    'Monthly demand': 'indian-rupee', 'Collected (Oct)': 'banknote', 'Collection': 'trending-up', 'Outstanding dues': 'hourglass', 'Outstanding': 'hourglass',
    'Renewals ≤ 30 days': 'calendar-clock', 'High-risk occupants': 'shield-alert', 'Encroachment cases': 'triangle-alert', 'Photo refresh overdue': 'camera',
    'Performance': 'chart-column', 'Defaulters': 'users', 'Lapsed': 'triangle-alert', 'Auto-renew eligible': 'refresh-cw', 'Vacant stalls available': 'store',
    'Reserve price': 'indian-rupee', 'Highest bid': 'gavel', 'Status': 'info', 'Time left': 'clock', 'Open notices': 'megaphone', 'My applications': 'clipboard-check',
    'Registration': 'user-check', 'Photos due': 'camera', 'Inspections to follow up': 'clipboard-check', 'Waiting for approval': 'hourglass', 'Sync status': 'circle-check',
    'Rows': 'file-text', 'Ready to import': 'circle-check', 'Errors': 'circle-x', 'Duplicates': 'file-text', 'Warnings': 'triangle-alert'
  };
  const KPI_TONES = { 'High-risk occupants': 'red', 'Encroachment cases': 'red', 'Outstanding dues': 'amber', 'Outstanding': 'amber', 'Defaulters': 'amber', 'Lapsed': 'red', 'Errors': 'red', 'Duplicates': 'amber', 'Warnings': 'amber', 'Renewals ≤ 30 days': 'amber', 'Photo refresh overdue': 'amber', 'Collection': 'green', 'Collected (Oct)': 'green', 'Ready to import': 'green' };
  const CARD_ICONS = { 'Digital Asset Registry': 'building-2', 'Digital Allotment & Revenue Control': 'gavel', 'Intelligent Asset Governance': 'sparkles', 'Default prediction': 'trending-up', 'Rent harmonisation recommendations': 'indian-rupee', 'Mandi ranking trend': 'chart-column', 'AI encroachment detection': 'eye', 'Drone survey scheduling': 'map-pin', 'State command centre': 'landmark', 'Links to other systems': 'route' };

  function cell(c) {
    if (c === null || c === undefined || c === '') return '<span class="nil">—</span>';
    if (typeof c !== 'object' || c.k !== undefined) return T(c);
    if (c.countdown) return `<span data-countdown="${+c.countdown}"></span>`;
    if (c.actions) return c.actions.length ? `<span class="row-actions">${c.actions.map(button).join('')}</span>` : '<span class="nil">—</span>';
    if (c.list) return `<ul class="tight">${c.list.map(x => `<li>${T(x)}</li>`).join('')}</ul>`;
    if (c.tone) return `<span class="chip ${esc(c.tone)}">${T(c.v)}</span>`;
    if (c.href) return `<a class="link" href="${safeHref(c.href)}" ${c.href.startsWith('https') ? 'target="_blank" rel="noopener"' : ''}>${T(c.v)}</a>`;
    return T(c.v);
  }
  function button(b, i, all) {
    if (b.external) return `<a class="btn" href="${safeHref(b.external)}" target="_blank" rel="noopener">${T(b.label)}${icon('arrow-right')}</a>`;
    if (b.print) return `<button class="btn" data-print>${icon('printer')}${T(b.label)}</button>`;
    if (b.href) return `<a class="btn ghost" href="${safeHref(b.href)}">${T(b.label)}${icon('arrow-right')}</a>`;
    const n = S.buttons.push(b) - 1;
    return `<button type="button" class="btn small ${b.ghost ? 'ghost' : ''}" data-act="${n}">${T(b.label)}</button>`;
  }
  const head = (title, extra = '') => title || extra ? `<div class="card-head">${title ? `<h2>${T(title)}</h2>` : '<span></span>'}${extra}</div>` : '';
  const card = (title, body, cls = '', attrs = '', extra = '') => `<section class="card ${cls}" ${attrs}>${head(title, extra)}${body}</section>`;
  const empty = text => `<div class="empty">${icon('info')}<p>${T(text || 'No records found.')}</p></div>`;

  // ---------- tables: search, filters, sort, pages ----------
  const plain = c => { const d = document.createElement('div'); d.innerHTML = cell(c); return d.textContent.trim(); };
  const sortKey = c => {
    const s = plain(c);
    const d = /^(\d\d)-([^-]+)-(\d{4})/.exec(s);
    if (d) { const m = Object.keys(U.MONTHS).findIndex(k => k === d[2] || U.MONTHS[k] === d[2]); return +d[3] * 10000 + m * 100 + +d[1]; }
    const n = s.replace(/[₹,%\s]/g, '');
    return n !== '' && !isNaN(n) ? +n : s.toLowerCase();
  };
  const NUMERIC = /^(—|[-+]?₹?[\d,]+(\.\d+)?%?( Cr| L)?)$/;
  const METER = ['Occupancy', 'Collection'];

  function tableBody(i) {
    const st = S.tables[i];
    const q = st.query.toLowerCase();
    const rows = st.rows.filter(r => (!q || r.some(c => plain(c).toLowerCase().includes(q))) && Object.entries(st.filters).every(([j, v]) => plain(r[j]) === v));
    st.shown = rows;
    if (!rows.length) return empty(st.rows.length ? 'No records match your search or filters.' : st.empty);
    const pages = Math.ceil(rows.length / pageSize);
    st.page = Math.min(st.page, pages - 1);
    const slice = rows.slice(st.page * pageSize, (st.page + 1) * pageSize);
    const body = slice.map(r => `<tr>${r.map((c, j) => {
      const label = st.cols[j], text = cell(c);
      const meter = METER.includes(label) && /^\d+%$/.test(String(c));
      return `<td data-label="${T(label)}" class="${st.numeric[j] ? 'num' : ''} ${label === 'Actions' ? 'actions' : ''}">${meter ? `<span class="meter"><i style="width:${parseInt(c, 10)}%"></i></span>` : ''}${text}</td>`;
    }).join('')}</tr>`).join('');
    return `<div class="scroll"><table><thead><tr>${st.cols.map((c, j) => `<th class="${st.numeric[j] ? 'num' : ''}" aria-sort="${st.col === j ? (st.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-sort="${j}">${T(c)}${st.col === j ? icon(st.dir > 0 ? 'chevron-down' : 'chevron-down', st.dir > 0 ? '' : 'flip') : ''}</button></th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>
      <div class="pager"><span>${T({ k: 'Showing {a} of {b}.', p: { a: slice.length, b: rows.length.toLocaleString('en-IN') } })}</span>
      ${pages > 1 ? `<span class="pages"><button type="button" class="iconbtn" data-page="-1" ${st.page ? '' : 'disabled'} aria-label="${T('Previous page')}">${icon('chevron-left')}</button><b>${st.page + 1} / ${pages}</b><button type="button" class="iconbtn" data-page="1" ${st.page < pages - 1 ? '' : 'disabled'} aria-label="${T('Next page')}">${icon('chevron-right')}</button></span>` : ''}</div>`;
  }
  U.redrawTable = box => { box.querySelector('.tbody').innerHTML = tableBody(+box.dataset.table); };
  U.sortTable = (box, j) => {
    const st = S.tables[+box.dataset.table];
    st.dir = st.col === j ? -st.dir : 1; st.col = j; st.page = 0;
    st.rows.sort((a, b) => { const x = sortKey(a[j]), y = sortKey(b[j]); return (x > y ? 1 : x < y ? -1 : 0) * st.dir; });
    U.redrawTable(box);
  };
  U.exportCsv = i => {
    const st = S.tables[i];
    const safe = s => { const v = /^[=+\-@]/.test(s) ? "'" + s : s; return '"' + v.replace(/"/g, '""') + '"'; };
    const keep = st.cols.map((c, j) => c === 'Actions' ? -1 : j).filter(j => j >= 0);
    const lines = [keep.map(j => safe(t(st.cols[j]))).join(','), ...(st.shown || st.rows).map(r => keep.map(j => safe(plain(r[j]))).join(','))];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' }));
    a.download = String(st.report || (typeof st.title === 'string' ? st.title : 'export')).replace(/\W+/g, '_') + '.csv';
    a.click(); URL.revokeObjectURL(a.href);
    U.call('/api/action', { name: 'logExport', params: { report: String(st.report || a.download) } }).catch(() => {});
    U.toast('Export downloaded.');
  };

  function table(s) {
    const numeric = s.cols.map((c, j) => c !== 'Actions' && s.rows.length > 0 && s.rows.slice(0, 30).every(r => typeof r[j] !== 'object' && NUMERIC.test(String(r[j] ?? '—'))));
    const i = S.tables.push({ cols: s.cols, rows: s.rows.slice(), empty: s.empty, query: '', filters: {}, page: 0, dir: 1, col: -1, numeric, report: s.report, title: s.title }) - 1;
    // columns with a few repeating values can be filtered
    const filters = s.rows.length > 6 ? s.cols.map((c, j) => {
      if (c === 'Actions' || numeric[j]) return null;
      const values = [...new Set(s.rows.map(r => plain(r[j])))].filter(v => v && v !== '—').sort();
      return values.length > 1 && values.length <= 22 && values.length < s.rows.length * 0.7 ? { j, c, values } : null;
    }).filter(Boolean) : [];
    const searchable = s.rows.length > 6 || s.filter;
    const tools = searchable || filters.length || (s.export && s.rows.length) ? `<div class="table-tools">
        ${searchable ? `<label class="searchbox">${icon('search')}<input type="search" data-search placeholder="${T('Search this list')}" aria-label="${T('Search this list')}"></label>` : ''}
        ${filters.length ? `<button type="button" class="btn small ghost" data-filters aria-expanded="false">${icon('filter')}${T('Filters')}<span class="count" hidden></span></button>` : ''}
        ${s.export && s.rows.length ? `<button type="button" class="btn small ghost" data-csv>${icon('download')}${T('Export CSV')}</button>` : ''}
      </div>` : '';
    const panel = filters.length ? `<div class="filter-panel" hidden>${filters.map(f => `<label>${T(f.c)}<select data-colfilter="${f.j}"><option value="">${T('All')}</option>${f.values.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('')}</select></label>`).join('')}<button type="button" class="btn small ghost" data-clearfilters>${T('Clear filters')}</button></div>` : '';
    return card(s.title, `${panel}<div class="tbody">${tableBody(i)}</div>`, 'tbl', `data-table="${i}"`, tools);
  }

  // ---------- forms ----------
  const WIDE = ['textarea', 'multi', 'polygon', 'camera', 'checkbox', 'upload'];
  function fieldHtml(f, i) {
    const id = `f${i}-${f.name}`, req = f.required ? 'required' : '';
    const val = esc(f.value ?? '');
    const rule = f.name === 'mobile' ? 'mobile' : f.name === 'otp' ? 'otp' : '';
    const wrap = (inner, hint) => `<div class="field ${WIDE.includes(f.type) ? 'wide' : ''}" ${f.showIf ? `data-showif="${esc(f.showIf[0])}=${esc(f.showIf[1])}"` : ''}><label for="${id}">${T(f.label)}${f.required ? ' <em>*</em>' : ''}</label>${inner}${hint ? `<small class="hint">${T(hint)}</small>` : ''}</div>`;
    switch (f.type) {
      case 'select': return wrap(`<select id="${id}" name="${esc(f.name)}" ${req}>${f.options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(f.value) ? 'selected' : ''}>${T(l)}</option>`).join('')}</select>`);
      case 'textarea': return wrap(`<textarea id="${id}" name="${esc(f.name)}" rows="3" maxlength="${+f.max || 300}" ${req}>${val}</textarea>`);
      case 'checkbox': return `<div class="field wide"><label class="check"><input type="checkbox" id="${id}" name="${esc(f.name)}" ${req}> ${T(f.label)}</label></div>`;
      case 'upload': return wrap(`<div class="upload">${icon('upload')}<span data-filename>${f.saved ? T({ k: 'Saved: {name}', p: { name: f.saved } }) : T('Choose a file or take a photo')}</span><input id="${id}" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/*" name="${esc(f.name)}" data-upload data-saved="${esc(f.saved || '')}" data-fills="${esc(f.fills || '')}" ${req}></div>`, 'PDF, JPG or PNG, up to 600 KB.');
      case 'multi': return `<fieldset class="field wide"><legend>${T(f.label)}</legend><div class="multi" data-multi="${esc(f.name)}">${f.options.length ? f.options.map(([v, l]) => `<label class="check pill"><input type="checkbox" value="${esc(v)}"> ${esc(l)}</label>`).join('') : `<span class="nil">${T('No records found.')}</span>`}</div></fieldset>`;
      case 'camera': return wrap(`<input id="${id}" type="file" accept="image/*" capture="environment" data-camera="${esc(f.stamp)}" data-name="${esc(f.name)}"><canvas hidden></canvas>`, 'The photo is stamped with the stall ID and time.');
      case 'file': return wrap(`<input id="${id}" type="file" data-fills="${esc(f.fills || '')}">`);
      case 'polygon': { const m = S.maps.push({ polygon: f }) - 1; return wrap(`<div class="map" data-map="${m}" style="height:300px"></div><input type="hidden" name="${esc(f.name)}"><button type="button" class="btn small ghost self" data-clear="${m}">${icon('rotate-ccw')}${T('Clear points')}</button>`); }
      default: return wrap(`<input id="${id}" type="${['number', 'date'].includes(f.type) ? f.type : 'text'}" step="any" name="${esc(f.name)}" value="${val}" ${rule ? `data-rule="${rule}" inputmode="numeric" maxlength="${rule === 'otp' ? 6 : 10}"` : ''} ${req}>`);
    }
  }
  const demoButton = () => `<button type="button" class="demofill" data-demofill>${icon('sparkles')}<span>${T('Fill demo data')}</span></button>`;
  function form(s) {
    const i = S.forms.push(s) - 1;
    const body = `<form data-form="${i}" novalidate ${s.anchor ? `id="${esc(s.anchor)}"` : ''}><div class="fields">${s.fields.map(f => fieldHtml(f, i)).join('')}</div><div class="form-actions"><button class="btn" type="submit">${T(s.submit)}</button></div></form>`;
    const empty = f => f.type !== 'polygon' && f.type !== 'camera' && (f.value === undefined || f.value === '');
    const extra = s.action === 'saveProfile' || s.fields.some(empty) ? demoButton() : '';
    return s.collapsed ? `<details class="card fold"><summary>${icon('chevron-right')}<span>${T(s.title)}</span></summary>${extra}${body}</details>` : card(s.title, body, '', '', extra);
  }

  // ---------- everything else ----------
  const tile = ([label, value, href], attrs = '') => `<${href ? `a href="${safeHref(href)}"` : 'div'} class="kpi ${KPI_TONES[label] || ''}" ${attrs}><span class="kpi-icon">${icon(KPI_ICONS[label] || 'circle-dot')}</span><span><small>${T(label)}</small><b>${cell(value)}</b></span></${href ? 'a' : 'div'}>`;
  const RENDER = {
    kpiboard: s => {
      const saved = +localStorage.getItem('apms.kpi') || 0, active = saved < s.groups.length ? saved : 0;
      return `<div class="kpiboard" data-kpiboard><div class="kpiviews" role="group" aria-label="${T('Choose which figures to show')}">${s.groups.map(([name], i) => `<button type="button" data-kpiview="${i}" aria-pressed="${i === active}">${T(name)}</button>`).join('')}</div>
        <div class="kpis">${s.items.map(item => {
          const groups = s.groups.map(([, names], i) => names.includes(item[0]) ? i : -1).filter(i => i >= 0);
          return tile(item, `data-views="${groups.join(' ')}" ${groups.includes(active) ? '' : 'hidden'}`);
        }).join('')}</div></div>`;
    },
    kpis: s => `<div class="kpis">${s.items.map(([label, value, href]) => `<${href ? `a href="${safeHref(href)}"` : 'div'} class="kpi ${KPI_TONES[label] || ''}"><span class="kpi-icon">${icon(KPI_ICONS[label] || 'circle-dot')}</span><span><small>${T(label)}</small><b>${cell(value)}</b></span></${href ? 'a' : 'div'}>`).join('')}</div>`,
    table,
    form,
    facts: s => card(s.title, `<dl>${s.items.map(([k, v]) => `<div><dt>${T(k)}</dt><dd>${cell(v)}</dd></div>`).join('')}</dl>${s.note ? `<p class="note">${T(s.note)}</p>` : ''}`),
    list: s => card(s.title, s.items.length ? `<ul class="alerts">${s.items.map(x => {
      const inner = `<span class="alert-icon ${esc(x.tone || 'blue')}">${icon(x.tone === 'red' ? 'triangle-alert' : x.tone === 'green' ? 'circle-check' : x.tone === 'grey' ? 'check' : 'bell')}</span><span class="alert-text">${T(x.t)}${x.sub ? `<small>${T(x.sub)}</small>` : ''}</span>`;
      return `<li>${x.href ? `<a href="${safeHref(x.href)}">${inner}${icon('chevron-right', 'go')}</a>` : `<div>${inner}</div>`}</li>`;
    }).join('')}</ul>` : empty(s.empty), 'list'),
    buttons: s => s.items.length ? `<div class="toolbar">${s.items.map(button).join('')}</div>` : '',
    row: s => `<div class="${s.side ? 'withside' : s.pair ? 'grid2 pair' : 'grid2'}">${s.sections.map(U.section).join('')}</div>`,
    tabs: s => {
      const set = `${S.tabKey}#${S.tabSet++}`;
      const active = Math.min(S.tabMemory[set] || 0, s.tabs.length - 1);
      return `<div class="tabs" data-tabs="${esc(set)}"><div class="tablist" role="tablist">${s.tabs.map((x, i) => `<button type="button" role="tab" data-tab="${i}" aria-selected="${i === active}" tabindex="${i === active ? 0 : -1}">${T(x.label)}</button>`).join('')}</div>
        ${s.tabs.map((x, i) => `<div class="tabpanel" role="tabpanel" data-panel="${i}" ${i === active ? '' : 'hidden'}>${x.sections.map(U.section).join('')}</div>`).join('')}</div>`;
    },
    steps: s => card(s.title, stepList(s.items, s.current), 'steps-card'),
    text: s => s.title ? card(s.title, `<p>${T(s.text)}</p>`) : `<div class="callout">${icon('info')}<p>${T(s.text)}</p></div>`,
    hero: s => `<section class="card hero"><div><h2>${T(s.title)}</h2><p>${T(s.sub)}</p></div><div class="due"><small>${T(s.label)}</small><b>${T(s.value)}</b>${s.note ? `<p>${T(s.note)}</p>` : ''}</div><a class="btn big light" href="${safeHref(s.button.href)}">${T(s.button.label)}${icon('arrow-right')}</a></section>`,
    bars: s => card(s.title, `<div class="plot"><div class="yaxis"><span>100%</span><span>50%</span><span>0</span></div><div><div class="chart">${s.data.map(([l, v]) => `<div tabindex="0" data-tip="${T(l)}: ${+v}%"><i style="height:${Math.min(100, +v)}%"></i></div>`).join('')}</div>
      <div class="xlabels">${s.data.map(([l]) => `<span>${esc(t(l).split(' ')[0])}</span>`).join('')}</div></div></div><p class="note">${T(s.note)}</p>
      <details class="plain"><summary>${T('View as table')}</summary><table><tbody>${s.data.map(([l, v]) => `<tr><td>${T(l)}</td><td class="num">${+v}%</td></tr>`).join('')}</tbody></table></details>`),
    stack: s => {
      const total = s.parts.reduce((a, p) => a + p[1], 0) || 1;
      return card(s.title, `<div class="stack">${s.parts.filter(p => p[1]).map(([n, v, c]) => `<div data-tip="${T(n)}: ${+v}" style="flex:${+v};background:${esc(c)}"></div>`).join('')}</div>
        <ul class="stack-legend">${s.parts.map(([n, v, c]) => `<li><i style="background:${esc(c)}"></i><span>${T(n)}</span><b>${(+v).toLocaleString('en-IN')}</b><small>${Math.round(100 * v / total)}%</small></li>`).join('')}</ul>`);
    },
    stalls: s => card(s.title, s.blocks.map(([b, items]) => `<div class="block"><h3>${T({ k: 'Block {b}', p: { b } })}</h3><div class="stalls">${items.map(x => `<a class="stall s-${esc(x.cls)}" href="${safeHref(x.href)}" data-tip="${T(x.tip)}">${esc(x.label)}</a>`).join('')}</div></div>`).join(''), '', '',
      `<div class="legend">${s.legend.map(([n, c]) => `<span><i class="s-${esc(c)}"></i>${T(n)}</span>`).join('')}</div>`),
    panorama: s => card(s.title, `<iframe class="panorama" src="${safeHref(s.src)}" title="${T(s.title)}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`),
    score: s => card(s.title, `<div class="score ${esc(s.tone)}"><b>${+s.score}<small>/100</small></b><div class="scorebar" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${+s.score}"><span style="width:${+s.score}%"></span></div><span class="chip ${esc(s.tone)}">${T(s.tier)}</span></div>`),
    compare: s => card(s.title, `<div class="compare"><div class="compare-frame"><figure>${photoBox(s.before.src)}</figure><figure class="compare-top">${photoBox(s.after.src)}</figure></div><input type="range" min="0" max="100" value="50" data-compare aria-label="${T('Slide to compare before and after')}"><div class="compare-labels"><span>${T('Before')}: ${T(s.before.caption)}</span><span>${T('After')}: ${T(s.after.caption)}</span></div></div>`),
    map: s => {
      const i = S.maps.push({ spec: s }) - 1;
      return card(s.title, `<div class="mapwrap"><div class="map ${s.fill ? 'fill' : ''}" data-map="${i}" style="--h:${+s.height || 360}px"></div></div>`, '', '',
        s.legend ? `<div class="legend">${s.legend.map(([n, c]) => `<span><i style="background:${esc(c)}"></i>${T(n)}</span>`).join('')}</div>` : '');
    },
    board: s => card(s.title, `<div class="board">${s.columns.map(([name, items], n) => `<div><h3><span>${n + 1}</span>${T(name)}</h3>${items.map(x => `<a href="${safeHref(x.href)}"><b>${T(x.t)}</b><small>${esc(x.sub)}</small><span class="chip grey">${T(x.v)}</span></a>`).join('') || '<p class="nil">—</p>'}</div>`).join('')}</div>`),
    cards: s => `<div class="tiles">${s.items.map(x => `<${x.href ? `a href="${safeHref(x.href)}"` : 'div'} class="card tile"><span class="tile-icon">${icon(CARD_ICONS[x.title] || 'chart-column')}</span>${x.tag ? `<span class="chip">${T(x.tag)}</span>` : ''}<h2>${T(x.title)}</h2>${x.text ? `<p>${T(x.text)}</p>` : ''}${x.list ? `<ol>${x.list.map(i => `<li>${T(i)}</li>`).join('')}</ol>` : ''}${x.href ? icon('arrow-right', 'go') : ''}</${x.href ? 'a' : 'div'}>`).join('')}</div>`,
    photos: s => card(s.title, s.items.length ? `<div class="photos">${s.items.map(p => `<figure>${p.data && /^data:image\/(jpeg|png);base64,/.test(p.data) ? `<img src="${esc(p.data)}" alt="${esc(p.caption)}">` : `<div class="photo">${icon('image')}<small>${T('Sample photo placeholder')}</small></div>`}<figcaption>${esc(p.caption)} <span class="chip grey">${T(p.status)}</span></figcaption></figure>`).join('')}</div>` : empty(s.empty)),
    doc: s => `<section class="card doc"><div class="letterhead">${U.logo(40)}<p>${T('Department of Agricultural Marketing · Government of West Bengal')}</p></div><h2>${T(s.title)}</h2><dl>${s.lines.map(([k, v]) => `<div><dt>${T(k)}</dt><dd>${cell(v)}</dd></div>`).join('')}</dl>${s.code ? `<p class="code">${esc(s.code)}</p>` : ''}<p class="note">${T(s.note)}</p></section>`,
    filter: s => `<div class="filterbar"><label>${icon('filter')}<span>${T(s.label)}</span><select data-filter="${esc(s.base)}">${s.options.map(([v, l]) => `<option value="${esc(v)}" ${v === s.value ? 'selected' : ''}>${T(l)}</option>`).join('')}</select></label></div>`,
    simulator: s => card(s.title, `<label class="field"><span>${T('Rent change in Category A (%)')}</span><input type="range" min="-10" max="15" value="5" data-sim="${+s.base}"></label><p class="callout" data-simout></p>`),
    importer: s => {
      S.importer = { spec: s, csv: '', file: '', mapping: undefined };
      return `<div class="grid2">${card('1. Get the template', `<p>${T('It has 3 errors and 2 duplicates on purpose.')}</p><div class="toolbar"><a class="btn ghost" href="${safeHref(s.sample)}" download>${icon('download')}${T('Download sample Excel')}</a><a class="btn ghost" href="${safeHref(s.sampleCsv)}" download>${icon('download')}${T('Download sample CSV')}</a></div>`)}${card('2. Upload', `<p><input type="file" accept=".xlsx,.csv" data-csvfile aria-label="${T('Upload')}"></p><button type="button" class="btn" data-preview>${icon('upload')}${T('Check the file')}</button>`)}</div><div id="preview"></div>`;
    }
  };
  RENDER.next = s => `<section class="next"><div><h2>${T(s.t)}</h2><p>${T(s.note)}</p></div><a class="btn light" href="${safeHref(s.href)}">${T(s.label)}${icon('arrow-right')}</a></section>`;
  RENDER.appcard = s => `<section class="card appcard"><div class="card-head"><div><h2>${T(s.title)}</h2><p>${T(s.sub)} · ${esc(s.id)}</p></div>${cell(s.state)}</div>${stepList(s.items, s.current)}<a class="btn ghost small" href="${safeHref(s.href)}">${T('View details')}${icon('arrow-right')}</a></section>`;
  RENDER.vcards = s => {
    if (!s.items.length) return card('', empty(s.empty));
    const options = key => [...new Set(s.items.map(x => x[key]))].sort().map(v => `<option value="${esc(v)}">${T(v)}</option>`).join('');
    return `<div class="vcards-box" data-vcards>
      <div class="vfilters"><label class="searchbox">${icon('search')}<input type="search" data-vsearch placeholder="${T('Search stall or Mandi')}" aria-label="${T('Search stall or Mandi')}"></label>
        <select data-vfilter="district" aria-label="${T('District')}"><option value="">${T('All districts')}</option>${options('district')}</select>
        <select data-vfilter="mode" aria-label="${T('Allotment by')}"><option value="">${T('Lottery and e-auction')}</option>${options('mode')}</select></div>
      <p class="note" data-vcount>${T({ k: '{n} stalls available', p: { n: s.items.length } })}</p>
      <div class="vcards">${s.items.map(x => `<article class="vcard" data-district="${esc(x.district)}" data-mode="${esc(x.mode)}" data-text="${esc((x.id + ' ' + x.mandi + ' ' + t(x.mandi) + ' ' + x.district).toLowerCase())}">
        <div class="vcard-top"><span class="chip ${x.mode === 'Lottery' ? 'blue' : 'purple'}">${T(x.mode)}</span><span class="chip ${x.left <= 3 ? 'red' : 'amber'}">${T({ k: 'Closes {d}', p: { d: x.closes } })}</span></div>
        <h2>${T({ k: 'Stall {id}', p: { id: x.stall } })}</h2><p>${icon('map-pin')}${T(x.mandi)}, ${T(x.district)}</p>
        <ul><li><span>${T('Size')}</span><b>${T({ k: '{n} sq ft', p: { n: x.size } })}</b></li><li><span>${T(x.priceLabel)}</span><b>${esc(x.price)}</b></li>${x.fee ? `<li><span>${T('Application fee')}</span><b>${esc(x.fee)}</b></li>` : ''}</ul>
        ${x.href ? `<a class="btn block" href="${safeHref(x.href)}">${T('View details')}</a>` : `<a class="btn block" href="#/register">${T('Register to apply')}</a>`}</article>`).join('')}</div>
      <div data-vempty hidden>${empty('No stalls match your search or filters.')}</div></div>`;
  };
  U.filterCards = box => {
    const q = box.querySelector('[data-vsearch]').value.toLowerCase().trim();
    const picks = [...box.querySelectorAll('[data-vfilter]')].map(x => [x.dataset.vfilter, x.value]);
    let shown = 0;
    box.querySelectorAll('.vcard').forEach(c => { const on = c.dataset.text.includes(q) && picks.every(([k, v]) => !v || c.dataset[k] === v); c.hidden = !on; if (on) shown++; });
    box.querySelector('[data-vcount]').textContent = t({ k: '{n} stalls available', p: { n: shown } });
    box.querySelector('[data-vempty]').hidden = shown > 0;
  };
  RENDER.wizard = s => {
    const i = S.forms.push({ ...s, fields: s.steps.flatMap(x => x.fields), confirm: false, args: {} }) - 1;
    const demo = demoButton();
    return `<section class="card wizard" data-wizard>${demo}<ol class="steps">${s.steps.map((x, n) => `<li class="${n ? '' : 'now'}"><span>${n + 1}</span>${T(x.title)}</li>`).join('')}</ol>
      <form data-form="${i}" novalidate>${s.steps.map((x, n) => `<div class="wstep" data-step="${n}" ${n ? 'hidden' : ''}><h2>${T(x.title)}</h2>${x.note ? `<p class="note">${T(x.note)}</p>` : ''}${x.review ? '<div class="review" data-review></div>' : ''}<div class="fields">${x.fields.map(f => fieldHtml(f, i)).join('')}</div></div>`).join('')}
        <div class="form-actions"><button type="button" class="btn ghost" data-wprev hidden>${icon('arrow-left')}${T('Back')}</button><button type="button" class="btn" data-wnext>${T('Continue')}${icon('arrow-right')}</button><button type="submit" class="btn" data-wsubmit hidden>${T(s.submit)}</button></div></form></section>`;
  };
  U.wizardGo = (box, to) => {
    const stepsEls = box.querySelectorAll('[data-step]'), last = stepsEls.length - 1;
    box.dataset.at = to;
    stepsEls.forEach((el, n) => { el.hidden = n !== to; });
    box.querySelectorAll('.steps li').forEach((li, n) => { li.className = n < to ? 'done' : n === to ? 'now' : ''; li.querySelector('span').innerHTML = n < to ? icon('check') : n + 1; });
    box.querySelector('[data-wprev]').hidden = to === 0;
    box.querySelector('[data-wnext]').hidden = to === last;
    box.querySelector('[data-wsubmit]').hidden = to !== last;
    const review = stepsEls[to].querySelector('[data-review]');
    if (review) {
      const rows = [...box.querySelectorAll('[data-step] .field')].filter(f => !f.closest('[data-step]').querySelector('[data-review]')).map(f => {
        const input = f.querySelector('input, select, textarea');
        const value = input.type === 'file' ? f.querySelector('[data-filename]').textContent : input.tagName === 'SELECT' ? input.selectedOptions[0].textContent : input.value;
        return `<div><dt>${esc(f.querySelector('label').textContent.replace('*', '').trim())}</dt><dd>${input.type === 'file' && !input.dataset.data && !input.dataset.saved ? '—' : esc(value || '—')}</dd></div>`;
      });
      const form = box.querySelector('form'), spec = S.forms[form.dataset.form];
      const fee = spec.fees && spec.fees[form.elements.choice.value.split('.')[0]];
      review.innerHTML = `<dl>${rows.join('')}${fee ? `<div><dt>${T('Application fee')}</dt><dd>${esc(fee)}</dd></div>` : ''}</dl>`;
    }
    box.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const meter = (done, total) => `<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}"><span style="width:${total ? Math.round(100 * done / total) : 100}%"></span></div>`;
  RENDER.journey = s => {
    const done = s.items.filter(x => x.done).length, next = s.items.findIndex(x => !x.done);
    return `<section class="card journey"><div class="card-head"><h2>${T('Your journey to a stall')}</h2><b>${T({ k: '{done} of {total} steps done', p: { done, total: s.items.length } })}</b></div>${meter(done, s.items.length)}
      <ol>${s.items.map((x, i) => `<li class="${x.done ? 'done' : i === next ? 'now' : ''}"><span class="dot">${x.done ? icon('check') : i + 1}</span><div><b>${T(x.title)}</b><small>${T(x.note)}</small></div>${!x.done && i === next && x.label ? `<a class="btn small" href="${safeHref(x.href)}">${T(x.label)}${icon('arrow-right')}</a>` : ''}</li>`).join('')}</ol></section>`;
  };
  RENDER.doclist = s => {
    const pick = (type, label, cls) => `<label class="btn small ${cls}">${icon('upload')}<span>${T(label)}</span><input type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/*" data-vault="${esc(type)}" aria-label="${T(label)}: ${T(type)}"></label>`;
    const item = d => {
      let actions = pick(d.type, 'Upload', '');
      if (d.file) {
        const remove = S.buttons.push({ label: 'Remove', action: 'removeMyDoc', args: { id: d.file.id }, confirm: true }) - 1;
        actions = `<a class="btn small ghost" href="/api/file?id=${esc(d.file.id)}">${icon('download')}${T('Download')}</a>${pick(d.type, 'Replace', 'ghost')}<button type="button" class="btn small ghost" data-act="${remove}">${T('Remove')}</button>`;
      }
      return `<article class="docitem ${d.file ? 'ok' : d.required ? 'missing' : ''}">
        <div class="docitem-top"><span class="docitem-icon">${icon(d.file ? 'circle-check' : d.icon)}</span><span class="chip ${d.file ? 'green' : d.required ? 'amber' : 'grey'}">${T(d.file ? 'Uploaded' : d.required ? 'Required' : 'Optional')}</span></div>
        <h2>${T(d.type)}</h2><p>${T(d.note)}</p>
        ${d.file ? `<p class="docitem-file">${icon('file-text')}<span>${esc(d.file.name)}<small>${esc(d.file.size)} · ${T(d.file.at)}</small></span></p>` : ''}
        <div class="docitem-actions">${actions}</div></article>`;
    };
    return `<section class="card docsum"><div class="card-head"><h2>${T({ k: '{done} of {need} required documents uploaded', p: { done: s.done, need: s.need } })}</h2></div>${meter(s.done, s.need)}<p class="note">${T('PDF, JPG or PNG. Large photos from your phone are made smaller automatically.')}</p></section>
      <div class="docgrid">${s.items.map(item).join('')}</div>`;
  };
  RENDER.permissions = s => {
    const edit = !!s.action;
    const i = S.forms.push({ ...s, permissions: true, fields: [], confirm: false }) - 1;
    return card(s.title, `<form data-form="${i}" novalidate><div class="perms">${s.modules.map(m => `<div class="perm"><label class="check"><input type="checkbox" data-module="${esc(m.key)}" ${m.on ? 'checked' : ''} ${edit ? '' : 'disabled'}><b>${T(m.label)}</b><small>${T('View')}</small></label>
      <div>${m.actions.map(a => `<label class="check pill"><input type="checkbox" data-action="${esc(a.key)}" ${a.on ? 'checked' : ''} ${edit && m.on ? '' : 'disabled'}> ${T(a.label)}</label>`).join('') || `<span class="nil">${T('View only')}</span>`}</div></div>`).join('')}</div>
      ${edit ? `<div class="form-actions"><button class="btn" type="submit">${T('Save permissions')}</button></div>` : ''}</form>`);
  };
  const stepList = (items, current) => `<ol class="steps">${items.map((x, i) => `<li class="${i < current ? 'done' : i === current ? 'now' : ''}" ${i === current ? 'aria-current="step"' : ''}><span>${i < current ? icon('check') : i + 1}</span>${T(x)}</li>`).join('')}</ol>`;
  U.section = s => RENDER[s.type] ? RENDER[s.type](s) : '';
  U.card = card;
  U.showKpis = button => {
    const board = button.closest('[data-kpiboard]'), view = button.dataset.kpiview;
    localStorage.setItem('apms.kpi', view);
    board.querySelectorAll('[data-kpiview]').forEach(b => b.setAttribute('aria-pressed', b === button));
    board.querySelectorAll('[data-views]').forEach(k => { k.hidden = !k.dataset.views.split(' ').includes(view); });
  };
  // printing a report must include every row, not only the page on screen
  const redrawAll = size => { pageSize = size; document.querySelectorAll('[data-table]').forEach(U.redrawTable); };
  window.addEventListener('beforeprint', () => redrawAll(Infinity));
  window.addEventListener('afterprint', () => redrawAll(15));
  U.kpiRow = items => RENDER.kpis({ items });

  const photoBox = data => data && /^data:image\/(jpeg|png);base64,/.test(data) ? `<img src="${esc(data)}" alt="">` : `<div class="photo">${icon('image')}<small>${T('Sample photo placeholder')}</small></div>`;
  const stallCard = c => `<div class="stallcard">${photoBox(c.photo)}<dl>${c.facts.map(([k, v]) => `<div><dt>${T(k)}</dt><dd>${cell(v)}</dd></div>`).join('')}</dl></div>`;
  // a link may ask for a particular tab on the page it opens
  document.addEventListener('click', e => { const a = e.target.closest('[data-opentab]'); if (a) S.tabMemory[a.dataset.opentab] = +a.dataset.tabindex; }, true);

  document.addEventListener('input', e => { if (e.target.matches('[data-compare]')) e.target.closest('.compare').style.setProperty('--cut', e.target.value + '%'); });

  // ---------- maps (drawn when visible) ----------
  /* every map uses the same pin, info card, reset button and Street / Satellite switch */
  U.pin = (colour, size = 26, on = false, delay = 0) => L.divIcon({ className: 'wb-pin-box', iconSize: [size + 4, size + 12], iconAnchor: [(size + 4) / 2, size + 10],
    html: `<span class="wb-pin ${on ? 'on' : ''}" style="--c:${esc(colour)};--s:${+size}px;animation-delay:${+delay}ms"><i></i></span>` });
  U.directions = (lat, lng) => `<a class="btn small ghost" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${+lat},${+lng}">${T('Get directions')}</a>`;
  U.mapReset = (map, run) => {
    const reset = L.control({ position: 'topleft' });
    reset.onAdd = () => {
      const b = L.DomUtil.create('button', 'leaflet-bar mapreset');
      b.type = 'button'; b.dataset.mapreset = ''; b.title = t('Show all'); b.setAttribute('aria-label', t('Show all'));
      b.innerHTML = icon('rotate-ccw');
      L.DomEvent.disableClickPropagation(b);
      L.DomEvent.on(b, 'click', run);
      return b;
    };
    reset.addTo(map);
  };
  /** the Street / Satellite switch used on every map; returns a function that redraws the pressed state */
  U.mapSwitch = (map, isSatellite, choose) => {
    // on narrow screens the attribution and info card fill the bottom, so the switch goes to the top
    const control = L.control({ position: matchMedia('(max-width: 899px)').matches ? 'topright' : 'bottomleft' });
    let box;
    const show = () => box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', (b.dataset.base === 'satellite') === isSatellite()));
    control.onAdd = () => {
      box = L.DomUtil.create('div', 'leaflet-bar mapswitch');
      box.innerHTML = `<button type="button" data-base="street">${T('Street')}</button><button type="button" data-base="satellite">${T('Satellite')}</button>`;
      L.DomEvent.disableClickPropagation(box);
      box.querySelectorAll('button').forEach(b => L.DomEvent.on(b, 'click', () => { choose(b.dataset.base === 'satellite'); show(); }));
      show();
      return box;
    };
    control.addTo(map);
    return show;
  };
  /* the same West Bengal base as the Mandi Overview map: outside the state washed out, districts outlined and tinted */
  U.stateBase = (map, districts, onPick) => {
    const shapes = window.WB_DISTRICTS;
    if (!shapes) return;
    const colour = { 'Performing': '#16A34A', 'Needs attention': '#F59E0B', 'Non-performing': '#DC2626' };
    const world = [[-85, -180], [-85, 180], [85, 180], [85, -180]];
    const mask = L.polygon([world, ...Object.values(shapes).flat()], { stroke: false, fillColor: '#EEF3FB', fillOpacity: 0.86, interactive: false, fillRule: 'evenodd' }).addTo(map);
    const layers = Object.entries(shapes).map(([id, rings]) => {
      const known = (districts || []).find(d => d.id === id), fill = known && known.perf ? 0.34 : 0.18;
      const layer = L.polygon(rings.map(r => [r]), { color: '#fff', weight: 1.5, fillColor: known && known.perf ? colour[known.perf] : '#2F6FD6', fillOpacity: fill, smoothFactor: 0.6, interactive: !!onPick }).addTo(map);
      if (known) layer.bindTooltip(esc(t(known.name)), { sticky: true });
      if (onPick) layer.on('click', () => onPick(id));
      return { layer, fill };
    });
    // close up, at stall level, the picture underneath is what matters
    map.on('zoomend', () => {
      const close = map.getZoom() >= 13;
      mask.setStyle({ fillOpacity: close ? 0 : 0.86 });
      layers.forEach(x => x.layer.setStyle({ opacity: close ? 0 : 1, fillOpacity: close ? 0 : x.fill }));
    });
    map.attributionControl.addAttribution(t('Boundaries: geoBoundaries (ODbL)'));
  };
  /** tapping a district on the GIS map chooses it in the District filter */
  const pickDistrict = id => {
    const select = document.querySelector('[data-gis="d"]');
    if (!select || ![...select.options].some(o => o.value === id)) return;
    select.value = id;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };
  U.drawMaps = root => {
    root.querySelectorAll('[data-map]').forEach(el => {
      if (el.closest('[hidden]') || el.closest('details:not([open])')) return;
      const entry = S.maps[el.dataset.map];
      if (entry.map) { entry.map.invalidateSize(); if (entry.fit) entry.fit(); return; }
      if (!window.L) { el.classList.add('offline'); el.innerHTML = empty('The map needs an internet connection.'); return; }
      // large maps zoom with the wheel straight away; small ones after a click, so the page can still be scrolled
      const large = !!entry.spec && (entry.spec.fill || (entry.spec.height || 360) >= 380);
      const map = L.map(el, { scrollWheelZoom: large, zoomSnap: entry.spec && entry.spec.fill ? 0.25 : 1 }); entry.map = map;
      if (!large) { map.on('click focus', () => map.scrollWheelZoom.enable()); map.on('mouseout blur', () => map.scrollWheelZoom.disable()); }
      const street = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' });
      const aerial = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagery © Esri' });
      (entry.spec && entry.spec.satellite ? aerial : street).addTo(map);
      U.stateBase(map, entry.spec && entry.spec.districts, entry.spec && entry.spec.fill ? pickDistrict : null);
      U.mapSwitch(map, () => map.hasLayer(aerial), on => { map.removeLayer(on ? street : aerial); (on ? aerial : street).addTo(map); });
      if (entry.polygon) {
        const f = entry.polygon, input = el.parentElement.querySelector('input[type=hidden]');
        let pts = [], shape = null;
        const draw = () => { if (shape) shape.remove(); shape = pts.length ? L.polygon(pts, { color: '#16A34A' }).addTo(map) : null; input.value = JSON.stringify(pts); };
        map.setView(f.center || [23, 88], 17);
        map.on('click', e => { pts.push([+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)]); draw(); });
        entry.clear = () => { pts = []; draw(); };
        const pick = el.closest('form').querySelector('[name=mandiId]');
        if (pick) pick.addEventListener('change', () => { const c = f.centers[pick.value]; if (c) map.setView(c, 17); entry.clear(); });
        return;
      }
      const s = entry.spec, bounds = [];
      (s.polygons || []).forEach(p => {
        const pts = Array.isArray(p) ? p : p.points;
        L.polygon(pts, Array.isArray(p) ? { color: '#2F6FD6', dashArray: '6 6', fill: false } : { color: p.color }).addTo(map);
        pts.forEach(x => bounds.push(x));
      });
      const info = document.createElement('div');
      info.className = 'wb-info'; info.hidden = true;
      el.after(info);
      map.on('click', () => { info.hidden = true; });
      const pins = L.layerGroup().addTo(map), many = s.markers.length > 60;
      const addPin = m => {
        const size = m.r >= 9 ? 30 : m.r >= 7 ? 26 : 22;
        const pin = L.marker([m.lat, m.lng], { keyboard: true, title: t(m.title), alt: t(m.title), icon: U.pin(m.color, many ? size - 10 : size) }).addTo(pins);
        pin.on('click', () => {
          info.innerHTML = `<button type="button" class="wb-close" aria-label="${T('Close')}" title="${T('Close')}">${icon('x')}</button><b>${T(m.title)}</b>${m.card ? stallCard(m.card) : ''}<p>${T(m.info)}</p><div class="wb-actions"><a class="btn small" href="${safeHref(m.href)}">${T('View record')}${icon('arrow-right')}</a>${m.card ? ` <a class="btn small ghost" href="${safeHref(m.href)}" data-opentab="asset/${esc(m.card.history)}#0" data-tabindex="1">${T('Photo history')}</a>` : ''} ${U.directions(m.lat, m.lng)}</div>`;
          info.hidden = false;
          info.querySelector('.wb-close').onclick = () => { info.hidden = true; };
          info.classList.remove('in'); void info.offsetWidth; info.classList.add('in');
        });
        bounds.push([m.lat, m.lng]);
      };
      s.markers.forEach(addPin);
      entry.show = list => {
        info.hidden = true;
        pins.clearLayers();
        bounds.length = 0;
        list.forEach(addPin);
        entry.fit();
      };
      entry.fit = () => bounds.length ? map.fitBounds(bounds, { padding: [20, 20], maxZoom: 18 }) : map.setView([23.5, 87.9], 7);
      entry.fit();
      U.mapReset(map, () => { const card = el.parentElement.querySelector('.wb-info'); if (card) card.hidden = true; entry.fit(); });
    });
  };
})();
