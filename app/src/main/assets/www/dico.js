// ----- Dictionnaire (2.0.36) : termes médicaux en français, dictionnaires bilingues téléchargeables -----
// Chargé avant app.js : les fonctions d'app.js (renderPage, icon, fold, escapeHtml…) ne servent qu'à l'appel.

// Termes médicaux : vocabulaire de santé du Wiktionnaire (termes-medicaux.js, fabriqué par
// tools/build-termes-medicaux.mjs), chargé à la première recherche. Entrée : [mot, nature, [[domaine, définition]…]].
let TERMES_L = null, termesChargement = null;
function chargerTermes() {
  if (TERMES_L) return Promise.resolve(TERMES_L);
  if (!termesChargement) termesChargement = new Promise(ok => {
    const s = document.createElement('script');
    s.src = 'termes-medicaux.js';
    s.onload = () => { TERMES_L = (window.TERMES || []).map(t => ({ t, f: fold(t[0]) })); ok(TERMES_L); };
    s.onerror = () => { TERMES_L = []; ok(TERMES_L); };
    document.head.appendChild(s);
  });
  return termesChargement;
}
// Le mot exact d'abord, puis les mots qui commencent par la recherche, puis ceux qui la contiennent.
function chercherTermes(q, max = 40, exact = false) {
  if (!TERMES_L) return [];
  const k = fold(q.trim());
  if (k.length < (exact ? 2 : 3)) return [];
  const res = [];
  for (const e of TERMES_L) {
    const r = e.f === k ? 0 : exact ? -1 : e.f.startsWith(k) ? 1 : e.f.includes(k) ? 2 : -1;
    if (r >= 0) res.push([r, e.f.length, e.t]);
  }
  return res.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, max).map(r => r[2]);
}
// Fiche de la bibliothèque qui porte le nom du mot (« Tibia », « Paracétamol »), s'il y en a une.
let dicoFiches = null;
function dicoFiche(mot) {
  if (!dicoFiches) { dicoFiches = {}; for (const id of Object.keys(TITLE)) dicoFiches[fold(TITLE[id])] = dicoFiches[fold(TITLE[id])] || id; }
  return dicoFiches[fold(mot)] || null;
}
function termeHtml(t) {
  const id = dicoFiche(t[0]);
  return `<div class="medoc"><span class="dico-t"><b>${id ? `<a href="#/c/${id}">${escapeHtml(t[0])}</a>` : escapeHtml(t[0])}</b>${t[1] ? `<i class="wtag">${escapeHtml(t[1])}</i>` : ''}</span>
    ${t[2].map(([d, g]) => `<span class="dico-s">${escapeHtml(g)} <small>${escapeHtml(d)}</small></span>`).join('')}</div>`;
}

// Dictionnaires bilingues : WikDict (données du Wiktionnaire), un fichier par langue avec les deux sens
// (dico-en.otiles…, release cartes-2, fabriqués par tools/build-dicos.mjs), téléchargés comme une carte.
// Lecture par Cartes.entree(nom, i) : 0 index { a: […], b: […] }, puis les morceaux du sens a (langue → français)
// et ceux du sens b (français → langue). Entrée : [mot replié, mot, nature, [[sens, traductions]…]].
const DICO_LANGUES = [['en', 'Anglais'], ['es', 'Espagnol'], ['de', 'Allemand'], ['it', 'Italien']];
// Dictionnaire français (dico-fr, tools/build-dico-fr.mjs) : même format, sens a seul ; une forme fléchie renvoie à
// son mot : [mot replié, mot ou 0, '', « cheval »].
const DICO_TAILLES = { fr: 23.9e6, en: 5.1e6, es: 1.8e6, de: 4.7e6, it: 1.6e6 };
const dicoNom = lg => `dico-${lg}`;
const dicoLangueNom = lg => lg === 'fr' ? 'Français' : (DICO_LANGUES.find(l => l[0] === lg) || [, lg])[1];
const dicoForme = e => typeof e[3] === 'string';
const dicoLire = (lg, i) => {
  const b = window.Cartes && Cartes.entree ? Cartes.entree(dicoNom(lg), i) : '';
  return b ? JSON.parse(new TextDecoder().decode(tradOctets(b))) : null;
};
const dicoCache = new Map();
function dicoMorceau(lg, i) {
  const k = `${lg}:${i}`;
  if (!dicoCache.has(k)) {
    if (dicoCache.size > 40) dicoCache.delete(dicoCache.keys().next().value);
    dicoCache.set(k, dicoLire(lg, i));
  }
  return dicoCache.get(k);
}
function dicoPresent(lg) { try { return dicoNom(lg) in carteEtat().fichiers; } catch { return false; } }
const dicoInstalles = () => DICO_LANGUES.map(l => l[0]).filter(dicoPresent);
// Sens a (langue → français) ou b (français → langue) : le mot exact d'abord, puis ceux qui commencent par la recherche.
function chercherDico(lg, sens, q, max = 30, exact = false) {
  const ix = dicoMorceau(lg, 0);
  if (!ix) return [];
  // Les bilingues rangent « œuf » sous « oeuf », le français sous « œuf ».
  const f = fold(q.trim()), k = lg === 'fr' ? f : f.replace(/œ/g, 'oe').replace(/æ/g, 'ae'), debuts = ix[sens], decal = sens === 'a' ? 1 : 1 + ix.a.length;
  if (!k || !debuts.length) return [];
  let a = 0, b = debuts.length - 1, i = 0;
  while (a <= b) { const m = (a + b) >> 1; if (debuts[m] <= k) { i = m; a = m + 1; } else b = m - 1; }
  const res = [];
  for (let j = i; j < debuts.length && res.length < max * 3; j++) {
    const l = dicoMorceau(lg, decal + j) || [];
    let fini = false;
    for (const e of l) {
      if (e[0] < k || (dicoForme(e) && e[0] !== k)) continue;
      if (exact ? e[0] !== k : !e[0].startsWith(k)) { fini = true; break; }
      res.push(e);
    }
    if (fini) break;
  }
  return res.sort((x, y) => (x[0] !== k) - (y[0] !== k) || x[0].length - y[0].length).slice(0, max);
}
// Mot fléchi (pluriel, féminin) : sans résultat exact, on essaie sans la terminaison.
function dicoMot(lg, sens, mot) {
  for (const m of [mot, mot.replace(/(es|s)$/i, ''), mot.replace(/s$/i, ''), mot.replace(/e$/i, '')]) {
    if (m.length < 2) continue;
    const r = chercherDico(lg, sens, m, 6, true);
    if (r.length) return r;
  }
  return [];
}
// Français : définitions du mot, une forme fléchie remplacée par son mot (« chevaux » → cheval).
function frDefinitions(mot, max = 6) {
  const vus = new Set(), res = [];
  for (const m of new Set([mot, mot.toLowerCase(), mot.replace(/oe/gi, 'œ'), mot.replace(/ae/gi, 'æ')])) for (const e of chercherDico('fr', 'a', m, 8, true)) {
    const l = dicoForme(e) ? chercherDico('fr', 'a', e[3], 4, true).filter(x => !dicoForme(x)) : [e];
    for (const x of l) { const k = x[1] + '|' + x[2]; if (!vus.has(k)) { vus.add(k); res.push(x); } }
  }
  // Le mot tel qu'écrit d'abord, puis les mots en minuscules (« cheval » avant « Cheval »).
  const rang = x => x[1] === mot ? 0 : x[1] === x[1].toLowerCase() ? 1 : 2;
  return res.map((x, i) => [rang(x), i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]).slice(0, max);
}
function frChercher(q) {
  const exact = frDefinitions(q), vus = new Set(exact.map(e => e[1] + '|' + e[2]));
  return [...exact, ...chercherDico('fr', 'a', q, 40).filter(e => !dicoForme(e) && !vus.has(e[1] + '|' + e[2]))].slice(0, 40);
}
function dicoHtml(e) {
  return `<div class="medoc"><span class="dico-t"><b>${escapeHtml(e[1])}</b>${e[2] ? `<i class="wtag">${escapeHtml(e[2])}</i>` : ''}</span>
    ${e[3].map(([s, t]) => `<span class="dico-s">${escapeHtml(t)}${s ? ` <small>${escapeHtml(s)}</small>` : ''}</span>`).join('')}</div>`;
}

let dicoChoix = 'med', dicoQuery = '';
function renderDictionnaire() {
  const lg = dicoChoix, med = lg === 'med', e = typeof carteEtat === 'function' ? carteEtat() : { fichiers: {}, encours: {} };
  const pret = med || dicoNom(lg) in e.fichiers, run = !med && e.encours[dicoNom(lg)];
  const tailles = store.get('carteVerif', {}).tailles || {};
  // Taille de tout ce que le bouton télécharge : dictionnaire et traduction de la langue.
  const total = med ? 0 : langueManque([lg], [dicoNom(lg)]).reduce((t, n) => t + (tailles[n] || (n.startsWith('dico-') ? DICO_TAILLES[n.slice(5)] : n === 'moteur-trad' ? 1.9e6 : 25e6)), 0);
  const puces = chipGroup('Dictionnaire', [chip('Médical', { on: med, data: { dl: 'med' } }), chip('Français', { on: lg === 'fr', data: { dl: 'fr' } }), ...DICO_LANGUES.map(([c, l]) => chip(l, { on: lg === c, data: { dl: c } }))]);
  const dl = run ? `<div class="crow"><span>${dicoLangueNom(lg)}</span><small class="run" id="dcp">${run[1] ? Math.floor(run[0] / run[1] * 100) : 0} %</small></div>`
    : `<div class="crow"><span>${dicoLangueNom(lg)}</span><small>${carteOctets(total || DICO_TAILLES[lg])}</small>${btn('Télécharger', { kind: 'solid', id: 'dcdl' })}</div>`;
  renderPage('Dictionnaire', `<div class="notes">${puces}
    ${pret ? `<input id="dcq" class="field-area" type="search" placeholder="${med ? 'Terme médical' : lg === 'fr' ? 'Mot' : `Mot en ${dicoLangueNom(lg).toLowerCase()} ou en français`}" value="${escapeHtml(dicoQuery)}" autocomplete="off" autocapitalize="none">
      <div id="dcr"></div>` : `<div class="cacc">${dl}</div>`}
    ${!med && pret ? `<div class="cacc dico-g"><div class="crow"><span>${dicoLangueNom(lg)}</span><small>${carteOctets(e.fichiers[dicoNom(lg)])}</small>${btn('Supprimer', { id: 'dcdel' })}</div></div>` : ''}
    <p class="attrib">${med || lg === 'fr' ? 'Wiktionnaire' : 'WikDict · Wiktionnaire'} · CC BY-SA</p></div>`);
  document.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => { dicoChoix = b.dataset.dl; renderDictionnaire(); });
  window.onDico = (n, recu, total, etat) => {
    if (!location.hash.startsWith('#/dictionnaire')) return;
    if (etat !== 'run') { if (etat === 'error') toast('Téléchargement interrompu'); return setTimeout(renderDictionnaire, 200); }
    const p = $('#dcp');
    if (p && total) p.textContent = `${Math.floor(recu / total * 100)} %`; else if (!p) renderDictionnaire();
  };
  if ($('#dcdl')) $('#dcdl').onclick = () => {
    if (!window.Cartes) return toast('Disponible dans l’application');
    if (!(window.Maint ? Maint.online() : navigator.onLine)) return toast('Pas de réseau');
    langueManque([lg], [dicoNom(lg)]).forEach(n => Cartes.telecharger(n));
    setTimeout(renderDictionnaire, 300);
  };
  if ($('#dcdel')) $('#dcdel').onclick = () => {
    Cartes.supprimer(dicoNom(lg));
    [...dicoCache.keys()].filter(k => k.startsWith(lg + ':')).forEach(k => dicoCache.delete(k));
    setTimeout(renderDictionnaire, 200);
  };
  const input = $('#dcq');
  if (!input) return;
  const draw = () => {
    dicoQuery = input.value;
    const q = dicoQuery.trim();
    let h = '';
    if (med) h = chercherTermes(q).map(termeHtml).join('');
    else if (lg === 'fr') h = q.length >= 2 ? frChercher(q).map(dicoHtml).join('') : '';
    else if (q.length >= 2) {
      const a = chercherDico(lg, 'a', q), b = chercherDico(lg, 'b', q);
      if (a.length) h += `<h3 class="sheet-h">${dicoLangueNom(lg)} → Français</h3>` + a.map(dicoHtml).join('');
      if (b.length) h += `<h3 class="sheet-h">Français → ${dicoLangueNom(lg)}</h3>` + b.map(dicoHtml).join('');
    }
    $('#dcr').innerHTML = h || (q.length >= (med ? 3 : 2) && (!med || TERMES_L) ? '<p class="empty">Aucun mot trouvé</p>' : '');
  };
  input.addEventListener('input', draw);
  if (med) chargerTermes().then(() => { if (input.isConnected) draw(); }); else draw();
  if (!dicoQuery) input.focus();
}

// Recherche : un mot ou une phrase d'une langue traduits dans toutes les autres, français compris.
// Un mot passe par les dictionnaires (par le français entre deux langues étrangères), une phrase par le moteur de traduction.
const TRAD_ORDRE = ['fr', ...DICO_LANGUES.map(l => l[0])];
const tradMots = e => e[3].flatMap(([, t]) => t.split(/,\s*/)).map(x => x.replace(/\[\[|\]\]/g, '').trim()).filter(Boolean);
const tradCle = s => fold(s).replace(/œ/g, 'oe').replace(/æ/g, 'ae');
// Traductions d'un mot dans un sens, celles qui retraduites redonnent le mot d'abord (« eau » → water, pas saliva).
function tradSures(lg, sens, mot, max = 3) {
  const k = tradCle(mot), vus = new Set(), propre = /^\p{Lu}/u.test(mot);
  const c = chercherDico(lg, sens, mot, 3, true).filter(e => propre || e[2] !== 'nom propre').flatMap(tradMots)
    .filter(t => !vus.has(t.toLowerCase()) && vus.add(t.toLowerCase()));
  const sur = c.filter(t => chercherDico(lg, sens === 'a' ? 'b' : 'a', t, 3, true).some(e => tradMots(e).some(x => tradCle(x) === k)));
  return (sur.length ? sur : c.slice(0, 2)).slice(0, max);
}
function motTraductions(q) {
  const res = new Map(TRAD_ORDRE.map(l => [l, []])), k = tradCle(q), pivots = [], lgs = dicoInstalles();
  const ajoute = (l, mots) => mots.forEach(m => { const r = res.get(l); if (r.length < 4 && tradCle(m) !== k && !r.includes(m)) r.push(m); });
  // Le français sert de pivot entre deux langues étrangères ; une langue ne se traduit pas vers elle-même.
  if ((dicoPresent('fr') && frDefinitions(q, 1).length) || lgs.some(lg => chercherDico(lg, 'b', q, 1, true).length)) pivots.push([q, 'fr']);
  for (const lg of lgs) { const t = tradSures(lg, 'a', q); ajoute('fr', t); t.slice(0, 2).forEach(f => pivots.push([f, lg])); }
  for (const lg of lgs) for (const [f, src] of pivots) if (src !== lg) ajoute(lg, tradSures(lg, 'b', f));
  return TRAD_ORDRE.filter(l => res.get(l).length).map(l => [l, res.get(l).join(', ')]);
}
// Langue d'une phrase : petits mots propres à chaque langue, puis mots connus de son dictionnaire.
const TRAD_OUTILS = {
  fr: 'le les des du une est et dans pour sur avec qui pas ne au aux ce cette je tu nous vous sont mais ou',
  en: 'the and is are of to in for with that this it you not was be have has my your what where how',
  es: 'el los las del una es y en por para con que no está muy yo usted dónde como hay',
  de: 'der die das und ist nicht ein eine mit für auf den dem des ich sie wir zu wo wie ich bin',
  it: 'il lo gli della che è per con una non sono di del nel io sei dove come ci' };
let TRAD_OUTILS_S;
function phraseLangue(q) {
  TRAD_OUTILS_S = TRAD_OUTILS_S || Object.fromEntries(Object.entries(TRAD_OUTILS).map(([l, m]) => [l, new Set(m.split(' ').map(fold))]));
  const tous = fold(q).split(/[^\p{L}'’]+/u).filter(Boolean), mots = [...new Set(tous.filter(m => m.length >= 3))].slice(0, 12);
  const lgs = dicoInstalles(), connu = (lg, m) => lg === 'fr'
    ? (dicoPresent('fr') ? chercherDico('fr', 'a', m, 1, true) : lgs.flatMap(x => chercherDico(x, 'b', m, 1, true))).length > 0
    : chercherDico(lg, 'a', m, 1, true).length > 0;
  let best = null, n = 0;
  for (const lg of ['fr', ...lgs]) {
    const c = 2 * tous.filter(m => TRAD_OUTILS_S[lg].has(m)).length + mots.filter(m => connu(lg, m)).length;
    if (c > n) { best = lg; n = c; }
  }
  return best;
}
const tradRech = { cache: new Map(), timer: 0, q: '' };
const tradPret = (a, b) => { const f = carteEtat().fichiers; return 'moteur-trad' in f && tradEtapes(a, b).every(([x, y]) => tradNom(x, y) in f); };
// Traductions d'une phrase, faites en arrière-plan après une pause dans la frappe ; redraw les affiche.
function phraseTraductions(q, redraw) {
  if (tradRech.cache.has(q)) return tradRech.cache.get(q);
  clearTimeout(tradRech.timer);
  tradRech.q = q;
  tradRech.timer = setTimeout(async () => {
    const s = phraseLangue(q), cibles = s ? TRAD_ORDRE.filter(t => t !== s && tradPret(s, t)) : [];
    const res = [];
    tradRech.cache.set(q, res);
    if (tradRech.cache.size > 20) tradRech.cache.delete(tradRech.cache.keys().next().value);
    if (!cibles.length) return;
    try {
      const m = await tradCharge(), un = async (a, b, t) => {
        await tradModele(m, a, b);
        const [r] = await m.appel('translate', { models: [{ from: a, to: b }], texts: [{ text: t, html: false }] });
        return r.target.text;
      };
      // Par l'anglais une seule fois, puis de l'anglais vers chaque langue.
      const en = s === 'en' ? q : await un(s, 'en', q);
      for (const t of cibles) {
        if (tradRech.q !== q) return tradRech.cache.delete(q);
        res.push([t, t === 'en' ? en : s === 'en' ? await un('en', t, q) : await un('en', t, en)]);
        res.sort((a, b) => TRAD_ORDRE.indexOf(a[0]) - TRAD_ORDRE.indexOf(b[0]));
        redraw();
      }
    } catch { tradRech.cache.delete(q); }
  }, 700);
  return [];
}
function tradRowsHtml(rows) {
  return rows.length ? `<div class="medoc">${rows.map(([l, t]) => `<span class="dico-s"><i class="wtag">${dicoLangueNom(l)}</i>${escapeHtml(t)}</span>`).join('')}</div>` : '';
}

// Recherche de l'accueil : termes médicaux, traductions, et mot exact dans les dictionnaires installés.
function dicoExtraHtml(q, redraw) {
  q = q.trim();
  if (q.length < 3) return '';
  let h = '';
  redraw = redraw || (() => { if ($('#q') && $('#q').value.trim() === q) renderResults(); });
  if (!TERMES_L) chargerTermes().then(redraw);
  const t = chercherTermes(q, 3);
  const lien = (c, l) => `<h2 class="res-h"><a href="#/dictionnaire" data-dico="${c}" data-dicoq="${escapeHtml(q)}">${l}</a></h2>`;
  if (t.length) h += lien('med', 'Termes médicaux') + t.map(termeHtml).join('');
  const lienTrad = '<h2 class="res-h"><a href="#/traduction">Traductions</a></h2>';
  if (/\p{L}\s+\p{L}/u.test(q) && q.length <= 300 && /\p{L}/u.test(q)) {
    const r = typeof tradCharge === 'function' && window.Cartes ? phraseTraductions(q, redraw) : [];
    if (r.length) h += lienTrad + tradRowsHtml(r);
  }
  if (!/^[\p{L}' -]+$/u.test(q)) return h;
  if (!/\s/.test(q)) { const r = motTraductions(q); if (r.length) h += lienTrad + tradRowsHtml(r); }
  if (dicoPresent('fr')) { const f = frDefinitions(q, 2); if (f.length) h += lien('fr', 'Dictionnaire') + f.map(dicoHtml).join(''); }
  for (const lg of dicoInstalles()) {
    const r = [...chercherDico(lg, 'a', q, 2, true), ...chercherDico(lg, 'b', q, 2, true)];
    if (r.length) h += lien(lg, dicoLangueNom(lg)) + r.map(dicoHtml).join('');
  }
  return h;
}
function dicoExtraClic(root) {
  root.querySelectorAll('[data-dico]').forEach(a => a.addEventListener('click', () => { dicoChoix = a.dataset.dico; dicoQuery = a.dataset.dicoq; }));
}

// Traduction : un mot du texte (sélectionné) ou de la traduction (touché) s'ouvre dans le dictionnaire de sa langue.
function dicoFenetre(mot, lang) {
  mot = mot.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
  if (!mot) return;
  const box = document.createElement('div');
  box.className = 'modal sheet';
  const bloc = (titre, l, f) => l.length ? `<h3 class="sheet-h">${titre}</h3>${l.map(f).join('')}` : '';
  const rendu = () => {
    let h = '';
    if (lang === 'fr') {
      if (dicoPresent('fr')) h += frDefinitions(mot).map(dicoHtml).join('');
      h += bloc('Termes médicaux', chercherTermes(mot, 3, true), termeHtml);
      if (!dicoPresent('fr')) for (const lg of dicoInstalles()) h += bloc(`Français → ${dicoLangueNom(lg)}`, dicoMot(lg, 'b', mot), dicoHtml);
    } else if (dicoPresent(lang)) h += bloc(`${dicoLangueNom(lang)} → Français`, dicoMot(lang, 'a', mot), dicoHtml);
    const manque = (lang === 'fr' || DICO_LANGUES.some(l => l[0] === lang)) && !dicoPresent(lang);
    box.innerHTML = `<div class="modal-card"><h2>${escapeHtml(mot)}</h2>${h || (manque ? '' : '<p class="empty">Aucune définition</p>')}
      <div class="actions">${manque ? `<a class="btn solid" href="#/dictionnaire" id="dcgo">${escapeHtml(dicoLangueNom(lang))}</a>` : ''}${btn('Fermer', { id: 'dcclose' })}</div></div>`;
    box.querySelector('#dcclose').onclick = () => box.remove();
    const go = box.querySelector('#dcgo');
    if (go) go.onclick = () => { dicoChoix = lang; dicoQuery = ''; box.remove(); };
    box.querySelectorAll('a[href^="#/c/"]').forEach(a => a.addEventListener('click', () => box.remove()));
  };
  rendu();
  box.addEventListener('click', e => { if (e.target === box) box.remove(); });
  openDialog(box);
  if (lang === 'fr' && !TERMES_L) chargerTermes().then(() => { if (box.isConnected) rendu(); });
}
// Texte traduit : chaque mot devient touchable.
function dicoMotsHtml(texte) {
  return texte.split(/(\p{L}[\p{L}'’-]*)/u).map((x, i) => i % 2 ? `<span class="dico-m">${escapeHtml(x)}</span>` : escapeHtml(x)).join('');
}

// Appui long sur un mot (2.0.36), comme sur une liseuse : sa définition s'ouvre. Partout dans la page, sauf les champs
// et les boutons ; dans la Traduction, le texte traduit est dans la langue d'arrivée.
function dicoMotSous(x, y) {
  const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
  const n = r && r.startContainer;
  if (!n || n.nodeType !== 3) return '';
  const t = n.data, lettre = c => c && /[\p{L}-]/u.test(c);
  let a = r.startOffset, b = r.startOffset;
  if (!lettre(t[a]) && lettre(t[a - 1])) a = b = a - 1;
  while (a > 0 && lettre(t[a - 1])) a--;
  while (b < t.length && lettre(t[b])) b++;
  return t.slice(a, b).replace(/^-+|-+$/g, '');
}
(() => {
  let minuterie = null, x0 = 0, y0 = 0, cible = null, ouvert = 0;
  const exclu = el => !el.closest || !el.closest('#content') || el.closest('input, textarea, select, button, .chip, .tile, .modal, .maplibregl-map, canvas');
  const ouvre = (x, y, el) => {
    const m = dicoMotSous(x, y);
    if (m.length < 2) return false;
    ouvert = Date.now();
    try { getSelection().removeAllRanges(); } catch { }
    if (navigator.vibrate) navigator.vibrate(10);
    dicoFenetre(m, el.closest('#trout') ? tradVers : 'fr');
    return true;
  };
  document.addEventListener('pointerdown', e => {
    clearTimeout(minuterie);
    if (e.pointerType === 'mouse' || exclu(e.target)) return;
    x0 = e.clientX; y0 = e.clientY; cible = e.target;
    minuterie = setTimeout(() => ouvre(x0, y0, cible), 550);
  }, { passive: true });
  document.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - x0, e.clientY - y0) > 10) clearTimeout(minuterie); }, { passive: true });
  ['pointerup', 'pointercancel', 'scroll'].forEach(ev => document.addEventListener(ev, () => clearTimeout(minuterie), { passive: true, capture: true }));
  // Android ouvre aussi la sélection de texte (contextmenu) : elle est remplacée par la définition.
  document.addEventListener('contextmenu', e => {
    if (exclu(e.target)) return;
    clearTimeout(minuterie);
    if (Date.now() - ouvert < 1500 || ouvre(e.clientX, e.clientY, e.target)) e.preventDefault();
  });
  // Le doigt levé après l'appui long ne suit pas le lien touché.
  document.addEventListener('click', e => { if (Date.now() - ouvert < 800 && !e.target.closest('.modal-card')) { e.preventDefault(); e.stopPropagation(); } }, true);
})();
