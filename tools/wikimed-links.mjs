// Liste les liens que l'app crée du manuel vers l'encyclopédie (première apparition par partie),
// avec un extrait autour du mot, pour relire les faux positifs avant publication.
// node tools/wikimed-links.mjs > rapport.txt
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ctx = {};
vm.runInNewContext(readFileSync(join(root, 'app/src/main/assets/www/md.js'), 'utf8') + ';this.MD = MD;', ctx);
const { MD } = ctx;

const list = { ...JSON.parse(readFileSync(join(root, 'tools', 'wikimed-articles.json'), 'utf8')), ...JSON.parse(readFileSync(join(root, 'tools', 'autonomie-articles.json'), 'utf8')) };
const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/’/g, "'");
const TERMS = new Map(), EXCL = {};
for (const arts of Object.values(list)) for (const a of arts) {
  const n = a.n || a.w.replace(/\s*\([^)]*\)$/, '');
  for (const k of a.k) TERMS.set(fold(k), n);
  EXCL[n] = (a.x || []).map(fold);
}
const excluded = (folded, m, n) => EXCL[n].some(x => {
  const p = folded.indexOf(x, Math.max(0, m.index - x.length));
  return p !== -1 && p <= m.index && p + x.length >= m.index + m[0].length;
});
const RE = new RegExp('(?<![\\p{L}\\p{N}])(' + [...TERMS.keys()].sort((a, b) => b.length - a.length)
  .map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?:s|x)?(?![\\p{L}\\p{N}])', 'gu');

const counts = {};
for (const f of readdirSync(join(root, 'content', 'fr')).filter(f => f.endsWith('.md')).sort()) {
  const md = readFileSync(join(root, 'content', 'fr', f), 'utf8');
  let sec = '', buf = [];
  const flush = () => {
    const text = MD.plain(buf.join('\n')), folded = fold(text), seen = new Set();
    for (const m of folded.matchAll(RE)) {
      const art = TERMS.get(m[1]);
      if (seen.has(art) || excluded(folded, m, art)) continue;
      seen.add(art);
      counts[art] = (counts[art] || 0) + 1;
      const a = Math.max(0, m.index - 45), b = Math.min(text.length, m.index + m[0].length + 45);
      console.log(`${f.slice(0, -3)} › ${sec || '(début)'}\t${art}\t…${text.slice(a, m.index)}[${text.slice(m.index, m.index + m[0].length)}]${text.slice(m.index + m[0].length, b)}…`);
    }
    buf = [];
  };
  for (const line of md.split('\n')) {
    const h = line.replace(/^\s{0,3}(>\s?)*/, '').match(/^#{1,3}\s+(.*?)\s*#*\s*$/);
    if (h) { flush(); sec = MD.plain(h[1]).trim(); } else buf.push(line);
  }
  flush();
}
console.log('\n# Liens par article');
for (const arts of Object.values(list)) for (const a of arts) {
  const n = a.n || a.w.replace(/\s*\([^)]*\)$/, '');
  console.log(`${n}\t${counts[n] || 0}`);
}
