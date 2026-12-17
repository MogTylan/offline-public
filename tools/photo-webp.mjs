// Recompresse les photos d'un fichier .otiles en WebP (ffmpeg requis), pour une Vue du ciel nette et légère.
// Usage : node tools/photo-webp.mjs <entrée.otiles> <sortie.otiles> [qualité, 65 par défaut]
// Appelé aussi par build-cartes.mjs pour le calque photo.
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

export function photoWebp(entree, sortie, qualite = 65) {
  const f = readFileSync(entree), n = f.readUInt32BE(8);
  const tmp = join(tmpdir(), `otiles-webp-${process.pid}`);
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(join(tmp, 'in'), { recursive: true });
  mkdirSync(join(tmp, 'out'));
  const cles = [];
  for (let i = 0; i < n; i++) {
    const p = 16 + i * 20, o = Number(f.readBigUInt64BE(p + 8)), l = f.readUInt32BE(p + 16);
    cles.push(f.readBigUInt64BE(p));
    writeFileSync(join(tmp, 'in', `${String(i).padStart(6, '0')}.jpg`), f.subarray(o, o + l));
  }
  // Une seule commande pour toutes les tuiles, numérotées dans l'ordre de l'index.
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-start_number', '0', '-i', join(tmp, 'in', '%06d.jpg'), '-c:v', 'libwebp', '-quality', String(qualite), '-start_number', '0', join(tmp, 'out', '%06d.webp')], { stdio: 'inherit' });
  const tuiles = cles.map((_, i) => readFileSync(join(tmp, 'out', `${String(i).padStart(6, '0')}.webp`)));
  if (readdirSync(join(tmp, 'out')).length !== n) throw new Error('tuiles manquantes');
  const tete = Buffer.alloc(16), index = Buffer.alloc(n * 20);
  tete.write('OTIL', 0, 'latin1'); tete.writeUInt32BE(1, 4); tete.writeUInt32BE(n, 8); tete.writeUInt32BE(0, 12);
  let pos = 16 + index.length;
  tuiles.forEach((t, i) => { index.writeBigUInt64BE(cles[i], i * 20); index.writeBigUInt64BE(BigInt(pos), i * 20 + 8); index.writeUInt32BE(t.length, i * 20 + 16); pos += t.length; });
  writeFileSync(sortie, Buffer.concat([tete, index, ...tuiles]));
  rmSync(tmp, { recursive: true, force: true });
  return pos;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [e, s, q] = process.argv.slice(2);
  const t = photoWebp(e, s, q ? +q : 45);
  console.log(`${s} : ${(t / 1e6).toFixed(1)} Mo`);
}
