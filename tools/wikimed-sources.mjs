// Écrit sources/Encyclopedie.md à partir de content/med/index.json et tools/wikimed-edits.json.
// node tools/wikimed-sources.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const index = JSON.parse(readFileSync(join(root, 'content', 'med', 'index.json'), 'utf8'));
const edits = JSON.parse(readFileSync(join(root, 'tools', 'wikimed-edits.json'), 'utf8'));
const notes = readFileSync(join(root, 'tools', 'wikimed-notes.md'), 'utf8');
const url = (w, rev) => `https://fr.wikipedia.org/w/index.php?title=${encodeURIComponent(w.replace(/ /g, '_'))}&oldid=${rev}`;
const cell = s => s.replace(/\|/g, '\\|');

let md = `# Encyclopédies (médicale et autonomie)

Articles de Wikipédia en français, licence CC BY-SA 4.0. Auteurs : historique de chaque article (lien « version »).
Récupérés avec \`node tools/fetch-wikimed.mjs\` ; liens vers le manuel vérifiés avec \`node tools/wikimed-links.mjs\`.

## Articles

| Catégorie | Article | Titre Wikipédia | Version | Date | Modifié |
|---|---|---|---|---|---|
`;
for (const [cat, ids] of index.cats) for (const id of ids) {
  const a = index.art[id];
  md += `| ${cat} | ${a.t} | ${a.w} | [${a.rev}](${url(a.w, a.rev)}) | ${a.date} | ${a.mod ? 'oui' : ''} |\n`;
}
md += `
## Modifications

| Article | Passage | Changement | Sources |
|---|---|---|---|
`;
for (const [name, list] of Object.entries(edits)) for (const e of list) {
  md += `| ${name} | ${cell(e.find)} | ${cell(e.replace)} | ${cell(e.sources)} |\n`;
}
writeFileSync(join(root, 'sources', 'Encyclopedie.md'), md + '\n' + notes);
console.log('sources/Encyclopedie.md écrit');
