// Small builders for the page description that the browser renders.
const { m } = require('./db');

const link = (v, href) => ({ v, href });
const chip = (v, tone = 'blue') => ({ v, tone });
const kpis = items => ({ type: 'kpis', items: items.filter(Boolean) });
const table = (title, cols, rows, extra) => ({ type: 'table', title, cols, rows, ...extra });
const facts = (title, items, extra) => ({ type: 'facts', title, items: items.filter(Boolean), ...extra });
const list = (title, items, empty) => ({ type: 'list', title, items: items.filter(Boolean), empty });
const buttons = items => ({ type: 'buttons', items: items.filter(Boolean) });
const row = (...sections) => ({ type: 'row', sections: sections.filter(Boolean) });
/** tabs([['Label', section, ...], false, ...]) - empty tabs are dropped */
const tabs = list => ({ type: 'tabs', tabs: list.filter(Boolean).map(([label, ...sections]) => ({ label, sections: sections.filter(Boolean) })).filter(t => t.sections.length) });
/** a workflow with the current step highlighted (current = items.length means finished) */
const steps = (items, current, title) => ({ type: 'steps', items, current, title });
const text = (t, title) => ({ type: 'text', text: t, title });
const act = (label, action, args, extra) => ({ label, action, args: args || {}, ...extra });
const actions = (...a) => ({ actions: a.filter(Boolean) });
const form = (title, action, fields, extra) => ({ type: 'form', title, action, fields: fields.filter(Boolean), submit: 'Save', args: {}, ...extra });
const field = (name, label, type = 'text', extra) => ({ name, label, type, required: true, ...extra });
const select = (name, label, options, extra) => field(name, label, 'select', { options: options.map(o => Array.isArray(o) ? o : [o, o]), ...extra });
const page = (title, sub, sections, crumbs) => ({ title, sub, crumbs, sections: sections.filter(Boolean) });

const perfTone = { 'Performing': 'green', 'Needs attention': 'amber', 'Non-performing': 'red' };
const riskTone = { Low: 'green', Medium: 'amber', High: 'red' };
const TONES = {
  Occupied: 'blue', Vacant: 'grey', 'Under repair': 'purple', Encroached: 'red', Verified: 'green', Pending: 'amber', Failed: 'red',
  Approved: 'green', Rejected: 'red', Open: 'amber', Resolved: 'green', Escalated: 'red', 'Notice sent': 'amber', Closed: 'grey',
  Active: 'green', Expired: 'red', 'Expiring soon': 'amber', Paid: 'green', Due: 'amber', Overdue: 'red', Levied: 'red', Waived: 'purple',
  Issued: 'blue', 'Pending approval': 'amber', Published: 'green', 'Pending confirmation': 'amber', Confirmed: 'green',
  Live: 'green', Refunded: 'green', Held: 'blue', Eligible: 'green', Ineligible: 'red', Won: 'green', Matched: 'green', Mismatch: 'red'
};
const status = v => chip(v, TONES[v] || (String(v.k || v).startsWith('Waitlist') ? 'amber' : 'grey'));

module.exports = { m, link, chip, status, kpis, table, facts, list, buttons, row, tabs, steps, text, act, actions, form, field, select, page, perfTone, riskTone };
