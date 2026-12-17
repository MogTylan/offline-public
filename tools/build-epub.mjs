// Livres EPUB d'Offline (app/src/main/assets/www/epub/) : encyclopédie de survie, encyclopédies médicale et de l'autonomie, mode d'emploi.
// Usage : node tools/build-epub.mjs (après tools/build-content.mjs, qui produit content.js).
// Le texte vient de content.js, mis en forme par md.js comme dans l'application ; les liens vers d'autres
// chapitres du même livre restent cliquables, les liens vers les outils d'Offline deviennent du texte.
// EPUB 3, zip écrit ici sans dépendance (fichier « mimetype » en premier, non compressé).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { tmpdir } from 'node:os';
import zlib from 'node:zlib';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const www = path.join(root, 'app/src/main/assets/www');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(readFileSync(path.join(www, 'content.js'), 'utf8'), sandbox);
vm.runInContext(readFileSync(path.join(www, 'md.js'), 'utf8') + '\nwindow.MD = MD;', sandbox);
const { CONTENT, MED, VERSION, MD } = sandbox.window;
const appJs = readFileSync(path.join(www, 'app.js'), 'utf8');
const GROUPS = vm.runInNewContext('(' + appJs.match(/const GROUPS = (\[[\s\S]*?\n\]);/)[1] + ')');

const ENT = { nbsp: 160, laquo: 171, raquo: 187, eacute: 233, egrave: 232, agrave: 224, ccedil: 231, ecirc: 234, ocirc: 244, ucirc: 251, icirc: 238,
  rsquo: 8217, lsquo: 8216, ldquo: 8220, rdquo: 8221, hellip: 8230, ndash: 8211, mdash: 8212, deg: 176, times: 215, middot: 183, copy: 169, eur: 8364, euro: 8364,
  shy: 173, thinsp: 8201, frac12: 189, frac14: 188, frac34: 190, plusmn: 177, micro: 181, sup2: 178, sup3: 179, rarr: 8594, larr: 8592, le: 8804, ge: 8805 };
// HTML produit par md.js et HTML brut du contenu → XHTML bien formé.
function xhtml(h) {
  return h
    .replace(/&([a-zA-Z][a-zA-Z0-9]*);/g, (m, n) => ['amp', 'lt', 'gt', 'quot', 'apos'].includes(n) ? m : ENT[n.toLowerCase()] ? `&#${ENT[n.toLowerCase()]};` : '')
    .replace(/&(?![a-zA-Z]+;|#\d+;|#x[0-9a-fA-F]+;)/g, '&amp;')
    .replace(/<input[^>]*type="checkbox"[^>]*>/g, '☐ ')
    .replace(/<(br|hr|img|wbr|col)(\s[^>]*?)?\s*\/?>/g, (m, t, a = '') => `<${t}${a.replace(/\s+loading="[^"]*"/, '')} />`)
    // ***gras italique*** donne <strong><em>…</strong></em> : toléré par les navigateurs, pas par XML.
    .replace(/<strong><em>([\s\S]*?)<\/strong><\/em>/g, '<strong><em>$1</em></strong>')
    .replace(/<center>/g, '<div class="c">').replace(/<\/center>/g, '</div>')
    .replace(/<(\/?)font[^>]*>/g, '')
    .replace(/\s(data-[a-z-]+|onclick|target)="[^"]*"/g, '')
    .replace(/<a\s+href="#"[^>]*>([\s\S]*?)<\/a>/g, '$1');
}

function book({ id, title, uid, chapters, extra = '' }) {
  const images = new Set();
  const ids = new Set(chapters.map(c => c.id));
  const files = chapters.map(c => {
    const ctx = {
      link: (t, href) => {
        const m = href.match(/^#\/c\/([^?]+)/);
        if (m && ids.has(m[1])) return `<a href="${m[1]}.xhtml">${t}</a>`;
        if (/^https?:\/\//.test(href)) return `<a href="${href.replace(/&/g, '&amp;')}">${t}</a>`;
        if (CONTENT[href] && ids.has(href)) return `<a href="${href}.xhtml">${t}</a>`;
        return t;
      },
      img: src => { const n = src.replace(/^.*\//, ''); images.add(n); return 'img/' + n; },
      task: () => '',
    };
    const body = xhtml(MD.render(c.md, ctx)) + (c.foot ? xhtml(c.foot) : '');
    return [c.id + '.xhtml', `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="fr" lang="fr">
<head><meta charset="utf-8" /><title>${esc(c.title)}</title><link rel="stylesheet" href="style.css" /></head>
<body><h1>${esc(c.title)}</h1>
${body}
</body></html>`];
  });
  const groups = [];
  for (const c of chapters) { const g = groups.find(x => x[0] === c.group); g ? g[1].push(c) : groups.push([c.group, [c]]); }
  const nav = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="fr" lang="fr">
<head><meta charset="utf-8" /><title>Sommaire</title><link rel="stylesheet" href="style.css" /></head>
<body><nav epub:type="toc" id="toc"><h1>Sommaire</h1><ol>
${groups.map(([g, cs]) => g ? `<li><span>${esc(g)}</span><ol>${cs.map(c => `<li><a href="${c.id}.xhtml">${esc(c.title)}</a></li>`).join('')}</ol></li>` : cs.map(c => `<li><a href="${c.id}.xhtml">${esc(c.title)}</a></li>`).join('')).join('\n')}
</ol></nav></body></html>`;
  const imgFiles = [...images].filter(n => existsSync(path.join(www, 'img', n)));
  const mt = n => n.endsWith('.png') ? 'image/png' : n.endsWith('.webp') ? 'image/webp' : n.endsWith('.svg') ? 'image/svg+xml' : n.endsWith('.gif') ? 'image/gif' : 'image/jpeg';
  // Dates fixes : le livre ne change (et le dépôt ne grossit) que si son contenu change.
  const now = '2026-01-01T00:00:00Z';
  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="fr">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">urn:uuid:${uid}</dc:identifier><dc:title>${esc(title)}</dc:title><dc:language>fr</dc:language>
<dc:creator>Offline</dc:creator><dc:publisher>Offline ${esc(VERSION || '')}</dc:publisher><meta property="dcterms:modified">${now}</meta>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav" />
<item id="css" href="style.css" media-type="text/css" />
${files.map(([f], i) => `<item id="c${i}" href="${f}" media-type="application/xhtml+xml" />`).join('\n')}
${imgFiles.map((n, i) => `<item id="i${i}" href="img/${n}" media-type="${mt(n)}" />`).join('\n')}
</manifest>
<spine><itemref idref="nav" />${files.map((f, i) => `<itemref idref="c${i}" />`).join('')}</spine>
</package>`;
  const css = `body { font-family: serif; line-height: 1.5; margin: 0 4%; }
h1 { font-size: 1.6em; margin: 0.6em 0; } h2 { font-size: 1.3em; margin-top: 1.4em; } h3 { font-size: 1.1em; }
img { max-width: 100%; height: auto; display: block; margin: 0.8em auto; }
img[src^="img/guide-"] { max-width: 60%; border: 1px solid #ccc; }
blockquote { margin: 1em 0; padding: 0.4em 1em; border-left: 3px solid #999; }
table { border-collapse: collapse; width: 100%; } td, th { border: 1px solid #999; padding: 0.3em; vertical-align: top; }
.c { text-align: center; } .src { font-size: 0.85em; color: #555; }
nav ol { list-style: none; padding-left: 1em; } nav > ol { padding-left: 0; } nav span { font-weight: bold; }`;
  const entries = [
    ['mimetype', Buffer.from('application/epub+zip'), true],
    ['META-INF/container.xml', Buffer.from(`<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml" /></rootfiles></container>`)],
    ['OEBPS/content.opf', Buffer.from(opf)], ['OEBPS/nav.xhtml', Buffer.from(nav)], ['OEBPS/style.css', Buffer.from(css)],
    ...files.map(([f, t]) => ['OEBPS/' + f, Buffer.from(t)]),
    ...imgFiles.map(n => ['OEBPS/img/' + n, readFileSync(path.join(www, 'img', n)), true]),
  ];
  mkdirSync(path.join(www, 'epub'), { recursive: true });
  const out = path.join(www, 'epub', id + '.epub');
  writeFileSync(out, zip(entries));
  // Contrôle : chaque page doit être du XML bien formé (sinon les liseuses refusent le livre).
  return { out, files: files.length, images: imgFiles.length, xml: [['nav.xhtml', nav], ...files] };
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function zip(entries) {
  const parts = [], central = [];
  let off = 0;
  const dos = [0, (46 << 9) | (1 << 5) | 1];
  for (const [name, data, store] of entries) {
    const n = Buffer.from(name), crc = zlib.crc32(data) >>> 0;
    const body = store ? data : zlib.deflateRawSync(data, { level: 9 });
    const method = store ? 0 : 8;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(method, 8);
    h.writeUInt16LE(dos[0], 10); h.writeUInt16LE(dos[1], 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18);
    h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26); h.writeUInt16LE(0, 28);
    parts.push(h, n, body);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(method, 10);
    c.writeUInt16LE(dos[0], 12); c.writeUInt16LE(dos[1], 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    central.push(c, n);
    off += 30 + n.length + body.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10);
  e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}

const manual = GROUPS.filter(([g]) => g !== 'À propos').flatMap(([g, list]) => list.filter(([cid]) => CONTENT[cid]).map(([cid, t]) => ({ id: cid, title: t, group: g, md: CONTENT[cid] })));
const encArts = enc => MED.cats.filter(c => (c[2] || '') === enc).flatMap(([g, list]) => list.map(aid => { const a = MED.art[aid];
  return { id: aid, title: a.t, group: g, md: CONTENT[aid],
    foot: `<p class="src">Wikipédia · ${esc(a.w)} · version ${a.rev} du ${a.date} · CC BY-SA 4.0${a.mod ? ' · modifié' : ''}</p>` }; }));
const med = encArts(''), auto = encArts('auto');
const guide = [{ id: 'Guide', title: 'Mode d’emploi', group: '', md: CONTENT.Guide }, { id: 'Credits', title: 'Crédits et licence', group: '', md: CONTENT.Credits }];
const credits = { id: 'Credits', title: 'Crédits et licence', group: 'À propos', md: CONTENT.Credits };

const res = [
  book({ id: 'offline-encyclopedie-de-survie', title: 'Offline · Survie', uid: '6f1c2a40-0b7e-4c6e-9a1d-5a0f1e2b3c01', chapters: [...manual, credits] }),
  book({ id: 'offline-encyclopedie-medicale', title: 'Offline · Santé', uid: '6f1c2a40-0b7e-4c6e-9a1d-5a0f1e2b3c02', chapters: [...med, credits] }),
  book({ id: 'offline-encyclopedie-autonomie', title: 'Offline · Autonomie', uid: '6f1c2a40-0b7e-4c6e-9a1d-5a0f1e2b3c04', chapters: [...auto, credits] }),
  book({ id: 'offline-mode-d-emploi', title: 'Offline · Mode d’emploi', uid: '6f1c2a40-0b7e-4c6e-9a1d-5a0f1e2b3c03', chapters: guide }),
];
writeFileSync(path.join(tmpdir(), 'offline-epub-check.json'), JSON.stringify(res.flatMap(r => r.xml.map(([f, t]) => [path.basename(r.out) + '/' + f, t]))));
for (const r of res) console.log(`${path.basename(r.out)} : ${r.files} chapitres, ${r.images} images, ${Math.round(readFileSync(r.out).length / 1024)} Ko`);
