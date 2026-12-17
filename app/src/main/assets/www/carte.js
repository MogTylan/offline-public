// ----- Carte hors ligne : espace plein écran et téléchargement par département et par calque -----
// Fichiers lus par le pont Cartes (Cartes.java) ; fabriqués par tools/build-cartes.mjs à partir des données ouvertes de l'IGN.
// Départements et tailles : catalogue publié avec les fichiers (carte/catalogue.js, lot 8).
const CARTE_CAT = typeof CARTE_CATALOGUE !== 'undefined' ? CARTE_CATALOGUE.deps : {};
const CARTE_DEPS = Object.entries(CARTE_CAT).map(([c, d]) => [c, d.nom]);
const CARTE_CALQUES = [['plan', 'Plan'], ['courbes', 'Courbes de niveau'], ['photo', 'Vue du ciel'], ['lieux', 'Noms de lieux'], ['adresses', 'Adresses']];
const CARTE_TAILLES = Object.fromEntries(Object.entries(CARTE_CAT).flatMap(([c, d]) => Object.entries(d.calques).map(([k, t]) => [`${c}-${k}`, t])));
let carteMap = null, carteMoi = null, carteNuitT = null, carteNuitI = null, carteQ = 0;
// Lieu affiché par un repère rouge (recherche ou lien vers un point) : « Marquer ce point » l'enregistre (2.0.23).
let carteLieu = null;

function carteEtat() {
  try { return window.Cartes ? JSON.parse(Cartes.etat()) : { libre: 0, fichiers: {}, partiels: {}, encours: {} }; }
  catch { return { libre: 0, fichiers: {}, partiels: {}, encours: {} }; }
}
const carteOctets = n => n >= 1e9 ? `${num(n / 1e9, 1)} Go` : `${Math.max(1, Math.round(n / 1e6))} Mo`;

// ----- Écran Cartes (refonte, lot 8) : espace, mes cartes, départements disponibles -----
// Un téléchargement en échec, jusqu'au prochain essai (onCartes ne donne pas la cause).
const carteErreurs = new Set();
const carteNoms = code => CARTE_CALQUES.map(([k]) => `${code}-${k}`);
// Calques proposés pour un département : ceux du catalogue, plus ceux déjà installés (2.0.18 : la Vue du ciel de
// certains départements est publiée plus tard).
const carteCalques = (code, e = carteEtat()) => CARTE_CALQUES.filter(([k]) => CARTE_TAILLES[`${code}-${k}`] != null || [e.fichiers, e.partiels, e.encours].some(o => `${code}-${k}` in o));
const carteDepNom = code => `${(CARTE_CAT[code] || {}).nom || code} (${code})`;
// Contour d'un département : liste d'anneaux (terre et îles, 2.0.13), ou un seul anneau dans l'ancien format.
function carteAnneaux(c) {
  const r = typeof CARTE_CONTOURS !== 'undefined' && CARTE_CONTOURS[c];
  return !r ? null : typeof r[0][0] === 'number' ? [r] : r;
}
const carteDans = (c, lat, lon) => (carteAnneaux(c) || []).some(r => cartePoly(r, lat, lon));
// Département de la position, puis les autres du plus proche au plus loin (centre du contour, quand il est connu).
function carteOrdre(codes) {
  const p = lastFix || carteDerniere() || (typeof dataPos === 'function' ? dataPos() : null);
  const centre = c => { const a = carteAnneaux(c), r = a && a.reduce((m, x) => x.length > m.length ? x : m); return r && [r.reduce((t, x) => t + x[0], 0) / r.length, r.reduce((t, x) => t + x[1], 0) / r.length]; };
  const d = c => { const m = centre(c); return p && m ? (m[0] - p.lon) ** 2 + (m[1] - p.lat) ** 2 : 1e9; };
  const ici = p ? codes.find(c => carteDans(c, p.lat, p.lon)) : null;
  return { ici, codes: [...codes].sort((a, b) => (b === ici) - (a === ici) || d(a) - d(b) || a.localeCompare(b)) };
}
function carteDepEtat(code, e, verif) {
  const n = carteNoms(code);
  const run = n.filter(x => x in e.encours), part = n.filter(x => x in e.partiels && !(x in e.encours));
  const err = n.filter(x => carteErreurs.has(x) && !(x in e.encours));
  const maj = n.filter(x => x in e.fichiers && verif[x] && verif[x] !== e.fichiers[x] && !(x in e.encours));
  const taille = n.reduce((t, x) => t + (e.fichiers[x] || 0), 0);
  const pct = run.length ? Math.floor(run.reduce((t, x) => t + e.encours[x][0], 0) / Math.max(1, run.reduce((t, x) => t + e.encours[x][1], 0)) * 100) : 0;
  const txt = run.length ? `Téléchargement · ${pct} %` : err.length ? 'Échec du téléchargement' : part.length ? 'Interrompu'
    : maj.length ? 'Mise à jour disponible' : Object.keys(verif).length ? 'À jour' : '';
  return { run, part, err, maj, taille, pct, txt };
}
function renderCarteDl() {
  const e = carteEtat(), verif = store.get('carteVerif', {}).tailles || {};
  const tout = [...Object.values(e.fichiers), ...Object.values(e.partiels)].reduce((t, x) => t + x, 0);
  const has = c => carteNoms(c).some(x => x in e.fichiers || x in e.partiels || x in e.encours);
  const { ici, codes } = carteOrdre(CARTE_DEPS.map(([c]) => c));
  const mine = codes.filter(has), dispo = codes.filter(c => !has(c));
  const ready = Object.keys(e.fichiers).some(x => x.endsWith('-plan') || x.endsWith('-photo'));
  const occ = e.libre ? Math.round(tout / (tout + e.libre) * 100) : 0;
  const carteDep = code => {
    const st = carteDepEtat(code, e, verif);
    const puce = ([k, l]) => {
      const x = `${code}-${k}`, run = e.encours[x];
      const c = run ? 'run' : x in e.fichiers ? 'on' : x in e.partiels ? 'part' : '';
      const v = run && run[1] ? ` ${Math.floor(run[0] / run[1] * 100)} %` : '';
      return `<span class="cq ${c}" id="cq-${x}">${l}${v}</span>`;
    };
    const act = st.run.length ? btn('Pause', { data: { cpause: code } })
      : st.err.length ? btn('Réessayer', { kind: 'solid', data: { cretry: code } })
        : st.part.length ? btn('Reprendre', { kind: 'solid', data: { cresume: code } })
          : st.maj.length ? btn('Mettre à jour', { kind: 'solid', data: { cmaj: code } }) : '';
    // Liste déroulante (2.0.21) : une ligne par carte, l'état en petit, le bouton utile ; calques dans le ⋮.
    const ok = !act && !st.run.length;
    return `<div class="crow"><span>${uiEsc(carteDepNom(code))}</span><small id="cs-${code}" class="${st.run.length ? 'run' : ok && st.txt === 'À jour' ? 'ok' : ''}">${st.run.length ? `${st.pct} %` : [st.taille ? carteOctets(st.taille) : '', act ? '' : st.txt].filter(Boolean).join(' · ')}</small>${act}${st.run.length ? '' : `<button class="icon" data-cmore="${code}" aria-label="Options de la carte ${uiEsc(carteDepNom(code))}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.5v.1M12 12v.1M12 18.5v.1" stroke-width="3"/></svg></button>`}</div>`;
  };
  const ligneDispo = code => {
    const base = ['plan', 'lieux'].reduce((t, k) => t + (CARTE_TAILLES[`${code}-${k}`] || 0), 0);
    return `<div class="crow"><span>${uiEsc(carteDepNom(code))}</span><small>${carteOctets(base)}</small>${btn('Ajouter', { kind: 'solid', data: { cadd: code } })}</div>`;
  };
  // Listes ouvertes : retenues ; fermées par défaut (avec des dizaines de cartes, une liste ouverte serait trop longue).
  const acc = store.get('carteAcc', null) || { mine: false, dispo: false };
  const ouvert = k => !!acc[k];
  renderPage('Cartes', `<div class="notes">
    ${ready ? '<a class="btn wide solid" href="#/map">Ouvrir la carte</a>' : ''}
    ${e.libre ? `<div class="cspace"><div class="cgauge" role="progressbar" aria-label="Espace occupé par les cartes" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${occ}"><i style="width:${occ}%"></i></div>
      <small>${carteOctets(e.libre)} libres · ${carteOctets(tout)} utilisés</small></div>` : ''}
    ${mine.length ? `<details class="cacc" id="cacc-mine"${ouvert('mine') ? ' open' : ''}><summary>Mes cartes <span>${mine.length}</span>${CHEV}</summary>${mine.map(carteDep).join('')}</details>` : ''}
    ${dispo.length ? `<details class="cacc" id="cacc-dispo"${ouvert('dispo') ? ' open' : ''}><summary>Disponibles <span>${dispo.length}</span>${CHEV}</summary>${dispo.length > 6 ? '<div class="cacc-q"><input id="cdq" type="search" placeholder="Rechercher un département" aria-label="Rechercher un département" autocomplete="off"></div>' : ''}<div id="cdispo">${dispo.map(ligneDispo).join('')}</div></details>` : ''}
    <p class="attrib">© IGN</p></div>`);
  const dep = code => [code, (CARTE_CAT[code] || {}).nom || code];
  const each = (a, f) => document.querySelectorAll(`#content [data-${a}]`).forEach(b => b.onclick = () => f(b.dataset[a]));
  const go = list => { list.forEach(x => { carteErreurs.delete(x); Cartes.telecharger(x); }); setTimeout(renderCarteDl, 150); };
  const reseau = () => (window.Maint ? Maint.online() : navigator.onLine) || (toast('Pas de réseau'), false);
  each('cadd', c => window.Cartes && reseau() && carteFenetre(dep(c), null));
  each('cpause', c => { if (window.Cartes) carteNoms(c).filter(x => x in carteEtat().encours).forEach(x => Cartes.annuler(x)); setTimeout(renderCarteDl, 300); });
  each('cresume', c => window.Cartes && reseau() && go(carteDepEtat(c, carteEtat(), verif).part));
  each('cretry', c => window.Cartes && reseau() && go(carteDepEtat(c, carteEtat(), verif).err));
  each('cmaj', c => window.Cartes && reseau() && go(carteDepEtat(c, carteEtat(), verif).maj));
  each('cmore', c => openMore([['Ajouter ou retirer des calques', () => window.Cartes && carteFenetre(dep(c), null, true)],
    ['Supprimer la carte', () => carteSupprimer(c)]], carteDepNom(c)));
  ['mine', 'dispo'].forEach(k => { const d = $(`#cacc-${k}`); if (d) d.ontoggle = () => store.set('carteAcc', { ...store.get('carteAcc', acc), [k]: d.open }); });
  if ($('#cdq')) $('#cdq').oninput = ev => { const f = fold(ev.target.value.trim()); document.querySelectorAll('#cdispo .crow').forEach(r => { r.hidden = !!f && !fold(r.textContent).includes(f); }); };
}
// Disponibles (2.0.16) : les 4 plus proches sur l'écran, tous les autres dans cette feuille, avec une recherche.
function carteTous(dispo) {
  const box = document.createElement('div');
  box.className = 'modal sheet';
  const ligne = c => listRow({ title: carteDepNom(c), trail: carteOctets(['plan', 'lieux'].reduce((t, k) => t + (CARTE_TAILLES[`${c}-${k}`] || 0), 0)), data: { cd: c } });
  box.innerHTML = `<div class="modal-card"><h2>Départements</h2>
    <div class="cd-q"><input id="cdq" type="search" placeholder="Rechercher un département" aria-label="Rechercher un département" autocomplete="off"></div>
    <div class="plist cdtous">${[...dispo].sort((a, b) => a.localeCompare(b)).map(ligne).join('')}</div>
    <div class="actions">${btn('Fermer', { id: 'cdclose' })}</div></div>`;
  openDialog(box);
  const close = () => box.remove();
  box.querySelector('#cdclose').onclick = close;
  box.addEventListener('click', ev => { if (ev.target === box) close(); });
  box.querySelector('#cdq').oninput = ev => {
    const f = fold(ev.target.value.trim());
    box.querySelectorAll('[data-cd]').forEach(r => { r.hidden = !!f && !fold(r.textContent).includes(f); });
  };
  box.querySelectorAll('[data-cd]').forEach(r => r.onclick = () => {
    const c = r.dataset.cd;
    close();
    uiAfterClose(() => {
      if (!(window.Maint ? Maint.online() : navigator.onLine)) return toast('Pas de réseau');
      if (window.Cartes) carteFenetre([c, (CARTE_CAT[c] || {}).nom || c], null);
    });
  });
}
function carteSupprimer(code) {
  const box = document.createElement('div');
  box.className = 'modal';
  box.innerHTML = `<div class="modal-card"><h2>Supprimer la carte ${uiEsc(carteDepNom(code))} ?</h2>
    <div class="actions">${btn('Annuler', { id: 'cdno' })}${btn('Supprimer', { kind: 'solid', id: 'cdyes' })}</div></div>`;
  openDialog(box);
  box.querySelector('#cdno').onclick = () => box.remove();
  box.querySelector('#cdyes').onclick = () => {
    box.remove();
    if (!window.Cartes) return;
    const e = carteEtat();
    carteNoms(code).forEach(x => { if (x in e.encours) Cartes.annuler(x); if (x in e.fichiers || x in e.partiels) Cartes.supprimer(x); carteErreurs.delete(x); });
    announce('Carte supprimée');
    setTimeout(renderCarteDl, 300);
  };
}
// Dernière position connue d'Android, même ancienne, sans attendre le GPS.
function carteDerniere() {
  try {
    const s = window.Offline && Offline.derniere && Offline.derniere();
    if (!s) return null;
    const [lat, lon] = s.split(',').map(Number);
    return { lat, lon };
  } catch { return null; }
}
function cartePoly(p, lat, lon) {
  let dedans = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if ((p[i][1] > lat) !== (p[j][1] > lat) && lon < (p[j][0] - p[i][0]) * (lat - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) dedans = !dedans;
  }
  return dedans;
}
// Proposée une seule fois par département, avant les applications conseillées.
function carteOffre(suite, n = 0) {
  const fin = () => suite && suite();
  if (!window.Cartes || !(window.Maint ? Maint.online() : navigator.onLine)) return fin();
  if (document.querySelector('.modal')) return setTimeout(() => carteOffre(suite, n), 1000);
  const p = lastFix || carteDerniere() || dataPos();
  if (!p) return n < 60 ? setTimeout(() => carteOffre(suite, n + 1), 1000) : fin();
  const dep = CARTE_DEPS.find(([c]) => carteDans(c, p.lat, p.lon));
  const vus = store.get('carteOfferte', []), e = carteEtat();
  if (!dep || vus.includes(dep[0])) return fin();
  const [code, nom] = dep;
  if (CARTE_CALQUES.some(([k]) => [e.fichiers, e.partiels, e.encours].some(o => `${code}-${k}` in o))) return fin();
  store.set('carteOfferte', [...vus, code]);
  carteFenetre(dep, fin);
}
// gerer : carte déjà installée ; les calques présents sont cochés, décocher en retire un (lot 8).
function carteFenetre([code, nom], fin, gerer = false) {
  const e = carteEtat();
  const la = k => `${code}-${k}` in e.fichiers || `${code}-${k}` in e.partiels || `${code}-${k}` in e.encours;
  const box = document.createElement('div');
  box.className = 'modal';
  box.innerHTML = `<div class="modal-card"><h2>Carte · ${nom}</h2><div class="plist">${carteCalques(code, e).map(([k, l]) =>
    `<label class="prow"><span><b>${l}</b><small>${carteOctets(CARTE_TAILLES[`${code}-${k}`])}</small></span><input type="checkbox"${(gerer ? la(k) : k !== 'photo') ? ' checked' : ''} data-co="${k}"></label>`).join('')}</div>
    <p class="co-space" id="cospace"></p>
    <div class="actions"><button class="btn" id="colater">${gerer ? 'Annuler' : 'Plus tard'}</button><button class="btn solid" id="coget"></button></div></div>`;
  openDialog(box);
  const coches = () => [...box.querySelectorAll('[data-co]:checked')].map(c => `${code}-${c.dataset.co}`);
  const ajouts = () => coches().filter(x => !(x in e.fichiers) && !(x in e.encours));
  const retraits = () => gerer ? [...box.querySelectorAll('[data-co]:not(:checked)')].map(c => `${code}-${c.dataset.co}`).filter(x => x in e.fichiers || x in e.partiels || x in e.encours) : [];
  const somme = () => ajouts().reduce((t, x) => t + (CARTE_TAILLES[x] || 0) - (e.partiels[x] || 0), 0);
  const manque = () => e.libre && e.libre < somme() * 1.1;
  const maj = () => {
    const b = box.querySelector('#coget'), t = somme();
    b.textContent = t ? `Télécharger · ${carteOctets(t)}` : gerer && retraits().length ? 'Appliquer' : 'Télécharger';
    b.disabled = !(t || retraits().length) || manque();
    box.querySelector('#cospace').textContent = !e.libre ? '' : manque() ? `Espace insuffisant : ${carteOctets(e.libre)} libres` : `${carteOctets(e.libre - t)} libres après téléchargement`;
  };
  box.querySelectorAll('[data-co]').forEach(c => c.onchange = maj);
  maj();
  const close = () => { box.remove(); if (fin) fin(); };
  box.querySelector('#colater').onclick = close;
  box.querySelector('#coget').onclick = () => {
    if (manque()) return toast('Espace insuffisant');
    retraits().forEach(x => { if (x in e.encours) Cartes.annuler(x); Cartes.supprimer(x); carteErreurs.delete(x); });
    ajouts().forEach(x => { carteErreurs.delete(x); Cartes.telecharger(x); });
    close();
    // Après la fermeture de la fenêtre (son retour d'historique annulerait le changement de page).
    uiAfterClose(() => { if (location.hash.startsWith('#/map-dl')) renderCarteDl(); else location.hash = '#/map-dl'; });
  };
}
// Un département sans carte, touché sur le fond de France.
function carteZone(code) {
  const dep = CARTE_DEPS.find(([c]) => c === code);
  if (!dep) return toast('Carte non disponible');
  const e = carteEtat();
  if (CARTE_CALQUES.some(([k]) => [e.partiels, e.encours].some(o => `${code}-${k}` in o))) { location.hash = '#/map-dl'; return; }
  if (!(window.Maint ? Maint.online() : navigator.onLine)) return toast('Pas de réseau');
  carteFenetre(dep, null);
}
function carteFrance() {
  if (typeof CARTE_FRANCE !== 'undefined') return Promise.resolve();
  return new Promise(ok => {
    const s = document.createElement('script');
    s.src = 'carte/france.js'; s.onload = s.onerror = ok;
    document.head.append(s);
  });
}
function carteFond(presents) {
  if (typeof CARTE_FRANCE === 'undefined') return;
  const absent = ['!', ['in', ['get', 'c'], ['literal', presents]]];
  carteMap.addSource('france', { type: 'geojson', data: { type: 'FeatureCollection', features: CARTE_FRANCE.map(([c, n, r]) => ({ type: 'Feature', properties: { c, n }, geometry: { type: 'MultiPolygon', coordinates: r.map(x => [x]) } })) } });
  carteMap.addSource('france-noms', { type: 'geojson', data: { type: 'FeatureCollection', features: CARTE_FRANCE.map(([c, n, r]) => {
    const g = r.reduce((a, b) => b.length > a.length ? b : a), m = i => g.reduce((t, p) => t + p[i], 0) / g.length;
    return { type: 'Feature', properties: { c, n }, geometry: { type: 'Point', coordinates: [m(0), m(1)] } };
  }) } });
  // France vide : seuls les départements téléchargés montrent leur carte ; les autres sont couverts d'un aplat.
  // 2.0.22 : plus de cache percé d'un trou par département (des contours voisins qui se chevauchent faisaient
  // apparaître de grands triangles vides en plein département téléchargé).
  carteMap.addLayer({ id: 'fr-fond', type: 'fill', source: 'france', filter: absent, paint: { 'fill-color': '#e9e4da' } });
  carteMap.addLayer({ id: 'fr-lim', type: 'line', source: 'france', maxzoom: 11, paint: { 'line-color': '#8a7f70', 'line-width': 1 } });
  carteMap.addLayer({ id: 'fr-nom', type: 'symbol', source: 'france-noms', maxzoom: 9, layout: { 'text-field': ['get', 'n'], 'text-font': ['Source Sans Pro Regular'], 'text-size': 12 }, paint: { 'text-color': '#5a5145', 'text-halo-color': '#fff', 'text-halo-width': 1 } });
  carteMap.on('click', 'fr-fond', e => { if (!carteMap.queryRenderedFeatures(e.point, { layers: ['l-pts', 'l-amas'].filter(l => carteMap.getLayer(l)) }).length && !carteNrjTouche(e.point)) carteZone(e.features[0].properties.c); });
}
// Ligne « Cartes » de la Synchronisation : reprend ce qui a été interrompu et remplace une carte republiée.
let carteJobs = null, carteKo = false;
// Fichiers de langue (Traduction, Dictionnaire) rangés avec les cartes mais suivis à part.
const carteLangue = n => /^(trad|dico|moteur)-/.test(n);
const carteAny = () => { const e = carteEtat(); return [...Object.keys(e.fichiers), ...Object.keys(e.partiels)].some(n => !carteLangue(n)); };
function carteResume() {
  const f = Object.keys(carteEtat().fichiers), l = CARTE_DEPS.map(([c, n]) => [n, f.filter(x => x.startsWith(`${c}-`)).length]).filter(x => x[1]);
  return `À jour · ${[...l.map(([n, x]) => `${n} (${x} calque${x > 1 ? 's' : ''})`), ...(f.includes('energie') ? ['Réseaux de l’énergie'] : [])].join(', ')}`;
}
function carteSync() {
  if (carteJobs) return;
  if (!window.Cartes) return refreshMark('cartes', false, 'Indisponible');
  if (!carteAny()) return refreshMark('cartes', true, 'Aucune carte');
  Cartes.verifier();
}
window.onCartesVerif = r => {
  if (r) store.set('carteVerif', { tailles: r.tailles, at: Date.now() });
  if (location.hash.startsWith('#/map-dl')) setTimeout(renderCarteDl, 100);
  if (!r) { refreshMark('langues', false, 'Vérification impossible'); return refreshMark('cartes', false, 'Vérification impossible'); }
  const e = carteEtat(), libres = n => !(n in e.encours);
  // Langues de la Traduction (2.0.29) : ligne « Langues » à part, mises à jour aussitôt.
  const trad = carteLangue;
  // Langues installées avant 2.56 : le moteur de traduction, sorti de l'APK, se télécharge avec elles.
  const moteur = Object.keys(e.fichiers).some(n => n.startsWith('trad-')) && !('moteur-trad' in e.fichiers) ? ['moteur-trad'] : [];
  const langues = [...new Set([...Object.keys(e.partiels), ...moteur, ...Object.keys(r.tailles).filter(n => r.tailles[n] !== e.fichiers[n])])].filter(n => trad(n) && libres(n));
  if (Object.keys(e.fichiers).some(trad) || langues.length) {
    langues.forEach(n => Cartes.telecharger(n));
    refreshMark('langues', true, langues.length ? `${langues.length} langue${langues.length > 1 ? 's' : ''} en cours de mise à jour` : 'À jour');
  }
  // Les index de recherche, très légers, rejoignent une carte déjà présente.
  const index = CARTE_DEPS.flatMap(([c]) => `${c}-plan` in e.fichiers ? [`${c}-lieux`, `${c}-adresses`].filter(n => !(n in e.fichiers)) : []);
  const faire = [...new Set([...Object.keys(e.partiels), ...index, ...Object.keys(r.tailles).filter(n => r.tailles[n] !== e.fichiers[n])])].filter(n => libres(n) && !trad(n));
  if (!faire.length) return refreshMark('cartes', true, carteResume());
  const reste = faire.reduce((t, n) => t + (r.tailles[n] || CARTE_TAILLES[n] || 0) - (e.partiels[n] || 0), 0);
  if (e.libre && e.libre < reste * 1.1) return refreshMark('cartes', false, 'Espace insuffisant');
  carteJobs = new Set(faire);
  carteKo = false;
  faire.forEach(n => Cartes.telecharger(n));
};
function carteSyncSuit(nom, etat) {
  if (!carteJobs || !carteJobs.has(nom)) return;
  if (etat === 'run') {
    const v = Object.values(carteEtat().encours), t = v.reduce((a, x) => a + x[1], 0), st = document.querySelector('[data-r="cartes"] .rst');
    if (st && t) st.textContent = `Téléchargement… ${Math.floor(v.reduce((a, x) => a + x[0], 0) / t * 100)} %`;
    return;
  }
  carteJobs.delete(nom);
  if (etat !== 'done') carteKo = true;
  if (carteJobs.size) return;
  carteJobs = null;
  refreshMark('cartes', !carteKo, carteKo ? 'Téléchargement interrompu' : carteResume());
}
window.onCartes = (nom, recu, total, etat) => {
  // Langues de l'outil Traduction (trad.js), téléchargées comme une carte.
  if (nom.startsWith('trad-') || nom === 'moteur-trad') { if (window.onTrad) window.onTrad(nom, recu, total, etat); return; }
  if (nom === 'moteur-ocr') { if (etat === 'done') toast('Moteur de lecture installé'); else if (etat === 'error') toast('Téléchargement interrompu'); return; }
  if (nom.startsWith('dico-')) { if (window.onDico) window.onDico(nom, recu, total, etat); return; }
  carteSyncSuit(nom, etat);
  if (etat === 'error') carteErreurs.add(nom); else carteErreurs.delete(nom);
  if (nom === 'energie') {
    const b = document.getElementById('mnrjdl');
    if (etat === 'run') { if (b && total) b.lastChild.textContent = `Réseaux de l’énergie · ${Math.floor(recu / total * 100)} %`; return; }
    if (etat === 'error') toast('Téléchargement interrompu');
    // Fichier arrivé, carte ouverte : on la rouvre pour montrer les familles à cocher, panneau ouvert.
    if (etat === 'done' && b && carteMap) { carteStop(); renderFullMap(); $('#mlay').click(); }
    return;
  }
  if (!location.hash.startsWith('#/map-dl') && !(location.hash.startsWith('#/map') && !carteMap)) return;
  if (etat !== 'run') { if (etat === 'error') { toast('Téléchargement interrompu'); announce('Téléchargement interrompu'); } else if (etat === 'done') announce('Carte téléchargée'); return setTimeout(renderCarteDl, 100); }
  const b = document.getElementById(`cq-${nom}`), l = (CARTE_CALQUES.find(([k]) => nom.endsWith('-' + k)) || [])[1];
  if (b && total) b.textContent = `${l} ${Math.floor(recu / total * 100)} %`;
  const code = nom.split('-')[0], st = document.getElementById(`cs-${code}`);
  if (!st) return setTimeout(renderCarteDl, 100);
  const d = carteDepEtat(code, carteEtat(), store.get('carteVerif', {}).tailles || {});
  st.textContent = d.run.length ? `${d.pct} %` : [d.taille ? carteOctets(d.taille) : '', d.txt].filter(Boolean).join(' · ');
};

function carteOctetsB64(s) {
  const b = atob(s), u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u.buffer;
}
const CARTE_VIDE = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
function carteLib() {
  if (window.maplibregl) return Promise.resolve();
  const css = document.createElement('link');
  css.rel = 'stylesheet'; css.href = 'carte/maplibre-gl.css';
  document.head.append(css);
  return new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = 'carte/maplibre-gl.js'; s.onerror = ko;
    s.onload = () => {
      maplibregl.addProtocol('otile', async p => {
        const [, c, z, x, y] = p.url.match(/^otile:\/\/(\w+)\/(\d+)\/(\d+)\/(\d+)/);
        const t = Cartes.tuile(c, +z, +x, +y);
        return { data: t ? carteOctetsB64(t) : c === 'photo' ? carteOctetsB64(CARTE_VIDE) : new ArrayBuffer(0) };
      });
      maplibregl.addProtocol('oasset', async p => {
        const t = Cartes.asset(`carte/${decodeURIComponent(p.url.slice(9))}`);
        const data = t ? carteOctetsB64(t) : new ArrayBuffer(0);
        return { data: p.type === 'json' ? JSON.parse(new TextDecoder().decode(data)) : data };
      });
      ok();
    };
    document.head.append(s);
  });
}
const carteJson = n => JSON.parse(new TextDecoder().decode(carteOctetsB64(Cartes.asset(`carte/${n}`))));
// Style unique : plan de l'IGN, photo sous les noms, courbes au-dessus de la photo.
function carteStyle(has) {
  const s = carteJson('plan.json');
  // Le style de l'IGN arrête routes, chemins, voies ferrées, limites et noms au zoom 18 (dernier zoom de son service) :
  // sans cette limite, ils restent affichés jusqu'au zoom maximal de la carte.
  // Au zoom 18, il passe aussi en blanc chemins, sentiers et bords des routes, invisibles sur le fond blanc : on garde leur couleur du 17.
  const blanc = v => typeof v === 'string' && /^#f{3}(f{3})?$/i.test(v);
  const garde = p => {
    if (!p || !p.stops) return p;
    const i = p.stops.findIndex(([z, v]) => z >= 18 && blanc(v));
    return i > 0 && !blanc(p.stops[i - 1][1]) ? { ...p, stops: p.stops.slice(0, i) } : p;
  };
  const plan = has('plan') ? s.layers.map(l => {
    const { maxzoom, ...r } = l;
    if (l.maxzoom === 18) l = r;
    return l.paint ? { ...l, paint: Object.fromEntries(Object.entries(l.paint).map(([k, p]) => [k, garde(p)])) } : l;
  }) : [];
  // Plan téléchargé jusqu'au zoom 15 (2.0.33) ; tant qu'un département installé s'arrête au 14, la carte agrandit le 14.
  const zp = window.Cartes && Cartes.zoomMax ? Cartes.zoomMax('plan') : 0;
  // Le style de l'IGN mêle noms et surfaces : tous les noms passent au-dessus de la photo et des courbes, tout le reste dessous.
  const noms = plan.filter(l => l.type === 'symbol');
  const layers = [{ id: 'fond', type: 'background', paint: { 'background-color': '#f4f1ea' } }, ...plan.filter(l => l.type !== 'symbol')];
  s.glyphs = 'oasset://fonts/{fontstack}/{range}.pbf';
  s.sprite = 'oasset://sprite/PlanIgn';
  s.sources = {};
  if (has('plan')) s.sources.plan_ign = { type: 'vector', tiles: ['otile://plan/{z}/{x}/{y}'], minzoom: 5, maxzoom: Math.min(15, Math.max(14, zp)) };
  if (has('photo')) {
    s.sources.photo = { type: 'raster', tiles: ['otile://photo/{z}/{x}/{y}'], tileSize: 256, minzoom: 8, maxzoom: 15 };
    layers.push({ id: 'photo', type: 'raster', source: 'photo', layout: { visibility: 'none' } });
  }
  if (has('courbes')) {
    s.sources.isohypse = { type: 'vector', tiles: ['otile://courbes/{z}/{x}/{y}'], minzoom: 14, maxzoom: 14 };
    layers.push(...carteJson('courbes.json').layers.map(l => ({ ...l, id: `c-${l.id}`, layout: { ...l.layout, visibility: 'none' } })));
  }
  // Altitude écrite sur les courbes maîtresses (importance 1), avec les noms, au-dessus de la photo.
  const cotes = has('courbes') ? [{ id: 'c-cotes', type: 'symbol', source: 'isohypse', 'source-layer': 'courbe', minzoom: 14, filter: ['==', ['to-string', ['get', 'importance']], '1'],
    layout: { visibility: 'none', 'symbol-placement': 'line', 'symbol-spacing': 350, 'text-field': ['to-string', ['get', 'altitude']], 'text-font': ['Source Sans Pro Italic'], 'text-size': 12, 'text-max-angle': 25, 'text-keep-upright': true },
    paint: { 'text-color': '#7a4f2a', 'text-halo-color': '#fff', 'text-halo-width': 1.2 } }] : [];
  s.layers = [...layers, ...noms, ...cotes];
  delete s.metadata;
  return s;
}
function carteVoir(k, on) {
  if (!carteMap) return;
  carteMap.getStyle().layers.filter(l => k === 'photo' ? l.id === 'photo' : l.id.startsWith('c-'))
    .forEach(l => carteMap.setLayoutProperty(l.id, 'visibility', on ? 'visible' : 'none'));
}
// ----- Lieux sur la carte -----
// Une couleur par famille, une icône par type ; les lieux viennent de Lieux autour de moi et des ressources.
const CARTE_FAM = [['secours', 'Secours et santé', '#d32f2f'], ['eau', 'Eau', '#1e88e5'], ['nature', 'Nature', '#43a047'], ['alim', 'Alimentation', '#ef6c00'],
  ['carbu', 'Carburant', '#8e24aa'], ['abri', 'Abri et services', '#795548'], ['outils', 'Matériaux et outils', '#616161'], ['equip', 'Équipements et énergie', '#f9a825']];
const CARTE_TYPES = {
  'Mes points': ['perso', 'etoile'], 'Hôpital': ['secours', 'hopital'], 'Pharmacie': ['secours', 'croix'], 'Défibrillateur': ['secours', 'eclair'], 'Médecin': ['secours', 'croix'],
  'Police': ['secours', 'bouclier'], 'Gendarmerie ou police': ['secours', 'bouclier'], 'Pompiers': ['secours', 'flamme'], 'Téléphone d\x27urgence': ['secours', 'tel'],
  'Eau potable': ['eau', 'goutte'], 'Source': ['eau', 'goutte'], 'Point d\x27eau': ['eau', 'goutte'], 'Toilettes': ['eau', 'goutte'], 'Douche': ['eau', 'goutte'],
  'Rivière ou canal': ['eau', 'vague'], 'Ruisseau': ['eau', 'vague'], 'Lac, étang ou réservoir': ['eau', 'vague'], 'Château d\x27eau': ['eau', 'goutte'],
  'Réservoir couvert': ['eau', 'goutte'], 'Barrage': ['eau', 'vague'],
  'Forêt ou bois': ['nature', 'arbre'], 'Réserve naturelle': ['nature', 'arbre'], 'Verger': ['nature', 'arbre'],
  'Supermarché': ['alim', 'panier'], 'Boulangerie': ['alim', 'panier'], 'Marché': ['alim', 'panier'], 'Vente à la ferme': ['alim', 'panier'], 'Moulin': ['alim', 'moulin'],
  'Station-service': ['carbu', 'pompe'], 'Station-service en rupture': ['carbu', 'rupture'],
  'Refuge': ['abri', 'maison'], 'Refuge de montagne': ['abri', 'maison'], 'Refuge non gardé': ['abri', 'maison'], 'Camping': ['abri', 'tente'],
  'Point de rassemblement': ['abri', 'personnes'], 'École': ['abri', 'livre'], 'Collège': ['abri', 'livre'], 'Lycée': ['abri', 'livre'],
  'Autre établissement scolaire': ['abri', 'livre'], 'Enseignement supérieur': ['abri', 'livre'], 'Salle des fêtes': ['abri', 'maison'], 'Gymnase': ['abri', 'maison'],
  'Lieu de culte': ['abri', 'culte'], 'Bureau de poste': ['abri', 'lettre'], 'Distributeur de billets': ['abri', 'euro'], 'Vétérinaire': ['abri', 'croix'],
  'Déchetterie': ['outils', 'cle'], 'Bricolage ou quincaillerie': ['outils', 'cle'], 'Magasin agricole': ['outils', 'cle'], 'Scierie ou dépôt de bois': ['outils', 'cle'],
  'Garage auto': ['outils', 'cle'], 'Sport, chasse ou pêche': ['outils', 'cle'],
  'Gare': ['equip', 'train'], 'Mairie': ['equip', 'colonnes'], 'Pont': ['equip', 'pont'], 'Centrale électrique': ['equip', 'eclair'],
};
// Pictogrammes tracés en blanc sur la pastille (repère 24 × 24).
const CARTE_GLYPHES = {
  hopital: 'M8 6v12M16 6v12M8 12h8', croix: 'M12 6v12M6 12h12', eclair: 'M13 4l-5 9h4l-1 7 5-9h-4z',
  bouclier: 'M12 4l6 2.5v5c0 4-2.7 6.7-6 8.5-3.3-1.8-6-4.5-6-8.5v-5z', flamme: 'M12 4c1 3 4 4.5 4 8.5a4 4 0 0 1-8 0c0-2 1-3 2-4 0 1.5 1 2.5 2 2.5 0-2.5-1-4.5 0-7z',
  tel: 'M7 5h3l1.5 4-2 1.5a10 10 0 0 0 4 4l1.5-2 4 1.5v3a1.5 1.5 0 0 1-1.6 1.5A14 14 0 0 1 5.5 6.6 1.5 1.5 0 0 1 7 5z',
  goutte: 'M12 4c3 4 5.5 6.6 5.5 9.5a5.5 5.5 0 0 1-11 0C6.5 10.6 9 8 12 4z', vague: 'M4 10c2-2 4-2 6 0s4 2 6 0 4-2 4 0M4 15c2-2 4-2 6 0s4 2 6 0 4-2 4 0',
  arbre: 'M12 4l5 7h-3l4 5H6l4-5H7zM12 16v4', panier: 'M5 9h14l-1.5 9h-11zM9 9l3-4 3 4', moulin: 'M12 12L7 7M12 12l5-5M12 12l5 5M12 12l-5 5',
  pompe: 'M6 19V6a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v13M5 19h10M7 9h6M14 9h2l2 2v6a1.5 1.5 0 0 1-3 0v-3h-1',
  rupture: 'M6 19V6a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v13M5 19h10M4 4l16 16', maison: 'M5 11l7-6 7 6M7 10v8h10v-8', tente: 'M4 18L12 5l8 13zM12 18l-3-5',
  personnes: 'M9 7a2 2 0 1 0 0.01 0M15 7a2 2 0 1 0 0.01 0M5 18c0-3 2-5 4-5s4 2 4 5M11 18c0-3 2-5 4-5s4 2 4 5',
  livre: 'M4 6c3-1 6-1 8 1 2-2 5-2 8-1v12c-3-1-6-1-8 1-2-2-5-2-8-1zM12 7v12', culte: 'M12 4v16M8 9h8', lettre: 'M4 7h16v10H4zM4 7l8 6 8-6',
  euro: 'M17 7a5 5 0 1 0 0 10M6 10.5h7M6 13.5h7', cle: 'M14.5 5.5a4 4 0 0 0-5 5L5 15l4 4 4.5-4.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z',
  train: 'M8 4h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM6 10h12M9 16l-2 4M15 16l2 4',
  etoile: 'M12 5l2 4.2 4.6.6-3.4 3.2.9 4.6L12 15.4 7.9 17.6l.9-4.6-3.4-3.2 4.6-.6z',
  colonnes: 'M4 9l8-4 8 4M6 10v7M10 10v7M14 10v7M18 10v7M4 19h16', pont: 'M3 15h18M5 15c0-4 3-6 7-6s7 2 7 6M8 15v3M16 15v3', risque: 'M12 6v8M12 17.5v.5',
};
const carteCouleur = f => f === 'risque' ? '#c2185b' : f === 'perso' ? '#b5420f' : (CARTE_FAM.find(x => x[0] === f) || [])[2] || '#555';
// Pastille dessinée à la demande de MapLibre : cercle de la famille, contour blanc, pictogramme du type.
function carteIcone(id) {
  const [, f, g] = id.split('-'), r = 2, s = 26 * r, c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  x.beginPath(); x.arc(s / 2, s / 2, s / 2 - 1.5 * r, 0, 2 * Math.PI);
  x.fillStyle = carteCouleur(f); x.fill();
  x.lineWidth = 1.5 * r; x.strokeStyle = '#fff'; x.stroke();
  const k = 15 * r / 24;
  x.translate((s - 24 * k) / 2, (s - 24 * k) / 2); x.scale(k, k);
  x.lineWidth = 2.2; x.lineCap = x.lineJoin = 'round';
  x.stroke(new Path2D(CARTE_GLYPHES[g] || CARTE_GLYPHES.risque));
  return { width: s, height: s, data: x.getImageData(0, 0, s, s).data };
}
function carteLieux() {
  const out = [], add = (c, n, s, lat, lon) => {
    const t = CARTE_TYPES[c];
    if (t && lat != null) out.push({ c, f: t[0], g: t[1], n, s, lat, lon });
  };
  const p = typeof allPlaces === 'function' ? allPlaces() : null;
  if (p) for (const x of p.list) {
    const cat = MAP_CATS.find(m => x.tags.includes(m[2]));
    if (cat) add(cat[0], x.name || cat[0], lieuDetail(x, cat[2]), x.lat, x.lon);
  }
  const r = store.get('res', null);
  if (r) for (const [c, name, lat, lon, extra] of r.items) add(c, name || (extra && c !== 'Ruisseau' ? extra : c), name && extra ? extra : '', lat, lon);
  const cb = store.get('carbuNear', null);
  if (cb) for (const [name, lat, lon, o] of cb.list) add('Station-service en rupture', name, 'Rupture : ' + o.replace(/;/g, ', '), lat, lon);
  return out;
}
const carteGeo = l => ({ type: 'FeatureCollection', features: l.map(x => ({ type: 'Feature', properties: { i: `i-${x.f}-${x.g}`, n: x.n, s: x.s || '' }, geometry: { type: 'Point', coordinates: [x.lon, x.lat] } })) });
// Des points précis venus d'un outil (une catégorie, les risques) : la carte n'affiche qu'eux.
function cartePoints(titre, pts) {
  try { sessionStorage.setItem('cartePts', JSON.stringify({ titre, pts })); } catch { }
  location.hash = `#/map?pts=${Date.now()}`;
}
function carteStop() {
  clearTimeout(carteNuitT); clearInterval(carteNuitI);
  carteNuitT = carteNuitI = null;
  window.onThemeCarte = null;
  if (window.Cartes) Cartes.pleinEcran(false);
  if (carteMap) { carteMap.remove(); carteMap = null; carteMoi = null; }
}
// ----- Réseaux de l'énergie (2.56) : un fichier pour toute la France (tools/build-energie.mjs), lu par Cartes.entree -----
// Une famille par entrée du fichier ; chacune n'est lue qu'une fois cochée.
const CARTE_NRJ = [['elec', 'Lignes électriques', '#d7263d', 1], ['poste', 'Postes électriques', '#37474f', 2], ['gaz', 'Gaz', '#e8890c', 3],
  ['petrole', 'Hydrocarbures', '#7a4a1e', 4], ['centrale', 'Centrales', '#f2b705', 5]];
const CARTE_NRJ_TAILLE = 0.67e6;
const CARTE_FILIERES = { 'Nucléaire': '#f2b705', 'Hydraulique': '#1f6fd1', 'Thermique non renouvelable': '#616161', 'Eolien': '#22a39f', 'Bioénergies': '#6a994e', 'Energies Marines': '#0b7285', 'Stockage non hydraulique': '#c2255c' };
const carteNrjPresent = (e = carteEtat()) => 'energie' in e.fichiers;
function carteNrjLit(i) {
  const b = window.Cartes && Cartes.entree ? Cartes.entree('energie', i) : '';
  return b ? JSON.parse(new TextDecoder().decode(carteOctetsB64(b))) : { type: 'FeatureCollection', features: [] };
}
// Couches posées sous les lieux ; « avant » : première couche des lieux.
function carteNrjCouches(k, avant) {
  const src = `nrj-${k}`, w = m => ['interpolate', ['linear'], ['zoom'], 5, m * .7, 9, m * 1.4, 14, m * 3.5];
  const pose = l => carteMap.addLayer({ source: src, ...l }, carteMap.getLayer(avant) ? avant : undefined);
  if (k === 'elec') {
    pose({ id: 'nrj-elec-b', type: 'line', filter: ['<', ['get', 'kv'], 200], minzoom: 7, paint: { 'line-color': '#1f6fd1', 'line-width': w(.7) } });
    pose({ id: 'nrj-elec-m', type: 'line', filter: ['all', ['>=', ['get', 'kv'], 200], ['<', ['get', 'kv'], 300]], paint: { 'line-color': '#1b9e4b', 'line-width': w(1.3) } });
    pose({ id: 'nrj-elec-h', type: 'line', filter: ['>=', ['get', 'kv'], 300], paint: { 'line-color': '#d7263d', 'line-width': w(1.9) } });
  } else if (k === 'gaz') pose({ id: 'nrj-gaz', type: 'line', paint: { 'line-color': '#e8890c', 'line-width': w(1.1), 'line-opacity': .85 } });
  else if (k === 'petrole') pose({ id: 'nrj-petrole', type: 'line', paint: { 'line-color': '#7a4a1e', 'line-width': w(1), 'line-dasharray': [3, 2] } });
  else if (k === 'poste') pose({ id: 'nrj-poste', type: 'circle', minzoom: 9, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 2.5, 15, 6], 'circle-color': '#37474f', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 } });
  else pose({ id: 'nrj-centrale', type: 'circle', paint: {
    'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, ['interpolate', ['linear'], ['get', 'mw'], 50, 3, 1000, 6, 5500, 11], 12, ['interpolate', ['linear'], ['get', 'mw'], 50, 8, 5500, 24]],
    'circle-color': ['match', ['get', 'f'], ...Object.entries(CARTE_FILIERES).flat(), '#888'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
}
const carteNrjIds = k => k === 'elec' ? ['nrj-elec-b', 'nrj-elec-m', 'nrj-elec-h'] : [`nrj-${k}`];
function carteNrjVoir(k, on, avant) {
  if (!carteMap) return;
  if (on && !carteMap.getSource(`nrj-${k}`)) {
    carteMap.addSource(`nrj-${k}`, { type: 'geojson', data: carteNrjLit(CARTE_NRJ.find(x => x[0] === k)[3]) });
    carteNrjCouches(k, avant);
  }
  carteNrjIds(k).forEach(id => { if (carteMap.getLayer(id)) carteMap.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); });
}
// Appui sur une ligne, un poste ou une centrale : ce qu'elle est.
function carteNrjTouche(p) {
  const ids = CARTE_NRJ.flatMap(([k]) => carteNrjIds(k)).filter(id => carteMap.getLayer(id) && carteMap.getLayoutProperty(id, 'visibility') !== 'none');
  if (!ids.length || carteMap.queryRenderedFeatures(p, { layers: ['l-pts', 'l-amas'].filter(l => carteMap.getLayer(l)) }).length) return null;
  return carteMap.queryRenderedFeatures([[p.x - 10, p.y - 10], [p.x + 10, p.y + 10]], { layers: ids })[0] || null;
}
function carteNrjClic(ev) {
  const f = carteNrjTouche(ev.point);
  if (!f) return false;
  const q = f.properties;
  if (f.geometry.type === 'Point') {
    const [lon, lat] = f.geometry.coordinates;
    if (q.mw != null) carteBulle(q.n, `${q.f} · ${Number(q.mw).toLocaleString('fr-FR')} MW`, lat, lon, 8).addTo(carteMap);
    else carteBulle(q.n || 'Poste électrique', q.n ? 'Poste électrique' : '', lat, lon, 8).addTo(carteMap);
    return true;
  }
  const d = document.createElement('div'), b = document.createElement('b');
  d.className = 'mpop';
  b.textContent = q.kv ? `Ligne ${q.kv} kV` : q.g ? `Gazoduc ${q.g}` : 'Canalisation d’hydrocarbures';
  d.append(b);
  new maplibregl.Popup({ closeButton: false, maxWidth: '260px' }).setLngLat(ev.lngLat).setDOMContent(d).addTo(carteMap);
  return true;
}

function renderFullMap() {
  const e = carteEtat(), tous = Object.keys(e.fichiers), noms = tous.filter(n => !/-(lieux|adresses)$/.test(n) && !carteLangue(n) && n !== 'energie'), chercheOk = tous.length > noms.length;
  const has = k => noms.some(n => n.endsWith(`-${k}`));
  if (!noms.length) return renderCarteDl();
  document.body.className = 'mapfull';
  $('#pager').innerHTML = '';
  const vus = store.get('carteVus', { courbes: true, photo: false });
  const opts = [['courbes', 'Courbes de niveau'], ['photo', 'Vue du ciel']].filter(([k]) => has(k));
  // Ouverture depuis un outil : un point (lat, lon, n), des points (pts) ou des familles (f). Sinon les familles choisies ici.
  const prm = new URLSearchParams(location.hash.split('?')[1] || '');
  let pts = null;
  if (prm.get('pts')) try { pts = JSON.parse(sessionStorage.getItem('cartePts') || 'null'); } catch { }
  const pin = prm.get('lat') ? { lat: +prm.get('lat'), lon: +prm.get('lon'), n: prm.get('n') || '' } : null;
  carteLieu = pin ? { lat: pin.lat, lon: pin.lon, name: pin.n } : null;
  // « Aller » (2.0.2) : la carte suit la position vers ce point, avec la trace en cours.
  const vers = !!pin && prm.has('vers');
  const fParam = prm.get('f');
  // Une trace : « live » pour celle en cours (redessinée pendant la marche), sinon l'identifiant d'une trace enregistrée.
  const trId = prm.get('trace'), trFixe = !!trId && trId !== 'live';
  const fams = new Set(fParam ? (fParam === 'tout' ? CARTE_FAM.map(x => x[0]) : [fParam]) : store.get('carteFam', []));
  const nrjOk = carteNrjPresent(e), nrj = new Set(store.get('carteNrj', [])), nrjRun = e.encours.energie;
  $('#content').innerHTML = `<div id="fullmap"></div>
    <button class="mbtn mlay" id="mlay" aria-label="Calques"><svg viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17l9 5 9-5"/></svg></button>
    <button class="mici" id="mici" hidden>Chercher ici</button>
    <button class="mfab" id="mfab" aria-label="Actions" aria-expanded="false">${icon('plus')}</button><div class="mfab-voile" id="mfabv" hidden></div><div class="mfab-menu" id="mfabm" hidden></div>
    <button class="mbtn mloc${(pin && !vers) || pts ? '' : ' on'}" id="mloc" aria-label="Ma position"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg></button>
    <div class="mpanel" id="mpanel" hidden>
      ${opts.map(([k, l]) => `<button data-clq="${k}" class="${vus[k] ? 'on' : ''}">${l}</button>`).join('')}
      <div class="mseg">${[['jour', 'Jour'], ['nuit', 'Nuit'], ['auto', 'Auto']].map(([k, l]) => `<button data-nuit="${k}" class="${store.get('carteNuitMode', 'auto') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${CARTE_FAM.map(([k, l, c]) => `<button data-fam="${k}" class="mfam${fams.has(k) ? ' on' : ''}"><i style="background:${c}"></i>${l}</button>`).join('')}
      ${nrjOk ? CARTE_NRJ.map(([k, l, c]) => `<button data-nrj="${k}" class="mfam${nrj.has(k) ? ' on' : ''}"><i style="background:${c}"></i>${l}</button>`).join('')
        : `<button id="mnrjdl" class="mfam"><i style="background:#d7263d"></i>Réseaux de l’énergie · ${nrjRun && nrjRun[1] ? `${Math.floor(nrjRun[0] / nrjRun[1] * 100)} %` : carteOctets(CARTE_NRJ_TAILLE)}</button>`}
      <a href="#/map-dl">Cartes</a>
    </div>${vers ? `<div class="mvers"><div class="mvers-t"><b>${escapeHtml(pin.n || 'Point')}</b><span id="mvd"></span></div>
      <button class="btn solid" id="mvtr" hidden>Tracer</button><button class="mvx" id="mvx" aria-label="Arrêter">${icon('close')}</button></div>` : ''}<button class="mrose" id="mrose" aria-label="Orientation"><svg viewBox="0 0 48 48"><path class="w" d="M8 26l16-4 16 4-16 4z"/><path class="s" d="M24 42l-4-16h8z"/><path class="n" d="M24 14l4 12h-8z"/><text x="24" y="12" text-anchor="middle">N</text></svg></button><div class="mattr">© IGN</div>${chercheOk ? `<button class="mbtn mfind" id="mfind" aria-label="Rechercher"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/></svg></button><div class="mcherche" id="mcherche" hidden><input id="mq" type="search" aria-label="Rechercher" autocomplete="off"><div id="mres"></div></div>` : ''}`;
  if (window.Cartes) Cartes.pleinEcran(true);
  lastFix = lastFix || carteDerniere();
  const v = store.get('carteVue', null), from = lastFix || dataPos();
  // Par défaut la carte suit la position, et la direction regardée est en haut. Déplacer la carte au doigt fige la vue.
  let suivi = (!pin || vers) && !pts && !trFixe, nord = store.get('carteNord', false), doigts = false, mCap = null, camT = 0, vueT = 0, first = !pin && !pts && !trFixe;
  const suiviSet = on => { suivi = on; $('#mloc').classList.toggle('on', on); };
  const coneMaj = () => {
    if (!carteMoi) return;
    const el = carteMoi.getElement();
    el.classList.toggle('dir', mCap != null);
    if (mCap != null) el.firstChild.style.transform = `rotate(${mCap - carteMap.getBearing()}deg)`;
  };
  carteLib().then(carteFrance).then(() => {
    if (!$('#fullmap')) return;
    try {
      carteMap = new maplibregl.Map({
        container: 'fullmap', style: carteStyle(has), attributionControl: false, minZoom: 5, maxZoom: 19, dragRotate: false, pitchWithRotate: false,
        center: lastFix ? [lastFix.lon, lastFix.lat] : v ? v.c : from ? [from.lon, from.lat] : [5.6, 45.25], zoom: v ? v.z : from ? 13 : 9,
      });
    } catch { $('#content').innerHTML = '<p class="empty">Carte indisponible</p>'; document.body.className = 'reading'; return; }
    carteMap.touchPitch.disable();
    carteMap.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-left');
    carteMap.on('load', () => {
      opts.forEach(([k]) => carteVoir(k, !!vus[k]));
      carteFond([...new Set(noms.map(n => n.split('-')[0]))]);
      carteOffre(null);
      // Réseaux de l'énergie : sous les lieux (posés juste après), au-dessus du fond.
      if (nrjOk) nrj.forEach(k => carteNrjVoir(k, true));
      // Lieux : regroupés en pastilles numérotées quand on dézoome.
      const ptsL = pts ? pts.pts.map(x => { const t = CARTE_TYPES[x.c] || ['risque', 'risque']; return { f: t[0], g: t[1], n: x.name, s: x.desc || '', lat: x.lat, lon: x.lon }; }) : [];
      let lieux = carteLieux();
      // Depuis un outil (Risques…) : ses points toujours, plus les familles cochées, comme sur la carte ordinaire.
      const montre = () => [...ptsL, ...lieux.filter(x => fams.has(x.f))];
      carteMap.on('styleimagemissing', ev => { if (ev.id.startsWith('i-') && !carteMap.hasImage(ev.id)) carteMap.addImage(ev.id, carteIcone(ev.id), { pixelRatio: 2 }); });
      carteMap.addSource('lieux', { type: 'geojson', data: carteGeo(montre()), cluster: true, clusterMaxZoom: 14, clusterRadius: 45 });
      carteMap.addLayer({ id: 'l-amas', type: 'circle', source: 'lieux', filter: ['has', 'point_count'], paint: { 'circle-color': '#37474f', 'circle-radius': ['step', ['get', 'point_count'], 13, 10, 16, 50, 20], 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' } });
      carteMap.addLayer({ id: 'l-nb', type: 'symbol', source: 'lieux', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Source Sans Pro Bold'], 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
      carteMap.addLayer({ id: 'l-pts', type: 'symbol', source: 'lieux', filter: ['!', ['has', 'point_count']], layout: { 'icon-image': ['get', 'i'], 'icon-allow-overlap': true } });
      carteMap.on('click', 'l-amas', async ev => {
        const f = ev.features[0];
        const z = await carteMap.getSource('lieux').getClusterExpansionZoom(f.properties.cluster_id);
        suiviSet(false);
        carteMap.easeTo({ center: f.geometry.coordinates, zoom: z + 0.5 });
      });
      carteMap.on('click', 'l-pts', ev => {
        const f = ev.features[0], [lon, lat] = f.geometry.coordinates;
        carteBulle(f.properties.n, f.properties.s, lat, lon).addTo(carteMap);
      });
      ['l-amas', 'l-pts'].forEach(l => { carteMap.on('mouseenter', l, () => { carteMap.getCanvas().style.cursor = 'pointer'; }); });
      document.querySelectorAll('[data-nrj]').forEach(b => b.onclick = () => {
        const k = b.dataset.nrj;
        if (nrj.has(k)) nrj.delete(k); else nrj.add(k);
        b.classList.toggle('on', nrj.has(k));
        store.set('carteNrj', [...nrj]);
        carteNrjVoir(k, nrj.has(k), 'l-amas');
      });
      carteMap.on('click', carteNrjClic);
      document.querySelectorAll('[data-fam]').forEach(b => b.onclick = () => {
        const k = b.dataset.fam;
        if (fams.has(k)) fams.delete(k); else fams.add(k);
        b.classList.toggle('on', fams.has(k));
        store.set('carteFam', [...fams]);
        carteMap.getSource('lieux').setData(carteGeo(montre()));
      });
      // Vue de départ : le point demandé, ou les points les plus proches avec la position.
      if (vers) {
        // Position et arrivée dans la vue, puis la carte suit la position (direction regardée en haut, sauf nord fixe).
        new maplibregl.Marker({ color: '#c62828' }).setLngLat([pin.lon, pin.lat]).addTo(carteMap);
        if (lastFix) carteMap.fitBounds(new maplibregl.LngLatBounds([pin.lon, pin.lat], [pin.lon, pin.lat]).extend([lastFix.lon, lastFix.lat]), { padding: 90, maxZoom: 16, duration: 0 });
        else carteMap.jumpTo({ center: [pin.lon, pin.lat], zoom: Math.max(carteMap.getZoom(), 15) });
        versTrace();
      } else if (pin) {
        carteMap.jumpTo({ center: [pin.lon, pin.lat], zoom: Math.max(carteMap.getZoom(), 15) });
        const m = new maplibregl.Marker({ color: '#c62828' }).setLngLat([pin.lon, pin.lat]).setPopup(carteBulle(pin.n || 'Point', '', pin.lat, pin.lon, 40)).addTo(carteMap);
        if (pin.n) m.togglePopup();
      } else if (pts && ptsL.length) {
        const b = new maplibregl.LngLatBounds();
        ptsL.slice(0, 10).forEach(x => b.extend([x.lon, x.lat]));
        if (lastFix) b.extend([lastFix.lon, lastFix.lat]);
        carteMap.fitBounds(b, { padding: 70, maxZoom: 15, duration: 0 });
      }
      if (trId) carteTrace(trId);
      // Trace en cours (2.0.31) : affichée automatiquement sur la carte si elle est active.
      if (!trId && window.Track && Track.state() !== 'idle' && !carteMap.getSource('trace')) carteTrace('live');
      // « Chercher ici » (2.0) : la carte déplacée à plus de 7 km de la zone des lieux téléchargés propose de les
      // télécharger autour de son centre (même rayon de 15 km) ; les familles cochées dans les calques s'affichent.
      const ici = $('#mici');
      const iciMaj = () => {
        if (!ici) return;
        const c = carteMap.getCenter(), meta = placesMeta();
        const loin = !meta || distM({ lat: c.lat, lon: c.lng }, meta) > 7000;
        const ok = window.Lieux && (window.Maint ? Maint.online() : navigator.onLine) && carteMap.getZoom() >= 10;
        if (!ici.disabled) ici.hidden = !(loin && ok);
      };
      carteMap.on('moveend', iciMaj);
      iciMaj();
      if (ici) ici.onclick = () => {
        if (!fams.size) { toast('Cochez des familles de lieux dans les calques'); $('#mlay').click(); return; }
        const c = carteMap.getCenter(), at = { lat: c.lat, lon: c.lng };
        ici.disabled = true; ici.textContent = 'Recherche…';
        announce('Recherche des lieux autour de ce point');
        placesBusy = true;
        Lieux.refresh(at.lat, at.lon);
        if (window.Donnees) resDownload(at);
      };
      // Appelée quand les lieux ou les ressources arrivent : la carte se met à jour sans se recharger.
      window.carteLieuxMaj = () => {
        if (!carteMap || !carteMap.getSource('lieux')) return;
        lieux = carteLieux();
        carteMap.getSource('lieux').setData(carteGeo(montre()));
        if (ici && ici.disabled) {
          ici.disabled = false; ici.textContent = 'Chercher ici'; ici.hidden = true;
          const n = montre().length;
          announce(`${n} lieu${n > 1 ? 'x' : ''} affiché${n > 1 ? 's' : ''}`);
        }
        iciMaj();
      };
      // Dernière position connue affichée tout de suite, sans attendre le GPS.
      if (lastFix && onFix) onFix({ lat: lastFix.lat, lon: lastFix.lon });
    });
    carteMap.on('moveend', () => {
      if (suivi && Date.now() - vueT < 5000) return;
      vueT = Date.now();
      const c = carteMap.getCenter();
      store.set('carteVue', { c: [c.lng, c.lat], z: carteMap.getZoom() });
    });
    carteMap.on('dragstart', () => suiviSet(false));
    // Téléphone couché : carte en plein écran, barres masquées ; un appui sur la carte (hors lieu) les montre ou les cache.
    carteMap.on('click', e => {
      if (!matchMedia('(orientation: landscape)').matches) return;
      if (carteMap.queryRenderedFeatures(e.point, { layers: ['l-pts', 'l-amas', 'fr-fond'].filter(l => carteMap.getLayer(l)) }).length) return;
      document.body.classList.toggle('mbarres');
      setTimeout(() => { if (carteMap) carteMap.resize(); }, 50);
    });
    // Tourner la carte à deux doigts arrête aussi le suivi ; la rose remet le nord en haut.
    carteMap.on('rotatestart', e => { if (e.originalEvent) suiviSet(false); });
    carteMap.on('rotate', () => { $('#mrose svg').style.transform = `rotate(${-carteMap.getBearing()}deg)`; coneMaj(); });
    const zone = $('#fullmap'), doigtsMaj = e => { doigts = e.touches.length > 0; };
    ['touchstart', 'touchend', 'touchcancel'].forEach(t => zone.addEventListener(t, doigtsMaj, { passive: true, capture: true }));
  }).catch(() => { $('#content').innerHTML = '<p class="empty">Carte indisponible</p>'; document.body.className = 'reading'; });
  // Mode nuit : plan et courbes inversés, simple baisse de luminosité sur la vue du ciel.
  // Jour et Nuit sont manuels ; Auto suit le thème de l'app (2.0.17 : clair → jour, sombre ou nuit rouge → nuit),
  // et non plus le capteur de lumière, qui pouvait mettre la carte en nuit dans une app en thème clair.
  const nuitMode = () => store.get('carteNuitMode', 'auto');
  const nuitMaj = () => {
    const m = nuitMode();
    document.body.classList.toggle('mnuit', m === 'nuit' || (m === 'auto' && document.documentElement.dataset.theme !== 'light'));
    document.body.classList.toggle('mphoto', !!vus.photo && has('photo'));
  };
  const nuitSource = () => { window.onThemeCarte = nuitMaj; nuitMaj(); };
  nuitSource();
  document.querySelectorAll('[data-nuit]').forEach(b => b.onclick = () => {
    store.set('carteNuitMode', b.dataset.nuit);
    document.querySelectorAll('[data-nuit]').forEach(x => x.classList.toggle('on', x === b));
    nuitSource();
  });
  if (chercheOk) {
    let attente = null, repere = null;
    const panneau = on => { $('#mcherche').hidden = !on; if (on) $('#mq').focus(); else $('#mq').blur(); };
    $('#mfind').onclick = () => panneau($('#mcherche').hidden);
    const GENRES = ['Localité', 'Relief', 'Eau', 'Lieu-dit', 'Bâtiment'];
    window.onCartesCherche = (id, r) => {
      if (id !== carteQ || !$('#mres')) return;
      const zone = $('#mres');
      zone.replaceChildren(...r.map(x => {
        const b = document.createElement('button'), t = document.createElement('b'), s = document.createElement('small');
        t.textContent = x.t; s.textContent = x.s || GENRES[x.k];
        b.append(t, s);
        b.onclick = () => {
          panneau(false);
          suiviSet(false);
          if (!carteMap) return;
          if (repere) repere.remove();
          repere = new maplibregl.Marker({ color: '#c62828' }).setLngLat([x.o, x.a]).addTo(carteMap);
          carteLieu = { lat: x.a, lon: x.o, name: x.t };
          carteMap.easeTo({ center: [x.o, x.a], zoom: Math.max(carteMap.getZoom(), x.z) });
        };
        return b;
      }));
      if (!r.length) zone.innerHTML = '<p class="empty">Aucun résultat</p>';
    };
    $('#mq').oninput = () => {
      clearTimeout(attente);
      const q = $('#mq').value.trim();
      if (q.length < 2) { carteQ++; $('#mres').replaceChildren(); return; }
      attente = setTimeout(() => Cartes.chercher(++carteQ, q), 250);
    };
  }
  function versTrace() {
    const st = window.Track ? Track.state() : 'idle', b = $('#mvtr');
    if (st !== 'idle' && carteMap && !carteMap.getSource('trace')) carteTrace('live');
    if (b) b.hidden = !window.Track || st !== 'idle';
  }
  if (vers) {
    if (window.Device) Device.keepAwake(true);
    $('#mvx').onclick = () => history.back();
    $('#mvtr').onclick = () => {
      store.set('traceGoal', pin.n || '');
      const go = () => { if (Track.start()) setTimeout(versTrace, 300); else return false; };
      if (go() === false) window.onTrackPermission = go;
    };
  }
  carteFab(() => suiviSet(false));
  const panneau = ouvert => { $('#mpanel').hidden = !ouvert; $('#mlay').setAttribute('aria-expanded', String(ouvert)); };
  $('#mlay').onclick = () => panneau($('#mpanel').hidden);
  panneau(false);
  if ($('#mnrjdl')) $('#mnrjdl').onclick = () => {
    if (!window.Cartes) return;
    if (!(window.Maint ? Maint.online() : navigator.onLine)) return toast('Pas de réseau');
    Cartes.telecharger('energie');
  };
  document.querySelectorAll('[data-clq]').forEach(b => b.onclick = () => {
    const k = b.dataset.clq; vus[k] = !vus[k];
    store.set('carteVus', vus); b.classList.toggle('on', vus[k]); carteVoir(k, vus[k]);
    nuitMaj();
  });
  $('#mloc').onclick = () => {
    if (!lastFix) return toast('Position inconnue');
    suiviSet(true);
    if (carteMap) carteMap.easeTo({ center: [lastFix.lon, lastFix.lat], zoom: Math.max(carteMap.getZoom(), 14), bearing: nord ? 0 : mCap != null ? mCap : carteMap.getBearing() });
  };
  $('#mrose').onclick = () => {
    nord = !nord;
    store.set('carteNord', nord);
    if (!nord) suiviSet(true);
    else if (carteMap) carteMap.easeTo({ bearing: 0 });
  };
  onFix = s => {
    if (s.lat != null) lastFix = { lat: s.lat, lon: s.lon };
    if (vers && lastFix && $('#mvd')) $('#mvd').textContent = fmtDist(distM(lastFix, pin));
    if (!carteMap) return;
    const cap = s.v > 1.5 && s.c != null ? s.c : s.h != null ? s.h + (s.d || 0) : null;
    if (cap != null) mCap = cap;
    const ll = lastFix && [lastFix.lon, lastFix.lat];
    if (ll && !carteMoi) {
      const el = document.createElement('div');
      el.className = 'mme'; el.innerHTML = '<i></i><b></b>';
      carteMoi = new maplibregl.Marker({ element: el }).setLngLat(ll).addTo(carteMap);
    } else if (ll) carteMoi.setLngLat(ll);
    coneMaj();
    if (first && ll) { first = false; carteMap.jumpTo({ center: ll, zoom: v ? carteMap.getZoom() : Math.max(carteMap.getZoom(), 13) }); }
    if (!suivi || doigts || carteMap.isZooming() || Date.now() - camT < 120) return;
    const b = nord ? 0 : mCap != null ? mCap : carteMap.getBearing();
    // « Aller » : la position et l'arrivée restent toutes deux à l'écran, la carte se resserre en approchant.
    if (vers && ll) {
      const cam = carteMap.cameraForBounds(new maplibregl.LngLatBounds(ll, ll).extend([pin.lon, pin.lat]), { padding: { top: 90, bottom: 100, left: 50, right: 70 }, maxZoom: 17, bearing: b });
      if (cam) { camT = Date.now(); carteMap.easeTo({ ...cam, bearing: b, duration: 300 }); }
      return;
    }
    const ecart = Math.abs(((b - carteMap.getBearing()) % 360 + 540) % 360 - 180);
    const bouge = ll && carteMap.project(ll).dist(carteMap.project(carteMap.getCenter())) >= 1;
    if (ecart < 1.5 && !bouge) return;
    camT = Date.now();
    carteMap.easeTo({ ...(ll ? { center: ll } : {}), bearing: b, duration: 160, easing: t => t });
  };
  if (window.Offline) Offline.start();
}

// Panneau des calques ouvert : un appui ailleurs (carte, rose, position, recherche…) le referme ; pas dans le panneau
// ni sur son bouton, qui l'ouvre et le ferme lui-même.
document.addEventListener('pointerdown', e => {
  const p = document.getElementById('mpanel');
  if (!p || p.hidden || e.target.closest('#mpanel, #mlay')) return;
  p.hidden = true;
  const b = document.getElementById('mlay');
  if (b) b.setAttribute('aria-expanded', 'false');
}, true);

// ----- Trace sur la carte (2.0) : enregistrée (vue ajustée sur elle) ou en cours (redessinée toutes les 3 s) -----
// Les points viennent du pont Track (format de parseTrack) ; un trait par segment, la pause coupe le trait.
let carteTraceT = null;
function carteTraceGeo(id) {
  const segs = window.Track ? parseTrack(Track.points(id === 'live' ? '' : id)) : [];
  const lignes = segs.filter(s => s.length > 1).map(s => s.map(p => [p.lon, p.lat]));
  const tous = segs.flat(), bouts = tous.length ? [['d', tous[0]], ...(id === 'live' ? [] : [['a', tous[tous.length - 1]]])] : [];
  return {
    ligne: { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lignes } },
    bouts: { type: 'FeatureCollection', features: bouts.map(([k, p]) => ({ type: 'Feature', properties: { k }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } })) },
    tous,
  };
}
function carteTrace(id) {
  const g = carteTraceGeo(id);
  carteMap.addSource('trace', { type: 'geojson', data: g.ligne });
  carteMap.addSource('trace-bouts', { type: 'geojson', data: g.bouts });
  // Trait épais et liseré clair : lisible sur le plan, le relief et la vue du ciel.
  carteMap.addLayer({ id: 'trace-lis', type: 'line', source: 'trace', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.9 } }, 'l-amas');
  carteMap.addLayer({ id: 'trace-l', type: 'line', source: 'trace', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#d9480f', 'line-width': 4.5 } }, 'l-amas');
  carteMap.addLayer({ id: 'trace-b', type: 'circle', source: 'trace-bouts', paint: { 'circle-radius': 7, 'circle-color': ['match', ['get', 'k'], 'd', '#2b8a3e', '#c92a2a'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } }, 'l-amas');
  if (id !== 'live' && g.tous.length) {
    const b = new maplibregl.LngLatBounds();
    g.tous.forEach(p => b.extend([p.lon, p.lat]));
    carteMap.fitBounds(b, { padding: 60, maxZoom: 16, duration: 0 });
  }
  clearInterval(carteTraceT);
  if (id === 'live') carteTraceT = setInterval(() => {
    if (!carteMap || !carteMap.getSource('trace') || !document.getElementById('fullmap')) return clearInterval(carteTraceT);
    const n = carteTraceGeo('live');
    carteMap.getSource('trace').setData(n.ligne);
    carteMap.getSource('trace-bouts').setData(n.bouts);
  }, 3000);
}

// Bulle d'un point sur la carte (2.0) : nom, détail, distance, « Aller » (la carte vers ce point) et « Itinéraire » (CoMaps).
function carteBulle(n, detail, lat, lon, offset = 14) {
  const d = document.createElement('div');
  d.className = 'mpop';
  const ligne = (tag, t) => { if (!t) return; const el = document.createElement(tag); el.textContent = t; d.append(el); };
  ligne('b', n); ligne('small', detail); ligne('small', lastFix ? fmtDist(distM(lastFix, { lat, lon })) : '');
  const a = document.createElement('div'); a.className = 'mpop-a';
  a.innerHTML = `<button class="btn solid">Aller</button><a class="btn" href="geo:${lat},${lon}?z=17&q=${lat},${lon}(${encodeURIComponent(n)})">Itinéraire</a>`;
  a.querySelector('button').onclick = () => { location.hash = `#/map?vers=1&lat=${lat}&lon=${lon}&n=${encodeURIComponent(n)}`; };
  d.append(a);
  return new maplibregl.Popup({ closeButton: false, maxWidth: '260px', offset }).setLngLat([lon, lat]).setDOMContent(d);
}

// ----- Mini-carte d'une trace (2.0.9) : plan IGN en fond, trace par-dessus, sans geste ; un appui ouvre la grande carte -----
// Renvoie { maj } (à appeler pour une trace en cours), ou null : pas de carte téléchargée à cet endroit, le dessin reste.
let carteMiniMap = null;
function carteTuileA(lat, lon) {
  const z = 10, n = 2 ** z, r = lat * Math.PI / 180;
  const x = Math.floor((lon + 180) / 360 * n), y = Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n);
  try { return !!Cartes.tuile('plan', z, x, y); } catch { return false; }
}
async function carteMini(box, id) {
  if (!box || !window.Cartes || !carteAny()) return null;
  const g = carteTraceGeo(id);
  if (g.tous.length < 2) return null;
  const mil = g.tous[Math.floor(g.tous.length / 2)];
  if (!carteTuileA(mil.lat, mil.lon)) return null;
  const noms = Object.keys(carteEtat().fichiers).filter(n => !/-(lieux|adresses)$/.test(n) && !carteLangue(n));
  const has = k => noms.some(n => n.endsWith(`-${k}`));
  try { await carteLib(); await carteFrance(); } catch { return null; }
  if (!box.isConnected) return null;
  if (carteMiniMap) { try { carteMiniMap.remove(); } catch { } carteMiniMap = null; }
  box.className = 'tmap'; box.innerHTML = '<div class="tmap-attr">© IGN</div>';
  box.setAttribute('role', 'link'); box.setAttribute('aria-label', 'Voir la trace sur la carte'); box.tabIndex = 0;
  box.onclick = () => { location.hash = `#/map?trace=${id}`; };
  let m;
  try { m = new maplibregl.Map({ container: box, style: carteStyle(has), attributionControl: false, interactive: false }); } catch { return null; }
  carteMiniMap = m;
  const cadre = (geo, anim) => { const b = new maplibregl.LngLatBounds(); geo.tous.forEach(p => b.extend([p.lon, p.lat])); m.fitBounds(b, { padding: 28, maxZoom: 16, duration: anim ? 300 : 0 }); };
  cadre(g, false);
  m.on('load', () => {
    m.addSource('trace', { type: 'geojson', data: g.ligne });
    m.addSource('trace-bouts', { type: 'geojson', data: g.bouts });
    m.addLayer({ id: 'trace-lis', type: 'line', source: 'trace', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.9 } });
    m.addLayer({ id: 'trace-l', type: 'line', source: 'trace', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#d9480f', 'line-width': 4.5 } });
    m.addLayer({ id: 'trace-b', type: 'circle', source: 'trace-bouts', paint: { 'circle-radius': 7, 'circle-color': ['match', ['get', 'k'], 'd', '#2b8a3e', '#c92a2a'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } });
  });
  return {
    maj() {
      if (!box.isConnected || !m.getSource('trace')) return;
      const n = carteTraceGeo(id);
      m.getSource('trace').setData(n.ligne);
      m.getSource('trace-bouts').setData(n.bouts);
      if (n.tous.length > 1) cadre(n, true);
    },
  };
}

// ----- Bouton « + » de la carte (2.0.10) : trace, point, Mes points, Mes traces, Boussole, Météo, Me signaler (Signaux) -----
function carteFab(stopSuivi = () => {}) {
  const fab = $('#mfab'), menu = $('#mfabm'), voile = $('#mfabv');
  if (!fab) return;
  const ouvre = on => {
    menu.hidden = voile.hidden = !on;
    fab.innerHTML = icon(on ? 'close' : 'plus');
    fab.setAttribute('aria-expanded', String(on));
    fab.setAttribute('aria-label', on ? 'Fermer les actions' : 'Actions');
    if (on) dessine();
  };
  const st = () => window.Track ? Track.state() : 'idle';
  const actions = () => [
    st() === 'idle' ? ['trace', 'rec', 'Démarrer une trace'] : ['tracevoir', 'rec', 'Trace en cours'],
    ['point', 'pin-add', 'Marquer ce point'],
    ['points', 'star', 'Mes points'],
    ['traces', 'route', 'Mes traces'],
    ['boussole', 'compass', 'Boussole'],
    ['meteo', 'meteo', 'Météo'],
    ['signal', 'torch', 'Me signaler'],
  ];
  const dessine = () => {
    menu.innerHTML = actions().map(([k, ic, l]) => `<button class="mfab-i" data-act="${k}"><span>${l}</span><i>${icon(ic)}</i></button>`).join('');
    menu.querySelectorAll('[data-act]').forEach(b => b.onclick = () => { ouvre(false); FAB[b.dataset.act](); });
  };
  const FAB = {
    trace() {
      if (!window.Track) return;
      store.set('traceGoal', '');
      const ok = () => { if (carteMap && !carteMap.getSource('trace')) carteTrace('live'); toast('Trace démarrée'); };
      if (Track.start()) ok();
      else window.onTrackPermission = () => { if (Track.start()) ok(); };
    },
    tracevoir() { location.hash = '#/trace'; },
    // Viseur (2.0.24) : une croix fixe au centre ; on déplace et on zoome la carte dessous, puis on valide.
    // Il part du repère rouge s'il y en a un (lieu cherché), dont il garde le nom si on ne bouge pas.
    point() {
      if (!carteMap) return;
      stopSuivi();
      document.querySelectorAll('.maplibregl-popup').forEach(p => p.remove());
      const L = carteLieu;
      if (L) carteMap.jumpTo({ center: [L.lon, L.lat], zoom: Math.max(carteMap.getZoom(), 15) });
      const vise = document.createElement('div');
      vise.className = 'mvise';
      vise.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="9"/><path d="M24 2v14M24 32v14M2 24h14M32 24h14"/></svg>';
      const barre = document.createElement('div');
      barre.className = 'mvise-bar';
      barre.innerHTML = btn('Annuler', { id: 'mvisex' }) + btn('Ajouter à mes points', { kind: 'solid', id: 'mviseok' });
      $('#content').append(vise, barre);
      fab.hidden = true;
      const fin = () => { vise.remove(); barre.remove(); fab.hidden = false; };
      $('#mvisex').onclick = fin;
      $('#mviseok').onclick = () => {
        const c = carteMap.getCenter(), p = { lat: c.lat, lon: c.lng };
        const nom = L && L.name && distM(p, L) < 15 ? L.name : `Point du ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${fmtTime(new Date())}`;
        store.set('points', [{ id: Date.now().toString(36), name: nom, lat: p.lat, lon: p.lon, addr: '' }, ...points()]);
        fin();
        toast(`${nom} enregistré dans Mes points`);
      };
    },
    // Mes points : liste, comme Mes traces ; un point choisi s'affiche sur la carte.
    points() {
      const l = points();
      if (!l.length) return toast('Aucun point enregistré');
      const box = document.createElement('div');
      box.className = 'modal sheet';
      box.innerHTML = `<div class="modal-card"><h2>Mes points</h2><div class="plist">${l.slice(0, 20).map(p => listRow({ title: p.name, sub: p.addr || undefined, data: { pi: p.id } })).join('')}</div>
        <div class="actions">${btn('Fermer', { id: 'ptclose' })}</div></div>`;
      openDialog(box);
      const close = () => box.remove();
      box.querySelector('#ptclose').onclick = close;
      box.querySelectorAll('[data-pi]').forEach(r => r.onclick = () => {
        const p = l.find(x => x.id === r.dataset.pi);
        close();
        uiAfterClose(() => cartePoints('Mes points', [{ lat: p.lat, lon: p.lon, name: p.name, desc: p.addr || '', c: 'Mes points' }]));
      });
      box.addEventListener('click', e => { if (e.target === box) close(); });
    },
    traces() {
      const l = traces();
      if (!l.length) return toast('Aucune trace enregistrée');
      const box = document.createElement('div');
      box.className = 'modal sheet';
      box.innerHTML = `<div class="modal-card"><h2>Mes traces</h2><div class="plist">${l.slice(0, 12).map(t => listRow({ title: traceName(t), sub: new Date(t.start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }), data: { tr: t.id } })).join('')}</div>
        <div class="actions">${btn('Fermer', { id: 'trclose' })}</div></div>`;
      openDialog(box);
      const close = () => box.remove();
      box.querySelector('#trclose').onclick = close;
      box.querySelectorAll('[data-tr]').forEach(r => r.onclick = () => { close(); uiAfterClose(() => { location.hash = `#/map?trace=${r.dataset.tr}`; }); });
      box.addEventListener('click', e => { if (e.target === box) close(); });
    },
    boussole() { location.hash = '#/boussole'; },
    meteo() { location.hash = '#/meteo'; },
    signal() { location.hash = '#/lampe'; },
  };
  fab.onclick = () => ouvre(menu.hidden);
  voile.onclick = () => ouvre(false);
}
