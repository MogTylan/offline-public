// Serveur local pour tester l'app web dans un navigateur : node tools/serve.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const www = fileURLToPath(new URL('../app/src/main/assets/www/', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const port = Number(process.env.PORT) || 8377;

createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([\\/]\.\.)+/, '');
  try {
    // Le test de démarrage (tools/test-demarrage.js) est servi à part : il ne fait pas partie de l'app.
    // Réponses enregistrées des services publics (tools/fixtures), pour les ponts simulés du test.
    const fix = path.match(/^[\\/]fixtures[\\/]([\w.]+)$/);
    const file = fix ? fileURLToPath(new URL('fixtures/' + fix[1], import.meta.url))
      : /^[\\/]test-demarrage\.js$/.test(path) ? fileURLToPath(new URL('test-demarrage.js', import.meta.url))
      : join(www, path.endsWith('/') || path === '\\' ? 'index.html' : path);
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': (types[extname(path)] || 'text/html') + '; charset=utf-8' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(port, () => console.log(`http://localhost:${port}`));
