// Ajoute le zoom 15 au Plan déjà publié des départements, sans refaire les zooms 5 à 14 (2.0.33).
// Usage : node tools/etendre-plans.mjs <dossier> <departements.geojson> <codes… | tous> [--catalogue-seul]
// Pour chaque département : Plan publié récupéré sur cartes-2, zoom 15 téléchargé à l'IGN (tools/build-cartes.mjs),
// les deux réunis (tools/fusionner-cartes.mjs), puis envoyés à la place de l'ancien : la Synchronisation de l'app le remplace.
// Les poids vont dans <dossier>/plans.json, puis dans le catalogue de l'app. Un département déjà fait n'est pas refait :
// relancer la même commande reprend là où elle s'est arrêtée. Compter 10 à 20 minutes par département.
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync, rmSync, openSync, readSync, closeSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const REPO = 'technomade-pro/offline-public', SERIE = 'cartes-2', ZMAX = 15;
const CATALOGUE = join(ROOT, 'app/src/main/assets/www/carte/catalogue.js');
const args = process.argv.slice(2), seul = args.includes('--catalogue-seul');
const [dossier, contours, ...demandes] = args.filter(a => !a.startsWith('--'));
if (!dossier || !contours || !demandes.length) { console.error('Usage : etendre-plans.mjs <dossier> <departements.geojson> <codes… | tous>'); process.exit(1); }
const geo = JSON.parse(readFileSync(contours, 'utf8')).features;
const codes = demandes.includes('tous') ? geo.map(f => f.properties.code) : demandes.map(c => c.toUpperCase());
const d = n => join(dossier, n);
for (const s of ['avant', 'z15', 'apres', 'contours']) mkdirSync(d(s), { recursive: true });
const tailleF = d('plans.json');
const tailles = existsSync(tailleF) ? JSON.parse(readFileSync(tailleF, 'utf8')) : {};
const node = a => execFileSync(process.execPath, a, { stdio: 'inherit', cwd: ROOT });
// Zoom le plus fin d'un fichier : la dernière clé de l'index (z << 40 | x << 20 | y).
function zmax(f) {
  const h = Buffer.alloc(16), fd = openSync(f, 'r');
  readSync(fd, h, 0, 16, 0);
  const n = h.readUInt32BE(8), k = Buffer.alloc(8);
  readSync(fd, k, 0, 8, 16 + (n - 1) * 20);
  closeSync(fd);
  return Number(k.readBigUInt64BE(0) >> 40n);
}

if (!seul) for (const code of codes) {
  if (tailles[code]) continue;
  const debut = Date.now(), nom = `${code}-plan.otiles`;
  const f = geo.find(x => x.properties.code === code);
  if (!f) { console.error(`${code} : contour introuvable`); continue; }
  console.log(`\n===== ${code} ${f.properties.nom} =====`);
  if (!existsSync(d(`avant/${nom}`))) execFileSync('gh', ['release', 'download', SERIE, '-R', REPO, '-p', nom, '-D', d('avant'), '--clobber'], { stdio: 'inherit' });
  const z = zmax(d(`avant/${nom}`));
  if (z >= ZMAX) { console.log(`${code} : déjà au zoom ${z}`); tailles[code] = statSync(d(`avant/${nom}`)).size; writeFileSync(tailleF, JSON.stringify(tailles, null, 1)); continue; }
  const contour = d(`contours/${code}.geojson`);
  writeFileSync(contour, JSON.stringify({ type: 'FeatureCollection', features: [f] }));
  if (!existsSync(d(`z15/${nom}`))) node([join(ROOT, 'tools/build-cartes.mjs'), code, contour, d('z15'), `plan:${ZMAX}-${ZMAX}`]);
  node([join(ROOT, 'tools/fusionner-cartes.mjs'), d(`apres/${nom}`), d(`avant/${nom}`), d(`z15/${nom}`), '--zmax', String(ZMAX)]);
  if (zmax(d(`apres/${nom}`)) !== ZMAX) throw new Error(`${code} : zoom ${ZMAX} absent du fichier réuni`);
  execFileSync('gh', ['release', 'upload', SERIE, d(`apres/${nom}`), '-R', REPO, '--clobber'], { stdio: 'inherit' });
  tailles[code] = statSync(d(`apres/${nom}`)).size;
  writeFileSync(tailleF, JSON.stringify(tailles, null, 1));
  rmSync(d(`z15/${nom}`), { force: true });
  console.log(`===== ${code} : ${(statSync(d(`avant/${nom}`)).size / 1e6).toFixed(0)} → ${(tailles[code] / 1e6).toFixed(0)} Mo, ${Math.round((Date.now() - debut) / 60000)} min =====`);
}

// Catalogue : poids du Plan remplacés, le reste inchangé.
let src = readFileSync(CATALOGUE, 'utf8'), n = 0;
for (const [code, t] of Object.entries(tailles))
  src = src.replace(new RegExp(`('${code}': \\{ nom: '(?:[^'\\\\]|\\\\.)*', calques: \\{ plan: )[\\d.e]+`), (_, a) => { n++; return a + `${(t / 1e6).toFixed(2).replace(/\.?0+$/, '')}e6`; });
writeFileSync(CATALOGUE, src);
console.log(`Catalogue : ${n} départements mis à jour`);
