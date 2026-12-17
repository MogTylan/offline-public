// Télécharge les articles de tools/wikimed-articles.json et tools/autonomie-articles.json depuis fr.wikipedia.org,
// les convertit en Markdown et écrit content/med/<id>.md + content/med/index.json.
// Les corrections sourcées de tools/wikimed-edits.json sont appliquées au passage.
// À lancer à la main : node tools/fetch-wikimed.mjs (réseau requis seulement pour les articles absents du cache)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const list = JSON.parse(readFileSync(join(root, 'tools', 'wikimed-articles.json'), 'utf8'));
// Encyclopédie de l'autonomie : mêmes articles Wikipédia, catégories marquées « auto » dans l'index.
const auto = JSON.parse(readFileSync(join(root, 'tools', 'autonomie-articles.json'), 'utf8'));
const edits = JSON.parse(readFileSync(join(root, 'tools', 'wikimed-edits.json'), 'utf8'));
// Dates de relecture des fiches relues à la main ({ "Brûlure": "2026-11-12" }), affichées en tête de fiche.
const relu = JSON.parse(readFileSync(join(root, 'tools', 'wikimed-relu.json'), 'utf8'));
const outDir = join(root, 'content', 'med');
const API = 'https://fr.wikipedia.org/w/api.php';
const UA = 'ManuelSurvie/1.2 (application hors ligne)';

// Sections sans intérêt hors ligne.
const DROP = /^(notes?|références|notes et références|sources|bibliographie|voir aussi|articles? connexes|liens? externes|liens internes|annexes|galerie|filmographie|lectures complémentaires|pour approfondir|dans la culture.*|culture populaire|dans les arts|dans la fiction|arts et culture|littérature|cinéma|iconographie|vidéographie)$/i;

const slug = s => 'm-' + s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const display = a => a.n || a.w.replace(/\s*\([^)]*\)$/, '');

function decode(s) {
  return s
    .replace(/&nbsp;|&#160;|&#xa0;/gi, ' ')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (m, n) => [38, 60, 62].includes(+n) ? m : String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => [38, 60, 62].includes(parseInt(n, 16)) ? m : String.fromCodePoint(parseInt(n, 16)));
}
const escMd = s => s.replace(/([\\`*_[\]])/g, '\\$1');
const escLine = s => s.replace(/^(\s*)([#>|+-]|\d+[.)])/, '$1\\$2');

// Convertit le HTML simplifié de TextExtracts (p, h2-h6, ul/ol/li, dl, b, i) en blocs.
function toBlocks(html) {
  const blocks = [];
  const lists = [];
  let buf = '', heading = 0, skip = 0;
  const flushText = () => { const t = buf.replace(/\s+/g, ' ').trim(); buf = ''; return t; };
  const flush = () => {
    const t = flushText();
    if (!t) return;
    if (lists.length) {
      const depth = lists.length - 1;
      blocks.push({ type: 'li', text: '  '.repeat(depth) + (lists[depth] === 'ol' ? '1. ' : '- ') + t });
    } else blocks.push({ type: 'p', text: escLine(t) });
  };
  for (const m of html.matchAll(/<(\/?)([a-z0-9]+)[^>]*>|([^<]+)/gi)) {
    const [, close, rawTag, text] = m;
    if (text !== undefined) { if (!skip) buf += escMd(decode(text)); continue; }
    const tag = rawTag.toLowerCase();
    if (['table', 'style', 'script', 'figure'].includes(tag)) { skip += close ? -1 : 1; continue; }
    if (skip) continue;
    if (/^h[2-6]$/.test(tag)) {
      if (!close) { flush(); heading = Math.min(+tag[1], 4); }
      else { const t = flushText(); if (t) blocks.push({ type: 'h', level: heading, text: t }); heading = 0; }
    } else if (tag === 'p' || tag === 'dd' || tag === 'div') flush();
    else if (tag === 'dt') { if (!close) flush(); else { const t = flushText(); if (t) blocks.push({ type: 'p', text: `**${t}**` }); } }
    else if (tag === 'ul' || tag === 'ol') { flush(); if (close) lists.pop(); else lists.push(tag); if (!lists.length) blocks.push({ type: 'end' }); }
    else if (tag === 'li') flush();
    else if (tag === 'br') buf += ' ';
    else if (tag === 'b' || tag === 'strong') buf = close ? buf.replace(/(\s*)$/, '**$1') : buf + '**';
    else if (tag === 'i' || tag === 'em') buf = close ? buf.replace(/(\s*)$/, '*$1') : buf + '*';
  }
  flush();
  return blocks;
}

function toMarkdown(blocks) {
  // Retire les sections listées dans DROP (avec leurs sous-sections), puis les titres vides.
  const kept = [];
  let dropLevel = 0;
  for (const b of blocks) {
    if (b.type === 'h') {
      if (dropLevel && b.level > dropLevel) continue;
      dropLevel = DROP.test(b.text.replace(/\\/g, '').trim()) ? b.level : 0;
    }
    if (!dropLevel) kept.push(b);
  }
  const clean = kept.filter((b, i) => {
    if (b.type !== 'h') return true;
    const next = kept.slice(i + 1).find(x => x.type !== 'end');
    return next && !(next.type === 'h' && next.level <= b.level);
  });
  let md = '', prev = null;
  for (const b of clean) {
    if (b.type === 'end') { prev = null; continue; }
    if (b.type === 'li') md += (prev === 'li' ? '\n' : '\n\n') + b.text;
    else if (b.type === 'h') md += '\n\n' + '#'.repeat(b.level) + ' ' + b.text;
    else md += '\n\n' + b.text;
    prev = b.type;
  }
  return md.replace(/\*\*\s*\*\*|(?<!\*)\*\s*\*(?!\*)/g, '').trim() + '\n';
}

// Les réponses brutes sont gardées dans tools/wikimed-cache/ : relancer le script après
// une correction ne refait aucune requête. Supprimer le cache pour reprendre une version récente.
const cacheDir = join(root, 'tools', 'wikimed-cache');
async function fetchArticle(title) {
  const cache = join(cacheDir, slug(title) + '.json');
  try { return JSON.parse(readFileSync(cache, 'utf8')); } catch {}
  const url = `${API}?action=query&format=json&formatversion=2&redirects=1&prop=extracts|revisions&rvprop=ids|timestamp&titles=${encodeURIComponent(title)}`;
  for (let attempt = 0; attempt < 6; attempt++) {
    await new Promise(res => setTimeout(res, 3000));
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    if (r.ok) {
      const p = (await r.json()).query.pages[0];
      if (p.missing) throw new Error(`Article introuvable : ${title}`);
      const a = { title: p.title, html: p.extract, rev: p.revisions[0].revid, ts: p.revisions[0].timestamp };
      writeFileSync(cache, JSON.stringify(a));
      return a;
    }
    // Limite de débit de Wikipédia : on attend ce qu'elle demande, ou de plus en plus longtemps.
    const wait = (+r.headers.get('retry-after') || 30 * 2 ** attempt) * 1000;
    console.log(`  ${r.status}, nouvel essai dans ${wait / 1000} s`);
    await new Promise(res => setTimeout(res, wait));
  }
  throw new Error(`Échec du téléchargement : ${title}`);
}

mkdirSync(outDir, { recursive: true });
mkdirSync(cacheDir, { recursive: true });
for (const f of readdirSync(outDir)) rmSync(join(outDir, f));
const index = { cats: [], art: {} };
const unused = new Set(Object.keys(edits));
const unrelu = new Set(Object.keys(relu));
const cats = [...Object.entries(list).map(([c, l]) => [c, l, '']), ...Object.entries(auto).map(([c, l]) => [c, l, 'auto'])];
for (const [cat, arts, enc] of cats) {
  const ids = [];
  for (const a of arts) {
    const name = display(a), id = slug(name);
    if (index.art[id]) throw new Error(`Article en double : ${name}`);
    const { title, html, rev, ts } = await fetchArticle(a.w);
    let md = toMarkdown(toBlocks(html));
    let mod = false;
    for (const e of edits[name] || []) {
      if (!md.includes(e.find)) throw new Error(`${name} : passage à corriger introuvable : ${e.find.slice(0, 60)}`);
      md = md.replace(e.find, e.replace);
      mod = true;
    }
    unused.delete(name);
    writeFileSync(join(outDir, id + '.md'), md);
    const [y, mo, d] = ts.slice(0, 10).split('-');
    index.art[id] = { t: name, w: title, rev, date: `${d}/${mo}/${y}`, mod, cat, k: a.k, x: a.x || [], ...(relu[name] ? { relu: relu[name].split('-').reverse().join('/') } : {}) };
    unrelu.delete(name);
    ids.push(id);
    console.log(`${id}\t${title}\t${rev}\t${md.length}`);
  }
  index.cats.push(enc ? [cat, ids, enc] : [cat, ids]);
}
if (unrelu.size) throw new Error(`Dates de relecture pour des articles absents : ${[...unrelu].join(', ')}`);
if (unused.size) throw new Error(`Corrections pour des articles absents : ${[...unused].join(', ')}`);
writeFileSync(join(outDir, 'index.json'), JSON.stringify(index, null, 1) + '\n');
console.log(`${Object.keys(index.art).length} articles -> ${outDir}`);
