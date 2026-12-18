// Fabrique le calque « Réseaux de l'énergie » de la carte (energie.otiles), pour toute la France, publié sur la release
// « cartes-2 » comme les cartes : node tools/build-energie.mjs <dossier de sortie> [--publier]
// Sources, toutes en Licence Ouverte :
//   - lignes électriques et postes : IGN BD TOPO (WFS de la Géoplateforme), d'après RTE ; RTE ne publie plus lui-même
//     le tracé de ses lignes ;
//   - gazoducs de transport : NaTran et Teréga (ODRÉ, tracés simplifiés à 250 m) ;
//   - canalisations d'hydrocarbures : IGN BD TOPO ;
//   - centrales de 50 MW et plus : registre national des installations (ODRÉ), placées au centre de leur commune
//     (geo.api.gouv.fr), les noms étant souvent confidentiels.
// Format .otiles des dictionnaires (tools/build-dicos.mjs), lu par Cartes.entree('energie', i) :
//   0 = index JSON { v, date }, puis une FeatureCollection GeoJSON par famille :
//   1 lignes électriques { kv }, 2 postes { n }, 3 gaz { g }, 4 hydrocarbures, 5 centrales { n, f, mw }.
import { writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2), publier = args.includes('--publier');
const [out] = args.filter(a => !a.startsWith('--'));
if (!out) { console.error('Usage : build-energie.mjs <dossier> [--publier]'); process.exit(1); }
mkdirSync(out, { recursive: true });

const json = async u => { for (let i = 0; ; i++) { try { const r = await fetch(u); if (r.ok) return await r.json(); throw new Error(`HTTP ${r.status}`); } catch (e) { if (i > 3) throw e; await new Promise(r => setTimeout(r, 3000 * (i + 1))); } } };
async function wfs(t) {
  const f = [];
  for (let i = 0; ; i += 5000) {
    const j = await json(`https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&TYPENAMES=BDTOPO_V3:${t}&COUNT=5000&STARTINDEX=${i}&SORTBY=cleabs`);
    f.push(...j.features);
    if (j.features.length < 5000) return f.filter(x => x.geometry);
  }
}
const odre = d => json(`https://odre.opendatasoft.com/api/explore/v2.1/catalog/datasets/${d}/exports/geojson`).then(j => j.features.filter(x => x.geometry));

const r = n => Math.round(n * 1e4) / 1e4;
// Douglas-Peucker, tolérance en degrés (0,0004 ≈ 40 m) : invisible à l'échelle d'une ligne haute tension.
function dp(p, tol) {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length), st = [[0, p.length - 1]];
  keep[0] = keep[p.length - 1] = 1;
  while (st.length) {
    const [a, b] = st.pop(), [x1, y1] = p[a], [x2, y2] = p[b], dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1e-12;
    let m = 0, mi = -1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * p[i][0] - dx * p[i][1] + x2 * y1 - y2 * x1) / L; if (d > m) { m = d; mi = i; } }
    if (m > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return p.filter((_, i) => keep[i]);
}
const lignes = (g, tol) => (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []).map(l => dp(l.map(c => [r(c[0]), r(c[1])]), tol)).filter(l => l.length > 1);
const coll = features => ({ type: 'FeatureCollection', features });
const ligne = (properties, coordinates) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
const point = (properties, c) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [r(c[0]), r(c[1])] } });
const centre = g => {
  if (g.type === 'Point') return g.coordinates;
  const ring = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates[0][0];
  return ring.reduce((a, p) => [a[0] + p[0] / ring.length, a[1] + p[1] / ring.length], [0, 0]);
};

const [elec, postes, canal, natran, terega] = await Promise.all([wfs('ligne_electrique'), wfs('poste_de_transformation'), wfs('canalisation'),
  odre('trace-du-reseau-grt-250'), odre('terega-trace-du-reseau')]);
const E = elec.filter(f => /^\d+ kV$/.test(f.properties.voltage || '') && parseInt(f.properties.voltage) >= 63 && f.properties.etat_de_l_objet !== 'En projet')
  .flatMap(f => lignes(f.geometry, 0.0004).map(l => ligne({ kv: parseInt(f.properties.voltage) }, l)));
const P = postes.map(f => point({ n: f.properties.toponyme || '' }, centre(f.geometry)));
const G = [[natran, 'NaTran'], [terega, 'Teréga']].flatMap(([l, g]) => l.flatMap(f => lignes(f.geometry, 0.0008).map(x => ligne({ g }, x))));
const H = canal.filter(f => f.properties.nature === 'Hydrocarbures').flatMap(f => lignes(f.geometry, 0.0004).map(l => ligne({}, l)));

// Centrales : une par commune et par filière, puissances additionnées (un réacteur nucléaire est une installation).
const reg = await json('https://odre.opendatasoft.com/api/explore/v2.1/catalog/datasets/registre-national-installation-production-stockage-electricite-agrege-311224/exports/json?where=maxpuis%3E%3D50000&select=nominstallation,filiere,maxpuis,codeinseecommune,commune,regime');
const groupes = new Map();
for (const x of reg.filter(x => x.regime === 'En service' && x.codeinseecommune)) {
  const k = `${x.codeinseecommune}|${x.filiere}`, e = groupes.get(k) || { c: x.codeinseecommune, commune: x.commune, f: x.filiere, mw: 0, n: '' };
  e.mw += x.maxpuis / 1000;
  if (!e.n && x.nominstallation && x.nominstallation !== 'Confidentiel') e.n = x.nominstallation;
  groupes.set(k, e);
}
const C = [], liste = [...groupes.values()];
for (let i = 0; i < liste.length; i += 10) await Promise.all(liste.slice(i, i + 10).map(async e => {
  const m = await json(`https://geo.api.gouv.fr/communes/${e.c}?fields=centre`).catch(() => null);
  if (m && m.centre) C.push(point({ n: e.n || e.commune, f: e.f, mw: Math.round(e.mw) }, m.centre.coordinates));
}));
C.sort((a, b) => b.properties.mw - a.properties.mw);

const parts = [JSON.stringify({ v: 1, date: new Date().toISOString().slice(0, 10) }), ...[E, P, G, H, C].map(f => JSON.stringify(coll(f)))];
const gz = parts.map(s => gzipSync(Buffer.from(s), { level: 9 }));
const tete = Buffer.alloc(16), index = Buffer.alloc(gz.length * 20);
tete.write('OTIL', 0, 'latin1'); tete.writeUInt32BE(1, 4); tete.writeUInt32BE(gz.length, 8); tete.writeUInt32BE(1, 12);
let off = 16 + index.length;
gz.forEach((d, i) => { index.writeBigUInt64BE(BigInt(i), i * 20); index.writeBigUInt64BE(BigInt(off), i * 20 + 8); index.writeUInt32BE(d.length, i * 20 + 16); off += d.length; });
const fichier = join(out, 'energie.otiles');
writeFileSync(fichier, Buffer.concat([tete, index, ...gz]));
console.log(`energie : ${E.length} lignes, ${P.length} postes, ${G.length} gaz, ${H.length} hydrocarbures, ${C.length} centrales, ${(off / 1e6).toFixed(2)} Mo`);
if (publier) {
  execFileSync('gh', ['release', 'upload', 'cartes-2', fichier, '--clobber', '-R', 'technomade-pro/offline-public'], { stdio: 'inherit' });
  console.log('Publié sur cartes-2');
}
