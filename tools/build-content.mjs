// Regroupe les chapitres Markdown de content/fr et les articles de content/med dans www/content.js,
// pour que l'app les lise sans réseau ni accès fichier (file:// bloque fetch).
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'content', 'fr');
const med = join(root, 'content', 'med');
const out = join(root, 'app', 'src', 'main', 'assets', 'www', 'content.js');

const content = {};
for (const f of readdirSync(src).filter(f => f.endsWith('.md')).sort()) {
  content[f.slice(0, -3)] = readFileSync(join(src, f), 'utf8');
}
const chapters = Object.keys(content).length;

let index = { cats: [], art: {} };
if (existsSync(join(med, 'index.json'))) {
  index = JSON.parse(readFileSync(join(med, 'index.json'), 'utf8'));
  for (const id of Object.keys(index.art)) content[id] = readFileSync(join(med, id + '.md'), 'utf8');
}
// Chaque outil du menu Outils doit avoir sa partie « ### <libellé> » dans le mode d'emploi (bouton ?).
const appJs = readFileSync(join(root, 'app', 'src', 'main', 'assets', 'www', 'app.js'), 'utf8');
// Erreur de syntaxe dans app.js : toute l'app serait vide, on s'arrête tout de suite.
new Function(appJs);
new Function(readFileSync(join(root, 'app', 'src', 'main', 'assets', 'www', 'donnees.js'), 'utf8'));
const list = appJs.slice(appJs.indexOf('const TOOL_LIST'), appJs.indexOf('];', appJs.indexOf('const TOOL_LIST')));
const labels = [...list.matchAll(/\['#\/[^']+', '[^']+', (?:'((?:[^'\\]|\\.)*)'|(\w+))\]/g)]
  .map(m => m[1] != null ? m[1].replace(/\\'/g, "'") : (appJs.match(new RegExp(`const ${m[2]} = '([^']+)'`)) || [])[1]);
const heads = new Set((content.Guide || '').split('\n').filter(l => /^#{2,3} /.test(l)).map(l => l.replace(/^#+ /, '').trim()));
const missing = labels.filter(l => !heads.has(l));
if (missing.length) console.warn(`Mode d'emploi : outils sans partie dans Guide.md : ${missing.join(', ')}`);

// Chaque application conseillée (APPS) doit être déclarée dans <queries> du manifeste, sinon Android 11 et plus
// la cache à Offline, qui la croit absente même installée (oubli de la version 1.28).
const manifest = readFileSync(join(root, 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
const appsBlock = appJs.slice(appJs.indexOf('const APPS = ['), appJs.indexOf('];', appJs.indexOf('const APPS = [')));
const pkgs = [...appsBlock.matchAll(/'([a-z][\w]*(?:\.[\w]+)+)'/gi)].map(m => m[1]);
const hidden = pkgs.filter(p => !manifest.includes(`<package android:name="${p}" />`));
if (hidden.length) throw new Error(`Applications absentes de <queries> dans AndroidManifest.xml : ${hidden.join(', ')}`);

// Version affichée en bas du menu, reprise de app/build.gradle.
const version = (readFileSync(join(root, 'app', 'build.gradle'), 'utf8').match(/versionName '([^']+)'/) || [])[1] || '';
// Numéro de version dans les fiches ({{VERSION}}, Crédits) : toujours celui de build.gradle.
for (const k of Object.keys(content)) content[k] = content[k].replaceAll('{{VERSION}}', version);
writeFileSync(out, `window.CONTENT = ${JSON.stringify(content)};\nwindow.MED = ${JSON.stringify(index)};\nwindow.VERSION = ${JSON.stringify(version)};\n`);
console.log(`${chapters} chapitres, ${Object.keys(index.art).length} articles -> ${out}`);
// Livres EPUB (manuel, encyclopédie, mode d'emploi), à partir du content.js qui vient d'être écrit.
await import('./build-epub.mjs');
