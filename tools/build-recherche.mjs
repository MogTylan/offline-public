// Index de recherche hors ligne d'un département : noms du Plan IGN et Base Adresse Nationale.
// Usage : node tools/build-recherche.mjs 38 chemin/38-plan.otiles chemin/adresses-38.csv.gz dossier-de-sortie
// Sortie : 38-lieux.otiles et 38-adresses.otiles, une seule entrée compressée, du texte tabulé lu par Cartes.java.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';

const [code, planF, banF, out] = process.argv.slice(2);
const norme = s => s.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();
const propre = s => s.replace(/[\t\r\n]+/g, ' ').trim();

function vi(b, s) { let r = 0, m = 1; for (;;) { const c = b[s.p++]; r += (c & 127) * m; if (c < 128) return r; m *= 128; } }
function champs(b, de, a, f) {
  const s = { p: de };
  while (s.p < a) {
    const t = vi(b, s), w = t & 7;
    if (w === 2) { const l = vi(b, s); f(t >> 3, s.p, s.p + l); s.p += l; }
    else if (w === 0) f(t >> 3, vi(b, s), -1);
    else s.p += w === 5 ? 4 : 8;
  }
}
const RANG = { toponyme_localite_ponc: 0, toponyme_oro_ponc: 1, toponyme_hydro_ponc: 2, toponyme_hydro_lin: 2, toponyme_ocs_ponc: 3, toponyme_bati_ponc: 4 };

function ecrit(nom, texte) {
  const gz = gzipSync(Buffer.from(texte, 'utf8'), { level: 9 });
  const h = Buffer.alloc(36);
  h.write('OTIL', 0, 'latin1');
  h.writeUInt32BE(1, 4); h.writeUInt32BE(1, 8); h.writeUInt32BE(1, 12);
  h.writeBigUInt64BE(0n, 16); h.writeBigUInt64BE(36n, 24); h.writeUInt32BE(gz.length, 32);
  writeFileSync(`${out}/${code}-${nom}.otiles`, Buffer.concat([h, gz]));
  console.log(nom, texte.split('\n').length, 'lignes', (gz.length / 1e6).toFixed(2), 'Mo');
}

// Lieux : première position de chaque nom dans les tuiles du zoom 14 ; un même nom à moins de 5 km ne compte qu'une fois.
const f = readFileSync(planF), n = f.readUInt32BE(8), vus = new Map(), lieux = [];
for (let i = 0; i < n; i++) {
  const p = 16 + i * 20, k = f.readBigUInt64BE(p);
  if (Number(k >> 40n) !== 14) continue;
  const tx = Number((k >> 20n) & 0xFFFFFn), ty = Number(k & 0xFFFFFn), o = Number(f.readBigUInt64BE(p + 8));
  const b = gunzipSync(f.subarray(o, o + f.readUInt32BE(p + 16)));
  champs(b, 0, b.length, (no, a, e) => {
    if (no !== 3) return;
    let nom = '', ext = 4096; const cles = [], vals = [], feats = [];
    champs(b, a, e, (t, x, y) => {
      if (t === 1) nom = b.toString('utf8', x, y);
      else if (t === 3) cles.push(b.toString('utf8', x, y));
      else if (t === 4) { let v = ''; champs(b, x, y, (u, c, d) => { if (u === 1) v = b.toString('utf8', c, d); }); vals.push(v); }
      else if (t === 2) feats.push([x, y]);
      else if (t === 5 && y === -1) ext = x;
    });
    if (!(nom in RANG)) return;
    const iT = cles.indexOf('texte');
    for (const [x, y] of feats) {
      let txt = '', px = null;
      champs(b, x, y, (u, c, d) => {
        if (d === -1) return;
        const s = { p: c };
        if (u === 2) while (s.p < d) { const kk = vi(b, s), vv = vi(b, s); if (kk === iT) txt = propre(vals[vv] || ''); }
        if (u === 4) { vi(b, s); const dec = () => { const z = vi(b, s); return (z >> 1) ^ -(z & 1); }; px = [dec(), dec()]; }
      });
      if (txt.length < 2 || !px) continue;
      const xn = (tx + px[0] / ext) / 16384, yn = (ty + px[1] / ext) / 16384;
      const lon = xn * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * yn))) * 180 / Math.PI;
      const cle = norme(txt), l = vus.get(cle) || [];
      if (!cle || l.some(([a0, o0]) => Math.abs(a0 - lat) < 0.05 && Math.abs(o0 - lon) < 0.07)) continue;
      l.push([lat, lon]); vus.set(cle, l);
      lieux.push([cle, txt, lat.toFixed(5), lon.toFixed(5), RANG[nom]]);
    }
  });
}
lieux.sort((a, b) => a[4] - b[4] || a[0].localeCompare(b[0]));
ecrit('lieux', lieux.map(l => l.join('\t')).join('\n'));

// Adresses : une ligne par voie, chaque numéro en écart de position par rapport au premier.
const voies = new Map(), lignes = gunzipSync(readFileSync(banF)).toString('utf8').split('\n');
const col = Object.fromEntries(lignes[0].split(';').map((c, i) => [c, i]));
for (let i = 1; i < lignes.length; i++) {
  const c = lignes[i].split(';');
  if (c.length < 14) continue;
  const voie = propre(c[col.nom_voie]), commune = propre(c[col.nom_commune]), cp = c[col.code_postal];
  const lat = Math.round(+c[col.lat] * 1e5), lon = Math.round(+c[col.lon] * 1e5);
  if (!voie || !lat) continue;
  const cle = `${commune}|${voie}|${cp}`;
  let v = voies.get(cle);
  if (!v) voies.set(cle, v = { voie, commune, cp, anc: propre(c[col.nom_ancienne_commune] || ''), lat, lon, n: [] });
  const num = +c[col.numero];
  if (num > 0 && num < 9999) v.n.push([num, c[col.rep].toLowerCase(), lat - v.lat, lon - v.lon]);
}
const adr = [...voies.values()].map(v => {
  v.n.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
  return [norme(`${v.voie} ${v.commune} ${v.anc} ${v.cp}`), v.voie, v.commune, v.cp, v.lat, v.lon, v.n.map(([a, r, x, y]) => `${a}${r},${x},${y}`).join(';')].join('\t');
});
ecrit('adresses', adr.join('\n'));
