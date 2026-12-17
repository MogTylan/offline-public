// Fabrique les dictionnaires bilingues de l'outil Dictionnaire (2.0.36) à partir de WikDict (wikdict.com, données du
// Wiktionnaire, licence CC BY-SA), publiés comme les cartes sur la release « cartes-2 » : dico-en.otiles…
// Usage : node tools/build-dicos.mjs <dossier de sortie> [en es de it …] [--sources <dossier des .sqlite3>]
// Sans --sources, les bases WikDict (fr-xx et xx-fr) sont téléchargées.
//
// Un fichier par langue, les deux sens : même format .otiles que les cartes (entrées gzip, clé (0, 0, i)), lu par
// Cartes.entree(nom, i).
//   0 = index JSON { v, a: [premier mot de chaque morceau, sens langue → français], b: [… sens français → langue] }
//   1… = morceaux du sens a, puis ceux du sens b : JSON [[mot replié, mot, nature, [[sens, traductions]…]]…], triés.
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const args = process.argv.slice(2);
const iSrc = args.indexOf('--sources'), src = iSrc >= 0 ? args.splice(iSrc, 2)[1] : null;
const [out, ...langues] = args;
if (!out) { console.error('Usage : build-dicos.mjs <dossier> [en es de it …] [--sources <dossier>]'); process.exit(1); }
mkdirSync(out, { recursive: true });

// Même repli que fold() dans app.js : minuscules, sans accents.
const fold = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae');
// Nature du mot, d'après l'entrée WikDict (« eng/fever__Noun__1 ») : étiquettes des Wiktionnaires de chaque langue.
const NATURES = [
  ['nom propre', /^(Proper_noun|nompr|nom_propre|prénom|nom_de_famille|sustantivo_propio|Eigenname|Vorname|Nachname|nome_proprio)$/],
  ['nom', /^(Noun|nom|Substantiv|sustantivo.*|sost|nome)$/], ['verbe', /^(Verb|verbe|verb|verbo.*)$/],
  ['adj.', /^(Adjective|adj|adjectif|Adjektiv|adjetivo|agg)$/], ['adv.', /^(Adverb|adv|adverbe|adverbio|avv)$/],
  ['loc.', /^(Phrase|Prepositional_phrase|locution.*|Redewendung|Wortverbindung|locución.*|loc_.*)$/],
  ['prép.', /^(Preposition|préposition|Präposition|preposición|prep)$/], ['interj.', /^(Interjection|interjection|Interjektion|interjección|inter)$/],
  ['pron.', /^(Pronoun|pronom|Pronomen|pronombre|pronome)$/], ['num.', /^(Numeral|adjectif_numéral|Numerale|agg_num)$/]];
const nature = lex => { const t = lex.split('__')[1] || ''; return (NATURES.find(([, r]) => r.test(t)) || [''])[0]; };
const MORCEAU = 800;

async function base(p) {
  const f = src ? join(src, `${p}.sqlite3`) : join(out, `${p}.sqlite3`);
  if (!existsSync(f)) writeFileSync(f, Buffer.from(await (await fetch(`https://download.wikdict.com/dictionaries/sqlite/2/${p}.sqlite3`)).arrayBuffer()));
  return new DatabaseSync(f, { readOnly: true });
}
// Entrées d'un sens : un mot, sa nature, puis ses sens (définition courte, traductions), du plus fiable au moins fiable.
async function sens(p) {
  const db = await base(p), mots = new Map();
  const rows = db.prepare(`SELECT lexentry, written_rep w, sense, trans_list t, score FROM translation WHERE is_good ORDER BY written_rep, lexentry, sense_num, score DESC`).all();
  for (const r of rows) {
    const nat = nature(r.lexentry);
    const k = `${r.w}\u0000${nat}`;
    if (!mots.has(k)) mots.set(k, [fold(r.w), r.w, nat, []]);
    const e = mots.get(k)[3], t = r.t.split(' | ').slice(0, 6).join(', ');
    const dej = e.find(x => x[1] === t);
    if (dej) { if (r.sense && !dej[0]) dej[0] = r.sense; continue; }
    if (e.length < 8) e.push([(r.sense || '').replace(/\s*\[\.\.\.\]\s*/g, ' ').slice(0, 160), t]);
  }
  db.close();
  return [...mots.values()].sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1);
}
const decoupe = l => { const m = []; for (let i = 0; i < l.length; i += MORCEAU) m.push(l.slice(i, i + MORCEAU)); return m; };

for (const lg of langues.length ? langues : ['en', 'es', 'de', 'it']) {
  const a = decoupe(await sens(`${lg}-fr`)), b = decoupe(await sens(`fr-${lg}`));
  const parts = [JSON.stringify({ v: 1, a: a.map(m => m[0][0]), b: b.map(m => m[0][0]) }), ...[...a, ...b].map(m => JSON.stringify(m))];
  const gz = parts.map(s => gzipSync(Buffer.from(s), { level: 9 }));
  const tete = Buffer.alloc(16), index = Buffer.alloc(gz.length * 20);
  tete.write('OTIL', 0, 'latin1'); tete.writeUInt32BE(1, 4); tete.writeUInt32BE(gz.length, 8); tete.writeUInt32BE(1, 12);
  let off = 16 + index.length;
  gz.forEach((d, i) => { index.writeBigUInt64BE(BigInt(i), i * 20); index.writeBigUInt64BE(BigInt(off), i * 20 + 8); index.writeUInt32BE(d.length, i * 20 + 16); off += d.length; });
  writeFileSync(join(out, `dico-${lg}.otiles`), Buffer.concat([tete, index, ...gz]));
  console.log(`dico-${lg} : ${a.flat().length} + ${b.flat().length} mots, ${(off / 1e6).toFixed(1)} Mo`);
}
