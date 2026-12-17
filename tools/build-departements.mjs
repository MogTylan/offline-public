// Fabrique les cartes de plusieurs départements, l'un après l'autre, et peut reprendre là où elle s'est arrêtée.
// Usage : node tools/build-departements.mjs <dossier> <codes…> [tous] [--sans-photo]
//   codes donnés d'abord, puis tous les autres ; --sans-photo : sans la Vue du ciel (70 % du temps), à faire plus tard.
// Exemple : node tools/build-departements.mjs D:/cartes-offline 90 75 · node tools/build-departements.mjs D:/cartes-offline tous
//
// Pour chaque département :
// 1. contour précis (france-geojson, d'après IGN Admin Express, Licence ouverte) ;
// 2. Plan, courbes et photos (tools/build-cartes.mjs : services de l'IGN, allègement, WebP) ;
// 3. index des noms de lieux et des adresses (tools/build-recherche.mjs, Base Adresse Nationale) ;
// 4. contour simplifié ajouté à l'app (tools/build-contours.mjs) ;
// 5. poids reportés dans <dossier>/catalogue.json, que tools/publier-cartes.mjs recopie dans l'app.
// Un calque déjà fabriqué n'est pas refait. Compter environ 20 à 40 minutes par département et 2 à 5 Go de place libre.
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CALQUES = ['plan', 'courbes', 'photo', 'lieux', 'adresses'];
const UA = { 'User-Agent': 'offline-map-builder/1.0' };
const args = process.argv.slice(2), sansPhoto = args.includes('--sans-photo');
const [dossier, ...demandes] = args.filter(a => !a.startsWith('--'));
const VOULUS = sansPhoto ? CALQUES.filter(k => k !== 'photo') : CALQUES;
if (!dossier || !demandes.length) { console.error('Usage : build-departements.mjs <dossier> <codes… | tous>'); process.exit(1); }
const src = join(dossier, 'sources');
mkdirSync(src, { recursive: true });

async function telecharge(url, fichier) {
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(300000) });
      if (r.ok) { writeFileSync(fichier, Buffer.from(await r.arrayBuffer())); return; }
      if (r.status === 404) throw new Error('introuvable : ' + url);
    } catch (e) { if (String(e.message).startsWith('introuvable')) throw e; }
    await new Promise(s => setTimeout(s, 5000 * (i + 1)));
  }
  throw new Error('échec : ' + url);
}
// Dossiers de france-geojson (« 38-isere »…), une fois pour toutes.
async function dossiersGeo() {
  const f = join(src, 'france-geojson.json');
  if (!existsSync(f)) await telecharge('https://api.github.com/repos/gregoiredavid/france-geojson/contents/departements', f);
  return JSON.parse(readFileSync(f, 'utf8')).map(d => d.name);
}
const node = (script, args) => execFileSync(process.execPath, [join(ROOT, 'tools', script), ...args], { stdio: 'inherit', cwd: ROOT });

const geos = await dossiersGeo();
const tous = geos.map(n => n.split('-')[0]).filter(c => /^(\d\d|2A|2B)$/.test(c));
// Codes donnés d'abord (priorité), puis, avec « tous », les autres dans l'ordre.
const explicites = demandes.filter(c => c !== 'tous').map(c => c.toUpperCase());
const codes = [...explicites, ...(demandes.includes('tous') ? tous.filter(c => !explicites.includes(c)) : [])];
const catF = join(dossier, 'catalogue.json');
const cat = existsSync(catF) ? JSON.parse(readFileSync(catF, 'utf8')) : {};

for (const code of codes) {
  const slug = geos.find(n => n.split('-')[0] === code);
  if (!slug) { console.error(`${code} : département inconnu`); continue; }
  const f = k => join(dossier, `${code}-${k}.otiles`);
  const manque = VOULUS.filter(k => !existsSync(f(k)));
  const debut = Date.now();
  console.log(`\n===== ${code} (${slug}) : ${manque.length ? 'à faire ' + manque.join(', ') : 'déjà fait'} =====`);
  const geo = join(src, `departement-${code}.geojson`);
  if (!existsSync(geo)) await telecharge(`https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/departements/${slug}/departement-${slug}.geojson`, geo);
  const tuiles = ['plan', 'courbes', 'photo'].filter(k => manque.includes(k));
  if (tuiles.length) node('build-cartes.mjs', [code, geo, dossier, ...tuiles, ...(tuiles.includes('plan') ? ['--brut'] : [])]);
  if (manque.includes('lieux') || manque.includes('adresses')) {
    const ban = join(src, `adresses-${code}.csv.gz`);
    if (!existsSync(ban)) await telecharge(`https://adresse.data.gouv.fr/data/ban/adresses/latest/csv/adresses-${code}.csv.gz`, ban);
    // Les noms de lieux viennent du Plan complet ; à défaut (fabrication interrompue), du Plan allégé.
    const brut = existsSync(f('plan.brut')) ? f('plan.brut') : f('plan');
    node('build-recherche.mjs', [code, brut, ban, dossier]);
    rmSync(ban, { force: true });
  }
  rmSync(f('plan.brut'), { force: true });
  node('build-contours.mjs', [`${code}=${geo}`]);
  const nom = JSON.parse(readFileSync(geo, 'utf8')).properties?.nom || slug;
  // Calques présents seulement : sans Vue du ciel, l'app ne la propose pas pour ce département.
  cat[code] = { nom, calques: Object.fromEntries(CALQUES.filter(k => existsSync(f(k))).map(k => [k, statSync(f(k)).size])) };
  writeFileSync(catF, JSON.stringify(cat, null, 1));
  const total = Object.values(cat[code].calques).reduce((t, v) => t + v, 0);
  console.log(`===== ${code} ${nom} : ${(total / 1e6).toFixed(0)} Mo, ${Math.round((Date.now() - debut) / 60000)} min =====`);
}
