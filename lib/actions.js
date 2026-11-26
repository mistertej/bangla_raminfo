// Every change to data goes through here: role check, record-level scope check, validation, audit.
const { TODAY, days, addDays, addMonths, date, inr } = require('./db');
const { scope, granted, INTERNAL_ROLES, MODULES, PAGES, ROLE_NAMES } = require('./policy');
const xlsx = require('./xlsx');
const { readUpload, saveUpload } = require('./accounts');
const crypto = require('crypto');
const path = require('path');
const importer = require('./importer');

class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
const need = (cond, message, status = 400) => { if (!cond) throw new Fail(status, message); };
const text = (v, label, max = 300) => { const t = String(v ?? '').trim(); need(t, 'Please fill in all required fields.'); return t.slice(0, max); };
const opt = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const num = (v, min, max) => { const n = Number(v); need(v !== '' && v !== null && Number.isFinite(n) && n >= min && n <= max, 'Please enter a valid number.'); return n; };
const oneOf = (v, list) => { need(list.includes(v), 'Please choose a valid option.'); return v; };
const otp = v => need(/^\d{6}$/.test(String(v || '')), 'Enter any 6 digits as the OTP (demo).');

const STEPS = ['Reminder', 'Late fee', 'Show-cause notice', 'Penalty or suspension', 'Cancellation'];
const TRADES = ['Vegetables', 'Fruits', 'Flowers', 'Fish', 'Grains', 'Dry goods', 'Other'];
const OUT = { message: 'This record is outside your access.', status: 403 };

const must = {
  asset: (c, id) => { const a = c.sc.asset(id); need(a, OUT.message, 403); return a; },
  mandi: (c, id) => { need(c.sc.hasMandi(id), OUT.message, 403); return c.db.M[id]; },
  occupant: (c, id) => { const o = c.sc.occupant(id); need(o, OUT.message, 403); return o; },
  find: (list, id) => { const x = list.find(i => i.id === id); need(x, 'Record not found.', 404); return x; }
};
const districtOf = (c, mandiId) => c.db.M[mandiId].districtId;
const log = (c, action, entity, id, districtId, detail) => c.db.audit(c.user, action, entity, id, districtId, detail);
const tellDistrict = (c, districtId, k, p) => c.db.notify('role:DO:' + districtId, k, p);

function receipt(c, a, mode, by) {
  const d = c.db.dues(a);
  need(d.total > 0, 'Nothing is due on this stall.');
  const district = c.db.D[a.districtId];
  const r = {
    id: c.db.id('RC'), assetId: a.id, occupantId: a.occupantId, amount: d.total, rent: d.rent, penalty: d.penalty, months: d.months,
    mode, at: new Date().toISOString(), by, account: 'RMC ' + district.name + ' collection account', reconciled: mode === 'Cash'
  };
  c.db.s.payments.unshift(r);
  a.overdue = 0; a.paidNov = true;
  c.db.s.notices.filter(n => n.assetId === a.id && n.occupantId === a.occupantId && n.status === 'Levied').forEach(n => { n.status = 'Paid'; });
  c.db.notify('occ:' + a.occupantId, 'Payment of {amt} received. Receipt {id}.', { amt: inr(r.amount), id: r.id });
  c.db.sms(c.db.O[a.occupantId].name, `Payment ${inr(r.amount)} received. Receipt ${r.id}.`, a.districtId);
  return r;
}

function endOccupancy(c, a, reason) {
  (a.history ||= []).unshift({ occupantId: a.occupantId, from: a.since, to: TODAY, reason });
  Object.assign(a, { occupantId: null, status: 'Vacant', rent: 0, overdue: 0, trade: '', baseRent: a.rent || a.baseRent, unbid: 0 });
  c.db.reindex();
}

function doRenew(c, a, by) {
  const s = c.db.s.settings;
  const rent = Math.round(a.rent * (1 + s['rent.escalationPct'] / 100) / 10) * 10;
  const from = days(a.tenureEnd) > 0 ? a.tenureEnd : TODAY;
  a.tenureEnd = addMonths(from, 36); a.rent = rent;
  c.db.notify('occ:' + a.occupantId, 'Stall {id} renewed until {date}. New rent {amt} per month.', { id: a.id, date: date(a.tenureEnd), amt: inr(rent) });
  log(c, 'APPROVE', 'Renewal', a.id, a.districtId, by + ' renewal to ' + a.tenureEnd);
}

/** auto-renewal is blocked for unpaid dues, high risk or open litigation */
function autoEligible(db, a) {
  const o = db.O[a.occupantId];
  return db.s.settings['renewal.autoRenewDefault'] && a.overdue <= db.s.settings['renewal.maxDuesForAuto'] &&
    !o.litigation && db.risk(o, db.byOcc[o.id]).tier !== 'High';
}

function allot(c, assetId, person, rent, mode) {
  const { db } = c;
  const a = db.A[assetId];
  let o = person.occupantId && db.O[person.occupantId];
  if (!o) {
    o = { id: db.id('OCC'), name: person.name, business: person.business || person.name, mobile: person.mobile || '', ekyc: 'Verified', aadhaar: '', category: person.category, litigation: '' };
    db.s.occupants.push(o);
    person.occupantId = o.id;
    db.s.users.push({ id: db.id('U'), name: person.name, role: 'OCC', occupantId: o.id, linkedTo: person.id, mobile: person.mobile, pass: person.pass, active: true });
  }
  Object.assign(a, { occupantId: o.id, status: 'Occupied', rent, overdue: 0, paidNov: true, since: TODAY, tenureEnd: addMonths(TODAY, 36),
    licenceNo: 'Applied (pending)', licenceValid: addMonths(TODAY, 3), allotMode: mode, trade: a.trade || 'Other', unbid: 0 });
  db.reindex();
  return o;
}

/** validate and store one uploaded file */
function keep(c, file, type, extra) {
  const upload = readUpload(file && file.data);
  need(upload, 'Attach a PDF, JPG or PNG file of up to 600 KB.');
  const dir = path.join(path.dirname(c.db.file), 'uploads');
  const id = saveUpload(dir, upload);
  const record = { id, owner: c.user.occupantId || c.user.id, type, name: opt(file.name, 80) || type + '.' + upload.ext, ext: upload.ext, mime: upload.type, size: upload.buf.length, at: TODAY, ...extra };
  c.db.s.files.push(record);
  return record;
}

const VAULT_TYPES = ['Identity proof', 'Address proof', 'Photograph', 'Category certificate', 'Bank passbook', 'Business registration'];

// name -> [roles, handler]
const ACTIONS = {
  recordPayment: [['SA', 'DO'], (c, p) => {
    const a = must.asset(c, p.assetId); need(a.occupantId, 'This stall is vacant.');
    const r = receipt(c, a, oneOf(p.mode || 'Cash', ['Cash', 'Challan', 'UPI', 'Net banking']), c.user.name);
    log(c, 'CREATE', 'Payment', r.id, a.districtId, inr(r.amount) + ' on ' + a.id);
    return { message: 'Payment recorded.', goto: 'document/receipt.' + r.id };
  }],
  pay: [['OCC'], (c, p) => {
    const a = must.asset(c, p.assetId);
    const r = receipt(c, a, oneOf(p.mode, ['UPI', 'Net banking']), c.user.name);
    tellDistrict(c, a.districtId, 'Online payment of {amt} received for {id}.', { amt: inr(r.amount), id: a.id });
    log(c, 'CREATE', 'Payment', r.id, a.districtId, 'Online ' + inr(r.amount));
    return { message: 'Payment successful.', goto: 'document/receipt.' + r.id };
  }],

  editAsset: [['SA', 'DO'], (c, p) => {
    const a = must.asset(c, p.assetId);
    const before = `${a.size} sq ft, ${a.type}, ${a.trade || '-'}`;
    // validate everything before changing anything
    const next = { size: num(p.size, 20, 100000), type: oneOf(p.type, ['Stall', 'Shop', 'Godown', 'Platform', 'Other']) };
    if (a.occupantId) next.trade = oneOf(p.trade, TRADES);
    else next.status = oneOf(p.status, ['Vacant', 'Under repair']);
    Object.assign(a, next);
    log(c, 'UPDATE', 'Asset', a.id, a.districtId, `Before: ${before}. After: ${a.size} sq ft, ${a.type}, ${a.trade || '-'}`);
    return { message: 'Saved.' };
  }],
  addStall: [['SA', 'DO'], (c, p) => {
    const mandi = must.mandi(c, p.mandiId);
    const block = text(p.block).toUpperCase(); need(/^[A-Z]$/.test(block), 'Block must be one capital letter.');
    const no = num(p.no, 1, 9999), id = `${mandi.id}-${block}-${no}`;
    need(!c.db.A[id], 'That stall number already exists.');
    const size = num(p.size, 20, 100000);
    c.db.s.assets.push({ id, mandiId: mandi.id, districtId: mandi.districtId, block, no, type: oneOf(p.type, ['Stall', 'Shop', 'Godown', 'Platform', 'Other']),
      size, corner: false, status: 'Vacant', trade: '', occupantId: null, rent: 0, overdue: 0, unbid: 0, baseRent: Math.round(size * 36 / 100) * 100, photoDue: TODAY, paidNov: false });
    c.db.reindex();
    c.db.categorise(mandi);
    log(c, 'CREATE', 'Asset', id, mandi.districtId);
    return { message: 'Stall added.', goto: 'asset/' + id };
  }],
  addMandi: [['SA'], (c, p) => {
    const d = c.db.s.districts.find(x => x.id === p.districtId); need(d, 'Please choose a valid option.');
    let n = 1; while (c.db.M[d.id + '-KB' + String(n).padStart(2, '0')]) n++;
    const id = d.id + '-KB' + String(n).padStart(2, '0');
    c.db.s.mandis.push({ id, districtId: d.id, name: text(p.name, 'name', 80), type: oneOf(p.type, c.db.s.marketTypes),
      lat: num(p.lat, 21.5, 27.3), lng: num(p.lng, 85.8, 89.9), category: 'C', officer: opt(p.officer, 60) });
    c.db.reindex();
    log(c, 'CREATE', 'Mandi', id, d.id);
    return { message: 'Mandi added.', goto: 'mandi/' + id };
  }],
  editMandi: [['SA', 'DO'], (c, p) => {
    const mandi = must.mandi(c, p.mandiId);
    const before = mandi.officer;
    const address = p.address === undefined ? mandi.address : opt(p.address, 160);
    const totalArea = !p.totalArea ? mandi.totalArea : num(p.totalArea, 1, 10000000);
    const state = p.status ? oneOf(p.status, ['Operational', 'Partly operational', 'Closed']) : mandi.status;
    mandi.officer = text(p.officer, 'officer', 60);
    Object.assign(mandi, { address, totalArea, status: state });
    log(c, 'UPDATE', 'Mandi', mandi.id, mandi.districtId, `Officer: ${before} -> ${mandi.officer}`);
    return { message: 'Saved.' };
  }],
  linkStalls: [['SA', 'DO'], (c, p) => {
    const a = must.asset(c, p.assetId), b = must.asset(c, p.otherId);
    need(a.id !== b.id && a.mandiId === b.mandiId, 'Please choose a valid option.');
    need(!(a.links || []).some(x => x.id === b.id), 'These stalls are already linked.');
    const kind = oneOf(p.kind, ['Merged', 'Split']), approved = oneOf(p.approved, ['Yes', 'No']) === 'Yes';
    (a.links ||= []).push({ id: b.id, kind, approved, at: TODAY });
    (b.links ||= []).push({ id: a.id, kind, approved, at: TODAY });
    log(c, 'UPDATE', 'Asset', a.id, a.districtId, kind + ' with ' + b.id + (approved ? '' : ' without approval'));
    return { message: 'Saved.' };
  }],
  vacate: [['SA', 'DO'], (c, p) => {
    const a = must.asset(c, p.assetId); need(a.occupantId, 'This stall is vacant.');
    const reason = text(p.reason);
    log(c, 'UPDATE', 'Allotment', a.id, a.districtId, 'Vacated: ' + reason);
    endOccupancy(c, a, reason);
    return { message: 'Stall moved to the vacancy pool.' };
  }],
  editOccupant: [['SA', 'DO'], (c, p) => {
    const o = must.occupant(c, p.occupantId);
    const before = `${o.mobile}, ${o.ekyc}, ${o.litigation || 'no litigation'}`;
    Object.assign(o, { mobile: text(p.mobile, 'mobile', 12), ekyc: oneOf(p.ekyc, ['Verified', 'Pending', 'Failed']), litigation: opt(p.litigation, 120) });
    log(c, 'UPDATE', 'Occupant', o.id, c.user.districtId, `Before: ${before}. After: ${o.mobile}, ${o.ekyc}, ${o.litigation || 'no litigation'}`);
    return { message: 'Saved.' };
  }],
  syncLicences: [['SA', 'DO'], c => {
    const held = c.sc.assets.filter(a => a.occupantId);
    const expired = held.filter(a => days(a.licenceValid) < 0).length;
    log(c, 'IMPORT', 'Licence', 'portal-sync', c.user.districtId, `${held.length} checked`);
    return { message: 'Licence portal checked (demo).', result: [['Records checked', held.length], ['Matched', held.length - expired], ['Mismatch: expired on portal', expired]] };
  }],

  renew: [['SA', 'DO'], (c, p) => {
    const a = must.asset(c, p.assetId); need(a.occupantId, 'This stall is vacant.');
    doRenew(c, a, 'Officer');
    return { message: 'Renewed.' };
  }],
  renewEligible: [['SA', 'DO'], c => {
    const list = c.sc.assets.filter(a => a.occupantId && days(a.tenureEnd) <= 90 && autoEligible(c.db, a));
    list.forEach(a => doRenew(c, a, 'Bulk auto'));
    return { message: 'Eligible stalls renewed.' };
  }],
  escalationNotice: [['SA', 'DO'], (c, p) => {
    const a = must.asset(c, p.assetId); need(a.occupantId, 'This stall is vacant.');
    const rent = Math.round(a.rent * (1 + c.db.s.settings['rent.escalationPct'] / 100) / 10) * 10;
    c.db.notify('occ:' + a.occupantId, 'Rent of stall {id} will be revised to {amt} on renewal.', { id: a.id, amt: inr(rent) });
    c.db.sms(c.db.O[a.occupantId].name, `Rent of ${a.id} will be revised to ${inr(rent)} on renewal.`, a.districtId);
    log(c, 'CREATE', 'Notice', a.id, a.districtId, 'Escalation notice');
    return { message: 'Escalation notice sent.' };
  }],
  occRenew: [['OCC'], (c, p) => {
    const a = must.asset(c, p.assetId); otp(p.otp);
    need(days(a.tenureEnd) <= 90, 'Renewal opens 90 days before the tenure ends.');
    need(autoEligible(c.db, a), 'This renewal needs manual review by the district office.');
    doRenew(c, a, 'Occupant e-sign');
    tellDistrict(c, a.districtId, 'Stall {id} was renewed by the occupant.', { id: a.id });
    return { message: 'Renewed.' };
  }],

  previewImport: [['SA', 'DO'], (c, p) => {
    if (typeof p.xlsx === 'string' && p.xlsx.length) {
      try { p.csv = xlsx.toCsv(Buffer.from(p.xlsx, 'base64')); } catch { throw new Fail(400, 'This file could not be read as an Excel workbook.'); }
    }
    need(typeof p.csv === 'string' && p.csv.length, 'Choose a CSV file first.');
    const v = importer.validate(c.db, c.user, p.csv, p.mapping);
    need(v.rows.length, 'The file has no data rows.');
    return { preview: v, csv: p.csv };
  }],
  commitImport: [['SA', 'DO'], (c, p) => {
    need(typeof p.csv === 'string', 'Choose a CSV file first.');
    const { db } = c;
    const good = importer.validate(db, c.user, p.csv, p.mapping).rows.filter(r => !r.errors.length && !r.duplicate);
    need(good.length, 'There are no valid rows to import.');
    need(new Set(good.map(r => r.districtId)).size === 1, 'Import one district at a time.');
    const batch = { id: db.id('IB'), districtId: good[0].districtId, file: opt(p.file, 80) || 'upload.csv', by: c.user.name, at: TODAY, rows: good.length, status: 'Pending confirmation', records: good.map(r => r.data) };
    db.s.batches.unshift(batch);
    db.notify('role:SA', 'Import batch {id} is waiting for confirmation.', { id: batch.id });
    log(c, 'IMPORT', 'Batch', batch.id, batch.districtId, good.length + ' rows');
    return { message: 'Imported. Waiting for Admin confirmation.', goto: 'import' };
  }],
  confirmBatch: [['SA'], (c, p) => {
    const { db } = c;
    const batch = must.find(db.s.batches, p.id); need(batch.status === 'Pending confirmation', 'Already processed.');
    batch.records.forEach(r => {
      if (!db.M[r.mandi_code]) {
        const mandi = { id: r.mandi_code, districtId: batch.districtId, name: r.mandi_name, type: 'Krishak Bazar', lat: +r.latitude || db.D[batch.districtId].lat, lng: +r.longitude || db.D[batch.districtId].lng, category: 'B', officer: '' };
        db.s.mandis.push(mandi); db.M[mandi.id] = mandi;
      }
      const id = `${r.mandi_code}-${r.block}-${r.stall_no}`;
      if (db.A[id]) return;
      const status = { OCCUPIED: 'Occupied', VACANT: 'Vacant', UNDER_REPAIR: 'Under repair' }[r.status.toUpperCase()];
      const a = { id, mandiId: r.mandi_code, districtId: batch.districtId, block: r.block, no: +r.stall_no, type: r.asset_type || 'Stall', size: +r.size_sqft, corner: false, status,
        trade: r.trade_type || '', occupantId: null, rent: 0, overdue: 0, unbid: 0, baseRent: +r.monthly_rent || Math.round(+r.size_sqft * 36 / 100) * 100, photoDue: TODAY, paidNov: true };
      if (status === 'Occupied') {
        const o = { id: db.id('OCC'), name: r.occupant_name, business: r.business_name, mobile: r.mobile, ekyc: 'Pending', aadhaar: '', category: 'General', litigation: '' };
        db.s.occupants.push(o);
        Object.assign(a, { occupantId: o.id, rent: +r.monthly_rent, since: TODAY, licenceNo: r.licence_no || 'Not recorded', licenceValid: r.licence_valid_till || TODAY, tenureEnd: r.tenure_end || addMonths(TODAY, 12) });
      }
      db.s.assets.push(a); db.A[id] = a;
    });
    batch.status = 'Confirmed'; delete batch.records;
    db.reindex();
    tellDistrict(c, batch.districtId, 'Import batch {id} is confirmed and live.', { id: batch.id });
    log(c, 'APPROVE', 'Batch', batch.id, batch.districtId);
    return { message: 'Batch confirmed. Records are live.' };
  }],

  reviewPhoto: [['SA', 'DO'], (c, p) => {
    const ph = must.find(c.db.s.photos, p.id);
    const a = must.asset(c, ph.assetId);
    need(ph.status === 'Pending', 'Already processed.');
    if (c.user.role === 'SA') need(days(ph.at) <= -c.db.s.settings['alert.escalationDays'], 'District approves photos. Admin handles only escalated ones.', 403);
    ph.status = oneOf(p.decision, ['Approved', 'Rejected']);
    if (ph.status === 'Approved') {
      a.lastPhoto = ph.at; a.photoDue = addMonths(ph.at, c.db.s.settings['photo.refreshMonths']);
      if (ph.areaOk === false) {
        a.status = 'Encroached';
        c.db.s.cases.unshift({ id: c.db.id('ENC'), assetId: a.id, type: ph.encType, extra: ph.extra, status: 'Open', at: TODAY, photoId: ph.id });
      }
    }
    c.db.notify(ph.by, ph.status === 'Approved' ? 'Photo of {id} was approved.' : 'Photo of {id} was rejected. Please capture again.', { id: a.id });
    log(c, ph.status === 'Approved' ? 'APPROVE' : 'REJECT', 'Photo', ph.id, a.districtId, a.id);
    return { message: 'Saved.' };
  }],
  caseAction: [['SA', 'DO'], (c, p) => {
    const k = must.find(c.db.s.cases, p.id);
    const a = must.asset(c, k.assetId);
    need(k.status !== 'Resolved', 'Already processed.');
    k.status = { resolve: 'Resolved', escalate: 'Escalated', notice: 'Notice sent' }[oneOf(p.what, ['resolve', 'escalate', 'notice'])];
    if (p.what === 'resolve' && a.status === 'Encroached') a.status = a.occupantId ? 'Occupied' : 'Vacant';
    if (p.what === 'escalate') c.db.notify('role:SA', 'Encroachment on {id} was escalated.', { id: a.id });
    if (p.what === 'notice' && a.occupantId) c.db.notify('occ:' + a.occupantId, 'Please remove the encroachment at {id}.', { id: a.id });
    log(c, 'UPDATE', 'Encroachment', k.id, a.districtId, k.status);
    return { message: 'Saved.' };
  }],
  addVacantLand: [['SA', 'DO', 'FO'], (c, p) => {
    const mandi = must.mandi(c, p.mandiId);
    let area = Number(p.area) || 0;
    const pts = Array.isArray(p.points) ? p.points.slice(0, 50).filter(x => Array.isArray(x) && x.every(Number.isFinite)) : [];
    if (pts.length >= 3) { // shoelace formula on a local flat projection
      const k = 111320, cos = Math.cos(mandi.lat * Math.PI / 180);
      let sum = 0;
      pts.forEach(([la, ln], i) => { const [la2, ln2] = pts[(i + 1) % pts.length]; sum += (ln * k * cos) * (la2 * k) - (ln2 * k * cos) * (la * k); });
      area = Math.round(Math.abs(sum) / 2 * 10.764);
    }
    need(area > 0 && area < 1e7, 'Draw at least three points or enter the area.');
    const v = { id: c.db.id('VL'), mandiId: mandi.id, area, remarks: text(p.remarks), use: opt(p.use, 80), by: c.user.id, at: TODAY, points: pts };
    c.db.s.vacantLand.unshift(v);
    if (c.user.role === 'FO') tellDistrict(c, mandi.districtId, 'Vacant space reported at {id}.', { id: mandi.id });
    log(c, 'CREATE', 'VacantLand', v.id, mandi.districtId, area + ' sq ft');
    return { message: 'Vacant space saved.', goto: c.user.role === 'FO' ? 'submitted' : 'vacantland' };
  }],
  capture: [['FO'], (c, p) => {
    const a = must.asset(c, p.assetId);
    const mandi = c.db.M[a.mandiId];
    // geofence is decided here, not on the phone
    let lat = Number(p.lat), lng = Number(p.lng);
    if (p.location === 'inside') { lat = mandi.lat; lng = mandi.lng; }
    else if (p.location === 'outside') { lat = mandi.lat + 0.02; lng = mandi.lng; }
    else need(Number.isFinite(lat) && Number.isFinite(lng) && p.lat && p.lng, 'Location not available. Choose a simulated location (demo).');
    const dy = (lat - mandi.lat) * 111320, dx = (lng - mandi.lng) * 111320 * Math.cos(mandi.lat * Math.PI / 180);
    const limit = 200 + c.db.s.settings['geo.geofenceBufferMeters'];
    need(Math.abs(dx) <= limit && Math.abs(dy) <= limit, 'Outside the Mandi boundary. Capture is blocked.');
    const photo = typeof p.photo === 'string' && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(p.photo) && p.photo.length < 400000 ? p.photo : '';
    need(photo || p.samplePhoto, 'Take a photo first.');
    const areaOk = oneOf(p.areaOk, ['Yes', 'No']) === 'Yes';
    const ph = {
      id: c.db.id('PH'), assetId: a.id, by: c.user.id, at: TODAY, lat: +lat.toFixed(6), lng: +lng.toFixed(6), inside: true, status: 'Pending', data: photo,
      present: oneOf(p.present, ['Yes', 'No', 'Someone else']), trade: opt(p.trade, 30), areaOk,
      subletting: p.subletting === 'Yes', merged: p.merged === 'Yes', accuracy: p.location === 'gps' && Number(p.accuracy) > 0 ? Math.min(100000, Math.round(Number(p.accuracy))) : 0, condition: opt(p.condition, 30), remarks: opt(p.remarks)
    };
    if (!areaOk) {
      ph.encType = oneOf(p.encType, ['Aisle or common passage', 'Adjoining stall', 'Outside Mandi']);
      ph.extra = num(p.extra, 1, 100000);
    }
    c.db.s.photos.unshift(ph);
    tellDistrict(c, a.districtId, 'Field photos are waiting for approval.', {});
    log(c, 'CREATE', 'Photo', ph.id, a.districtId, a.id);
    return { message: 'Submitted for approval.', goto: 'submitted' };
  }],

  raiseNotice: [['SA', 'DO'], (c, p) => {
    const a = must.asset(c, p.assetId); need(a.occupantId, 'This stall is vacant.');
    const step = num(p.step, 1, 5), reason = text(p.reason);
    const s = c.db.s.settings;
    const prior = c.db.s.notices.filter(n => n.occupantId === a.occupantId && n.status !== 'Rejected' && days(n.at) > -365);
    if (s['penalty.firstOffenceWarningOnly'] && step > 1) need(prior.length, 'First offence: send a reminder first.');
    let amount = 0;
    if (step === 2) amount = Math.round(a.rent * a.overdue * s['rent.lateFeePctPerMonth'] / 100);
    if (step === 4) amount = num(p.amount, 0, 1000000);
    const approval = step >= s['approval.noticeFromStep'] && c.user.role !== 'SA';
    const n = { id: c.db.id('NT'), occupantId: a.occupantId, assetId: a.id, step, type: STEPS[step - 1], reason, amount, at: TODAY, by: c.user.id,
      status: approval ? 'Pending approval' : amount ? 'Levied' : 'Issued' };
    c.db.s.notices.unshift(n);
    if (approval) c.db.notify('role:SA', '{type} for {id} is waiting for approval.', { type: n.type, id: a.id });
    else deliver(c, n, a);
    log(c, 'CREATE', 'Notice', n.id, a.districtId, `${n.type}: ${reason}`);
    return { message: approval ? 'Sent to Admin for approval.' : 'Notice issued.' };
  }],
  decideNotice: [['SA'], (c, p) => {
    const n = must.find(c.db.s.notices, p.id);
    const a = must.asset(c, n.assetId);
    need(n.status === 'Pending approval', 'Already processed.');
    const approve = oneOf(p.decision, ['approve', 'reject']) === 'approve';
    n.status = approve ? (n.amount ? 'Levied' : 'Issued') : 'Rejected';
    n.approvedBy = c.user.id;
    if (approve) {
      deliver(c, n, a);
      if (n.step === 5 && a.occupantId === n.occupantId) endOccupancy(c, a, 'Cancelled: ' + n.reason);
    }
    tellDistrict(c, a.districtId, approve ? '{type} for {id} was approved.' : '{type} for {id} was rejected.', { type: n.type, id: a.id });
    log(c, approve ? 'APPROVE' : 'REJECT', 'Notice', n.id, a.districtId);
    return { message: 'Saved.' };
  }],
  waive: [['SA'], (c, p) => {
    const n = must.find(c.db.s.notices, p.id);
    need(n.status === 'Levied', 'Only an unpaid penalty can be waived.');
    n.waiverReason = text(p.reason); n.status = 'Waived'; n.waivedBy = c.user.id;
    c.db.notify('role:AUD', 'A penalty waiver is waiting for verification.', {});
    c.db.notify('occ:' + n.occupantId, 'The penalty on {id} has been waived.', { id: n.assetId });
    log(c, 'APPROVE', 'Waiver', n.id, c.db.A[n.assetId].districtId, n.waiverReason);
    return { message: 'Penalty waived.' };
  }],
  verifyWaiver: [['AUD'], (c, p) => {
    const n = must.find(c.db.s.notices, p.id);
    need(n.status === 'Waived' && !n.verifiedBy, 'Already processed.');
    n.verifiedBy = c.user.name;
    log(c, 'APPROVE', 'Waiver verification', n.id, c.db.A[n.assetId].districtId);
    return { message: 'Marked as verified.' };
  }],
  ackNotice: [['OCC'], (c, p) => {
    const n = must.find(c.db.s.notices, p.id);
    need(n.occupantId === c.user.occupantId && n.status !== 'Pending approval' && n.status !== 'Rejected', OUT.message, 403);
    n.ack = TODAY;
    const a = c.db.A[n.assetId];
    tellDistrict(c, a.districtId, '{type} for {id} was acknowledged.', { type: n.type, id: a.id });
    log(c, 'UPDATE', 'Notice', n.id, a.districtId, 'Acknowledged');
    return { message: 'Acknowledged.' };
  }],

  createAllotNotice: [['SA', 'DO'], (c, p) => {
    const mandi = must.mandi(c, p.mandiId);
    const stalls = [].concat(p.stalls || []);
    need(stalls.length, 'Choose at least one vacant stall.');
    const open = new Set(c.db.s.allotNotices.filter(n => n.status !== 'Closed').flatMap(n => n.stalls));
    stalls.forEach(id => { const a = must.asset(c, id); need(a.mandiId === mandi.id && a.status === 'Vacant' && !open.has(id), 'Stall is not available.'); });
    const mode = oneOf(p.mode, ['Lottery', 'e-Auction']);
    need(mode !== 'e-Auction' || stalls.length === 1, 'An e-auction is for one stall at a time.');
    const closes = text(p.closes); need(/^\d{4}-\d{2}-\d{2}$/.test(closes) && days(closes) > 0, 'Closing date must be in the future.');
    const n = { id: c.db.id('AN'), title: text(p.title, 'title', 120), mandiId: mandi.id, mode, stalls, closes, opens: TODAY,
      fee: mode === 'Lottery' ? num(p.fee || 0, 0, 100000) : 0, eligibility: opt(p.eligibility), conditions: opt(p.conditions),
      status: c.user.role === 'SA' || !c.db.s.settings['approval.allotmentNotice'] ? 'Published' : 'Pending approval' };
    c.db.s.allotNotices.unshift(n);
    if (n.status === 'Published') publish(c, n);
    else c.db.notify('role:SA', 'Allotment notice {id} is waiting for approval.', { id: n.id });
    log(c, 'CREATE', 'AllotmentNotice', n.id, mandi.districtId);
    return { message: n.status === 'Published' ? 'Notice published.' : 'Sent to Admin for approval.', goto: 'notice/' + n.id };
  }],
  publishNotice: [['SA'], (c, p) => {
    const n = must.find(c.db.s.allotNotices, p.id);
    need(n.status === 'Pending approval', 'Already processed.');
    n.status = 'Published';
    publish(c, n);
    tellDistrict(c, districtOf(c, n.mandiId), 'Allotment notice {id} is published.', { id: n.id });
    log(c, 'APPROVE', 'AllotmentNotice', n.id, districtOf(c, n.mandiId));
    return { message: 'Notice published.' };
  }],
  scrutinise: [['SA', 'DO'], (c, p) => {
    const ap = must.find(c.db.s.applications, p.id);
    const n = must.find(c.db.s.allotNotices, ap.noticeId);
    must.mandi(c, n.mandiId);
    need(n.status === 'Published', 'Already processed.');
    ap.scrutiny = oneOf(p.decision, ['Eligible', 'Ineligible']);
    ap.reason = ap.scrutiny === 'Ineligible' ? text(p.reason) : '';
    if (ap.applicantId) c.db.notify(ap.applicantId, ap.scrutiny === 'Eligible' ? 'Your application {id} is eligible.' : 'Your application {id} is not eligible.', { id: ap.id });
    log(c, 'UPDATE', 'Application', ap.id, districtOf(c, n.mandiId), ap.scrutiny);
    return { message: 'Saved.' };
  }],
  scrutiniseAll: [['SA', 'DO'], (c, p) => {
    const n = must.find(c.db.s.allotNotices, p.id);
    must.mandi(c, n.mandiId);
    const pending = c.db.s.applications.filter(a => a.noticeId === n.id && a.scrutiny === 'Pending');
    need(pending.length, 'No applications are waiting for scrutiny.');
    pending.forEach(a => ACTIONS.scrutinise[1](c, { id: a.id, decision: 'Eligible' }));
    return { message: 'Saved.' };
  }],
  runLottery: [['SA', 'DO'], (c, p) => {
    const { db } = c;
    const n = must.find(db.s.allotNotices, p.id);
    must.mandi(c, n.mandiId);
    need(n.mode === 'Lottery' && n.status === 'Published', 'The draw can run only on a published lottery notice.');
    const all = db.s.applications.filter(a => a.noticeId === n.id);
    need(all.length && all.every(a => a.scrutiny !== 'Pending'), 'Complete scrutiny of all applications first.');
    const seed = Math.floor(Math.random() * 900000) + 100000;
    let x = seed;
    const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
    const order = all.filter(a => a.scrutiny === 'Eligible').map(a => [rnd(), a]).sort((u, v) => u[0] - v[0]).map(u => u[1]);
    // reserved seats (share of stalls, rounded) are filled first; every other stall is open to all
    const quota = db.s.settings;
    const first = new Set();
    [['allotment.quotaSHG', ['SHG']], ['allotment.quotaWomen', ['Women']], ['allotment.quotaFarmerFPO', ['Farmer', 'FPO']]].forEach(([key, groups]) =>
      order.filter(a => groups.includes(a.category)).slice(0, Math.round(n.stalls.length * quota[key] / 100)).forEach(a => first.add(a)));
    const taken = new Set(), winners = new Set();
    let wait = 0;
    [...order.filter(a => first.has(a)), ...order.filter(a => !first.has(a))].forEach(a => {
      const free = !taken.has(a.stall) ? a.stall : n.stalls.find(s => !taken.has(s));
      if (free) { taken.add(free); a.stall = free; a.result = 'Won'; winners.add(a); }
      else a.result = 'Waitlist ' + (++wait);
      if (a.applicantId) db.notify(a.applicantId, a.result === 'Won' ? 'You won stall {id}. Please e-sign the agreement.' : 'Lottery result for {id} is available.', { id: a.result === 'Won' ? a.stall : n.id });
    });
    all.filter(a => a.scrutiny !== 'Eligible').forEach(a => { a.result = 'Not selected'; });
    n.stalls.filter(s => !taken.has(s)).forEach(s => unbid(c, db.A[s]));
    n.status = 'Closed'; n.seed = seed;
    log(c, 'APPROVE', 'Lottery', n.id, districtOf(c, n.mandiId), 'Seed ' + seed);
    return { message: 'Draw completed.' };
  }],
  closeAuction: [['SA', 'DO'], (c, p) => {
    const au = must.find(c.db.s.auctions, p.id);
    must.asset(c, au.assetId);
    need(au.status === 'Live', 'Already processed.');
    settle(c, au);
    return { message: 'Auction closed.' };
  }],

  payEmd: [['APP'], (c, p) => {
    need(c.user.registered, 'Please complete your profile first.');
    const au = must.find(c.db.s.auctions, p.id);
    need(au.status === 'Live', 'The auction is closed.');
    au.emd ||= {};
    need(!au.emd[c.user.id], 'EMD already paid.');
    au.emd[c.user.id] = { amount: Math.round(au.reserve * 12 * c.db.s.settings['auction.emdPct'] / 100), status: 'Paid' };
    log(c, 'CREATE', 'EMD', au.id, c.db.A[au.assetId].districtId);
    return { message: 'EMD paid (demo).' };
  }],
  bid: [['APP'], (c, p) => {
    const au = must.find(c.db.s.auctions, p.id);
    need(au.status === 'Live' && Date.now() < au.endsAt, 'The auction is closed.');
    need(au.emd && au.emd[c.user.id], 'Pay the EMD before bidding.');
    const s = c.db.s.settings;
    const top = au.bids[0];
    const min = top ? top.amount + s['auction.minIncrement'] : au.reserve;
    const amount = num(p.amount, 1, 1e7);
    need(amount >= min, 'Bid is below the minimum.');
    au.bids.unshift({ who: c.user.id, amount, at: Date.now() });
    const ext = s['auction.autoExtendMinutes'] * 60000;
    if (au.endsAt - Date.now() < ext) au.endsAt = Date.now() + ext;
    log(c, 'CREATE', 'Bid', au.id, c.db.A[au.assetId].districtId, inr(amount));
    return { message: 'Bid placed.' };
  }],
  esign: [['APP'], (c, p) => {
    otp(p.otp);
    const { db } = c;
    let stall, rent, mode;
    if (p.kind === 'lottery') {
      const ap = must.find(db.s.applications, p.id);
      need(ap.applicantId === c.user.id && ap.result === 'Won' && !ap.signed, OUT.message, 403);
      stall = ap.stall; rent = db.A[stall].baseRent; mode = 'Lottery'; ap.signed = TODAY;
    } else {
      const au = must.find(db.s.auctions, p.id);
      need(au.winner === c.user.id && !au.signed, OUT.message, 403);
      stall = au.assetId; rent = au.bids[0].amount; mode = 'e-Auction'; au.signed = TODAY;
    }
    need(db.A[stall].status === 'Vacant', 'Stall is not available.');
    allot(c, stall, c.user, rent, mode);
    c.db.notify(c.user.id, 'Stall {id} is now allotted to you.', { id: stall });
    tellDistrict(c, db.A[stall].districtId, 'Agreement for {id} was e-signed. The stall is now occupied.', { id: stall });
    log(c, 'CREATE', 'Allotment', stall, db.A[stall].districtId, mode + ', e-signed (demo)');
    return { message: 'Agreement signed. Allotment is active.' };
  }],

  uploadDoc: [['OCC'], (c, p) => {
    const d = { id: c.db.id('DOC'), occupantId: c.user.occupantId, type: oneOf(p.type, ['Identity', 'Business', 'Licence', 'Agreement', 'NOC', 'Other']), name: text(p.name, 'name', 80), expiry: /^\d{4}-\d{2}-\d{2}$/.test(p.expiry) ? p.expiry : '' };
    if (p.file && p.file.data) d.fileId = keep(c, p.file, d.type, {}).id;
    c.db.s.documents.unshift(d);
    log(c, 'CREATE', 'Document', d.id, c.sc.assets[0] && c.sc.assets[0].districtId, d.type);
    return { message: 'Document saved.' };
  }],
  request: [['OCC'], (c, p) => {
    const a = must.asset(c, p.assetId);
    const r = { id: c.db.id('RQ'), occupantId: c.user.occupantId, assetId: a.id, type: oneOf(p.type, ['Repair', 'Transfer', 'Complaint', 'Renewal review']), text: text(p.text), status: 'Open', at: TODAY };
    c.db.s.requests.unshift(r);
    tellDistrict(c, a.districtId, 'New {type} request for {id}.', { type: r.type, id: a.id });
    log(c, 'CREATE', 'Request', r.id, a.districtId, r.type);
    return { message: 'Request sent to the district office.' };
  }],
  replyRequest: [['SA', 'DO'], (c, p) => {
    const r = must.find(c.db.s.requests, p.id);
    const a = must.asset(c, r.assetId);
    r.reply = text(p.reply); r.status = 'Closed';
    c.db.notify('occ:' + r.occupantId, 'Your request {id} has a reply: {reply}', { id: r.id, reply: r.reply });
    log(c, 'UPDATE', 'Request', r.id, a.districtId, r.reply);
    return { message: 'Reply sent.' };
  }],
  broadcast: [['SA', 'DO'], (c, p) => {
    const audience = oneOf(p.audience, ['All occupants', 'Occupants of one Mandi', 'All applicants']);
    const message = text(p.message, 'message', 160);
    let label = audience, targets = [];
    if (audience === 'All applicants') { need(c.user.role === 'SA', 'Only the Admin can message all applicants.', 403); targets = ['role:APP']; }
    else {
      let list = c.sc.assets.filter(a => a.occupantId);
      if (audience === 'Occupants of one Mandi') { const mandi = must.mandi(c, p.mandiId); list = list.filter(a => a.mandiId === mandi.id); label = mandi.name; }
      targets = [...new Set(list.map(a => 'occ:' + a.occupantId))];
    }
    // one inbox entry per recipient who can actually sign in to this demo
    const live = new Set(c.db.s.users.filter(u => u.occupantId).map(u => 'occ:' + u.occupantId).concat('role:APP'));
    targets.filter(t => live.has(t)).forEach(t => c.db.notify(t, '{msg}', { msg: message }));
    c.db.sms(`${label} (${targets.length})`, message, c.user.districtId);
    log(c, 'CREATE', 'Broadcast', label, c.user.districtId, message);
    return { message: 'Message queued (demo).' };
  }],

  saveSettings: [['SA'], (c, p) => {
    const s = c.db.s.settings, changes = [];
    Object.entries(p).forEach(([k, v]) => {
      if (!Object.hasOwn(s, k)) return;
      const next = typeof s[k] === 'boolean' ? oneOf(v, ['Yes', 'No']) === 'Yes' : num(v, 0, 10000000);
      if (next !== s[k]) { changes.push(`${k}: ${s[k]} -> ${next}`); s[k] = next; }
    });
    if (changes.some(x => x.startsWith('category.'))) c.db.s.mandis.forEach(c.db.categorise);
    if (changes.length) log(c, 'UPDATE', 'Settings', 'rules', '', changes.join('; '));
    return { message: 'Rules saved.' };
  }],
  savePenalty: [['SA'], (c, p) => {
    const offence = text(p.offence, 'offence', 60), basis = oneOf(p.basis, ['Amount', 'Percent per month']);
    const value = num(p.value, 0, basis === 'Amount' ? 10000000 : 100), action = oneOf(p.action, STEPS);
    let row = c.db.s.penaltyMaster.find(x => x.offence.toLowerCase() === offence.toLowerCase());
    if (!row) c.db.s.penaltyMaster.push(row = { offence });
    if (row.key) { need(basis === row.basis, 'Please choose a valid option.'); c.db.s.settings[row.key] = value; } else Object.assign(row, { basis, value });
    row.action = action;
    log(c, 'UPDATE', 'PenaltyMaster', row.offence, '', basis + ' ' + value + ', ' + action);
    return { message: 'Rules saved.' };
  }],
  addMarketType: [['SA'], (c, p) => {
    const name = text(p.name, 'name', 40);
    need(!c.db.s.marketTypes.some(x => x.toLowerCase() === name.toLowerCase()), 'That market type already exists.');
    c.db.s.marketTypes.push(name);
    log(c, 'CREATE', 'MarketType', name, '');
    return { message: 'Rules saved.' };
  }],
  addUser: [['SA'], (c, p) => {
    const name = text(p.name, 'name', 60), mobile = String(p.mobile || '');
    need(/^[6-9]\d{9}$/.test(mobile), 'Enter a 10-digit mobile number starting with 6 to 9.');
    need(!c.db.s.users.some(u => u.mobile === mobile), 'This mobile number is already registered. Please sign in.');
    const { template, roleId } = pickRole(c, p.roleKey);
    const u = { id: c.db.id('U'), name, mobile, role: template, active: false };
    if (roleId) u.roleId = roleId;
    if (template === 'DO' || template === 'FO') { need(c.db.s.districts.some(x => x.id === p.districtId), 'Choose a district.'); u.districtId = p.districtId; }
    if (template === 'FO') { u.mandis = [].concat(p.mandis || []).filter(id => c.db.M[id] && c.db.M[id].districtId === u.districtId); need(u.mandis.length, 'Assign at least one Mandi of that district.'); }
    c.db.s.users.push(u);
    log(c, 'CREATE', 'User', u.id, u.districtId, 'Invited as ' + (roleId || template));
    return invite(c, u);
  }],
  toggleUser: [['SA'], (c, p) => {
    const u = must.find(c.db.s.users, p.id);
    need(u.id !== c.user.id, 'You cannot deactivate yourself.');
    need(!u.invite, 'This person has not accepted the invitation yet.');
    u.active = !u.active;
    log(c, 'UPDATE', 'User', u.id, u.districtId, u.active ? 'Activated' : 'Deactivated');
    return { message: 'Saved.' };
  }],
  issueLicence: [['SA', 'DO'], (c, p) => {
    const a = must.asset(c, p.assetId);
    need(a.occupantId && a.licenceNo === 'Applied (pending)', 'Already processed.');
    const no = text(p.licenceNo, 'licence', 30).toUpperCase();
    need(/^WB-AGM-TL-\d{4}-\d{6}$/.test(no), 'Licence number must look like WB-AGM-TL-2026-000123.');
    need(!c.db.s.assets.some(x => x.licenceNo === no), 'That licence number is already in use.');
    Object.assign(a, { licenceNo: no, licenceValid: addMonths(TODAY, 60) });
    c.db.notify('occ:' + a.occupantId, 'Your licence {id} has been issued.', { id: no });
    log(c, 'APPROVE', 'Licence', no, a.districtId, a.id);
    return { message: 'Licence issued.' };
  }],
  uploadMyDoc: [['APP'], (c, p) => {
    const type = oneOf(p.type, VAULT_TYPES);
    // keep() checks the content first, so a bad file never removes the good one
    const record = keep(c, p.file, type, { vault: true });
    c.db.s.files = c.db.s.files.filter(f => f === record || !(f.vault && !f.applicationId && f.owner === c.user.id && f.type === type));
    log(c, 'CREATE', 'Applicant document', record.id, '', type);
    return { message: 'Document uploaded.' };
  }],
  removeMyDoc: [['APP'], (c, p) => {
    const found = c.db.s.files.find(f => f.id === p.id && f.vault && !f.applicationId && f.owner === c.user.id);
    need(found, 'Record not found.', 404);
    c.db.s.files = c.db.s.files.filter(f => f !== found);
    log(c, 'UPDATE', 'Applicant document', found.id, '', found.type + ' removed');
    return { message: 'Document removed.' };
  }],
  submitApplication: [['APP'], (c, p) => {
    need(c.user.registered, 'Please complete your profile first.');
    const [noticeId, stall] = String(p.choice || '').split(/\.(.+)/);
    const n = must.find(c.db.s.allotNotices, noticeId);
    need(n.mode === 'Lottery' && n.status === 'Published' && days(n.closes) >= 0, 'Applications are closed.');
    oneOf(stall, n.stalls);
    need(c.db.A[stall].status === 'Vacant', 'Stall is not available.');
    need(!c.db.s.applications.some(a => a.noticeId === n.id && a.applicantId === c.user.id), 'You have already applied.');
    const details = { business: text(p.business, 'business', 80), trade: oneOf(p.trade, TRADES), address: text(p.address, 'address', 200) };
    need(p.declare === true, 'Please accept the declaration.');
    // check every file before storing any of them
    // a file attached here wins; otherwise the copy saved in My Documents is used
    const saved = type => c.db.s.files.find(f => f.vault && !f.applicationId && f.owner === c.user.id && f.type === type);
    const wanted = [['identity', 'Identity proof'], ['addressProof', 'Address proof'], ['categoryProof', 'Category certificate']];
    const docs = wanted.filter(([k]) => p[k] && p[k].data).map(([k, type]) => [p[k], type]);
    const reused = wanted.filter(([k]) => !(p[k] && p[k].data)).map(([, type]) => saved(type)).filter(Boolean);
    need((p.identity && p.identity.data) || saved('Identity proof'), 'Attach your identity proof.');
    docs.forEach(([file]) => need(readUpload(file.data), 'Attach a PDF, JPG or PNG file of up to 600 KB.'));
    const ap = { id: c.db.id('AP'), noticeId: n.id, applicantId: c.user.id, name: c.user.name, category: c.user.category, stall, scrutiny: 'Pending', result: '', fee: n.fee, paidAt: TODAY, at: TODAY, ...details };
    docs.forEach(([file, type]) => keep(c, file, type, { applicationId: ap.id }));
    // the application keeps its own record of a saved file, so replacing it later changes nothing here
    reused.forEach(f => c.db.s.files.push({ ...f, id: c.db.id('F'), src: f.src || f.id, vault: false, applicationId: ap.id }));
    c.db.s.applications.push(ap);
    Object.assign(c.user, details);
    tellDistrict(c, districtOf(c, n.mandiId), 'New application received for notice {id}.', { id: n.id });
    c.db.notify(c.user.id, 'Your application {id} was submitted.', { id: ap.id });
    log(c, 'CREATE', 'Application', ap.id, districtOf(c, n.mandiId), docs.length + reused.length + ' documents');
    return { message: 'Application submitted. Fee paid (demo).', goto: 'myapp/' + ap.id };
  }],
  saveProfile: [['APP'], (c, p) => {
    need(p.consent === true, 'Please give consent for eKYC to continue.');
    need(c.db.s.districts.some(d => d.id === p.districtId), 'Please choose a valid option.');
    const next = { category: oneOf(p.category, ['General', 'SHG', 'Women', 'Farmer', 'FPO']), districtId: p.districtId, trade: oneOf(p.trade, TRADES), business: opt(p.business, 80), address: text(p.address, 'address', 200) };
    // further details: checked when given
    const extra = (key, test, message) => {
      const v = String(p[key] ?? '').trim();
      if (p[key] === undefined) return;
      need(!v || test.test(v), message);
      next[key] = v;
    };
    extra('guardian', /^[^<>]{0,60}$/, 'Please check the name.');
    extra('dob', /^(19|20)\d\d-\d\d-\d\d$/, 'Please enter a valid date of birth.');
    need(!next.dob || days(next.dob) <= -18 * 365, 'You must be 18 years or above.');
    extra('gender', /^(Female|Male|Other)$/, 'Please choose a valid option.');
    extra('email', /^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i, 'Please enter a valid email address.');
    extra('pin', /^[1-9]\d{5}$/, 'Enter a 6-digit PIN code.');
    extra('bankName', /^[^<>]{0,60}$/, 'Please check the bank name.');
    extra('ifsc', /^[A-Za-z]{4}0[A-Za-z0-9]{6}$/, 'IFSC looks like SBIN0000001.');
    extra('accountLast4', /^\d{4}$/, 'Enter only the last 4 digits.');
    if (next.ifsc) next.ifsc = next.ifsc.toUpperCase();
    const first = !c.user.registered;
    Object.assign(c.user, next, { registered: true });
    log(c, first ? 'CREATE' : 'UPDATE', 'Applicant profile', c.user.id, '', first ? 'eKYC (demo)' : '');
    return { message: 'Profile saved.', goto: first ? 'documents' : 'profile' };
  }],
  switchAccount: [['APP', 'OCC'], c => {
    const other = c.user.role === 'OCC' ? c.db.s.users.find(u => u.id === c.user.linkedTo) : c.db.s.users.find(u => u.linkedTo === c.user.id);
    need(other && other.active, 'No linked account.', 404);
    return { switchTo: other.id };
  }],

  createRole: [['SA'], (c, p) => {
    const name = text(p.name, 'name', 40), template = oneOf(p.template, INTERNAL_ROLES);
    need(![...Object.values(ROLE_NAMES), ...c.db.s.roles.map(r => r.name)].some(n => n.toLowerCase() === name.toLowerCase()), 'A role with this name already exists.');
    const modules = Object.keys(MODULES).filter(k => MODULES[k][1].some(pg => PAGES[pg].includes(template)));
    // a new role starts with view access only; actions are added deliberately
    const r = { id: c.db.id('ROLE'), name, template, modules, actions: [] };
    c.db.s.roles.push(r);
    log(c, 'CREATE', 'Role', r.id, '', name + ' based on ' + ROLE_NAMES[template]);
    return { message: 'Role created. Choose its permissions.', goto: 'role/' + r.id };
  }],
  saveRole: [['SA'], (c, p) => {
    const r = must.find(c.db.s.roles, p.id);
    need(c.user.roleId !== r.id, 'You cannot change your own role.', 403);
    const list = v => [].concat(v || []).map(String);
    const modules = list(p.modules).filter(k => Object.hasOwn(MODULES, k) && MODULES[k][1].some(pg => PAGES[pg].includes(r.template)));
    need(modules.length, 'Choose at least one module.');
    // an action is kept only if the template allows it and its module is switched on
    const actions = list(p.actions).filter(a => modules.some(k => MODULES[k][2].includes(a)) && allows(r.template, a));
    Object.assign(r, { modules, actions });
    log(c, 'UPDATE', 'Role', r.id, '', `${modules.length} modules, ${actions.length} actions`);
    return { message: 'Permissions saved.', goto: 'roles' };
  }],
  deleteRole: [['SA'], (c, p) => {
    const r = must.find(c.db.s.roles, p.id);
    need(!c.db.s.users.some(u => u.roleId === r.id), 'Move its users to another role first.');
    c.db.s.roles = c.db.s.roles.filter(x => x.id !== r.id);
    log(c, 'DELETE', 'Role', r.id, '', r.name);
    return { message: 'Role deleted.', goto: 'roles' };
  }],
  setUserRole: [['SA'], (c, p) => {
    const u = must.find(c.db.s.users, p.id);
    need(u.id !== c.user.id, 'You cannot change your own role.', 403);
    need(INTERNAL_ROLES.includes(u.role), 'Only department users have roles.');
    const { template, roleId } = pickRole(c, p.roleKey);
    if (template === 'DO' || template === 'FO') need(u.districtId, 'Choose a district.');
    if (template === 'FO') need(u.mandis && u.mandis.length, 'Assign at least one Mandi of that district.');
    u.role = template;
    if (roleId) u.roleId = roleId; else delete u.roleId;
    log(c, 'UPDATE', 'User role', u.id, u.districtId, roleId || template);
    return { message: 'Role changed.' };
  }],
  inviteLink: [['SA'], (c, p) => {
    const u = must.find(c.db.s.users, p.id);
    need(u.invite, 'This account is already active.');
    return invite(c, u);
  }],

  logExport: [['SA', 'DO', 'AUD'], (c, p) => {
    log(c, 'EXPORT', 'Report', opt(p.report, 60), c.user.districtId);
    return {};
  }],
  markRead: [['SA', 'DO', 'FO', 'AUD', 'OCC', 'APP'], c => {
    c.db.s.notifications.forEach(n => { if (!n.read.includes(c.user.id)) n.read.push(c.user.id); });
    return {};
  }]
};

function deliver(c, n, a) {
  c.db.notify('occ:' + n.occupantId, '{type} issued for {id}.', { type: n.type, id: a.id });
  c.db.sms(c.db.O[n.occupantId].name, `${n.type} issued for ${a.id}.`, a.districtId);
}
function publish(c, n) {
  c.db.notify('role:APP', 'New allotment notice published: {title}', { title: n.title });
  c.db.sms('Registered applicants', 'New allotment notice: ' + n.title, districtOf(c, n.mandiId));
  if (n.mode === 'e-Auction') {
    c.db.s.auctions.unshift({ id: c.db.id('AU'), noticeId: n.id, assetId: n.stalls[0], reserve: c.db.reserve(c.db.A[n.stalls[0]]).price, status: 'Live', bids: [], endsAt: Date.now() + 30 * 60000 });
  }
}
function unbid(c, a) {
  a.unbid++;
  if (a.unbid >= c.db.s.settings['allotment.unbidRoundsForRepair']) tellDistrict(c, a.districtId, 'Stall {id} is now a repair priority.', { id: a.id });
}
function settle(c, au) {
  const { db } = c;
  au.status = 'Closed';
  const n = db.s.allotNotices.find(x => x.id === au.noticeId);
  if (n) n.status = 'Closed';
  au.winner = au.bids[0] ? au.bids[0].who : '';
  Object.entries(au.emd || {}).forEach(([who, e]) => {
    e.status = who === au.winner ? 'Held' : 'Refunded';
    db.notify(who, who === au.winner ? 'You won stall {id}. Please e-sign the agreement.' : 'Auction for {id} closed. Your EMD is refunded.', { id: au.assetId });
  });
  if (!au.winner) unbid(c, db.A[au.assetId]);
  tellDistrict(c, db.A[au.assetId].districtId, 'Auction for {id} has closed.', { id: au.assetId });
  db.audit(c.user || { name: 'System', role: '' }, 'APPROVE', 'Auction', au.id, db.A[au.assetId].districtId, au.winner ? inr(au.bids[0].amount) : 'No bids');
}

function pickRole(c, key) {
  if (INTERNAL_ROLES.includes(key)) return { template: key, roleId: '' };
  const r = c.db.s.roles.find(x => x.id === key);
  need(r, 'Please choose a valid option.');
  return { template: r.template, roleId: r.id };
}
/** a single-use link, valid for 7 days; only its hash is stored */
function invite(c, u) {
  const token = crypto.randomBytes(24).toString('hex');
  u.invite = { hash: crypto.createHash('sha256').update(token).digest('hex'), expires: Date.now() + 7 * 864e5 };
  u.active = false;
  c.db.sms(u.name, 'You are invited to APMS. Open the access link sent to you.');
  return { message: 'Invitation created.', link: { label: 'Access link (demo: share it yourself, no SMS is sent)', value: '/#/invite/' + token } };
}

const allows = (role, name) => Object.hasOwn(ACTIONS, name) && ACTIONS[name][0].includes(role);
const can = (user, name) => allows(user.role, name) && granted(user, name);

function run(db, user, name, params) {
  need(Object.hasOwn(ACTIONS, name), 'Unknown action.', 404);
  need(can(user, name), 'Your role is not allowed to do this.', 403);
  const c = { db, user, sc: scope(db, user) };
  const result = ACTIONS[name][1](c, params && typeof params === 'object' ? params : {});
  if (name !== 'previewImport') db.save();
  return result;
}

/** close auctions whose time is over */
function tick(db) {
  const due = db.s.auctions.filter(a => a.status === 'Live' && Date.now() >= a.endsAt);
  due.forEach(au => settle({ db, user: null }, au));
  if (due.length) db.save();
}

module.exports = { run, can, allows, tick, autoEligible, Fail, STEPS, TRADES };
