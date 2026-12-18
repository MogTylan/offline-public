// Moteurs WASM téléchargés à part (2.56, F-Droid : pas de binaire précompilé dans le code ni dans l'APK).
// node tools/build-moteurs.mjs <dossier des moteurs> <dossier de sortie> [--publier]
// Le dossier des moteurs contient :
//   - moteur.wasm : moteur de traduction de Firefox, bergamot-translator (Mozilla, MPL 2.0), compilé en WebAssembly,
//     le même que glue.js (www/carte/trad, BERGAMOT_VERSION_FULL) ;
//   - tesseract-core.wasm.js : Tesseract compilé en WebAssembly, tesseract.js-core 5 (Apache 2.0), pour tesseract.js 5.1.1
//     (www/ocr).
// Sortie : moteur-trad.otiles et moteur-ocr.otiles, format des dictionnaires (tools/build-dicos.mjs), une seule entrée
// (le fichier, en gzip), lue par Cartes.entree(nom, 0). --publier les met sur la release « cartes-2 ».
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2), publier = args.includes('--publier');
const [src, out] = args.filter(a => !a.startsWith('--'));
if (!src || !out) { console.error('Usage : build-moteurs.mjs <moteurs> <sortie> [--publier]'); process.exit(1); }
mkdirSync(out, { recursive: true });
for (const [nom, fichier] of [['moteur-trad', 'moteur.wasm'], ['moteur-ocr', 'tesseract-core.wasm.js']]) {
  const gz = gzipSync(readFileSync(join(src, fichier)), { level: 9 });
  const tete = Buffer.alloc(16), index = Buffer.alloc(20);
  tete.write('OTIL', 0, 'latin1'); tete.writeUInt32BE(1, 4); tete.writeUInt32BE(1, 8); tete.writeUInt32BE(1, 12);
  index.writeBigUInt64BE(0n, 0); index.writeBigUInt64BE(36n, 8); index.writeUInt32BE(gz.length, 16);
  const f = join(out, `${nom}.otiles`);
  writeFileSync(f, Buffer.concat([tete, index, gz]));
  console.log(`${nom} : ${(gz.length / 1e6).toFixed(2)} Mo`);
  if (publier) execFileSync('gh', ['release', 'upload', 'cartes-2', f, '--clobber', '-R', 'technomade-pro/offline-public'], { stdio: 'inherit' });
}
