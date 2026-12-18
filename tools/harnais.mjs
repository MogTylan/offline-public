// Harnais commun aux outils de test (captures.mjs, test-parcours.mjs, compare-captures.mjs) :
// Chrome sans fenêtre, piloté par le protocole DevTools, sans dépendance.
// ouvrirApp() charge l'application servie par tools/serve.mjs dans un cadre plein écran, avec les ponts Android simulés
// et les vraies réponses enregistrées des services (début de tools/test-demarrage.js), plus des données d'exemple.
import { spawn } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const sleep = ms => new Promise(r => setTimeout(r, ms));
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
  .find(p => { try { readFileSync(p, { flag: 'r' }); return true; } catch { return false; } });

// Chrome seul : { cdp, js, ws, fermer }.
export async function ouvrirChrome(debugPort = 9333) {
  const prof = mkdtempSync(path.join(tmpdir(), 'offline-chrome-'));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${prof}`, 'about:blank'], { stdio: 'ignore' });
  let list;
  for (let i = 0; i < 50 && !list; i++) { await sleep(200); try { list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json(); } catch { } }
  const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  const cdp = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async expr => {
    const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
    return r.result.result.value;
  };
  const fermer = async () => { ws.close(); chrome.kill(); await sleep(500); try { rmSync(prof, { recursive: true, force: true }); } catch { } };
  return { cdp, js, ws, fermer };
}

// Heure fixe des captures d'audit : les pages qui dépendent de l'heure (horloge, prévisions, « il y a 2 min ») sont
// identiques d'une passe à l'autre. L'horloge part de cette heure et avance normalement.
export const HEURE_AUDIT = '2026-11-10T21:30:00';
let NOW = Date.now();
export const day = k => { const d = new Date(NOW + k * 864e5); return d.toISOString().slice(0, 10); };
const figer = base => `(() => { const R = Date, t0 = R.now(), B = ${base}; class D extends R { constructor(...a) { super(...(a.length ? a : [B + R.now() - t0])); } static now() { return B + R.now() - t0; } } D.parse = R.parse; D.UTC = R.UTC; window.Date = D; })();`;

// Données d'exemple d'un utilisateur (notes, tâches, points, plan familial…).
export const DEMO = () => { const Date = { now: () => NOW }; return {
  welcomed: true, appsReminder: '99', autoRefreshAt: Date.now(),
  home: ['#/meteo', '#/boussole', '#/points', '#/carte', '#/pims', '#/notes'],
  syncOk: Object.fromEntries(['gps', 'meteo', 'lieux', 'risques', 'villes', 'taux', 'observatoire', 'maj'].map((k, i) => [k, Date.now() - (i + 1) * 9e5])),
  notes: [{ id: 'n1', title: 'Code du portail', body: '4821', cat: '', at: Date.now() - 864e5 }, { id: 'n2', title: 'Réserve d\x27eau', body: '24 L à la cave, changées en octobre', at: Date.now() - 3 * 864e5 }],
  todos: [{ id: 't1', text: 'Vérifier le kit d\x27urgence', done: false, due: day(2) }, { id: 't2', text: 'Piles pour la radio', done: false }, { id: 't3', text: 'Plein d\x27eau', done: true }],
  events: [{ id: 'e1', date: day(1), time: '18:30', title: 'Réunion de quartier', rem: '60' }],
  points: [{ id: 'p1', name: 'Maison', lat: 47.3941, lon: 0.6848, at: Date.now() - 5 * 864e5 }, { id: 'p2', name: 'Point de rendez-vous', lat: 47.3990, lon: 0.6920, at: Date.now() - 2 * 864e5 }],
  pims: { f_foyer: 'Famille Martin', f_membres: '2 adultes, 2 enfants (8 et 11 ans)', f_rdv: 'Parking de la mairie', f_kit_ou: 'Placard de l\x27entrée', f_med_sang: 'O+', f_med_allergies: 'Pénicilline', f_med_traitements: 'Aucun', f_med_contact: 'Claire Martin, 06 12 34 56 78' },
  pedo: { len: 70, run: false, start: Date.now() - 5400e3, end: Date.now() - 1800e3, n: 5230, c0: 0 },
  pedoSess: [[Date.now() - 5400e3, Date.now() - 1800e3, 5230], [Date.now() - 2 * 864e5, Date.now() - 2 * 864e5 + 3600e3, 3920]],
  fold: { 'res:Alimentation': 1, 'med:Urgences et premiers secours': 1 },
}; };

// Application chargée dans le cadre `__w` de la page : { cdp, js, ws, fermer }.
// heure : chaîne ISO locale (par exemple HEURE_AUDIT) pour figer l'horloge, ou null pour l'heure réelle.
export async function ouvrirApp({ port = '8377', demo, debugPort = 9333, heure = null } = {}) {
  NOW = heure ? Date.parse(heure) : Date.now();
  demo = demo || DEMO();
  const c = await ouvrirChrome(debugPort);
  const { cdp, js } = c;
  // Le domaine Page doit être actif pour que le script soit injecté au chargement.
  if (heure) { await cdp('Page.enable'); await cdp('Page.addScriptToEvaluateOnNewDocument', { source: figer(NOW) }); }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 375, height: 760, deviceScaleFactor: 2, mobile: true });
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await cdp('Page.navigate', { url: `http://localhost:${port}/` });
  await sleep(2500);
  await js(`localStorage.clear(); ${Object.entries(demo).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(JSON.stringify(v))});`).join('')} 1`);
  let setup = readFileSync(path.join(root, 'tools/test-demarrage.js'), 'utf8');
  setup = setup.slice(0, setup.indexOf('  const q = s => w.document.querySelector(s);'))
    .replace("Pharmacie du Centre||24/7\\n';", "Pharmacie du Centre||24/7\\nnode|47.3962|0.6881|||||supermarket||Carrefour City|Carrefour|\"Mo-Sa 08:00-21:00\"\\nnode|47.3931|0.6862|||||bakery||Boulangerie du Marché||\\nnode|47.3952|0.6861|||defibrillator||||Mairie||\\nnode|47.3889|0.6802|fire_station||||||Centre de secours de Tours||\\nnode|47.3990|0.6890|police||||||Commissariat central||\\nnode|47.3790|0.7020|hospital||||||CHU Trousseau||\\n';")
    .replace("f.style.cssText = 'width:375px;height:812px;border:0';", "f.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;border:0;z-index:2147483000';")
    // Horloge figée aussi dans le cadre : document.open() y remet le Date d'origine, d'où l'injection dans le HTML écrit.
    .replace('`<head><base href=', heure ? '`<head><script>' + figer(NOW) + '</script><base href=' : '`<head><base href=')
    .replace('Rappels: { set() {} },', `Rappels: { set() {} },
    Sauvegarde: { folder: () => 'Documents/Offline', last: () => Date.now() - 600e3, export() {}, pick() {}, chooseFolder() {}, auto() {} },
    Impression: { print() {} },`)
    .replace("Steps: { start() { setTimeout(() => w.onSteps && w.onSteps({ has: true, perm: true, total: 1000 }), 50); }, stop() {} },",
      "Steps: { start() { setTimeout(() => w.onSteps && w.onSteps({ has: true, perm: true, total: 9000, cum: 9000 }), 50); }, stop() {}, days: () => JSON.stringify({ [new Date().toISOString().slice(0,10)]: 6420, '" + day(-1) + "': 9870, '" + day(-2) + "': 4310 }) },");
  // Dans ce cadre écrit par document.write, history.back() quitterait le document (et les ponts simulés) : le retour
  // devient un simple événement popstate, ce que voit l'app quand elle referme une fenêtre.
  await js(`document.querySelector('.modal')?.remove(); document.body.style.margin = 0; ${setup} window.__w = w; window.__errors = errors;
    w.history.back = () => setTimeout(() => w.dispatchEvent(new w.PopStateEvent('popstate', { state: null })), 0); return 'ok'; })()`);
  await sleep(1500);
  return c;
}
