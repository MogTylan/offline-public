// Fabrique app/src/main/assets/www/medicaments.js (2.0.35) à partir de la Base de données publique des médicaments
// (ANSM, licence ouverte Etalab) : médicaments commercialisés en France, hors homéopathie.
// Usage : node tools/build-medicaments.mjs [dossier contenant les CIS_*.txt déjà téléchargés]
// Sans dossier, les fichiers sont téléchargés depuis base-donnees-publique.medicaments.gouv.fr.
//
// Une entrée : [nom, forme, voies, substances (« NOM dosage » séparés par « ; »), conditions de prescription, générique]
//   générique : 0 aucun groupe, 1 princeps (le médicament d'origine), 2 générique.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = 'https://base-donnees-publique.medicaments.gouv.fr/download/file/';
const dir = process.argv[2];
const dec = new TextDecoder('windows-1252');
async function lit(nom) {
  const buf = dir ? readFileSync(join(dir, `${nom}.txt`)) : Buffer.from(await (await fetch(BASE + `${nom}.txt`)).arrayBuffer());
  return dec.decode(buf).split(/\r?\n/).filter(Boolean).map(l => l.split('\t').map(s => s.trim()));
}
const cis = await lit('CIS_bdpm'), compo = await lit('CIS_COMPO_bdpm'), cpd = await lit('CIS_CPD_bdpm'), gener = await lit('CIS_GENER_bdpm');

// Substances : une fraction thérapeutique (FT) remplace la substance active (SA) de même numéro de liaison
// (ex. « AMLODIPINE » au lieu de « BÉSILATE D'AMLODIPINE »).
const subs = new Map();
for (const [id, , , nom, dosage, , nature, liaison] of compo) {
  if (!subs.has(id)) subs.set(id, new Map());
  const m = subs.get(id), k = liaison || nom;
  if (nature === 'FT' || !m.has(k)) m.set(k, [nom, dosage]);
}
const presc = new Map();
for (const [id, c] of cpd) {
  if (!presc.has(id)) presc.set(id, []);
  if (!presc.get(id).includes(c)) presc.get(id).push(c);
}
const gen = new Map();
for (const [, , id, type] of gener) gen.set(id, type === '0' ? 1 : 2);

const cap = s => { s = s.toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
const out = [];
for (const [id, nom, forme, voies, , procedure, etat] of cis) {
  if (etat !== 'Commercialisée' || /hom[ée]o/i.test(procedure)) continue;
  const s = [...(subs.get(id)?.values() || [])].map(([n, d]) => `${cap(n)}${d ? ' ' + d : ''}`).join(' ; ');
  out.push([nom, forme, voies.replace(/;/g, ', '), s, (presc.get(id) || []).join(' ; '), gen.get(id) || 0]);
}
out.sort((a, b) => a[0].localeCompare(b[0], 'fr'));
const date = new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
const js = `// Généré par tools/build-medicaments.mjs : Base de données publique des médicaments (ANSM), ${date}. Ne pas modifier.\n` +
  `window.MEDICAMENTS_DATE = ${JSON.stringify(date)};\nwindow.MEDICAMENTS = ${JSON.stringify(out)};\n`;
writeFileSync(new URL('../app/src/main/assets/www/medicaments.js', import.meta.url), js);
console.log(`${out.length} médicaments, ${(js.length / 1024 / 1024).toFixed(2)} Mo`);
