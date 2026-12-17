// Allège un fichier de carte vectoriel (.otiles) sans changer ce qui s'affiche.
// Usage : node tools/alleger-cartes.mjs <entrée.otiles> <style.json> <sortie.otiles>
//
// Pour chaque tuile, d'après le style de l'app (carte/plan.json ou carte/courbes.json) :
// - couches qu'aucune couche du style ne dessine à ce zoom : retirées ;
// - objets qu'aucun filtre du style ne retient à ce zoom : retirés ;
// - attributs que le style ne lit jamais : retirés ;
// - tracés simplifiés (Douglas-Peucker) sous le pixel : 4 unités de tuile jusqu'au zoom 13 (0,5 pixel au pire, juste
//   avant le zoom suivant), 1 unité au dernier zoom du fichier, affiché agrandi jusqu'au zoom 18 (1 pixel au zoom 18).
// Mesuré sur l'Isère : Plan 128,3 → 96 Mo, courbes 56,2 → 53,6 Mo.
// Les filtres du Plan IGN sont de l'ancienne forme (==, !=, in, all…), évalués ici ; une expression inconnue garde l'objet.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const TOL_BAS = 4, TOL_HAUT = 1;

// ----- Protobuf minimal (tuiles vectorielles Mapbox) -----
function varint(b, p) { let r = 0, s = 1, c; do { c = b[p.i++]; r += (c & 127) * s; s *= 128; } while (c & 128); return r; }
function champs(b) {
  const p = { i: 0 }, out = [];
  while (p.i < b.length) {
    const k = varint(b, p), f = Math.floor(k / 8), t = k & 7;
    if (t === 0) out.push([f, t, varint(b, p)]);
    else if (t === 2) { const l = varint(b, p); p.i += l; out.push([f, t, b.subarray(p.i - l, p.i)]); }
    else if (t === 5) { out.push([f, t, b.subarray(p.i, p.i + 4)]); p.i += 4; }
    else { out.push([f, t, b.subarray(p.i, p.i + 8)]); p.i += 8; }
  }
  return out;
}
const paquet = b => { const p = { i: 0 }, o = []; while (p.i < b.length) o.push(varint(b, p)); return o; };
const vi = n => { const o = []; while (n > 127) { o.push((n & 127) | 128); n = Math.floor(n / 128); } o.push(n); return Buffer.from(o); };
const champ = (f, t, v) => t === 0 ? Buffer.concat([vi(f * 8), vi(v)]) : t === 2 ? Buffer.concat([vi(f * 8 + 2), vi(v.length), v]) : Buffer.concat([vi(f * 8 + t), v]);
function valeur(b) {
  const [f, , v] = champs(b)[0];
  if (f === 1) return v.toString();
  if (f === 2) return v.readFloatLE(0);
  if (f === 3) return v.readDoubleLE(0);
  if (f === 6) return v % 2 ? -(v + 1) / 2 : v / 2;
  if (f === 7) return !!v;
  return v;
}

// ----- Filtres du style (ancienne forme) -----
const TYPES = [null, 'Point', 'LineString', 'Polygon'];
export function filtre(f, props, type) {
  if (!Array.isArray(f) || typeof f[0] !== 'string') return true;
  const [op, k, ...v] = f;
  if (op === 'all') return f.slice(1).every(x => filtre(x, props, type));
  if (op === 'any') return f.slice(1).some(x => filtre(x, props, type));
  if (op === 'none') return !f.slice(1).some(x => filtre(x, props, type));
  if (typeof k !== 'string') return true; // expression : gardée
  const val = k === '$type' ? TYPES[type] : props[k];
  switch (op) {
    case '==': return val === v[0];
    case '!=': return val !== v[0];
    case 'in': return v.includes(val);
    case '!in': return !v.includes(val);
    case 'has': return k in props;
    case '!has': return !(k in props);
    case '<': return typeof val === typeof v[0] && val < v[0];
    case '<=': return typeof val === typeof v[0] && val <= v[0];
    case '>': return typeof val === typeof v[0] && val > v[0];
    case '>=': return typeof val === typeof v[0] && val >= v[0];
    default: return true;
  }
}
function lireStyle(style) {
  const couches = style.layers.filter(l => l['source-layer']);
  // « importance » : lue par la couche des altitudes écrites sur les courbes, ajoutée par l'app (carteStyle, c-cotes).
  const cles = new Set(['importance']);
  const parcourt = v => {
    if (Array.isArray(v)) { if (typeof v[1] === 'string' && ['get', 'has', '!has', '==', '!=', 'in', '!in', '<', '>', '<=', '>='].includes(v[0])) cles.add(v[1]); v.forEach(parcourt); }
    else if (v && typeof v === 'object') Object.values(v).forEach(parcourt);
    else if (typeof v === 'string') (v.match(/\{([^}]+)\}/g) || []).forEach(x => cles.add(x.slice(1, -1)));
  };
  couches.forEach(l => { parcourt(l.filter); parcourt(l.layout); parcourt(l.paint); });
  const parSource = {};
  for (const l of couches) (parSource[l['source-layer']] ||= []).push({ min: l.minzoom ?? 0, max: l.maxzoom ?? 24, f: l.filter });
  return { cles, parSource };
}

// ----- Simplification des tracés -----
const zz = n => (n << 1) ^ (n >> 31), uz = n => (n >>> 1) ^ -(n & 1);
function dp(pts, t) {
  if (pts.length < 3 || t <= 0) return pts;
  const garde = new Uint8Array(pts.length); garde[0] = garde[pts.length - 1] = 1;
  const pile = [[0, pts.length - 1]];
  while (pile.length) {
    const [a, b] = pile.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    let max = 0, ou = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = pts[i];
      const d = L ? Math.abs(dy * x - dx * y + bx * ay - by * ax) / L : Math.hypot(x - ax, y - ay);
      if (d > max) { max = d; ou = i; }
    }
    if (max > t) { garde[ou] = 1; pile.push([a, ou], [ou, b]); }
  }
  return pts.filter((_, i) => garde[i]);
}
function simplifie(g, type, tol) {
  if (type === 1 || !tol) return g;
  const c = paquet(g), anneaux = [];
  let x = 0, y = 0, i = 0;
  while (i < c.length) {
    const cmd = c[i] & 7, n = c[i] >> 3; i++;
    if (cmd === 1) { for (let k = 0; k < n; k++) { x += uz(c[i]); y += uz(c[i + 1]); i += 2; anneaux.push([[x, y]]); } }
    else if (cmd === 2) for (let k = 0; k < n; k++) { x += uz(c[i]); y += uz(c[i + 1]); i += 2; anneaux[anneaux.length - 1].push([x, y]); }
    else if (cmd === 7) anneaux[anneaux.length - 1].ferme = true;
  }
  const out = []; x = 0; y = 0;
  for (const r of anneaux) {
    let s = dp(r, tol);
    if (type === 3 && s.length < 3) s = r; // une surface ne disparaît pas
    out.push(9, zz(s[0][0] - x), zz(s[0][1] - y)); [x, y] = s[0];
    if (s.length > 1) { out.push(((s.length - 1) << 3) | 2); for (const [px, py] of s.slice(1)) { out.push(zz(px - x), zz(py - y)); x = px; y = py; } }
    if (r.ferme) out.push(15);
  }
  return Buffer.concat(out.map(vi));
}

// ----- Une tuile -----
function allegeTuile(pb, z, zmax, { cles, parSource }) {
  const zr = z >= zmax ? [z, 24] : [z, z + 1], tol = z >= zmax ? TOL_HAUT : TOL_BAS;
  const out = [];
  for (const [f, t, lb] of champs(pb)) {
    if (f !== 3) { out.push(champ(f, t, lb)); continue; }
    const fs = champs(lb);
    const nom = fs.find(a => a[0] === 1)[2].toString();
    const regles = (parSource[nom] || []).filter(r => r.min < zr[1] && r.max > zr[0]);
    if (!regles.length) continue;
    const ks = fs.filter(a => a[0] === 3).map(a => a[2].toString());
    const vs = fs.filter(a => a[0] === 4).map(a => a[2]);
    const nk = [], nkI = new Map(), nv = [], nvI = new Map(), objets = [];
    for (const [g, , fb] of fs) {
      if (g !== 2) continue;
      const ff = champs(fb);
      const tg = ff.find(a => a[0] === 2), ty = ff.find(a => a[0] === 3), type = ty ? ty[2] : 0;
      const paires = tg ? paquet(tg[2]) : [];
      const props = {};
      for (let i = 0; i < paires.length; i += 2) props[ks[paires[i]]] = valeur(vs[paires[i + 1]]);
      if (!regles.some(r => filtre(r.f, props, type))) continue;
      const np = [];
      for (let i = 0; i < paires.length; i += 2) {
        const k = ks[paires[i]];
        if (!cles.has(k)) continue;
        if (!nkI.has(k)) { nkI.set(k, nk.length); nk.push(k); }
        const vb = vs[paires[i + 1]], vh = vb.toString('latin1');
        if (!nvI.has(vh)) { nvI.set(vh, nv.length); nv.push(vb); }
        np.push(nkI.get(k), nvI.get(vh));
      }
      const parts = [];
      for (const [h, t3, w] of ff) {
        if (h === 2) continue;
        parts.push(h === 4 ? champ(4, 2, simplifie(w, type, tol)) : champ(h, t3, w));
      }
      if (np.length) parts.push(champ(2, 2, Buffer.concat(np.map(vi))));
      objets.push(Buffer.concat(parts));
    }
    if (!objets.length) continue;
    const parts = fs.filter(a => ![2, 3, 4].includes(a[0])).map(a => champ(...a));
    objets.forEach(b => parts.push(champ(2, 2, b)));
    nk.forEach(k => parts.push(champ(3, 2, Buffer.from(k))));
    nv.forEach(v => parts.push(champ(4, 2, v)));
    out.push(champ(3, 2, Buffer.concat(parts)));
  }
  return Buffer.concat(out);
}

// ----- Fichier entier -----
export function allegerCartes(entree, stylePath, sortie) {
  const st = lireStyle(JSON.parse(readFileSync(stylePath, 'utf8')));
  const buf = readFileSync(entree), n = buf.readUInt32BE(8);
  if (buf.toString('latin1', 0, 4) !== 'OTIL' || !(buf.readUInt32BE(12) & 1)) throw new Error('fichier .otiles vectoriel attendu : ' + entree);
  const idx = [];
  let zmax = 0;
  for (let i = 0; i < n; i++) {
    const o = 16 + i * 20, k = buf.readBigUInt64BE(o);
    idx.push([k, Number(buf.readBigUInt64BE(o + 8)), buf.readUInt32BE(o + 16)]);
    zmax = Math.max(zmax, Number(k >> 40n));
  }
  const tuiles = [];
  for (const [k, off, len] of idx) {
    const pb = allegeTuile(gunzipSync(buf.subarray(off, off + len)), Number(k >> 40n), zmax, st);
    if (pb.length) tuiles.push([k, gzipSync(pb, { level: 9 })]);
  }
  const tete = Buffer.alloc(16), index = Buffer.alloc(tuiles.length * 20);
  tete.write('OTIL', 0, 'latin1'); tete.writeUInt32BE(1, 4); tete.writeUInt32BE(tuiles.length, 8); tete.writeUInt32BE(1, 12);
  let off = 16 + index.length;
  tuiles.forEach(([k, d], i) => { index.writeBigUInt64BE(k, i * 20); index.writeBigUInt64BE(BigInt(off), i * 20 + 8); index.writeUInt32BE(d.length, i * 20 + 16); off += d.length; });
  writeFileSync(sortie, Buffer.concat([tete, index, ...tuiles.map(t => t[1])]));
  return { avant: buf.length, apres: off };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [entree, style, sortie] = process.argv.slice(2);
  if (!entree || !style || !sortie) { console.error('Usage : alleger-cartes.mjs <entrée.otiles> <style.json> <sortie.otiles>'); process.exit(1); }
  const { avant, apres } = allegerCartes(entree, style, sortie);
  console.log(`${(avant / 1e6).toFixed(1)} Mo → ${(apres / 1e6).toFixed(1)} Mo (−${(100 * (1 - apres / avant)).toFixed(1)} %)`);
}
