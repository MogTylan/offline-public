// Fabrique les fichiers de langue de l'outil Traduction (test, 2.0.28) à partir des modèles de traduction de Firefox
// (Mozilla, projet Bergamot, licence MPL 2.0), publiés comme les cartes sur la release « cartes-2 » : trad-fren.otiles…
// Usage : node tools/build-trad.mjs <dossier de sortie> [fr-en en-fr …]
//
// Même format .otiles que les cartes (lu par Cartes.java, entrées compressées en gzip) : clé (0, 0, i)
//   0 = vocabulaire, 1 = liste lexicale, 2… = modèle découpé en morceaux de 4 Mo (le pont Android renvoie du base64).
import { writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { join } from 'node:path';

const [out, ...paires] = process.argv.slice(2);
if (!out) { console.error('Usage : build-trad.mjs <dossier> [fr-en en-fr …]'); process.exit(1); }
mkdirSync(out, { recursive: true });
const BASE = 'https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data';
const reg = await (await fetch(`${BASE}/db/models.json`)).json();
const MORCEAU = 4 * 1024 * 1024;
for (const p of paires.length ? paires : ['fr-en', 'en-fr']) {
  const m = (reg.models[p] || []).find(x => x.releaseStatus === 'Release') || (reg.models[p] || [])[0];
  if (!m) { console.error(`${p} : pas de modèle`); continue; }
  const lit = async f => gunzipSync(Buffer.from(await (await fetch(`${BASE}/${f.path}`)).arrayBuffer()));
  const vocab = await lit(m.files.vocab), lex = await lit(m.files.lexicalShortlist), model = await lit(m.files.model);
  const parts = [vocab, lex];
  for (let i = 0; i < model.length; i += MORCEAU) parts.push(model.subarray(i, i + MORCEAU));
  const gz = parts.map(b => gzipSync(b, { level: 9 }));
  const tete = Buffer.alloc(16), index = Buffer.alloc(gz.length * 20);
  tete.write('OTIL', 0, 'latin1'); tete.writeUInt32BE(1, 4); tete.writeUInt32BE(gz.length, 8); tete.writeUInt32BE(1, 12);
  let off = 16 + index.length;
  gz.forEach((d, i) => { index.writeBigUInt64BE(BigInt(i), i * 20); index.writeBigUInt64BE(BigInt(off), i * 20 + 8); index.writeUInt32BE(d.length, i * 20 + 16); off += d.length; });
  const nom = `trad-${p.replace('-', '')}`;
  writeFileSync(join(out, `${nom}.otiles`), Buffer.concat([tete, index, ...gz]));
  console.log(`${nom} : ${m.architecture}, ${parts.length - 2} morceaux de modèle, ${(off / 1e6).toFixed(1)} Mo`);
}
