// Fabrique le dictionnaire français de l'outil Dictionnaire (2.0.36) : définitions du Wiktionnaire (licence CC BY-SA),
// d'après l'extraction de kaikki.org (wiktextract), publié comme les cartes sur la release « cartes-2 » : dico-fr.otiles.
// Usage : node tools/build-dico-fr.mjs <raw-wiktextract-data.jsonl.gz> <dossier de sortie>
//   (https://kaikki.org/frwiktionary/raw-wiktextract-data.jsonl.gz, environ 700 Mo)
//
// Même format que les dictionnaires bilingues (tools/build-dicos.mjs), un seul sens (a) :
//   0 = index JSON { v, a: [premier mot de chaque morceau], b: [] }
//   1… = morceaux JSON [[mot replié, mot, nature, [[domaine, définition]…]]…], triés.
// Une forme fléchie (« chevaux », « mangeons ») renvoie seulement à son mot : [mot replié, mot ou 0 s'il est égal au
// mot replié, '', « cheval »].
import { createReadStream, writeFileSync, mkdirSync } from 'node:fs';
import { createGunzip, gzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
import { join } from 'node:path';

const [fichier, out] = process.argv.slice(2);
if (!fichier || !out) { console.error('Usage : build-dico-fr.mjs <raw-wiktextract-data.jsonl.gz> <dossier>'); process.exit(1); }
mkdirSync(out, { recursive: true });
const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const NATURES = { noun: 'nom', verb: 'verbe', adj: 'adj.', adv: 'adv.', phrase: 'loc.', name: 'nom propre', abbrev: 'abrév.',
  prefix: 'préfixe', suffix: 'suffixe', symbol: 'symbole', intj: 'interj.', prep: 'prép.', pron: 'pron.', conj: 'conj.',
  num: 'num.', det: 'dét.', article: 'art.', proverb: 'proverbe' };
const RE = /^Lexique en français (?:de la |du |de l’|de l'|des )(.+)$/;
const MORCEAU = 1500;

const mots = new Map();
for await (const l of createInterface({ input: createReadStream(fichier).pipe(createGunzip()) })) {
  if (!l.includes('"lang_code": "fr"')) continue;
  const d = JSON.parse(l);
  if (d.lang_code !== 'fr' || !d.word || d.pos === 'name' || d.word.length > 60) continue;
  const sens = [];
  const formes = (d.senses || []).filter(s => s.form_of && s.form_of[0] && s.form_of[0].word);
  if (formes.length && formes.length === (d.senses || []).length) {
    const k = `${d.word}\u0000forme`;
    if (!mots.has(k)) mots.set(k, [fold(d.word), fold(d.word) === d.word ? 0 : d.word, '', formes[0].form_of[0].word]);
    continue;
  }
  for (const s of d.senses || []) {
    if (s.form_of) continue;
    const g = (s.glosses || []).join(' ').replace(/\s+/g, ' ').trim();
    if (!g || sens.some(x => x[1] === g)) continue;
    const dom = (s.categories || []).map(c => (c.match(RE) || [])[1]).find(Boolean) || '';
    sens.push([dom, g.length > 240 ? g.slice(0, 237) + '…' : g]);
    if (sens.length >= 4) break;
  }
  if (!sens.length) continue;
  const nat = NATURES[d.pos] || '', k = `${d.word}\u0000${nat}`;
  if (!mots.has(k) || typeof mots.get(k)[3] === 'string') mots.set(k, [fold(d.word), d.word, nat, []]);
  const e = mots.get(k)[3];
  for (const x of sens) if (!e.some(y => y[1] === x[1]) && e.length < 4) e.push(x);
}
const l = [...mots.values()].sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1);
const a = [];
for (let i = 0; i < l.length; i += MORCEAU) a.push(l.slice(i, i + MORCEAU));
const parts = [JSON.stringify({ v: 1, a: a.map(m => m[0][0]), b: [] }), ...a.map(m => JSON.stringify(m))];
const gz = parts.map(s => gzipSync(Buffer.from(s), { level: 9 }));
const tete = Buffer.alloc(16), index = Buffer.alloc(gz.length * 20);
tete.write('OTIL', 0, 'latin1'); tete.writeUInt32BE(1, 4); tete.writeUInt32BE(gz.length, 8); tete.writeUInt32BE(1, 12);
let off = 16 + index.length;
gz.forEach((d, i) => { index.writeBigUInt64BE(BigInt(i), i * 20); index.writeBigUInt64BE(BigInt(off), i * 20 + 8); index.writeUInt32BE(d.length, i * 20 + 16); off += d.length; });
writeFileSync(join(out, 'dico-fr.otiles'), Buffer.concat([tete, index, ...gz]));
console.log(`dico-fr : ${l.filter(e => typeof e[3] !== 'string').length} mots, ${l.filter(e => typeof e[3] === 'string').length} formes, ${(off / 1e6).toFixed(1)} Mo`);
