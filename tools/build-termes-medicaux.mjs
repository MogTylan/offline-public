// Fabrique app/src/main/assets/www/termes-medicaux.js (2.0.36) : le vocabulaire médical du Wiktionnaire en français
// (licence CC BY-SA), d'après l'extraction de kaikki.org (wiktextract). Seuls les sens classés dans un domaine de santé
// (« Lexique en français de la médecine », de l'anatomie…) sont gardés.
// Usage : node tools/build-termes-medicaux.mjs <raw-wiktextract-data.jsonl.gz>
//   (https://kaikki.org/frwiktionary/raw-wiktextract-data.jsonl.gz, environ 700 Mo)
//
// Une entrée : [mot, nature, [[domaine, définition]…]]
import { createReadStream, writeFileSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';

const fichier = process.argv[2];
if (!fichier) { console.error('Usage : build-termes-medicaux.mjs <raw-wiktextract-data.jsonl.gz>'); process.exit(1); }
const DOMAINES = new Set(['médecine', 'anatomie', 'chirurgie', 'pharmacie', 'physiologie', 'psychiatrie', 'pharmacologie',
  'ophtalmologie', 'neurologie', 'dentisterie', 'gynécologie', 'nosologie', 'obstétrique', 'dermatologie', 'pathologie',
  'virologie', 'parasitologie', 'secourisme', 'santé publique', 'toxicologie', 'bactériologie', 'épidémiologie',
  'endocrinologie', 'immunologie', 'microbiologie', 'cardiologie', 'oncologie', 'cancérologie', 'hématologie', 'urologie',
  'pneumologie', 'gastro-entérologie', 'rhumatologie', 'néphrologie', 'pédiatrie', 'gériatrie', 'radiologie', 'anesthésie',
  'infectiologie', 'allergologie', 'orthopédie', 'kinésithérapie', 'soins infirmiers', 'odontologie', 'traumatologie',
  'hépatologie', 'angiologie', 'sémiologie médicale', 'médecine légale', 'vaccinologie', 'puériculture', 'nutrition',
  'diététique', 'orthophonie', 'ostéopathie', 'podologie', 'addictologie', 'imagerie médicale', 'génétique médicale']);
const NATURES = { noun: 'nom', verb: 'verbe', adj: 'adj.', adv: 'adv.', phrase: 'loc.', name: 'nom propre', abbrev: 'abrév.',
  prefix: 'préfixe', suffix: 'suffixe', symbol: 'symbole', intj: 'interj.', prep: 'prép.' };
// Sens sans catégorie de domaine mais avec un thème (« topics » de wiktextract) ou une catégorie thématique.
const THEMES = { medicine: 'médecine', anatomy: 'anatomie', surgery: 'chirurgie', pharmacology: 'pharmacologie',
  physiology: 'physiologie', psychiatry: 'psychiatrie', neurology: 'neurologie', ophthalmology: 'ophtalmologie',
  oncology: 'oncologie', dentistry: 'dentisterie', virology: 'virologie', microbiology: 'microbiologie',
  bacteriology: 'bactériologie', dermatology: 'dermatologie', obstetrics: 'obstétrique', pathology: 'pathologie',
  parasitology: 'parasitologie', epidemiology: 'épidémiologie', immunology: 'immunologie' };
const CATS = [[/^Maladies/, 'maladie'], [/^Médicaments en/, 'médicament'], [/^Muscles en/, 'anatomie'], [/^Os en/, 'anatomie'], [/^Nerfs en/, 'anatomie']];
const RE = /^Lexique en français (?:de la |du |de l’|de l'|des )(.+)$/;

const mots = new Map();
for await (const l of createInterface({ input: createReadStream(fichier).pipe(createGunzip()) })) {
  if (!l.includes('"lang_code": "fr"')) continue;
  const d = JSON.parse(l);
  if (d.lang_code !== 'fr' || !d.word) continue;
  const sens = [];
  for (const s of d.senses || []) {
    if (s.form_of || (s.tags || []).includes('form-of')) continue;
    const cats = s.categories || [];
    const dom = cats.map(c => (c.match(RE) || [])[1]).find(c => DOMAINES.has(c)) ||
      (s.topics || []).map(t => THEMES[t]).find(Boolean) || (CATS.find(([r]) => cats.some(c => r.test(c))) || [])[1];
    const g = (s.glosses || []).join(' ').replace(/\s+/g, ' ').trim();
    if (dom && g && !sens.some(x => x[1] === g)) sens.push([dom, g.length > 400 ? g.slice(0, 397) + '…' : g]);
  }
  if (!sens.length) continue;
  const nat = NATURES[d.pos] || '', k = `${d.word}\u0000${nat}`;
  if (!mots.has(k)) mots.set(k, [d.word, nat, []]);
  const e = mots.get(k)[2];
  for (const x of sens) if (!e.some(y => y[1] === x[1]) && e.length < 6) e.push(x);
}
const out = [...mots.values()].sort((a, b) => a[0].localeCompare(b[0], 'fr'));
const date = new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
const js = `// Généré par tools/build-termes-medicaux.mjs : Wiktionnaire (CC BY-SA), ${date}. Ne pas modifier.\n` +
  `window.TERMES_DATE = ${JSON.stringify(date)};\nwindow.TERMES = ${JSON.stringify(out)};\n`;
writeFileSync(new URL('../app/src/main/assets/www/termes-medicaux.js', import.meta.url), js);
console.log(`${out.length} termes, ${(js.length / 1024 / 1024).toFixed(2)} Mo`);
