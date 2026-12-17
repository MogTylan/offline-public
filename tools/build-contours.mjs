// Contours simplifiés des départements, pour savoir hors ligne dans quel département on se trouve.
// Usage : node tools/build-contours.mjs 38=chemin/isere.geojson [41=chemin/autre.geojson …] [france=chemin/departements.geojson]
// Sortie : { code: [anneau, …] }, le plus grand d'abord (carteAnneaux dans carte.js lit aussi l'ancien format à un anneau).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const SORTIE = 'app/src/main/assets/www/carte/contours.js';
let TOLERANCE = 0.004; // degrés, soit environ 400 m

function simplifie(p) {
  const garde = new Uint8Array(p.length);
  garde[0] = garde[p.length - 1] = 1;
  const pile = [[0, p.length - 1]];
  while (pile.length) {
    const [a, b] = pile.pop();
    const [ax, ay] = p[a], dx = p[b][0] - ax, dy = p[b][1] - ay, l = dx * dx + dy * dy;
    let max = 0, ou = -1;
    for (let i = a + 1; i < b; i++) {
      const t = l ? Math.max(0, Math.min(1, ((p[i][0] - ax) * dx + (p[i][1] - ay) * dy) / l)) : 0;
      const d = Math.hypot(p[i][0] - ax - t * dx, p[i][1] - ay - t * dy);
      if (d > max) { max = d; ou = i; }
    }
    if (max > TOLERANCE) { garde[ou] = 1; pile.push([a, ou], [ou, b]); }
  }
  return p.filter((_, i) => garde[i]).map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]);
}

const FRANCE = 'app/src/main/assets/www/carte/france.js';
const contours = existsSync(SORTIE) ? JSON.parse(readFileSync(SORTIE, 'utf8').replace(/^const CARTE_CONTOURS = |;\s*$/g, '')) : {};
for (const arg of process.argv.slice(2)) {
  const [code, chemin] = arg.split('=');
  // france=chemin : les 96 départements, plus simplifiés, pour le fond de la carte. Polygones extérieurs seulement.
  if (code === 'france') {
    TOLERANCE = 0.01;
    const f = JSON.parse(readFileSync(chemin, 'utf8')).features.filter(x => x.properties.code.length === 2);
    const d = f.map(x => [x.properties.code, x.properties.nom, (x.geometry.type === 'Polygon' ? [x.geometry.coordinates[0]] : x.geometry.coordinates.map(c => c[0])).map(simplifie).filter(r => r.length > 3)]);
    d.sort((a, b) => a[0].localeCompare(b[0]));
    writeFileSync(FRANCE, `const CARTE_FRANCE = ${JSON.stringify(d)};\n`);
    console.log('France', d.length, 'départements');
    continue;
  }
  const g = JSON.parse(readFileSync(chemin, 'utf8')).geometry;
  const anneaux = g.type === 'Polygon' ? [g.coordinates[0]] : g.coordinates.map(c => c[0]);
  // Terre et îles (2.0.13) : les anneaux de plus de 1 km² environ, sinon la carte d'une île serait masquée.
  const aire = r => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + (q[0] - p[0]) * (q[1] + p[1]); }, 0) / 2);
  contours[code] = anneaux.filter(r => aire(r) > 1.2e-4).sort((x, y) => aire(y) - aire(x)).map(simplifie).filter(r => r.length > 3);
  console.log(code, contours[code].length, 'anneau(x),', contours[code].reduce((s, r) => s + r.length, 0), 'points');
}
writeFileSync(SORTIE, `const CARTE_CONTOURS = ${JSON.stringify(contours)};\n`);
