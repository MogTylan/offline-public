// Mesures d'audit de la refonte, sans dépendance : node tools/audit.mjs [dossier des captures, docs/refonte/captures/avant par défaut] [fichier écrit, docs/refonte/audit-mesures.md par défaut]
// Écrit docs/refonte/audit-mesures.md : contrastes WCAG des couleurs (clair et sombre), valeurs codées en dur dans style.css
// et app.js, mouvement et minuteries, et résumé de mesures.json (cibles tactiles, accessibilité, débordements) produit par
// node tools/captures.mjs --audit. À relancer après chaque lot pour comparer.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const www = path.join(root, 'app/src/main/assets/www');
const css = readFileSync(path.join(www, 'style.css'), 'utf8');
const app = readFileSync(path.join(www, 'app.js'), 'utf8');
const carte = readFileSync(path.join(www, 'carte.js'), 'utf8');
const capDir = path.resolve(root, process.argv[2] || 'docs/refonte/captures/avant');
const out = [];
const p = s => out.push(s);
const lineOf = (src, i) => src.slice(0, i).split('\n').length;

// ---------- Couleurs et contrastes ----------
const vars = block => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
const light = vars(css.match(/^:root\s*\{([\s\S]*?)\}/m)[1]);
const dark = { ...light, ...vars(css.match(/^:root\[data-theme="dark"\]\s*\{([\s\S]*?)\}/m)[1]) };
// Nuit rouge (lot 7) : choix volontaire, ses jetons complètent ceux du clair.
const nightM = css.match(/^:root\[data-theme="night"\]\s*\{([\s\S]*?)\}/m);
const night = nightM ? { ...light, ...vars(nightM[1]) } : null;
const hex = c => {
  c = c.replace('#', '');
  if (c.length === 3) c = [...c].map(x => x + x).join('');
  return [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16));
};
const lum = c => {
  const [r, g, b] = hex(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const verdict = (r, kind) => {
  if (kind === 'décoratif') return 'exempté';
  const min = kind === 'texte' ? 4.5 : kind === 'grand' ? 3 : 3;
  return r >= 7 ? 'AAA' : r >= min ? 'AA' : '**échec**';
};
// [libellé, avant-plan, arrière-plan, nature (texte, grand texte ≥ 18,66 px gras, composant), où]
const T = (t, k) => t[k] || k;
const pairs = t => [
  ['Texte', T(t, 'on-surface'), T(t, 'bg'), 'texte', 'body'],
  ['Texte sur surface', T(t, 'on-surface'), T(t, 'surface'), 'texte', 'cartes, barre'],
  ['Texte sur citation', T(t, 'on-surface'), T(t, 'surface-2'), 'texte', 'blockquote'],
  ['Texte surligné', T(t, 'on-surface'), T(t, 'mark'), 'texte', 'résultats de recherche'],
  ['Atténué sur fond', T(t, 'on-surface-var'), T(t, 'bg'), 'texte', 'légendes, dates'],
  ['Atténué sur surface', T(t, 'on-surface-var'), T(t, 'surface'), 'texte', 'cartes'],
  ['Atténué sur citation', T(t, 'on-surface-var'), T(t, 'surface-2'), 'texte', ''],
  ['Accent sur fond', T(t, 'primary'), T(t, 'bg'), 'texte', 'liens'],
  ['Accent sur surface', T(t, 'primary'), T(t, 'surface'), 'texte', 'boutons contour'],
  ['Accent sur accent doux', T(t, 'primary'), T(t, 'primary-cont'), 'texte', 'tuiles, puces'],
  ['Guide sur fond', T(t, 'info'), T(t, 'bg'), 'texte', 'mode d’emploi'],
  ['Surface sur accent', T(t, 'surface'), T(t, 'primary'), 'texte', '.btn.solid'],
  ['Contour sur fond', T(t, 'outline'), T(t, 'bg'), 'composant', 'bordures (champs, cartes, onglets)'],
  ['Contour sur surface', T(t, 'outline'), T(t, 'surface'), 'composant', ''],
  ['Filet sur fond', T(t, 'outline-var'), T(t, 'bg'), 'décoratif', 'séparateurs (exemptés)'],
  ['Filet sur surface', T(t, 'outline-var'), T(t, 'surface'), 'décoratif', ''],
].filter(([, fg]) => fg && fg.startsWith('#'));
const fixed = [
  // [usage, jeton ou couleur d'avant-plan, jeton ou couleur de fond, nature, où]
  ['Vert d’état (GPS, réseau)', 'ok', 'surface', 'composant', '.icon.gps, .icon.net'],
  ['Rouge hors ligne', 'danger', 'surface', 'composant', '.icon.net.off'],
  ['Orange « en cours » (GPS, synchro)', 'state-busy', 'surface', 'composant', '.icon.gps.search, .icon.refresh.part'],
  ['Pastille attention', 'lv1-text', 'surface', 'texte', '.stat.warn'],
  ['SOS (barre)', 'on-color', 'sos', 'texte', '.bar .icon.sos'],
  ['112 (Urgence)', 'on-color', 'sos', 'grand', '.urg-call.main'],
  ['15/17/18', 'on-sos-cont', 'sos-cont', 'grand', '.urg-call'],
  ['Marque « fait » (Synchronisation)', 'on-color', 'ok-strong', 'texte', '.rrow.ok .rmark'],
  ['Marque « en attente » (Synchronisation)', 'on-lv', 'lv1-text', 'texte', '.rrow.wait .rmark'],
];
const LV = { 0: 'vert', 1: 'jaune', 2: 'orange', 3: 'rouge', na: 'sans donnée', i: 'information' };
const LVC = { 0: 'ok', 1: 'warn', 2: 'alert', 3: 'danger', na: 'na', i: 'info-lv' };
const col = (t, k) => { let v = t[k] || k; for (let n = 0; n < 4 && v.startsWith('var('); n++) v = t[v.slice(6, -1)] || v; return v === '#fff' ? '#ffffff' : v; };

p('# Mesures d’audit (générées)\n');
p(`> Produit par \`node tools/audit.mjs\` le ${new Date().toLocaleDateString('fr-FR')}. Ne pas modifier à la main : relancer le script.\n`);
p('## 1. Contrastes WCAG 2.2\n');
p('Seuils : texte 4,5:1 (AA), grand texte et composants 3:1 (AA), 7:1 (AAA, repère retenu pour la lecture en plein soleil).\n');
for (const [name, t] of [['Clair', light], ['Sombre', dark], ...(night ? [['Nuit rouge', night]] : [])]) {
  p(`### Variables, thème ${name.toLowerCase()}\n`);
  p('| Paire | Avant-plan | Fond | Ratio | Nature | Résultat | Où |\n|---|---|---|---|---|---|---|');
  for (const [l, fg, bg, k, w] of pairs(t)) { const r = ratio(fg, bg); p(`| ${l} | \`${fg}\` | \`${bg}\` | ${r.toFixed(2)} | ${k} | ${verdict(r, k)} | ${w} |`); }
  p('');
  p(`### Couleurs codées en dur, thème ${name.toLowerCase()}\n`);
  p('| Usage | Avant-plan | Fond | Ratio | Nature | Résultat | Où |\n|---|---|---|---|---|---|---|');
  for (const [l, fg0, bg0, k, w] of fixed) {
    const fg = col(t, fg0), bg = col(t, bg0); const r = ratio(fg, bg);
    p(`| ${l} | \`${fg}\` | \`${bg}\` | ${r.toFixed(2)} | ${k} | ${verdict(r, k)} | ${w} |`);
  }
  for (const [n, label] of Object.entries(LV)) {
    const bg = col(t, `lv${n}-soft`), tx = col(t, `lv${n}-text`), on = col(t, 'on-lv'), det = col(t, 'alert-detail');
    const r1 = ratio(tx, bg), r2 = ratio(on, tx), r3 = ratio(det, bg);
    p(`| Niveau ${label} : titre d’alerte | \`${tx}\` | \`${bg}\` | ${r1.toFixed(2)} | texte | ${verdict(r1, 'texte')} | .lvl-${n} .alert b |`);
    p(`| Niveau ${label} : détail d’alerte | \`${det}\` | \`${bg}\` | ${r3.toFixed(2)} | texte | ${verdict(r3, 'texte')} | .alert small |`);
    p(`| Niveau ${label} : pastille | \`${on}\` | \`${tx}\` | ${r2.toFixed(2)} | texte | ${verdict(r2, 'texte')} | .lvl-pill |`);
  }
  p('');
}
// Niveaux distinguables sans la couleur ? Écart de luminance entre niveaux voisins (en niveaux de gris).
p('### Niveaux de l’Observatoire en niveaux de gris\n');
p('Ratio de contraste entre deux niveaux voisins : sous 1,5, les deux couleurs se confondent pour un daltonien ou en plein soleil, et seul le texte les distingue.\n');
p('| Niveaux | Ratio |\n|---|---|');
for (const [a, b] of [[0, 1], [1, 2], [2, 3], [0, 3], [0, 2]]) p(`| ${LV[a]} / ${LV[b]} | ${ratio(col(light, LVC[a]), col(light, LVC[b])).toFixed(2)} |`);
p('');
p(`Fond sombre : \`${dark.bg}\` (luminance ${lum(dark.bg).toFixed(4)}). Un noir pur \`#000000\` éteint les pixels d’un écran OLED ; \`${dark.bg}\` les laisse allumés à faible intensité.\n`);

// ---------- Valeurs codées en dur ----------
p('## 2. Valeurs codées en dur\n');
const rootEnd = css.indexOf('}', css.indexOf(night ? '[data-theme="night"]' : '[data-theme="dark"]')) + 1;
const body = css.slice(rootEnd);
const count = (src, re, off = 0, base = src) => {
  const m = new Map();
  for (const x of src.matchAll(re)) { const k = x[1].toLowerCase(); if (!m.has(k)) m.set(k, []); m.get(k).push(lineOf(base, x.index + off)); }
  return [...m].sort((a, b) => b[1].length - a[1].length);
};
const table = (title, rows, max = 25) => {
  p(`### ${title}\n`);
  p(`${rows.length} valeurs distinctes, ${rows.reduce((s, [, l]) => s + l.length, 0)} occurrences.\n`);
  p('| Valeur | Occurrences | Lignes |\n|---|---|---|');
  for (const [v, l] of rows.slice(0, max)) p(`| \`${v}\` | ${l.length} | ${l.slice(0, 12).join(', ')}${l.length > 12 ? '…' : ''} |`);
  if (rows.length > max) p(`| … | ${rows.slice(max).reduce((s, [, l]) => s + l.length, 0)} | ${rows.length - max} autres valeurs |`);
  p('');
};
const colorRe = /(#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\))/g;
table('Couleurs dans style.css (hors variables de thème)', count(body, colorRe, rootEnd, css));
table('Tailles de police dans style.css', count(css, /font-size:\s*([^;}]+)/g));
table('Rayons dans style.css', count(css, /border-radius:\s*([^;}]+)/g), 15);
table('Espacements (padding, margin, gap) dans style.css', count(css, /(?:padding|margin|gap)(?:-\w+)?:\s*([^;}]+)/g), 20);
table('z-index dans style.css', count(css, /z-index:\s*([^;}]+)/g), 15);
table('Couleurs dans app.js', count(app, colorRe), 20);
const inl = [...app.matchAll(/style="([^"$]*)/g)];
p(`### Styles en ligne dans les gabarits de app.js\n\n${inl.length} attributs \`style="…"\`. Les plus fréquents :\n`);
p('| Style | Occurrences |\n|---|---|');
const inlC = {}; inl.forEach(m => { const k = m[1].trim().slice(0, 70); inlC[k] = (inlC[k] || 0) + 1; });
Object.entries(inlC).sort((a, b) => b[1] - a[1]).slice(0, 15).forEach(([k, n]) => p(`| \`${k.replace(/\|/g, '\\|')}\` | ${n} |`));
p('');
// Interface seulement : commentaires retirés. Les opérateurs de la calculatrice (× ÷ −) et le séparateur « › » d'un
// texte (liens croisés « Chapitre › partie ») sont du texte, pas des icônes.
const sansCommentaires = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1').replace(/<!--[\s\S]*?-->/g, '');
const html = readFileSync(path.join(www, 'index.html'), 'utf8');
const donnees = readFileSync(path.join(www, 'donnees.js'), 'utf8');
const ui = readFileSync(path.join(www, 'ui.js'), 'utf8');
const interfaceSrc = [app, carte, donnees, ui, html, css].map(sansCommentaires).join('\n').replace(/' › '/g, '');
const glyphs = {};
for (const g of ['☰', '‹', '›', '☆', '★', '⟳', '✕', '✎', '⇅', '↻', '↘', '↗', '◈', '▾', '▸', '↑', '↓', '✓', '⚠']) { const n = interfaceSrc.split(g).length - 1; if (n) glyphs[g] = n; }
p(`### Caractères utilisés comme icônes (interface : HTML, JS, CSS, hors commentaires)\n\n${Object.entries(glyphs).map(([g, n]) => `\`${g}\` ×${n}`).join(' · ') || 'Aucun.'}\n`);
p(`Emojis dans l’interface : ${(interfaceSrc.match(/\p{Extended_Pictographic}/gu) || []).filter(c => c !== '©').length} occurrences.\n`);

// ---------- Mouvement et énergie ----------
p('## 3. Mouvement et énergie\n');
const kf = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map(m => `${m[1]} (l. ${lineOf(css, m.index)})`);
const anims = [...css.matchAll(/animation:\s*([^;}]+)/g)].map(m => `\`${m[1].trim()}\` (l. ${lineOf(css, m.index)})`);
const trans = [...css.matchAll(/transition:\s*([^;}]+)/g)];
p(`- \`@keyframes\` : ${kf.length} — ${kf.join(', ')}`);
p(`- \`animation\` : ${anims.length} — ${anims.join(', ')}`);
p(`- \`transition\` : ${trans.length} déclarations`);
p(`- \`prefers-reduced-motion\` : ${/prefers-reduced-motion/.test(css + app) ? 'présent' : '**absent**'}`);
p(`- \`aria-live\` / \`role="status"\` / \`role="alert"\` dans app.js : ${(app.match(/aria-live|role=\\?["']?(status|alert)/g) || []).length}`);
for (const [n, src] of [['app.js', app], ['carte.js', carte]]) {
  const si = [...src.matchAll(/setInterval\(/g)].map(m => lineOf(src, m.index));
  const raf = [...src.matchAll(/requestAnimationFrame\(/g)].map(m => lineOf(src, m.index));
  p(`- ${n} : \`setInterval\` ×${si.length} (l. ${si.join(', ')}) · \`requestAnimationFrame\` ×${raf.length} (l. ${raf.join(', ') || '—'})`);
}
p('');

// ---------- Résumé des mesures dans la page ----------
const mfile = path.join(capDir, 'mesures.json');
if (existsSync(mfile)) {
  const M = JSON.parse(readFileSync(mfile, 'utf8'));
  p('## 4. Mesures dans la page (captures.mjs --audit)\n');
  p(`Relevé du ${new Date(M.date).toLocaleString('fr-FR')}, ${M.routes.length} cibles. Dimensions en px CSS (= dp sur Android).\n`);
  const P = M.formats['360x800--light'] || {};
  p('### Cibles tactiles, 360×800\n');
  p('Barre du haut et contenu visibles, hors liens dans un paragraphe de texte (exemptés par WCAG 2.5.8).\n');
  p('| Écran | Cibles | < 24 px | < 44 px | < 48 px | Plus petite | SOS visible | Hauteur page |\n|---|---|---|---|---|---|---|---|');
  const inline = t => /^a\.(kw|xref)|^a$/.test(t.el) && t.h < 30 && t.w > 30;
  const tally = {};
  for (const [name, m] of Object.entries(P)) {
    const ts = m.targets.filter(t => !inline(t) && t.zone !== 'hors écran');
    const sz = t => Math.min(t.w, t.h);
    const small = ts.filter(t => sz(t) < 48);
    small.forEach(t => { const k = t.el + (t.label ? ' « ' + t.label.slice(0, 20) + ' »' : ''); tally[k] = tally[k] || [0, sz(t), new Set()]; tally[k][0]++; tally[k][2].add(name); });
    const min = ts.reduce((a, t) => sz(t) < sz(a) ? t : a, ts[0] || { w: 0, h: 0, el: '' });
    p(`| ${name} | ${ts.length} | ${ts.filter(t => sz(t) < 24).length} | ${ts.filter(t => sz(t) < 44).length} | ${small.length} | ${min ? `${min.w}×${min.h} ${min.el.slice(0, 30)}` : ''} | ${m.sos.length ? `oui (${m.sos[0].w}×${m.sos[0].h})` : '**non**'} | ${m.pageH} |`);
  }
  p('');
  p('### Éléments sous 48 px les plus répandus\n');
  p('| Élément | Écrans | Plus petit côté |\n|---|---|---|');
  Object.entries(tally).sort((a, b) => b[1][2].size - a[1][2].size).slice(0, 25).forEach(([k, [, s, set]]) => p(`| \`${k.replace(/\|/g, '/')}\` | ${set.size} | ${s} |`));
  p('');
  p('### Zone du pouce (360×800, cibles visibles sans défiler)\n');
  p('| Écran | Haut | Milieu | Bas |\n|---|---|---|---|');
  for (const [name, m] of Object.entries(P)) {
    const z = k => m.targets.filter(t => t.zone === k).length;
    p(`| ${name} | ${z('haut')} | ${z('milieu')} | ${z('bas')} |`);
  }
  p('');
  p('### Débordements et textes coupés\n');
  p('| Format | Écran | Débordement horizontal | Éléments trop larges | Textes coupés |\n|---|---|---|---|---|');
  for (const [fmt, routes] of Object.entries(M.formats)) for (const [name, m] of Object.entries(routes)) {
    if (!m.overflow && !m.clipped.length) continue;
    p(`| ${fmt.replace('--light', '')} | ${name} | ${m.overflow ? '**oui**' : 'non'} | ${m.wide.join(', ').replace(/\|/g, '/')} | ${m.clipped.slice(0, 4).join(' ; ').replace(/\|/g, '/')} |`);
  }
  p('');
  p('### Petites polices (360×800)\n');
  p('| Écran | Plus petite police | Éléments de texte < 12 px |\n|---|---|---|');
  for (const [name, m] of Object.entries(P)) if (m.smallFonts) p(`| ${name} | ${m.minFont} px | ${m.smallFonts} |`);
  p('');
  p('### Arbre d’accessibilité (ce que lit TalkBack)\n');
  p('| Écran | Commandes sans nom | Titres | Régions annoncées (live) | Exemple sans nom |\n|---|---|---|---|---|');
  for (const [name, a] of Object.entries(M.ax)) p(`| ${name} | ${a.nameless.length} | ${a.headings.length} | ${a.lives} | ${(a.nameless[0]?.html || '').replace(/\|/g, '/').replace(/</g, '&lt;').slice(0, 90)} |`);
  p('');
  p('### Erreurs de console pendant le parcours\n');
  if (!M.erreurs.length) p('Aucune.\n');
  else { p('| Écran | Message |\n|---|---|'); M.erreurs.slice(0, 40).forEach(([r, e]) => p(`| ${r} | ${String(e).replace(/\|/g, '/').replace(/\n/g, ' ').slice(0, 160)} |`)); p(''); }
}

const sortie = path.resolve(root, process.argv[3] || 'docs/refonte/audit-mesures.md');
writeFileSync(sortie, out.join('\n'));
console.log(path.relative(root, sortie));
