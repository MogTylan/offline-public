// Données de l'outil Ciel : étoiles visibles à l'œil nu, tracés et noms des constellations.
// Source : d3-celestial (Olaf Frohn, licence BSD-3-Clause), d'après le catalogue Hipparcos (XHIP) et l'UAI.
// node tools/build-ciel.mjs → app/src/main/assets/www/ciel.js
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = 'https://raw.githubusercontent.com/ofrohn/d3-celestial/master/';
const MAG = 5.5;
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'app', 'src', 'main', 'assets', 'www', 'ciel.js');
const get = async f => { const r = await fetch(SRC + f); if (!r.ok) throw new Error(`${f} : ${r.status}`); return r.text(); };

// Noms français des étoiles les plus connues (numéro Hipparcos).
const NOMS = {
  32349: 'Sirius', 30438: 'Canopus', 69673: 'Arcturus', 91262: 'Véga', 24608: 'Capella', 24436: 'Rigel', 37279: 'Procyon',
  27989: 'Bételgeuse', 7588: 'Achernar', 68702: 'Hadar', 97649: 'Altaïr', 21421: 'Aldébaran', 65474: 'Spica', 80763: 'Antarès',
  37826: 'Pollux', 113368: 'Fomalhaut', 102098: 'Deneb', 49669: 'Régulus', 36850: 'Castor', 11767: 'Étoile Polaire',
  25336: 'Bellatrix', 25930: 'Mintaka', 26311: 'Alnilam', 26727: 'Alnitak', 27366: 'Saïph', 54061: 'Dubhe', 53910: 'Mérak',
  58001: 'Phecda', 59774: 'Megrez', 62956: 'Alioth', 65378: 'Mizar', 67301: 'Alkaïd', 3179: 'Schédar', 746: 'Caph',
  677: 'Alphératz', 9884: 'Hamal', 14576: 'Algol', 15863: 'Mirfak', 46390: 'Alphard', 57632: 'Dénébola', 72607: 'Kochab',
  86032: 'Rasalhague', 100453: 'Sadr', 113963: 'Markab', 1067: 'Algénib', 60718: 'Acrux', 71683: 'Rigil Kentaurus',
  33579: 'Adhara', 34444: 'Wezen', 109268: 'Alnaïr', 90185: 'Kaus Australis', 85927: 'Shaula',
};
const r2 = v => Math.round(v * 100) / 100;

const [stars, lines, cons, lic] = await Promise.all(['data/stars.6.json', 'data/constellations.lines.json', 'data/constellations.json', 'LICENSE'].map(get));
// Étoiles : [ascension droite, déclinaison, magnitude, indice de couleur B−V] à la suite ; noms par position dans la liste.
const st = JSON.parse(stars).features.filter(f => f.properties.mag <= MAG).sort((a, b) => a.properties.mag - b.properties.mag);
const flat = [], noms = {};
st.forEach((f, i) => {
  const [ra, dec] = f.geometry.coordinates;
  flat.push(r2((ra + 360) % 360), r2(dec), r2(f.properties.mag), r2(+f.properties.bv || 0.6));
  if (NOMS[f.id]) noms[i] = NOMS[f.id];
});
// Tracés : une liste de polylignes [ra, dec, ra, dec…].
const tr = JSON.parse(lines).features.flatMap(f => f.geometry.coordinates.map(l => l.flatMap(([ra, dec]) => [r2((ra + 360) % 360), r2(dec)])));
// Noms : [nom français, ra, dec] au centre de la constellation.
const nc = JSON.parse(cons).features.map(f => [f.properties.fr, r2((f.geometry.coordinates[0] + 360) % 360), r2(f.geometry.coordinates[1])]);

const head = `// Généré par tools/build-ciel.mjs : ne pas modifier à la main.\n// Données : d3-celestial, https://github.com/ofrohn/d3-celestial\n${lic.trim().split('\n').map(l => '// ' + l).join('\n').replace(/ +$/gm, '')}\n`;
writeFileSync(out, `${head}window.CIEL = ${JSON.stringify({ stars: flat, noms, lines: tr, cons: nc })};\n`);
console.log(`${st.length} étoiles, ${Object.keys(noms).length} noms, ${tr.length} tracés, ${nc.length} constellations → ${out}`);
