// Annonces d'Offline (2.0.42) : ajoute, liste ou retire une annonce dans annonces.json du dépôt public
// technomade-pro/offline-public. Les téléphones relisent ce fichier toutes les 15 minutes (Annonces.java) et
// notifient une fois chaque annonce nouvelle et en cours. GitHub peut mettre 5 minutes à servir la nouvelle version.
//
//   node tools/annonce.mjs "Titre" "Texte" [--fin 2026-12-20] [--debut 2026-12-18T08:00] [--deps 83,06] [--lien "#/observatoire"] [--min 130]
//   node tools/annonce.mjs --liste
//   node tools/annonce.mjs --retirer <id>
import { execFileSync } from 'node:child_process';

const REPO = 'technomade-pro/offline-public', PATH = 'annonces.json';
const gh = (...a) => execFileSync('gh', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };

function lire() {
  try {
    const f = JSON.parse(gh('api', `repos/${REPO}/contents/${PATH}`));
    return { sha: f.sha, data: JSON.parse(Buffer.from(f.content, 'base64').toString('utf8')) };
  } catch { return { sha: null, data: { annonces: [] } }; }
}
function ecrire(sha, data, message) {
  const a = ['api', '-X', 'PUT', `repos/${REPO}/contents/${PATH}`, '-f', `message=${message}`,
    '-f', `content=${Buffer.from(JSON.stringify(data, null, 2) + '\n').toString('base64')}`];
  if (sha) a.push('-f', `sha=${sha}`);
  gh(...a);
}

const { sha, data } = lire();
if (args.includes('--liste')) {
  for (const a of data.annonces) console.log(`${a.id}  ${a.titre}  ${a.debut || ''}→${a.fin || ''}${a.deps ? '  dép. ' + a.deps.join(',') : ''}`);
  if (!data.annonces.length) console.log('Aucune annonce');
} else if (args.includes('--retirer')) {
  const id = opt('--retirer');
  data.annonces = data.annonces.filter(a => a.id !== id);
  ecrire(sha, data, `Annonce retirée : ${id}`);
  console.log(`Retirée : ${id}`);
} else if (args.includes('--init')) {
  if (!sha) ecrire(null, data, 'Annonces d\'Offline');
  console.log(sha ? 'Déjà présent' : 'annonces.json créé');
} else {
  const fin = opt('--fin'), debut = opt('--debut'), deps = opt('--deps'), lien = opt('--lien'), min = opt('--min');
  const [titre, texte] = args;
  if (!titre || !texte) { console.error('Usage : node tools/annonce.mjs "Titre" "Texte" [--fin AAAA-MM-JJ] [--debut …] [--deps 83,06] [--lien "#/…"] [--min versionCode]'); process.exit(1); }
  const now = new Date(), id = now.toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const a = { id, titre, texte };
  if (debut) a.debut = debut;
  if (fin) a.fin = fin;
  if (deps) a.deps = deps.split(',').map(s => s.trim()).filter(Boolean);
  if (lien) a.lien = lien;
  if (min) a.min = +min;
  // Les annonces terminées depuis plus de 30 jours sont retirées du fichier.
  const limite = new Date(now - 30 * 86400e3).toISOString().slice(0, 10);
  data.annonces = [a, ...data.annonces.filter(x => !x.fin || x.fin.slice(0, 10) >= limite)];
  ecrire(sha, data, `Annonce : ${titre}`);
  console.log(`Publiée : ${id} — ${titre}`);
}
