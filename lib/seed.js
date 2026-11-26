// Synthetic, deterministic sample data. Not real department records.
module.exports = function seedData() {
  let seed = 20261125;
  const rnd = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const TODAY = new Date(2026, 10, 26);
  const addDays = n => new Date(TODAY.getTime() + n * 864e5);

  // code, name, lat, lng, number of Mandis (total 186)
  const D = [
    ['ALP','Alipurduar',26.49,89.53,6],['BNK','Bankura',23.23,87.07,10],['BIR','Birbhum',23.91,87.53,9],
    ['COB','Cooch Behar',26.32,89.45,8],['DDN','Dakshin Dinajpur',25.22,88.77,6],['DAR','Darjeeling',26.95,88.30,5],
    ['HGL','Hooghly',22.90,88.20,8],['HWH','Howrah',22.55,88.05,7],['JPG','Jalpaiguri',26.52,88.72,8],
    ['JHR','Jhargram',22.45,86.99,5],['KAL','Kalimpong',27.06,88.47,3],['MLD','Malda',25.00,88.14,9],
    ['MSD','Murshidabad',24.10,88.25,12],['NAD','Nadia',23.40,88.50,10],['N24','North 24 Parganas',22.80,88.65,12],
    ['PBD','Paschim Bardhaman',23.68,87.10,6],['PUB','Purba Bardhaman',23.23,87.86,12],['PMD','Paschim Medinipur',22.42,87.32,11],
    ['PUM','Purba Medinipur',22.10,87.80,10],['PRL','Purulia',23.33,86.36,8],['S24','South 24 Parganas',22.25,88.45,11],
    ['UDN','Uttar Dinajpur',25.80,88.12,10]
  ];
  const FIRST = ['Sanjay','Tapan','Gopal','Anirban','Subrata','Pradip','Asit','Dipankar','Rina','Shampa','Kakali','Sumita','Biswajit','Sukanta','Nirmal','Kamal','Swapan','Uttam','Partha','Debasish','Ratan','Nasrin','Jharna','Tumpa','Ashok','Shyamal','Arati','Laxmi'];
  const LAST = ['Das','Ghosh','Mondal','Sarkar','Roy','Dey','Biswas','Bera','Maity','Halder','Mukherjee','Barman','Pramanik','Sheikh','Mahato','Hansda','Sen','Kundu','Naskar','Jana','Giri','Majhi','Bag','Adhikari'];
  const BIZ = ['Vegetable Traders','Fruit Stores','Bhandar','Enterprise','Agro Traders','Flower House','Fish Centre','Grain Merchants'];
  const TRADES = ['Vegetables','Vegetables','Vegetables','Fruits','Fruits','Flowers','Fish','Grains','Dry goods'];

  const districts = D.map(([id, name, lat, lng]) => ({ id, name, lat, lng }));
  const mandis = [], assets = [], occupants = [];
  const assetById = {};

  function newOccupant(name, business) {
    const ln = pick(LAST);
    const o = {
      id: 'OCC-' + String(occupants.length + 1).padStart(6, '0'),
      name: name || pick(FIRST) + ' ' + ln,
      business: business || ln + ' ' + pick(BIZ),
      mobile: '9XXXXXX' + int(100, 999),
      ekyc: rnd() < 0.82 ? 'Verified' : 'Pending',
      aadhaar: 'XXXX-XXXX-' + int(1000, 9999),
      category: pick(['General','General','General','Farmer','Women','SHG','FPO']),
      litigation: rnd() < 0.015 ? 'Civil Court case (open)' : '',
      stalls: []
    };
    occupants.push(o);
    return o;
  }

  function makeAllotment(asset, occ, collectionRate) {
    const late = rnd() > collectionRate;
    asset.occupantId = occ.id;
    asset.rent = Math.round(asset.size * (28 + rnd() * 20) / 100) * 100;
    asset.overdue = late ? pick([1,1,1,2,2,3,4,6]) : 0;
    asset.tenureEnd = addDays(rnd() < 0.04 ? int(-45, 90) : int(91, 1800));
    asset.licenceValid = addDays(rnd() < 0.04 ? int(-200, 29) : int(30, 1600));
    asset.licenceNo = 'WB-AGM-TL-' + int(2022, 2024) + '-' + String(int(1000, 999999)).padStart(6, '0');
    asset.since = addDays(-int(150, 3500));
    occ.stalls.push(asset.id);
  }

  D.forEach(([code, dName, lat, lng, n]) => {
    for (let i = 1; i <= n; i++) {
      const id = code + '-KB' + String(i).padStart(2, '0');
      const demo = id === 'HGL-KB03';
      const picked = pick(['Krishak Bazar','Krishak Bazar','Krishak Bazar','Regulated Market','Sub-Market Yard']);
      const type = demo ? 'Krishak Bazar' : picked;
      const count = demo ? 40 : pick([18,22,26,30,34,38,42,48,56,64]);
      const r = demo ? 0 : rnd();
      const occRate = r < 0.6 ? 0.88 : r < 0.9 ? 0.72 : 0.44;
      const colRate = r < 0.6 ? 0.93 : r < 0.9 ? 0.78 : 0.62;
      const spread = code === 'DAR' || code === 'KAL' ? 0.08 : 0.28;
      const m = {
        id, districtId: code, name: dName + ' ' + type + ' ' + String(i).padStart(2, '0'), type,
        lat: lat + (rnd() - 0.5) * spread, lng: lng + (rnd() - 0.5) * spread,
        category: count >= 60 ? 'A' : count >= 25 ? 'B' : 'C',
        officer: pick(FIRST) + ' ' + pick(LAST), assets: []
      };
      mandis.push(m);
      const blocks = 'ABCDEFG'.slice(0, Math.ceil(count / (demo ? 10 : 14)));
      const per = Math.ceil(count / blocks.length);
      for (let k = 0; k < count; k++) {
        const block = blocks[Math.floor(k / per)], no = 101 + (k % per);
        const x = rnd();
        const a = {
          id: id + '-' + block + '-' + no, mandiId: id, districtId: code, block, no,
          type: pick(['Stall','Stall','Stall','Shop','Shop','Godown']),
          size: pick([80,100,120,150,180,200]),
          corner: k % per === 0 || k % per === per - 1,
          status: x < occRate || (demo && (block === 'A' || block === 'B')) ? 'Occupied' : x < occRate + 0.04 ? 'Under repair' : 'Vacant',
          trade: '', occupantId: null, rent: 0, overdue: 0, unbid: 0
        };
        if (a.status === 'Occupied') a.trade = pick(TRADES);
        m.assets.push(a); assets.push(a); assetById[a.id] = a;
      }
      m.assets.forEach(a => {
        if (a.status !== 'Occupied') { a.baseRent = Math.round(a.size * 36 / 100) * 100; return; }
        const o = newOccupant();
        makeAllotment(a, o, colRate);
        // a few encroachment cases; the worst of them also have lapsed licences and audit flags
        if (!demo && rnd() < 0.011) {
          a.status = 'Encroached';
          if (rnd() < 0.3) { a.overdue = 4; a.licenceValid = addDays(-int(10, 200)); o.auditPoints = 10; }
        }
      });
    }
  });

  // Demo records in HGL-KB03
  function setStatus(id, status) {
    const a = assetById[id];
    if (a.occupantId) {
      const o = occupants.find(p => p.id === a.occupantId);
      o.stalls = o.stalls.filter(s => s !== id);
      a.occupantId = null; a.rent = 0; a.overdue = 0;
    }
    a.status = status; a.trade = ''; a.baseRent = Math.round(a.size * 36 / 100) * 100;
    return a;
  }
  function assign(id, name, business, rent) {
    const a = setStatus(id, 'Occupied');
    const o = newOccupant(name, business);
    makeAllotment(a, o, 1);
    Object.assign(a, { rent, trade: 'Vegetables', overdue: 0, size: 120 });
    o.ekyc = 'Verified'; o.litigation = '';
    return [a, o];
  }
  for (let n = 101; n <= 110; n++) setStatus('HGL-KB03-C-' + n, 'Vacant');
  setStatus('HGL-KB03-D-101', 'Vacant'); // corner stall in the live e-auction
  Object.assign(assetById['HGL-KB03-C-108'], { status: 'Under repair', unbid: 3 });
  Object.assign(assetById['HGL-KB03-C-109'], { status: 'Under repair', unbid: 3 });
  Object.assign(assetById['HGL-KB03-C-110'], { status: 'Under repair', unbid: 3 });
  const [ra, ramesh] = assign('HGL-KB03-A-102', 'Ramesh Saha', 'Saha Vegetable Traders', 5000);
  Object.assign(ra, { tenureEnd: new Date(2028, 2, 31), licenceValid: new Date(2028, 2, 31), since: new Date(2019, 7, 1) });
  ramesh.category = 'General';
  const [ba, bikash] = assign('HGL-KB03-B-107', 'Bikash Pal', 'Pal Agro Traders', 4200);
  Object.assign(ba, { status: 'Encroached', overdue: 4, tenureEnd: new Date(2027, 5, 30), licenceValid: new Date(2027, 5, 30) });
  bikash.litigation = 'CS/412/2025 · Civil Court, Chinsurah';
  bikash.auditPoints = 10;

  // Drop occupants left without a stall; compute risk (weights are sample values)
  const live = occupants.filter(o => o.stalls.length);
  live.forEach(o => {
    const held = o.stalls.map(s => assetById[s]);
    const months = Math.max(...held.map(a => a.overdue));
    const days = Math.min(...held.map(a => (a.licenceValid - TODAY) / 864e5));
    o.risk = [
      ['Rent overdue' + (months ? ' (' + months + ' months)' : ''), Math.min(months * 8, 30)],
      ['Licence expired or expiring', days < 0 ? 15 : days < 30 ? 7 : 0],
      ['Open litigation', o.litigation ? 15 : 0],
      ['Open encroachment case', held.some(a => a.status === 'Encroached') ? 15 : 0],
      ['Audit flags', o.auditPoints || 0]
    ].filter(r => r[1]);
    o.score = o.risk.reduce((s, r) => s + r[1], 0);
    o.tier = o.score >= 70 ? 'High' : o.score >= 40 ? 'Medium' : 'Low';
  });

  // plain JSON: ids instead of object references, dates as yyyy-mm-dd
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  assets.forEach(a => ['tenureEnd', 'licenceValid', 'since'].forEach(k => { if (a[k]) a[k] = iso(a[k]); }));
  mandis.forEach(m => { delete m.assets; });
  live.forEach(o => { delete o.stalls; delete o.risk; delete o.score; delete o.tier; });
  return { districts, mandis, assets, occupants: live };
};
