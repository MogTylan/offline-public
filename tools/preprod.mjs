// Pré-production : met l'APK d'un build GitHub Actions à un lien fixe, pour le tester avant de le publier.
// node tools/preprod.mjs [id du run GitHub Actions]   (sans id : dernier build réussi de main)
// Lien : https://github.com/technomade-pro/offline-public/releases/download/preprod/offline-preprod.apk
// Version « pré-publication » de offline-public : ni « latest », ni version.json, donc rien n'est proposé aux utilisateurs.
// Même signature que les versions publiées : elle s'installe par-dessus, et la version publiée ensuite la remplace.
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const REPO = 'technomade-pro/offline-public', TAG = 'preprod', NOM = 'offline-preprod.apk';
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' });

const run = process.argv[2] || gh('run', 'list', '-R', 'MogTylan/offline', '-w', 'APK', '-b', 'main', '-s', 'success', '-L', '1', '--json', 'databaseId', '--jq', '.[0].databaseId').trim();
if (!run) throw new Error('Aucun build réussi de main');
const brouillon = JSON.parse(gh('api', 'repos/MogTylan/offline/releases?per_page=100')).find(r => r.draft && r.name === `ci-${run}`);
if (!brouillon) throw new Error(`Pas de brouillon ci-${run} (build trop ancien ou en cours)`);
const asset = brouillon.assets.find(a => a.name.endsWith('.apk'));
if (!asset) throw new Error(`Pas d'APK dans le brouillon ci-${run}`);
// Notes du brouillon : « <branche> <commit> ».
const [, sha = ''] = (brouillon.body || '').split(' ');

const apk = join(mkdtempSync(join(tmpdir(), 'offline-')), NOM);
writeFileSync(apk, execFileSync('gh', ['api', '-H', 'Accept: application/octet-stream', `repos/MogTylan/offline/releases/assets/${asset.id}`], { maxBuffer: 1 << 30 }));

// Numéro de la version testée, lu dans app/build.gradle de ce commit ; « (code) » sert à publish-release.mjs.
const gradle = execFileSync('git', ['show', `${sha || 'HEAD'}:app/build.gradle`], { cwd: join(dirname(fileURLToPath(import.meta.url)), '..'), encoding: 'utf8' });
const titre = `Pré-production ${gradle.match(/versionName '([^']+)'/)[1]} (${gradle.match(/versionCode (\d+)/)[1]}) ${sha.slice(0, 7)}`;
let existe = true;
try { gh('release', 'view', TAG, '-R', REPO); } catch { existe = false; }
if (existe) {
  gh('release', 'upload', TAG, apk, '--clobber', '-R', REPO);
  gh('release', 'edit', TAG, '-R', REPO, '-t', titre, '--prerelease', '--latest=false');
} else {
  gh('release', 'create', TAG, apk, '-R', REPO, '-t', titre, '-n', '', '--prerelease', '--latest=false');
}
console.log(`${titre} (build ${run}) : https://github.com/${REPO}/releases/download/${TAG}/${NOM}`);
