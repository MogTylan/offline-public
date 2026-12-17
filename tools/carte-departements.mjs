// Carte des départements de métropole pour la vigilance de l'Observatoire (www/departements.js).
// Usage : node tools/carte-departements.mjs <departements-version-simplifiee.geojson>
// Source des tracés : github.com/gregoiredavid/france-geojson, d'après IGN Admin Express (Licence ouverte).
// Projection simple (longitude × cos 46,5°), simplification de Douglas-Peucker, coordonnées entières.
// Paris et la petite couronne (75, 92, 93, 94) sont aussi dessinés agrandis dans un encadré, comme sur la carte
// de Météo-France.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const g = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const K = Math.cos(46.5 * Math.PI / 180);
const rings = f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).flat();
let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
for (const f of g.features) for (const r of rings(f)) for (const [lon, lat] of r) {
  x0 = Math.min(x0, lon * K); x1 = Math.max(x1, lon * K); y0 = Math.min(y0, -lat); y1 = Math.max(y1, -lat);
}
const W = 1000, s = W / (x1 - x0), H = Math.ceil((y1 - y0) * s);
const P = ([lon, lat]) => [(lon * K - x0) * s, (-lat - y0) * s];

function dp(pts, tol) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  let best = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i], dx = b[0] - a[0], dy = b[1] - a[1];
    const d = Math.abs(dy * x - dx * y + b[0] * a[1] - b[1] * a[0]) / (Math.hypot(dx, dy) || 1);
    if (d > best) { best = d; idx = i; }
  }
  return best > tol ? [...dp(pts.slice(0, idx + 1), tol).slice(0, -1), ...dp(pts.slice(idx), tol)] : [a, b];
}
const pathOf = (rs, map, tol) => rs.map(r => {
  // Anneau fermé : simplifié en deux moitiés (le premier et le dernier point sont les mêmes).
  const m = r.map(map), h = Math.floor(m.length / 2);
  const pts = [...dp(m.slice(0, h + 1), tol).slice(0, -1), ...dp(m.slice(h), tol)].map(([x, y]) => [Math.round(x), Math.round(y)])
    .filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
  if (pts.length < 3) return '';
  return 'M' + pts.map(([x, y], i) => i ? `${x - pts[i - 1][0]} ${y - pts[i - 1][1]}` : `${x} ${y}`).join('l') + 'z';
}).join('');

// Encadré Paris - petite couronne, en haut à gauche.
const IDF = ['75', '92', '93', '94'];
const idf = g.features.filter(f => IDF.includes(f.properties.code));
let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
for (const f of idf) for (const r of rings(f)) for (const p of r) { const [x, y] = P(p); a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y); }
const BOX = 150, PAD = 10, z = (BOX - 2 * PAD) / Math.max(a1 - a0, b1 - b0), ox = 20, oy = 20;
const Pi = p => { const [x, y] = P(p); return [ox + PAD + (x - a0) * z, oy + PAD + (y - b0) * z]; };

const out = g.features.map(f => [f.properties.code, f.properties.nom, pathOf(rings(f), P, 0.9)]);
const inset = idf.map(f => [f.properties.code, pathOf(rings(f), Pi, 0.6)]);
const js = `// Généré par tools/carte-departements.mjs (IGN Admin Express via france-geojson, Licence ouverte). Ne pas modifier.
const VIGI_VIEW = [${W}, ${H}];
const VIGI_BOX = [${ox}, ${oy}, ${BOX}];
const VIGI_DEPTS = ${JSON.stringify(out)};
const VIGI_IDF = ${JSON.stringify(inset)};
`;
writeFileSync(path.join(root, 'app/src/main/assets/www/departements.js'), js);
console.log(`departements.js : ${out.length} départements, ${Math.round(js.length / 1024)} Ko, ${W} × ${H}`);
