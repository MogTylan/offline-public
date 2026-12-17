// Comparaison des captures avant / après de la refonte, pixel par pixel, sans dépendance (décodage et calcul dans Chrome) :
// node tools/compare-captures.mjs [dossier avant] [dossier après] [seuil en %, 0,5 par défaut]
// Pour chaque image présente des deux côtés : part de pixels qui diffèrent nettement (écart > 32 sur un canal).
// Au-dessus du seuil, écrit <après>/ecarts/<nom>.webp : avant | après | écarts en rouge. Résumé dans <après>/ecarts.md.
// Les zones qui changent seules (horloge, « il y a 2 min ») gonflent un peu l'écart de l'accueil : à lire avec la planche.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { root, ouvrirChrome } from './harnais.mjs';

const [avant = 'docs/refonte/captures/avant', apres = 'docs/refonte/captures/apres', seuilTxt = '0.5'] = process.argv.slice(2);
const A = path.resolve(root, avant), B = path.resolve(root, apres), seuil = parseFloat(seuilTxt.replace(',', '.'));
const noms = readdirSync(A).filter(n => n.endsWith('.webp') && readdirSync(B).includes(n));
mkdirSync(path.join(B, 'ecarts'), { recursive: true });

const { cdp, js, fermer } = await ouvrirChrome(9336);
await cdp('Page.navigate', { url: 'about:blank' });
const COMPARE = `async (a, b) => {
  const load = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/webp;base64,' + s; });
  const [ia, ib] = await Promise.all([load(a), load(b)]);
  const w = Math.max(ia.width, ib.width), h = Math.max(ia.height, ib.height);
  const px = img => { const c = new OffscreenCanvas(w, h), x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, w, h).data; };
  const da = px(ia), db = px(ib);
  const out = new OffscreenCanvas(w * 3, h), o = out.getContext('2d');
  o.drawImage(ia, 0, 0); o.drawImage(ib, w, 0);
  const diff = o.createImageData(w, h);
  let n = 0;
  for (let i = 0; i < da.length; i += 4) {
    const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
    const g = (da[i] + da[i + 1] + da[i + 2]) / 3;
    if (d > 32) { n++; diff.data.set([255, 0, 0, 255], i); } else diff.data.set([g, g, g, 90], i);
  }
  o.putImageData(diff, w * 2, 0);
  const pct = n / (w * h) * 100;
  const blob = await out.convertToBlob({ type: 'image/webp', quality: 0.7 });
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { pct, taille: ia.width + '×' + ia.height + (ia.width !== ib.width || ia.height !== ib.height ? ' → ' + ib.width + '×' + ib.height : ''), img: btoa(bin) };
}`;
const lignes = [];
for (const n of noms) {
  const a = readFileSync(path.join(A, n)).toString('base64'), b = readFileSync(path.join(B, n)).toString('base64');
  const r = await js(`(${COMPARE})(${JSON.stringify(a)}, ${JSON.stringify(b)})`);
  if (r.pct > seuil) writeFileSync(path.join(B, 'ecarts', n), Buffer.from(r.img, 'base64'));
  lignes.push([n, r.pct, r.taille]);
  process.stdout.write(r.pct > seuil ? '!' : '.');
}
await fermer();
lignes.sort((x, y) => y[1] - x[1]);
const hors = lignes.filter(([, p]) => p > seuil);
const md = [`# Écarts avant / après`, '', `${noms.length} captures comparées, seuil ${seuil} %, ${hors.length} au-dessus.`, '',
  '| Capture | Pixels différents | Dimensions |', '|---|---|---|', ...lignes.map(([n, p, t]) => `| ${p > seuil ? `[${n}](ecarts/${n})` : n} | ${p.toFixed(2)} % | ${t} |`)].join('\n');
writeFileSync(path.join(B, 'ecarts.md'), md);
console.log(`\n${noms.length} captures, ${hors.length} au-dessus de ${seuil} % : ${hors.slice(0, 15).map(([n, p]) => `${n} ${p.toFixed(1)} %`).join(', ') || 'aucune'}`);
