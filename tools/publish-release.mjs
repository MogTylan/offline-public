// Publie l'APK d'un build GitHub Actions sur le dépôt public technomade-pro/offline-public, avec le code de cette version
// (F-Droid), puis met à jour version.json, que l'app lit au démarrage.
// node tools/publish-release.mjs <id du run GitHub Actions> [--sans-doc]
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdtempSync, readdirSync, renameSync, copyFileSync, rmSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const REPO = 'technomade-pro/offline-public';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = process.argv[2];
if (!run) throw new Error('Usage : node tools/publish-release.mjs <id du run> [--sans-doc]');
const noDoc = process.argv.includes('--sans-doc');

const gradle = readFileSync(join(root, 'app', 'build.gradle'), 'utf8');
const code = +gradle.match(/versionCode (\d+)/)[1];
const name = gradle.match(/versionName '([^']+)'/)[1];
// Notes de version : release-notes/<version>.txt, quelques lignes en « • … ». Obligatoires.
const notesFile = join(root, "release-notes", `${name}.txt`);
if (!existsSync(notesFile)) throw new Error(`Notes manquantes : release-notes/${name}.txt`);
// Fins de ligne Windows (core.autocrlf) ramenées à \n : l'application affiche les notes telles quelles.
const notes = readFileSync(notesFile, "utf8").replace(/\r\n/g, "\n").trim();

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' });

// Mode d'emploi : une version qui ajoute ou modifie un service doit mettre à jour content/fr/Guide.md.
// Comparaison avec le commit de la version précédente (« Version x.y » dans le message).
// --sans-doc : version sans changement visible (correction de bug).
if (!noDoc) {
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const prev = git('log', '--format=%H', '--grep=^Version ', '-n', '2').split('\n')[1];
  const changed = prev && git('diff', '--name-only', prev, 'HEAD', '--', 'content/fr/Guide.md');
  if (prev && !changed) throw new Error('Mode d\'emploi (content/fr/Guide.md) inchangé depuis la version précédente : mettez-le à jour, ou ajoutez --sans-doc pour une simple correction.');
}

// Bêta-testeurs : la pré-production porte déjà ce numéro ; sans versionCode plus grand, leur application ne
// proposerait pas la version publiée. Augmentez versionCode (pas versionName) avant le build à publier.
try {
  const pre = gh('release', 'view', 'preprod', '-R', REPO, '--json', 'name', '--jq', '.name').match(/\((\d+)\)/);
  if (pre && +pre[1] >= code) throw new Error(`versionCode ${code} déjà pris par la pré-production : passez-le à ${+pre[1] + 1} dans app/build.gradle, poussez, puis publiez ce build.`);
} catch (e) { if (/versionCode/.test(e.message)) throw e; }

const dir = mkdtempSync(join(tmpdir(), 'offline-'));
// APK : version brouillon « ci-<run> » du dépôt privé (CI depuis novembre 2026), sinon ancien artefact du run.
const brouillon = JSON.parse(gh('api', 'repos/MogTylan/offline/releases?per_page=100')).find(r => r.draft && r.name === `ci-${run}`);
const apk = join(dir, `offline-${name}.apk`);
if (brouillon) {
  const asset = brouillon.assets.find(a => a.name.endsWith('.apk'));
  if (!asset) throw new Error(`Pas d'APK dans le brouillon ci-${run}`);
  writeFileSync(apk, execFileSync('gh', ['api', '-H', 'Accept: application/octet-stream', `repos/MogTylan/offline/releases/assets/${asset.id}`], { maxBuffer: 1 << 30 }));
} else {
  gh('run', 'download', run, '-R', 'MogTylan/offline', '-n', 'offline', '-D', dir);
  renameSync(join(dir, readdirSync(dir).find(f => f.endsWith('.apk'))), apk);
}

// Le dépôt doit contenir au moins un commit pour accueillir une release.
const put = (path, text, message) => {
  let sha;
  try { sha = JSON.parse(gh('api', `repos/${REPO}/contents/${path}`)).sha; } catch {}
  const args = ['api', '-X', 'PUT', `repos/${REPO}/contents/${path}`,
    '-f', `message=${message}`, '-f', `content=${Buffer.from(text).toString('base64')}`];
  if (sha) args.push('-f', `sha=${sha}`);
  gh(...args);
};
try { gh('api', `repos/${REPO}/contents/README.md`); } catch {
  put('README.md', '# Offline\n\nVersions publiées de l\'app Android Offline. L\'app lit `version.json` au démarrage pour proposer les mises à jour.\n', 'README');
}

// Copie au nom fixe : https://github.com/technomade-pro/offline-public/releases/latest/download/offline.apk
// donne toujours la dernière version, pour partager l'app avec un seul lien.
const fixed = join(dir, 'offline.apk');
copyFileSync(apk, fixed);

// Code source (F-Droid) : le code du commit compilé est copié dans offline-public, licence GPL-3.0, avant l'étiquette
// v<version> que F-Droid surveille. Rien de ce qui est privé : ni .github, ni docs, original, sources.
const CODE = ['app', 'tools', 'content', 'fastlane', 'gradle', 'LICENSE', 'build.gradle', 'settings.gradle', 'gradle.properties', '.gitignore'];
const sha = brouillon ? ((brouillon.body || '').split(' ')[1] || 'HEAD') : 'HEAD';
const pub = join(dir, 'public');
gh('repo', 'clone', REPO, pub, '--', '--depth', '1', '-q');
const gp = (...a) => execFileSync('git', a, { cwd: pub, encoding: 'utf8' });
for (const p of CODE.filter(p => p !== 'fastlane')) rmSync(join(pub, p), { recursive: true, force: true });
execFileSync('sh', ['-c', `git -C "${root}" archive ${sha} ${CODE.join(' ')} | tar -x -C "${pub}"`]);
// Notes de cette version pour la fiche F-Droid (500 caractères au plus) ; celles des versions précédentes restent.
const chl = join(pub, 'fastlane', 'metadata', 'android', 'fr-FR', 'changelogs');
mkdirSync(chl, { recursive: true });
writeFileSync(join(chl, `${code}.txt`), notes.slice(0, 500) + '\n');
writeFileSync(join(pub, 'README.md'), `# Offline\n\nApplication Android : survie, santé, cartes, météo et outils pratiques qui fonctionnent sans réseau.\n\n` +
  `Ce dépôt contient le code de chaque version publiée (licence GNU GPL 3.0, fichier LICENSE) et les versions installables (Releases). ` +
  `L'application lit \`version.json\` et \`annonces.json\` pour proposer ses mises à jour et ses annonces.\n\n` +
  `Compilation : \`node tools/build-content.mjs\`, puis \`gradle assembleRelease\` (Gradle 8.9, JDK 17).\n`);
gp('add', '-A');
if (gp('status', '--porcelain').trim()) { gp('commit', '-q', '-m', `Code de la version ${name}`); gp('push', '-q', 'origin', 'HEAD:main'); }

const tag = `v${name}`;
// Release sans description (demande de Jim) : les notes ne vont que dans version.json, pour l'application.
// L'étiquette pointe sur le commit du code de cette version.
gh('release', 'create', tag, apk, fixed, '-R', REPO, '-t', `Offline ${name}`, '-n', '', '--target', gp('rev-parse', 'HEAD').trim());
const url = `https://github.com/${REPO}/releases/download/${tag}/offline-${name}.apk`;
// Le message de mise à jour affiche « Offline » + versionName : les notes y sont donc ajoutées, ce qui les fait
// apparaître aussi dans les versions déjà installées. « version » et « notes » gardent les deux parties séparées.
put('version.json', JSON.stringify({ versionCode: code, versionName: `${name}\n\n${notes}`, version: name, notes, apk: url }, null, 2) + '\n', `Version ${name}`);
console.log(`Offline ${name} (${code}) publiée : ${url}`);
// Brouillon de la CI devenu inutile.
if (brouillon) try { gh('api', '-X', 'DELETE', `repos/MogTylan/offline/releases/${brouillon.id}`); } catch {}
// main passe aussitôt au numéro suivant : la pré-production annonce la version à venir. Reste à commiter.
const [maj, min] = name.split('.').map(Number), suivante = `${maj}.${min + 1}`;
writeFileSync(join(root, 'app', 'build.gradle'), gradle.replace(/versionCode \d+/, `versionCode ${code + 1}`).replace(/versionName '[^']+'/, `versionName '${suivante}'`));
console.log(`app/build.gradle passé en ${suivante} (${code + 1}) : à commiter (« chore: version ${suivante} en préparation »).`);
