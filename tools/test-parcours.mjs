// Parcours automatique de toutes les routes de l'application (refonte, lot 1) :
// node tools/test-parcours.mjs [port du serveur tools/serve.mjs, 8377 par défaut] [--strict]
// Ouvre chaque route (outils, pages spéciales, tous les chapitres et fiches, variantes avec paramètres) et vérifie
// qu'elle affiche une page non vide, sans erreur JavaScript. Vérifie aussi les anciennes adresses de TOOL_MOVED :
// elles doivent mener à une vraie page (la leur ou leur remplaçante). Sans --strict, une ancienne adresse qui retombe
// sur l'accueil est signalée sans faire échouer le test (état connu avant le lot 4).
import { ouvrirApp, sleep, HEURE_AUDIT } from './harnais.mjs';

const STRICT = process.argv.includes('--strict');
const port = process.argv.slice(2).find(a => !a.startsWith('--')) || '8377';
const { cdp, js, ws, fermer } = await ouvrirApp({ port, debugPort: 9335, heure: HEURE_AUDIT });

const erreurs = [];
let courante = '';
await cdp('Runtime.enable');
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') erreurs.push([courante, (m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text]);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') erreurs.push([courante, m.params.args.map(a => a.value ?? a.description ?? '').join(' ')]);
});

// Routes connues de l'application, lues dans le code chargé.
const { tools, chapitres, moved } = await js(`({ tools: Object.keys(__w.eval('TOOLS')).map(k => '#' + k), chapitres: Object.keys(__w.eval('TITLE')).map(k => '#/c/' + k), moved: __w.eval('TOOL_MOVED') })`);
const AVEC_PARAMETRES = ['#/?q=eau', '#/manuel', '#/boussole', '#/carte', '#/meteo', '#/applis', '#/carte?c=Station-service', '#/carte?s=Alimentation',
  '#/note?id=new', '#/note?id=n1', '#/trace?id=k1', '#/aller?lat=47.39&lon=0.69&n=Test', '#/suivre?id=k1', '#/actualiser?go=1',
  '#/ressources?c=Rivi%C3%A8re%20ou%20canal', '#/manuel?s=3%20%C2%B7%20Boire', '#/c/Encyclopedie?s=Champignons', '#/c/Guide?s=Boussole',
  ...['elec', 'carbu', 'eau', 'meteo', 'alim'].map(d => `#/observatoire?d=${d}`)];
const routes = [...new Set([...AVEC_PARAMETRES, ...tools, ...chapitres])];

// État de la page après navigation : vue (accueil ou lecture), titre, longueur du contenu.
const ouvrir = async hash => {
  courante = hash;
  return js(`(async () => { const w = __w, d = w.document; d.querySelectorAll('.modal').forEach(m => m.remove());
    w.location.hash = '#/__'; await new Promise(r => setTimeout(r, 30)); w.location.hash = ${JSON.stringify(hash)}; await new Promise(r => setTimeout(r, 250));
    const home = d.body.className === 'home';
    return { home, titre: (d.querySelector('#title') || {}).textContent || '', n: home ? d.querySelector('#toc').textContent.trim().length + d.querySelector('#results').textContent.trim().length : d.querySelector('#content').textContent.trim().length }; })()`);
};

const vides = [], accueil = [];
for (const r of routes) {
  const e = await ouvrir(r);
  const attendAccueil = r.startsWith('#/?') || r === '#/';
  if (!e.n) vides.push(r);
  else if (e.home && !attendAccueil) accueil.push(r);
}

// Anciennes adresses : la page affichée doit être celle de l'adresse ou celle qui la remplace.
const redirOk = [], redirKo = [];
for (const [ancien, nouveau] of Object.entries(moved)) {
  const a = await ouvrir(ancien);
  const b = await ouvrir(nouveau);
  if (!a.home && a.n) redirOk.push(`${ancien} → ${a.titre}${a.titre === b.titre ? '' : ` (remplaçante : ${b.titre})`}`);
  else redirKo.push(`${ancien} (attendu : ${nouveau}, affiché : accueil)`);
}
await ouvrir('#/');
await sleep(300);
const errApp = await js('__errors.slice()');
erreurs.push(...errApp.map(e => ['chargement', e]));
await fermer();

console.log(`Routes : ${routes.length} (${tools.length} outils, ${chapitres.length} chapitres et fiches, ${AVEC_PARAMETRES.length} variantes)`);
console.log(`Pages vides : ${vides.length ? vides.join(', ') : 'aucune'}`);
console.log(`Retombent sur l'accueil : ${accueil.length ? accueil.join(', ') : 'aucune'}`);
console.log(`Anciennes adresses : ${redirOk.length} mènent à une page${redirKo.length ? `, ${redirKo.length} retombent sur l'accueil : ${redirKo.join(' ; ')}` : ''}`);
console.log(`Erreurs JavaScript : ${erreurs.length ? '\n  ' + erreurs.map(([r, m]) => `${r} : ${String(m).split('\n')[0]}`).join('\n  ') : 'aucune'}`);
const ok = !vides.length && !accueil.length && !erreurs.length && (!STRICT || !redirKo.length);
console.log(ok ? 'OK' : 'ÉCHEC');
process.exit(ok ? 0 : 1);
