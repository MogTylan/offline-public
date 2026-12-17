// Récupère ce que la carte embarque dans l'application : MapLibre, styles IGN, icônes et polices.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WWW = join(dirname(fileURLToPath(import.meta.url)), '..', 'app', 'src', 'main', 'assets', 'www', 'carte');
const MAPLIBRE = '4.7.1';
const IGN = 'https://data.geopf.fr/annexes/ressources/vectorTiles';
const RANGES = ['0-255', '256-511', '8192-8447'];
const UA = { 'User-Agent': 'offline-map-builder/1.0' };
async function get(u) {
  const r = await fetch(u, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ${u}`);
  return Buffer.from(await r.arrayBuffer());
}
function save(rel, b) {
  const p = join(WWW, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, b);
  return b.length;
}
let total = 0;
for (const f of ['maplibre-gl.js', 'maplibre-gl.css']) total += save(f, await get(`https://unpkg.com/maplibre-gl@${MAPLIBRE}/dist/${f}`));
total += save('LICENSE-maplibre.txt', await get(`https://unpkg.com/maplibre-gl@${MAPLIBRE}/LICENSE.txt`));
const planB = await get(`${IGN}/styles/PLAN.IGN/standard.json`), courbesB = await get(`${IGN}/styles/ISOHYPSE/isohypse_monochrome_marron.json`);
total += save('plan.json', planB) + save('courbes.json', courbesB);
const plan = JSON.parse(planB), courbes = JSON.parse(courbesB);
for (const f of ['PlanIgn.json', 'PlanIgn.png', 'PlanIgn@2x.json', 'PlanIgn@2x.png']) {
  try { total += save(`sprite/${f}`, await get(`${IGN}/styles/PLAN.IGN/sprite/${f}`)); } catch (e) { console.log('absent', f, e.message); }
}
// Polices citées par les styles : expressions comprises, on relève toute liste de noms de police.
const stacks = new Set();
function fonts(v) {
  if (Array.isArray(v)) {
    if (v.length && v.every(x => typeof x === 'string') && v[0] !== 'literal' && /[A-Z]/.test(v[0]) && !/^(get|step|case)$/.test(v[0])) stacks.add(v.join(','));
    else if (v[0] === 'literal' && Array.isArray(v[1])) stacks.add(v[1].join(','));
    else v.forEach(fonts);
  } else if (v && typeof v === 'object') { if (v.stops) v.stops.forEach(s => fonts(s[1])); }
}
for (const s of [plan, courbes]) for (const l of s.layers) if (l.layout && l.layout['text-font']) fonts(l.layout['text-font']);
console.log('Polices :', [...stacks]);
for (const st of stacks) for (const r of RANGES) {
  try { total += save(`fonts/${st}/${r}.pbf`, await get(`${IGN}/fonts/${encodeURIComponent(st)}/${r}.pbf`)); }
  catch (e) { console.log('absent', st, r, e.message); }
  await new Promise(s => setTimeout(s, 100));
}
console.log(`Total : ${(total / 1e6).toFixed(2)} Mo`);
console.log('Couches plan :', plan.layers.length, 'courbes :', courbes.layers.length, 'types courbes :', [...new Set(courbes.layers.map(l => l.type))], 'zooms courbes :', [...new Set(courbes.layers.map(l => l.minzoom))]);
