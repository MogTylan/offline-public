// Publie les cartes fabriquées par tools/build-departements.mjs et met à jour le catalogue de l'app.
// Usage : node tools/publier-cartes.mjs <dossier> <codes… | tous> [--catalogue-seul]
// Les fichiers vont sur la release « cartes-2 » de technomade-pro/offline-public (adresse fixée dans Cartes.java), en
// remplaçant ceux du même nom : une carte déjà installée change de taille, et la Synchronisation la remplace.
// Puis app/src/main/assets/www/carte/catalogue.js reçoit les départements publiés et leurs poids.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'technomade-pro/offline-public', SERIE = 'cartes-2';
const CALQUES = ['plan', 'courbes', 'photo', 'lieux', 'adresses'];
const CATALOGUE = fileURLToPath(new URL('../app/src/main/assets/www/carte/catalogue.js', import.meta.url));
const args = process.argv.slice(2), seul = args.includes('--catalogue-seul');
const [dossier, ...demandes] = args.filter(a => !a.startsWith('--'));
if (!dossier || !demandes.length) { console.error('Usage : publier-cartes.mjs <dossier> <codes… | tous> [--catalogue-seul]'); process.exit(1); }
const cat = JSON.parse(readFileSync(join(dossier, 'catalogue.json'), 'utf8'));
const codes = demandes.includes('tous') ? Object.keys(cat) : demandes.map(c => c.toUpperCase());

const publies = [];
for (const code of codes) {
  // Plan, courbes, noms de lieux et adresses obligatoires ; la Vue du ciel peut venir plus tard.
  const base = ['plan', 'courbes', 'lieux', 'adresses'];
  if (!cat[code] || base.some(k => !existsSync(join(dossier, `${code}-${k}.otiles`)))) { console.error(`${code} : incomplet, non publié`); continue; }
  const fichiers = CALQUES.map(k => join(dossier, `${code}-${k}.otiles`)).filter(f => existsSync(f));
  if (!seul) {
    console.log(`${code} ${cat[code].nom} : envoi…`);
    execFileSync('gh', ['release', 'upload', SERIE, ...fichiers, '-R', REPO, '--clobber'], { stdio: 'inherit' });
  }
  publies.push(code);
}

// Catalogue : entrées existantes gardées, départements publiés ajoutés ou remplacés, rangés par code.
const src = readFileSync(CATALOGUE, 'utf8').replace(/\r\n/g, '\n');
const deps = {};
for (const m of src.matchAll(/'(\w+)': \{ nom: '((?:[^'\\]|\\.)*)', calques: \{ ([^}]*) \} \}/g))
  deps[m[1]] = { nom: m[2].replace(/\\'/g, "'"), calques: Object.fromEntries(m[3].split(', ').map(x => { const [k, v] = x.split(': '); return [k, Number(v)]; })) };
for (const c of publies) deps[c] = cat[c];
const mo = n => `${(n / 1e6).toFixed(2).replace(/\.?0+$/, '')}e6`;
const lignes = Object.keys(deps).sort().map(c => `    '${c}': { nom: '${deps[c].nom.replace(/'/g, "\\'")}', calques: { ${CALQUES.filter(k => deps[c].calques[k] != null).map(k => `${k}: ${mo(deps[c].calques[k])}`).join(', ')} } },`);
writeFileSync(CATALOGUE, src.replace(/  deps: \{\n[\s\S]*?\n  \},/, `  deps: {\n${lignes.join('\n')}\n  },`));
console.log(`Catalogue : ${Object.keys(deps).length} département(s), dont ${publies.length} publié(s) maintenant.`);
