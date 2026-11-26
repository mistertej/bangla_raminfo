// District outlines, used to keep the sample Mandi positions inside their own district.
const fs = require('fs');
const path = require('path');

let cache = null;
function outlines() {
  if (!cache) {
    const text = fs.readFileSync(path.join(__dirname, '..', 'site', 'wb-districts.js'), 'utf8');
    cache = JSON.parse(text.slice(text.indexOf('window.WB_DISTRICTS = ') + 22, text.lastIndexOf(';')));
  }
  return cache;
}
const inRing = (lat, lng, ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if ((a > lat) !== (c > lat) && lng < (d - b) * (lat - a) / (c - a) + b) inside = !inside;
  }
  return inside;
};
const inside = (lat, lng, rings) => rings.some(r => inRing(lat, lng, r));

/** a point well inside the largest ring: the middle of the widest span across its mid latitude */
function middle(rings) {
  const ring = rings.reduce((a, b) => b.length > a.length ? b : a);
  const lats = ring.map(p => p[0]);
  const lat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const cuts = [];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if ((a > lat) !== (c > lat)) cuts.push((d - b) * (lat - a) / (c - a) + b);
  }
  cuts.sort((x, y) => x - y);
  let best = [lat, ring[0][1]], width = -1;
  for (let i = 0; i + 1 < cuts.length; i += 2) if (cuts[i + 1] - cuts[i] > width) { width = cuts[i + 1] - cuts[i]; best = [lat, (cuts[i] + cuts[i + 1]) / 2]; }
  return best;
}

/** move any Mandi that lies outside its district towards the inside of it */
function settle(mandis) {
  const all = outlines();
  mandis.forEach(x => {
    const rings = all[x.districtId];
    if (!rings || inside(x.lat, x.lng, rings)) return;
    const [lat, lng] = middle(rings);
    for (let t = 0.2; t <= 1.0001; t += 0.1) {
      const a = x.lat + (lat - x.lat) * t, b = x.lng + (lng - x.lng) * t;
      if (inside(a, b, rings)) { x.lat = +a.toFixed(5); x.lng = +b.toFixed(5); return; }
    }
    x.lat = +lat.toFixed(5); x.lng = +lng.toFixed(5);
  });
}

module.exports = { outlines, inside, settle };
