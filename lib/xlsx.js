// Minimal .xlsx reader and writer for the district import (no dependencies).
const zlib = require('zlib');

const LIMIT = 8e6; // bytes of XML we are willing to unpack

function unzip(buf) {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('not a workbook');
  const files = {};
  let at = buf.readUInt32LE(end + 16), total = 0;
  const count = Math.min(buf.readUInt16LE(end + 10), 200);
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(at + 10), size = buf.readUInt32LE(at + 20);
    const nameLen = buf.readUInt16LE(at + 28), extra = buf.readUInt16LE(at + 30), comment = buf.readUInt16LE(at + 32), local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
    at += 46 + nameLen + extra + comment;
    if (!/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[\w-]+\.xml)$/.test(name)) continue;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    const out = method === 0 ? data : zlib.inflateRawSync(data, { maxOutputLength: LIMIT });
    total += out.length;
    if (total > LIMIT) throw new Error('workbook too large');
    files[name] = out.toString('utf8');
  }
  return files;
}

const decode = s => s.replace(/&(lt|gt|quot|apos|amp|#(\d+)|#x([0-9a-fA-F]+));/g, (_, n, d, h) => d ? String.fromCodePoint(+d) : h ? String.fromCodePoint(parseInt(h, 16)) : { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[n]);
const textOf = xml => [...xml.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map(m => decode(m[1])).join('');
const column = ref => [...ref.replace(/\d+$/, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** returns { sheetName: [[cell, ...], ...] } */
function read(buf) {
  const files = unzip(buf);
  const shared = [...(files['xl/sharedStrings.xml'] || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textOf(m[1]));
  const rels = Object.fromEntries([...(files['xl/_rels/workbook.xml.rels'] || '').matchAll(/<Relationship\s[^>]*>/g)].map(m => [/Id="([^"]+)"/.exec(m[0])?.[1], /Target="([^"]+)"/.exec(m[0])?.[1]]));
  const sheets = {};
  for (const m of (files['xl/workbook.xml'] || '').matchAll(/<sheet\s[^>]*>/g)) {
    const name = decode(/name="([^"]+)"/.exec(m[0])?.[1] || ''), target = rels[/r:id="([^"]+)"/.exec(m[0])?.[1]];
    const xml = target && files['xl/' + target.replace(/^\/?(xl\/)?/, '')];
    if (!xml) continue;
    sheets[name] = [...xml.matchAll(/<row[\s>][\s\S]*?<\/row>/g)].slice(0, 3000).map(r => {
      const cells = [];
      for (const c of r[0].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1], body = c[2] || '', at = column(/r="([A-Z]+\d+)"/.exec(attrs)?.[1] || 'A1'), type = /t="(\w+)"/.exec(attrs)?.[1];
        const v = /<v>([^<]*)<\/v>/.exec(body)?.[1] ?? '';
        if (at < 60) cells[at] = type === 's' ? shared[+v] || '' : type === 'inlineStr' ? textOf(body) : decode(v);
      }
      return Array.from(cells, v => v ?? '');
    });
  }
  return sheets;
}

const excelDate = v => /^\d{5}(\.\d+)?$/.test(v) ? new Date(Date.UTC(1899, 11, 30) + Math.floor(+v) * 864e5).toISOString().slice(0, 10) : v;
const csvLine = row => row.map(v => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v).join(',');

/** Accepts one combined sheet, or the template's Mandis + Assets + Occupants_Allotments sheets. Returns CSV text. */
function toCsv(buf) {
  const sheets = read(buf);
  const objects = rows => { const head = (rows[0] || []).map(h => h.trim().toLowerCase()); return rows.slice(1).filter(r => r.some(v => v !== '')).map(r => Object.fromEntries(head.map((h, i) => [h, String(r[i] ?? '')]))); };
  let rows;
  const key = Object.fromEntries(Object.keys(sheets).map(n => [n.toLowerCase(), n]));
  if (key.assets && key.mandis) {
    const mandis = Object.fromEntries(objects(sheets[key.mandis]).map(m => [m.mandi_code, m]));
    const people = Object.fromEntries(objects(sheets[key.occupants_allotments] || []).map(o => [o.mandi_code + '|' + o.stall_no, o]));
    rows = objects(sheets[key.assets]).map(a => {
      const mandi = mandis[a.mandi_code] || {}, o = people[a.mandi_code + '|' + a.stall_no] || {};
      return { ...o, ...a, district_name: mandi.district_name || '', mandi_name: mandi.mandi_name || '', monthly_rent: a.monthly_rent || o.monthly_rent || '' };
    });
  } else {
    const first = Object.values(sheets)[0];
    if (!first) throw new Error('empty workbook');
    rows = objects(first);
  }
  const heads = [...new Set(rows.flatMap(Object.keys))];
  rows.forEach(r => ['licence_valid_till', 'tenure_end', 'allotment_date'].forEach(f => { if (r[f]) r[f] = excelDate(r[f]); }));
  return [csvLine(heads), ...rows.map(r => csvLine(heads.map(h => r[h] ?? '')))].join('\n') + '\n';
}

// ---- writer: one sheet of text cells, stored without compression ----
function zip(entries) {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, text] of entries) {
    const data = Buffer.from(text, 'utf8'), n = Buffer.from(name), crc = zlib.crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(20, 6); head.writeUInt32LE(crc, 16); head.writeUInt32LE(data.length, 20); head.writeUInt32LE(data.length, 24); head.writeUInt16LE(n.length, 28); head.writeUInt32LE(offset, 42);
    parts.push(local, n, data); central.push(head, n);
    offset += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, end]);
}
function write(sheetName, rows) {
  const x = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const ref = (c, r) => (c >= 26 ? String.fromCharCode(64 + Math.floor(c / 26)) : '') + String.fromCharCode(65 + (c % 26)) + (r + 1);
  const NS = 'http://schemas.openxmlformats.org';
  return zip([
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets><sheet name="${x(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`],
    ['xl/worksheets/sheet1.xml', `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => `<c r="${ref(j, i)}" t="inlineStr"><is><t>${x(v)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`]
  ]);
}

module.exports = { read, toCsv, write };
