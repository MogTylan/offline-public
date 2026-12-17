// Réunit plusieurs fichiers .otiles d'un même calque (par exemple le Plan publié, zooms 5 à 14, et les zooms 15 et 16
// fabriqués à part avec « plan:15-16 ») : en cas de doublon, la tuile du dernier fichier l'emporte.
// Usage : node tools/fusionner-cartes.mjs <sortie.otiles> <entrée.otiles>… [--zmax N]
// --zmax N : seules les tuiles jusqu'au zoom N sont gardées (une seule entrée suffit alors).
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2), iz = args.indexOf('--zmax'), zmax = iz >= 0 ? Number(args.splice(iz, 2)[1]) : Infinity;
const [sortie, ...entrees] = args;
if (!sortie || entrees.length < (zmax < Infinity ? 1 : 2)) { console.error('Usage : fusionner-cartes.mjs <sortie> <entrées…>'); process.exit(1); }
const tuiles = new Map();
let drapeaux = null;
for (const e of entrees) {
  const b = readFileSync(e);
  if (b.toString('latin1', 0, 4) !== 'OTIL') throw new Error(`${e} : pas un fichier .otiles`);
  const n = b.readUInt32BE(8), d = b.readUInt32BE(12);
  if (drapeaux !== null && d !== drapeaux) throw new Error(`${e} : compression différente`);
  drapeaux = d;
  for (let i = 0; i < n; i++) {
    const o = 16 + i * 20, k = b.readBigUInt64BE(o), pos = Number(b.readBigUInt64BE(o + 8)), len = b.readUInt32BE(o + 16);
    if (Number(k >> 40n) <= zmax) tuiles.set(k, b.subarray(pos, pos + len));
  }
  console.log(`${e} : ${n} tuiles`);
}
const cles = [...tuiles.keys()].sort((a, b) => (a < b ? -1 : 1));
const head = Buffer.alloc(16), index = Buffer.alloc(cles.length * 20);
head.write('OTIL', 0, 'latin1'); head.writeUInt32BE(1, 4); head.writeUInt32BE(cles.length, 8); head.writeUInt32BE(drapeaux, 12);
let off = 16 + index.length;
cles.forEach((k, i) => { const t = tuiles.get(k); index.writeBigUInt64BE(k, i * 20); index.writeBigUInt64BE(BigInt(off), i * 20 + 8); index.writeUInt32BE(t.length, i * 20 + 16); off += t.length; });
writeFileSync(sortie, Buffer.concat([head, index, ...cles.map(k => tuiles.get(k))]));
console.log(`${sortie} : ${cles.length} tuiles, ${(off / 1e6).toFixed(1)} Mo`);
