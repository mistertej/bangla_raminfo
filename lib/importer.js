// CSV bulk onboarding: parse, map columns, validate. Nothing is written here.
const FIELDS = ['district_name', 'mandi_code', 'mandi_name', 'block', 'stall_no', 'asset_type', 'size_sqft', 'trade_type', 'status', 'monthly_rent',
  'latitude', 'longitude', 'occupant_name', 'business_name', 'mobile', 'licence_no', 'licence_valid_till', 'tenure_end'];
const REQUIRED = ['district_name', 'mandi_code', 'mandi_name', 'block', 'stall_no', 'size_sqft', 'status'];

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const src = String(text).replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(v => v.trim()));
}

const isoDate = v => {
  let x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (x) return v;
  x = /^(\d{2})-(\d{2})-(\d{4})$/.exec(v);
  return x ? `${x[3]}-${x[2]}-${x[1]}` : '';
};

/** returns { headers, mapping, rows:[{line, data, errors, warnings, duplicate}] } */
function validate(db, user, text, mapping) {
  const table = parseCsv(text);
  const headers = (table.shift() || []).map(h => h.trim());
  const map = {};
  FIELDS.forEach(f => { const h = mapping && mapping[f] !== undefined ? mapping[f] : headers.find(x => x.toLowerCase() === f); if (h) map[f] = h; });
  const seen = new Set();
  const rows = table.slice(0, 2000).map((cells, i) => {
    const data = {};
    FIELDS.forEach(f => { data[f] = map[f] ? (cells[headers.indexOf(map[f])] || '').trim() : ''; });
    const errors = [], warnings = [];
    REQUIRED.forEach(f => { if (!data[f]) errors.push(['Missing value: {f}', { f }]); });
    const district = db.s.districts.find(d => d.name.toLowerCase() === data.district_name.toLowerCase());
    if (data.district_name && !district) errors.push(['Unknown district', {}]);
    if (district && user.role === 'DO' && district.id !== user.districtId) errors.push(['Row is outside your district', {}]);
    if (data.mandi_code && !/^[A-Z0-9]{3}-[A-Z0-9]{2,6}$/.test(data.mandi_code)) errors.push(['Mandi code must look like HGL-KB09', {}]);
    else if (district && data.mandi_code && !data.mandi_code.startsWith(district.id + '-')) errors.push(['Mandi code does not match the district', {}]);
    if (data.block && !/^[A-Z]$/.test(data.block)) errors.push(['Block must be one capital letter', {}]);
    if (data.stall_no && !/^\d{1,4}$/.test(data.stall_no)) errors.push(['Stall number must be digits', {}]);
    ['size_sqft', 'monthly_rent'].forEach(f => { if (data[f] && !(Number(data[f]) > 0)) errors.push(['Not a number: {f}', { f }]); });
    if (data.status && !['OCCUPIED', 'VACANT', 'UNDER_REPAIR'].includes(data.status.toUpperCase())) errors.push(['Status must be OCCUPIED, VACANT or UNDER_REPAIR', {}]);
    if (data.status.toUpperCase() === 'OCCUPIED' && (!data.occupant_name || !data.monthly_rent)) errors.push(['Occupied stall needs occupant name and rent', {}]);
    if (data.mobile && !/^\d{10}$/.test(data.mobile)) errors.push(['Mobile must be 10 digits', {}]);
    if (data.latitude || data.longitude) {
      const lat = +data.latitude, lng = +data.longitude;
      if (!(lat >= 21.5 && lat <= 27.3 && lng >= 85.8 && lng <= 89.9)) errors.push(['Location is outside West Bengal', {}]);
    } else warnings.push(['No location: placed at the Mandi centre, to be verified', {}]);
    ['licence_valid_till', 'tenure_end'].forEach(f => { if (data[f] && !isoDate(data[f])) errors.push(['Bad date: {f}', { f }]); else if (data[f]) data[f] = isoDate(data[f]); });
    const key = [data.mandi_code, data.block, data.stall_no].join('-');
    const duplicate = !!data.stall_no && (seen.has(key) || !!db.A[key]);
    seen.add(key);
    return { line: i + 2, data, districtId: district && district.id, errors, warnings, duplicate, key };
  });
  return { headers, map, rows };
}

/** sample file with 3 deliberate errors and 2 duplicates (demo script step 5) */
function sample() {
  const lines = [FIELDS.join(',')];
  const names = ['Sanjay Das', 'Rina Ghosh', 'Tapan Mondal', 'Shampa Roy', 'Gopal Dey', 'Kakali Bera'];
  const rows = [];
  for (let i = 1; i <= 25; i++) {
    const occupied = i <= 18;
    rows.push(['Hooghly', 'HGL-KB09', 'Hooghly Krishak Bazar 09', i <= 13 ? 'A' : 'B', String(100 + i), 'Stall', String([100, 120, 150][i % 3]),
      occupied ? 'Vegetables' : '', occupied ? 'OCCUPIED' : 'VACANT', occupied ? String([3600, 4200, 4800][i % 3]) : '', '22.955', '88.36',
      occupied ? names[i % names.length] : '', occupied ? 'Demo Traders ' + i : '', occupied ? '90000' + String(10000 + i) : '',
      occupied ? 'WB-AGM-TL-2024-' + String(9000 + i).padStart(6, '0') : '', occupied ? '31-03-2029' : '', occupied ? '31-03-2027' : '']);
  }
  rows[4][4] = '';                              // error: missing stall number
  rows[9][6] = 'one-twenty';                    // error: size not a number
  rows[15][10] = '26.95'; rows[15][11] = '91.2'; // error: outside West Bengal
  rows[20][10] = ''; rows[20][11] = '';          // warning: no location
  rows.push(rows[2].slice(), rows[7].slice());   // two duplicates
  rows.forEach(r => lines.push(r.join(',')));
  return lines.join('\n') + '\n';
}

module.exports = { FIELDS, REQUIRED, validate, sample, parseCsv };
