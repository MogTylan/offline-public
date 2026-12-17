// Fabrique les fichiers de carte d'un département (.otiles), à partir des services ouverts de l'IGN.
// Usage : node tools/build-cartes.mjs <code> <contour.geojson> <dossier de sortie> [plan courbes photo]
// Un calque peut limiter ses zooms : « plan:5-8 ». Fond de France : node tools/build-cartes.mjs 00 departements.geojson sortie plan:5-8
// Option --brut : garde aussi le Plan non allégé (<code>-plan.brut.otiles), dont l'index des noms de lieux a besoin.
// Plan et courbes sont allégés sans changement visible (tools/alleger-cartes.mjs) ; photos en WebP qualité 65 (2.0.13 :
// 45 auparavant, trop de bouillie).
//
// Format .otiles (gros-boutiste) :
//   « OTIL », version u32, nombre u32, drapeaux u32 (1 = tuiles en gzip)
//   puis, triés par clé : clé u64 (z<<40 | x<<20 | y), position u64 (depuis le début du fichier), longueur u32
//   puis les tuiles.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { photoWebp } from './photo-webp.mjs';
import { allegerCartes } from './alleger-cartes.mjs';
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const STYLES = new URL('../app/src/main/assets/www/carte/', import.meta.url);

const args = process.argv.slice(2), brut = args.includes('--brut');
const [code, geoPath, out, ...asked] = args.filter(a => a !== '--brut');
if (!code || !geoPath || !out) { console.error('Usage : build-cartes.mjs <code> <contour> <sortie> [calques]'); process.exit(1); }
const wmts = (layer, fmt) => (z, x, y) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=normal&FORMAT=${fmt}&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`;
const tms = name => (z, x, y) => `https://data.geopf.fr/tms/1.0.0/${name}/${z}/${x}/${y}.pbf`;
const LAYERS = {
  plan: { url: tms('PLAN.IGN'), min: 5, max: 15, gzip: true }, // zoom 15 (2.0.33) : noms des rues ; le 16 n'ajoute rien de visible pour 1,7 fois plus lourd
  courbes: { url: tms('ISOHYPSE'), min: 14, max: 14, gzip: true },
  photo: { url: wmts('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg'), min: 8, max: 15, gzip: false, webp: 65 },
};
const geo = JSON.parse(readFileSync(geoPath, 'utf8'));
const geoms = geo.features ? geo.features.map(f => f.geometry) : [geo.geometry];
const rings = geoms.flatMap(g => g.type === 'Polygon' ? [g.coordinates[0]] : g.coordinates.map(p => p[0]));
// Contour densifié (un point tous les 100 m environ) : chaque tuile traversée par la limite contient au moins un point,
// même avec un contour simplifié aux longs segments.
const pts = rings.flatMap(r => r.flatMap((p, i) => {
  if (!i) return [p];
  const q = r[i - 1], n = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 0.001);
  return Array.from({ length: n }, (_, k) => [q[0] + (p[0] - q[0]) * (k + 1) / n, q[1] + (p[1] - q[1]) * (k + 1) / n]);
}));
const bb = [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
function inside(lon, lat) {
  let c = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if ((r[i][1] > lat) !== (r[j][1] > lat) && lon < (r[j][0] - r[i][0]) * (lat - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
}
const lon2x = (lon, z) => (lon + 180) / 360 * 2 ** z;
const lat2y = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z; };
const x2lon = (x, z) => x / 2 ** z * 360 - 180;
const y2lat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;
function covering(z) {
  const out = new Set(), key = (x, y) => x * 2 ** z + y;
  for (const [lon, lat] of pts) out.add(key(Math.floor(lon2x(lon, z)), Math.floor(lat2y(lat, z))));
  const x0 = Math.floor(lon2x(bb[0], z)), x1 = Math.floor(lon2x(bb[2], z)), y0 = Math.floor(lat2y(bb[3], z)), y1 = Math.floor(lat2y(bb[1], z));
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++)
    if ([[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1], [x + .5, y + .5]].some(([a, b]) => inside(x2lon(a, z), y2lat(b, z)))) out.add(key(x, y));
  return [...out].map(k => [z, Math.floor(k / 2 ** z), k % 2 ** z]);
}
const wait = ms => new Promise(s => setTimeout(s, ms));
async function getTile(url) {
  for (let i = 0; i < 8; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'offline-map-builder/1.0' }, signal: AbortSignal.timeout(60000) });
      if (r.status === 404 || r.status === 204) return null;
      const t = r.headers.get('content-type') || '';
      if (r.ok && !t.includes('xml') && !t.includes('html')) return Buffer.from(await r.arrayBuffer());
      if (r.status === 400) return null;
    } catch { /* nouvel essai */ }
    await wait(1500 * (i + 1));
  }
  throw new Error('échec ' + url);
}
const key = (z, x, y) => (BigInt(z) << 40n) | (BigInt(x) << 20n) | BigInt(y);
async function build(arg) {
  const [name, zooms] = arg.split(':');
  const L = { ...LAYERS[name] };
  if (zooms) [L.min, L.max] = zooms.split('-').map(Number);
  const list = [];
  for (let z = L.min; z <= L.max; z++) list.push(...covering(z));
  console.log(`${name} : ${list.length} tuiles`);
  const done = [];
  let next = 0, n = 0, bytes = 0, none = 0;
  const started = Date.now();
  async function worker() {
    while (next < list.length) {
      const [z, x, y] = list[next++];
      const t0 = Date.now();
      const b = await getTile(L.url(z, x, y));
      n++;
      if (b && b.length) { const d = L.gzip ? gzipSync(b, { level: 9 }) : b; done.push([key(z, x, y), d]); bytes += d.length; } else none++;
      if (n % 1000 === 0) console.log(`  ${name} ${n}/${list.length}, ${(bytes / 1e6).toFixed(0)} Mo, ${Math.round((Date.now() - started) / 1000)} s`);
      await wait(Math.max(0, 300 - (Date.now() - t0)));
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker));
  done.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const head = Buffer.alloc(16), index = Buffer.alloc(done.length * 20);
  head.write('OTIL', 0, 'latin1'); head.writeUInt32BE(1, 4); head.writeUInt32BE(done.length, 8); head.writeUInt32BE(L.gzip ? 1 : 0, 12);
  let off = 16 + index.length;
  done.forEach(([k, d], i) => { index.writeBigUInt64BE(k, i * 20); index.writeBigUInt64BE(BigInt(off), i * 20 + 8); index.writeUInt32BE(d.length, i * 20 + 16); off += d.length; });
  mkdirSync(out, { recursive: true });
  const file = join(out, `${code}-${name}.otiles`);
  writeFileSync(file, Buffer.concat([head, index, ...done.map(d => d[1])]));
  console.log(`${name} : ${done.length} tuiles, ${none} vides, ${(off / 1e6).toFixed(1)} Mo -> ${file}`);
  // Photos recompressées en WebP : nettes jusqu'au zoom 15 pour à peu près les deux tiers du poids du JPEG.
  if (L.webp) console.log(`${name} en WebP : ${(photoWebp(file, file, L.webp) / 1e6).toFixed(1)} Mo`);
  // Vectoriel allégé : ce que le style n'affiche jamais est retiré, tracés simplifiés sous le pixel.
  if (name === 'plan' || name === 'courbes') {
    if (name === 'plan' && brut) copyFileSync(file, join(out, `${code}-plan.brut.otiles`));
    const { apres } = allegerCartes(file, fileURLToPath(new URL(`${name}.json`, STYLES)), file);
    console.log(`${name} allégé : ${(apres / 1e6).toFixed(1)} Mo`);
  }
}
for (const name of asked.length ? asked : Object.keys(LAYERS)) await build(name);
// Tailles à reporter dans le catalogue de l'app (app/src/main/assets/www/carte/catalogue.js, lot 8) : les calques
// lieux et adresses viennent d'un autre outil, leurs tailles sont à compléter à la main.
{
  const { statSync } = await import('node:fs');
  const t = Object.fromEntries((asked.length ? asked : Object.keys(LAYERS)).map(n => n.split(':')[0])
    .map(n => [n, statSync(join(out, `${code}-${n}.otiles`)).size]));
  console.log(`Catalogue : '${code}': { nom: '…', calques: { ${Object.entries(t).map(([n, v]) => `${n}: ${(v / 1e6).toFixed(2)}e6`).join(', ')} } },`);
}
