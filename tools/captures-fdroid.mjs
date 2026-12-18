// Captures de la fiche F-Droid (fastlane/metadata/android/fr-FR/images/phoneScreenshots), 1080 × 2096 comme celles d'origine.
// Usage : node tools/captures-fdroid.mjs [port du serveur tools/serve.mjs, 8377 par défaut] [noms des captures…]
// Même harnais que tools/captures.mjs : ponts Android simulés, réponses enregistrées des services, données d'exemple.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { root, sleep, ouvrirApp } from './harnais.mjs';

const args = process.argv.slice(2);
const port = args[0] || '8377';
const only = args.slice(1);
const out = path.join(root, 'fastlane/metadata/android/fr-FR/images/phoneScreenshots');
const { cdp, js, fermer } = await ouvrirApp({ port, debugPort: Number(process.env.CDP_PORT) || 9334 });
await cdp('Emulation.setDeviceMetricsOverride', { width: 360, height: 699, deviceScaleFactor: 3, mobile: true });
await sleep(800);
// Comme la fiche d'origine : batterie à 23 %, accès directs Lieux, Mes parcours, Risques, Carburants, Stock, Ciel, sans écran de démarrage.
await js(`(() => { const w = __w; w.Device.battery = () => 23; w.localStorage.setItem('home', JSON.stringify(['#/carte', '#/points', '#/risques', '#/carburants', '#/stock', '#/ciel']));
  w.document.querySelector('.boot-skip')?.click(); w.document.getElementById('boot')?.remove();
  w.document.head.insertAdjacentHTML('beforeend', '<style>::-webkit-scrollbar { display: none } .scroll-hint, .more-down { display: none !important }</style>'); w.eval('route()'); return 1; })()`);
await sleep(800);

// Prépare l'écran dans le cadre de l'app (w), puis capture.
const go = async (hash, prep = '') => {
  await js(`(async () => { const w = __w; w.document.querySelectorAll('.modal').forEach(m => m.remove()); w.location.hash = ${JSON.stringify(hash)};
    await new Promise(r => setTimeout(r, 900)); w.scrollTo(0, 0); ${prep}; return 1; })()`);
  await sleep(900);
};
const SHOTS = [
  ['1-accueil', '#/'],
  ['2-bibliotheque', '#/bibliotheque'],
  ['3-carte', '#/map', "await new Promise(r => setTimeout(r, 3500)); const b = w.document.querySelector('[aria-label*=\"ouches\"], .mlayers, #mlayers'); if (b) b.click(); await new Promise(r => setTimeout(r, 600))"],
  ['4-lieux', '#/carte', "w.eval('resDownload()'); await new Promise(r => setTimeout(r, 2500)); w.eval('route()'); await new Promise(r => setTimeout(r, 600)); const d = [...w.document.querySelectorAll('details')].find(x => /Secours/.test(x.querySelector('summary')?.textContent || '')); if (d) d.open = true"],
  ['5-outils-organiser', '#/outils', "const h = [...w.document.querySelectorAll('h2')].find(x => x.textContent === 'Mesurer'); if (h) { h.scrollIntoView(); w.scrollBy(0, -70); }"],
  ['6-outils', '#/outils', "w.scrollBy(0, 0)"],
];
for (const [name, hash, prep] of SHOTS) {
  if (only.length && !only.includes(name)) continue;
  await go(hash, prep);
  const r = await cdp('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 360, height: 2096 / 3, scale: 1 } });
  writeFileSync(path.join(out, `${name}.png`), Buffer.from(r.result.data, 'base64'));
  console.log(name);
}
await fermer();
