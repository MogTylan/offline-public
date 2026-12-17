// Captures d'écran du mode d'emploi (app/src/main/assets/www/img/guide-*.webp).
// Usage : node tools/captures.mjs [port du serveur tools/serve.mjs, 8377 par défaut] [noms des captures…]
// Chrome (sans fenêtre) ouvre l'application au format téléphone, avec les ponts Android simulés et les vraies
// réponses enregistrées des services (comme tools/test-demarrage.js), plus des données d'exemple (notes, tâches…).
// Audit de la refonte : node tools/captures.mjs --audit [port] [dossier, docs/refonte/captures/avant par défaut] [noms des cibles…]
// capture chaque route en clair et en sombre (360×800, 800×360, 840×1200), texte à 200 % et « plein soleil »,
// et écrit les mesures (cibles tactiles, accessibilité, débordements, erreurs) dans mesures.json.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { root, sleep, ouvrirApp, HEURE_AUDIT } from './harnais.mjs';

const AUDIT = process.argv.includes('--audit');
const args = process.argv.slice(2).filter(a => a !== '--audit');
const port = args[0] || '8377';
const out = path.join(root, 'app/src/main/assets/www/img');
const { cdp, js, ws, fermer } = await ouvrirApp({ port, heure: AUDIT ? HEURE_AUDIT : null, debugPort: Number(process.env.CDP_PORT) || 9333 });

const go = async (hash, prep = '') => {
  await js(`(async () => { const w = __w; w.document.querySelector('.modal')?.remove(); w.location.hash = ${JSON.stringify(hash)}; await new Promise(r => setTimeout(r, 600)); ${prep}; w.scrollTo(0, 0); })()`);
  await sleep(700);
};
const shot = async name => {
  if (name !== 'etat') await js("__w.document.querySelectorAll('.modal').forEach(m => m.remove()); 1");
  await sleep(200);
  const r = await cdp('Page.captureScreenshot', { format: 'webp', quality: 82 });
  writeFileSync(path.join(out, `guide-${name}.webp`), Buffer.from(r.result.data, 'base64'));
  console.log('guide-' + name + '.webp');
};

const SHOTS = [
  ['accueil', '#/'],
  ['urgence', '#/urgence', "await new Promise(r => setTimeout(r, 800))"],
  ['reglages', '#/reglages'],
  ['etat', '#/', "w.document.querySelector('.home-bar .state').click(); await new Promise(r => setTimeout(r, 300))"],
  ['outils', '#/outils'],
  ['carte', '#/carte', "w.eval('resDownload()'); await new Promise(r => setTimeout(r, 2500)); w.eval('route()'); await new Promise(r => setTimeout(r, 500)); [...w.document.querySelectorAll('details')].find(d => d.dataset.fold === 'res:Alimentation').scrollIntoView(); w.scrollBy(0, -60); return"],
  ['meteo', '#/meteo'],
  ['boussole', '#/boussole'],
  ['trace', '#/trace?id=k1'],
  ['risques', '#/risques', "w.eval('risqDownload()'); await new Promise(r => setTimeout(r, 1500)); w.eval('route()'); await new Promise(r => setTimeout(r, 4500))"],
  ['observatoire', '#/observatoire', "w.eval('obsDownload()'); await new Promise(r => setTimeout(r, 2000)); w.eval('route()'); await new Promise(r => setTimeout(r, 400))"],
  ['reseau', '#/actualiser'],
  ['podometre', '#/podometre'],
  ['plan', '#/pims'],
  ['sauvegarde', '#/sauvegarde'],
  ['encyclopedie', '#/c/Encyclopedie'],
];
if (AUDIT) await audit();
const only = AUDIT ? null : args.slice(1);
for (const [name, hash, prep] of AUDIT ? [] : SHOTS) {
  if (only.length && !only.includes(name)) continue;
  // Préparation qui fait elle-même défiler la page : pas de retour en haut.
  if (prep && prep.endsWith('return')) await js(`(async () => { const w = __w; w.location.hash = ${JSON.stringify(hash)}; await new Promise(r => setTimeout(r, 600)); ${prep.replace(/; return$/, '')}; })()`);
  else await go(hash, prep);
  await sleep(500);
  await shot(name);
}
await fermer();

// ---------- Audit de la refonte ----------
// Mesures prises dans la page de l'application (w = fenêtre du cadre).
function collect(w) {
  const d = w.document, W = w.innerWidth, H = w.innerHeight;
  const vis = e => { const r = e.getBoundingClientRect(); const s = w.getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('[hidden]'); };
  const desc = e => (e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).join('.') : '')).slice(0, 60);
  const label = e => (e.getAttribute('aria-label') || e.textContent || e.getAttribute('placeholder') || e.value || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const targets = [...d.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [onclick], [tabindex]:not([tabindex="-1"])')]
    .filter(vis).map(e => {
      const r = e.getBoundingClientRect();
      const y = r.top + r.height / 2 + w.scrollY;
      // Zone tactile étendue par un pseudo-élément positionné (puces) : on retient la plus grande des deux.
      const a = w.getComputedStyle(e, '::after');
      const hx = a.content !== 'none' && a.position === 'absolute' ? parseFloat(a.height) || 0 : 0;
      return { el: desc(e), label: label(e), w: Math.round(r.width), h: Math.round(Math.max(r.height, hx)), x: Math.round(r.left), y: Math.round(y),
        zone: y > H ? 'hors écran' : y > H * 2 / 3 ? 'bas' : y > H / 3 ? 'milieu' : 'haut' };
    });
  const overflow = d.documentElement.scrollWidth > W + 1;
  const wide = [...d.querySelectorAll('body *')].filter(e => vis(e) && e.getBoundingClientRect().right > W + 1)
    .filter(e => !e.parentElement || e.parentElement.getBoundingClientRect().right <= W + 1).slice(0, 8).map(desc);
  const clipped = [...d.querySelectorAll('body *')].filter(e => {
    if (!vis(e) || !e.childNodes.length || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return false;
    const s = w.getComputedStyle(e);
    return (s.overflow !== 'visible' || s.textOverflow === 'ellipsis') && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2);
  }).slice(0, 10).map(e => desc(e) + ' « ' + label(e) + ' »');
  const sos = [...d.querySelectorAll('a[href="#/urgence"]')].filter(vis).map(e => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.top) }; });
  const live = [...d.querySelectorAll('[aria-live], [role=status], [role=alert], [role=log]')].map(desc);
  const fonts = [...d.querySelectorAll('body *')].filter(e => vis(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
    .map(e => parseFloat(w.getComputedStyle(e).fontSize));
  return { title: (d.querySelector('#title') || {}).textContent || '', pageH: d.documentElement.scrollHeight, targets, overflow, wide, clipped, sos, live,
    minFont: fonts.length ? Math.min(...fonts) : null, smallFonts: fonts.filter(f => f < 12).length };
}

async function audit() {
  const dir = path.resolve(root, args[1] || 'docs/refonte/captures/avant');
  mkdirSync(dir, { recursive: true });
  const errors = [];
  let currentRoute = '';
  await cdp('Runtime.enable');
  await cdp('Accessibility.enable');
  await cdp('DOM.enable');
  // Pas de barre de défilement sur Android.
  await cdp('Emulation.setScrollbarsHidden', { hidden: true });
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') errors.push([currentRoute, (m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text]);
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) errors.push([currentRoute, m.params.type + ' : ' + m.params.args.map(a => a.value ?? a.description ?? '').join(' ')]);
  });

  // Données téléchargées (simulées) : lieux, risques, observatoire.
  await js(`(async () => { const w = __w; for (const f of ['resDownload', 'risqDownload', 'obsDownload']) { try { w.eval(f + '()'); } catch (e) {} await new Promise(r => setTimeout(r, 2500)); } })()`);

  // Cibles : toutes les routes de l'application, plus des états qui ne sont pas des routes.
  const toolRoutes = await js(`Object.keys(__w.eval('TOOLS')).map(k => '#' + k)`);
  const welcomeSrc = readFileSync(path.join(root, 'app/src/main/assets/www/app.js'), 'utf8').match(/\(function welcome\(\) \{[\s\S]*?\n\}\)\(\);/)[0]
    .replace("if (store.get('welcomed', false)) return setTimeout(checkAutonomie, 1200);", '').replace(/^  setTimeout\([^;]*;\n/gm, '');
  const etatPrep = "w.document.querySelector('.home-bar .state').click(); await new Promise(r => setTimeout(r, 300))";
  const T = [
    ['accueil', '#/'],
    ['accueil-recherche', '#/?q=eau'],
    ['accueil-bienvenue', '#/', `w.eval(${JSON.stringify(welcomeSrc)})`, true],
    ['reglages', '#/reglages'], ['bibliotheque', '#/bibliotheque'],
    ['etat', '#/', etatPrep, true],
    ['manuel', '#/manuel'], ['boussole', '#/boussole'], ['carte', '#/carte'], ['carte-station', '#/carte?c=Station-service'],
    ['meteo', '#/meteo'], ['applis', '#/applis'],
    ['c-Encyclopedie', '#/c/Encyclopedie'], ['c-Autonomie', '#/c/Autonomie'], ['c-Water', '#/c/Water'], ['c-Medicine', '#/c/Medicine'],
    ['c-m-abces', '#/c/m-abces'], ['c-Guide', '#/c/Guide'],
    ...toolRoutes.filter(h => !['#/note', '#/aller', '#/suivre'].includes(h)).map(h => [h === '#/accueil' ? 'accueil-modifier' : h.slice(2), h]),
    ['note', '#/note?id=new'], ['trace-k1', '#/trace?id=k1'], ['aller', '#/aller?lat=47.39&lon=0.69&n=Point%20de%20rendez-vous'], ['suivre', '#/suivre?id=k1'],
    ['observatoire-elec', '#/observatoire?d=elec'], ['ressources-riviere', '#/ressources?c=Rivi%C3%A8re%20ou%20canal'],
  ];
  const SUN = ['accueil', 'urgence', 'boussole', 'map', 'aller', 'meteo'];
  // Nuit rouge (lot 7) : écrans de terrain, choisie dans l'app (le thème automatique n'y passe jamais).
  const NIGHT = ['accueil', 'urgence', 'boussole', 'aller', 'soleil', 'map', 'carte', 'c-m-abces', 'meteo'];
  const FORMATS = [
    // [nom, largeur, hauteur, échelle, thème, mesures, cibles réduites]
    ['360x800', 360, 800, 2, 'light', true],
    ['360x800', 360, 800, 2, 'dark', false],
    ['800x360', 800, 360, 1, 'light', true],
    ['800x360', 800, 360, 1, 'dark', false],
    ['840x1200', 840, 1200, 1, 'light', true],
    ['840x1200', 840, 1200, 1, 'dark', false],
    ['360x800-texte200', 360, 800, 2, 'light', true],
    ['360x800-soleil', 360, 800, 2, 'light', false, SUN],
    ['360x800', 360, 800, 2, 'night', false, NIGHT],
  ];
  const mesures = { date: new Date().toISOString(), routes: T.map(([n, h]) => [n, h]), formats: {}, ax: {}, erreurs: errors };
  const frameId = (await cdp('Page.getFrameTree')).result.frameTree.childFrames[0].frame.id;

  // Texte à 200 % : chaque élément reçoit le double de sa taille calculée (approximation du réglage de taille de texte d'Android).
  // Seul le texte grossit (comme le réglage d'Android) : les icônes et blocs sans texte gardent leur taille.
  const zoomText = "(() => { const w = __w, d = w.document; const all = [...d.querySelectorAll('body *')]; const txt = all.filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())); const fs = txt.map(e => parseFloat(w.getComputedStyle(e).fontSize)); const svg = [...d.querySelectorAll('svg')].map(e => [e, e.getBoundingClientRect()]); txt.forEach((e, i) => { e.dataset.z200 = 1; e.style.setProperty('font-size', fs[i] * 2 + 'px', 'important'); }); svg.forEach(([e, r]) => { if (r.width) { e.dataset.z200 = 1; e.style.setProperty('width', r.width + 'px', 'important'); e.style.setProperty('height', r.height + 'px', 'important'); } }); return 1; })()";

  for (const [fmt, W, H, scale, theme, measure, onlyThese] of FORMATS) {
    await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: scale, mobile: true });
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme === 'night' ? 'dark' : theme }] });
    await js(`(() => { const w = __w; if (${JSON.stringify(theme)} === 'night') w.localStorage.setItem('theme', '"night"'); else w.localStorage.removeItem('theme'); w.eval('applyTheme()'); return 1; })()`);
    await js(`document.querySelector('iframe').style.filter = ${JSON.stringify(fmt.endsWith('soleil') ? 'contrast(0.55) brightness(1.4) saturate(0.7)' : '')}; 1`);
    const key = fmt + '--' + theme;
    if (measure) mesures.formats[key] = {};
    for (const [name, hash, prep, keepModal] of T) {
      if (onlyThese && !onlyThese.includes(name) || args.length > 2 && !args.slice(2).includes(name)) continue;
      currentRoute = name;
      await js(`(async () => { const w = __w; w.document.querySelectorAll('[data-z200]').forEach(e => { delete e.dataset.z200; ['font-size', 'width', 'height'].forEach(k => e.style.removeProperty(k)); });
        w.document.querySelectorAll('.modal').forEach(m => m.remove());
        w.location.hash = '#/__'; await new Promise(r => setTimeout(r, 50)); w.location.hash = ${JSON.stringify(hash)}; await new Promise(r => setTimeout(r, 700));
        ${prep || ''}; ${keepModal ? '' : "w.document.querySelectorAll('.modal').forEach(m => m.remove());"} w.document.querySelectorAll('.toast').forEach(t => t.remove()); w.scrollTo(0, 0); })()`);
      await sleep(fmt.endsWith('texte200') ? 300 : 500);
      if (fmt.endsWith('texte200')) { await js(zoomText); await sleep(300); }
      const r = await cdp('Page.captureScreenshot', { format: 'webp', quality: 70 });
      writeFileSync(path.join(dir, `${name}--${{ light: 'clair', dark: 'sombre', night: 'nuit' }[theme]}--${fmt}.webp`), Buffer.from(r.result.data, 'base64'));
      if (measure) mesures.formats[key][name] = await js(`(${collect.toString()})(__w)`);
      // Arbre d'accessibilité (ce que lit TalkBack), une fois par route.
      if (fmt === '360x800' && theme === 'light') {
        const ax = (await cdp('Accessibility.getFullAXTree', { frameId })).result.nodes || [];
        const INTER = ['button', 'link', 'textbox', 'searchbox', 'checkbox', 'combobox', 'slider', 'switch', 'tab', 'menuitem', 'radio', 'spinbutton', 'ListBoxOption'];
        const nameless = [];
        for (const n of ax) {
          if (n.ignored || !INTER.includes(n.role?.value) || (n.name?.value || '').trim()) continue;
          let html = '';
          if (n.backendDOMNodeId && nameless.length < 12) {
            const o = (await cdp('DOM.resolveNode', { backendNodeId: n.backendDOMNodeId })).result?.object;
            if (o) html = (await cdp('Runtime.callFunctionOn', { objectId: o.objectId, functionDeclaration: 'function () { return this.outerHTML.slice(0, 160); }', returnByValue: true })).result?.result?.value || '';
          }
          nameless.push({ role: n.role.value, html });
        }
        const roles = {};
        ax.filter(n => !n.ignored).forEach(n => { const k = n.role?.value; if (k) roles[k] = (roles[k] || 0) + 1; });
        const lives = ax.filter(n => (n.properties || []).some(p => p.name === 'live' && p.value.value !== 'off')).length;
        mesures.ax[name] = { nameless, roles, lives, headings: ax.filter(n => !n.ignored && n.role?.value === 'heading').map(n => n.name?.value || '').slice(0, 15) };
      }
      process.stdout.write('.');
    }
    console.log(' ' + key);
  }
  // Passe partielle (noms de cibles donnés) : les mesures des autres cibles déjà présentes sont conservées.
  const fichier = path.join(dir, 'mesures.json');
  if (args.length > 2) {
    try {
      const old = JSON.parse(readFileSync(fichier, 'utf8'));
      for (const [k, v] of Object.entries(mesures.formats)) old.formats[k] = { ...(old.formats[k] || {}), ...v };
      Object.assign(old.ax, mesures.ax);
      const faits = new Set(Object.keys(mesures.ax));
      old.erreurs = [...old.erreurs.filter(([r]) => !faits.has(r)), ...mesures.erreurs];
      old.date = mesures.date;
      Object.assign(mesures, old);
    } catch { }
  }
  writeFileSync(fichier, JSON.stringify(mesures, null, 1));
  console.log(`${T.length} cibles, ${errors.length} erreurs ou avertissements, mesures dans ${path.relative(root, dir)}/mesures.json`);
}
