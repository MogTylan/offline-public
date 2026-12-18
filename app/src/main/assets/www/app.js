// Chapitres du manuel, rangés par priorité de survie (règle des 3 : minutes sans soins vitaux, heures sans abri,
// jours sans eau, semaines sans nourriture), puis sécurité, secours et durée.
const GROUPS = [
  ['Commencer', [
    ['Introduction', 'Introduction'],
  ]],
  ['1 · Urgence vitale', [
    ['Medicine', 'Soigner en milieu isolé'],
    ['Crises', 'Crises en France'],
  ]],
  ['2 · Se protéger', [
    ['Shelter', 'Abris'],
    ['Fire', 'Feu'],
    ['Cold', 'Froid'],
    ['Desert', 'Désert'],
    ['Tropical', 'Milieu tropical'],
    ['Sea', 'Mer'],
  ]],
  ['3 · Boire', [
    ['Water', 'Eau'],
  ]],
  ['4 · Manger', [
    ['Food', 'Nourriture'],
    ['Plants', 'Plantes utiles'],
    ['Poisonous-Plants', 'Plantes toxiques'],
    ['FishAndMollusks', 'Poissons et mollusques toxiques'],
  ]],
  ['5 · Se mettre en sécurité', [
    ['Animals', 'Animaux dangereux'],
    ['DangerousArthropods', 'Arthropodes dangereux'],
    ['HostileAreas', 'Zones hostiles'],
    ['People', 'Contact avec la population'],
    ['ManMadeHazards', 'Dangers d’origine humaine'],
    ['Weapons', 'Armes'],
    ['Self-defense', 'Autodéfense'],
    ['Camouflage', 'Camouflage'],
  ]],
  ['6 · Être secouru et se déplacer', [
    ['Signaling', 'Signalisation'],
    ['DirectionFinding', 'Orientation'],
    ['WaterCrossing', 'Franchir un cours d’eau'],
    ['BlackoutDriving', 'Conduite tous feux éteints'],
  ]],
  ['7 · Tenir dans la durée', [
    ['Psychology', 'Psychologie'],
    ['Planning', 'Préparation'],
    ['Kits', 'Kits de survie'],
    ['Tools', 'Outils et équipement'],
    ['MultiTool', 'Multi-outil'],
    ['RopesAndKnots', 'Cordes et nœuds'],
    ['Power', 'Énergie'],
    ['Apps', 'Applications'],
    ['CarRepair', 'Dépannage auto'],
    ['BasicMechanicalSkills', 'Mécanique de base'],
  ]],
  ['À propos', [
    ['Guide', 'Mode d’emploi'],
    ['Credits', 'Crédits et licence'],
  ]],
];

const MED = window.MED || { cats: [], art: {} };
const MED_IDS = MED.cats.flatMap(([, ids]) => ids);
const ENCYCLO = 'Encyclopedie';
// Noms courts des encyclopédies (refonte, lot 6, T6).
const MANUAL = 'Survie';
const ENCYCLO_TITLE = 'Santé';
// Encyclopédie de l'autonomie : catégories marquées « auto » dans le même index (tools/autonomie-articles.json).
const AUTO = 'Autonomie';
const AUTO_TITLE = 'Autonomie';
const encOf = id => (MED.cats.find(([, ids]) => ids.includes(id)) || [])[2] || '';
const AUTO_IDS = MED.cats.filter(c => c[2] === 'auto').flatMap(([, ids]) => ids);
const ABOUT = 'À propos';
const CHAPTERS = GROUPS.flatMap(([, list]) => list).filter(([id]) => CONTENT[id]);
const TITLE = Object.fromEntries([...CHAPTERS, ...MED_IDS.map(id => [id, MED.art[id].t])]);
if (MED_IDS.length) TITLE[ENCYCLO] = ENCYCLO_TITLE;
if (AUTO_IDS.length) TITLE[AUTO] = AUTO_TITLE;
const $ = s => document.querySelector(s);

const store = {
  get(k, d) {
    try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; }
  },
  set(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch {}
  },
};

const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Repli caractère par caractère, avec la position d'origine de chaque caractère replié.
function foldMap(text) {
  const orig = [...text], map = [];
  let folded = '';
  orig.forEach((ch, i) => {
    const f = fold(ch).replace(/’/g, "'");
    folded += f;
    for (let k = 0; k < f.length; k++) map.push(i);
  });
  return { orig, folded, map };
}
const escapeHtml =s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- Thème ----------
// Le thème est toujours posé sur <html data-theme> : choix de l'utilisateur, sinon réglage du système (suivi en direct).
// style.css n'a ainsi qu'un seul bloc de couleurs sombres.
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
// Trois réglages indépendants (2.50) : thème (clair, sombre, nuit rouge ; absent = automatique), couleur (absente = or, depuis la 2.58 ;
// sans effet en nuit rouge) et lisibilité (absente = normale). Les anciens thèmes de couleur de la 2.0.41 sont convertis
// au premier lancement par le script de index.html.
function applyTheme() {
  const d = document.documentElement, c = store.get('couleur', null), l = store.get('lisib', null);
  d.dataset.theme = store.get('theme', null) || (darkQuery.matches ? 'dark' : 'light');
  if (c && d.dataset.theme !== 'night') d.dataset.couleur = c; else delete d.dataset.couleur;
  if (l) d.dataset.lisib = l; else delete d.dataset.lisib;
  // Carte ouverte en mode Auto : jour ou nuit selon le thème (carte.js).
  if (window.onThemeCarte) window.onThemeCarte();
  barresSysteme();
}
// Barres d'Android fondues dans Offline (2.0.34, demande de Jim) : couleur de la barre d'Offline voisine (orange et
// icônes blanches en thème clair, fond sombre et icônes claires sinon) ; téléphone couché sans barres d'Offline,
// couleur du fond de page. Revu à chaque changement de thème, d'orientation ou de barres (classe de body).
let barresVues = '';
function barresSysteme() {
  if (!window.Systeme) return;
  const light = document.documentElement.dataset.theme === 'light', css = getComputedStyle(document.documentElement);
  const fond = matchMedia('(orientation: landscape)').matches && !document.body?.classList.contains('mbarres');
  const clair = fond && light, couleur = css.getPropertyValue(fond ? '--bg' : '--bar').trim();
  if (barresVues === clair + couleur) return;
  barresVues = clair + couleur;
  try { Systeme.barres(clair, couleur); } catch { }
}
matchMedia('(orientation: landscape)').addEventListener('change', barresSysteme);
new MutationObserver(barresSysteme).observe(document.body, { attributes: true, attributeFilter: ['class'] });
function toggleTheme() {
  store.set('theme', document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  applyTheme();
}
// Choix explicite : 'light', 'dark', 'night' (nuit rouge, lot 7) ou 'auto' (suit le réglage du téléphone, jamais la nuit rouge).
const THEMES = [['light', 'Clair'], ['dark', 'Sombre'], ['auto', 'Automatique'], ['night', 'Nuit rouge']];
// [clé, nom, teinte de la pastille en clair, en sombre] : la teinte vive de chaque accent (2.58). Les clés d'avant restent
// (desert devient l'or, graphite l'argent) pour garder le choix déjà fait.
const COULEURS = [['desert', 'Or', '#f5b400', '#f5b400'], ['orange', 'Orange', '#ff8a1f', '#ff8a1f'], ['corail', 'Corail', '#ff6b6b', '#ff6b6b'], ['violet', 'Violet', '#b18cff', '#b18cff'],
  ['montagne', 'Bleu', '#4da3ff', '#4da3ff'], ['ocean', 'Turquoise', '#2ec4c4', '#2ec4c4'], ['foret', 'Vert', '#3ecf8e', '#3ecf8e'], ['graphite', 'Argent', '#c9ced6', '#c9ced6']];
const LISIBS = [['normale', 'Normale'], ['soleil', 'Plein soleil'], ['lisible', 'Grande']];
// Les trois groupes de boutons, dans Réglages et dans le panneau d'état ; themeWire les rend actifs.
function themeChips(h) {
  const t = store.get('theme', null) || 'auto', c = store.get('couleur', null) || 'desert', l = store.get('lisib', null) || 'normale';
  return `${h('Thème')}${chipGroup('Thème', THEMES.map(([k, n]) => chip(n, { on: t === k, data: { th: k } })))}
    ${h('Couleur')}${chipGroup('Couleur', COULEURS.map(([k, n]) => chip(n, { on: c === k, data: { co: k } })), 'chips coul-g')}
    ${h('Lisibilité')}${chipGroup('Lisibilité', LISIBS.map(([k, n]) => chip(n, { on: l === k, data: { li: k } })))}`;
}
function themeWire(root) {
  const pastilles = () => {
    const sombre = document.documentElement.dataset.theme === 'dark';
    root.querySelectorAll('[data-co]').forEach(b => {
      let i = b.querySelector('.coul');
      if (!i) { i = document.createElement('i'); i.className = 'coul'; i.setAttribute('aria-hidden', 'true'); b.prepend(i); }
      const k = COULEURS.find(x => x[0] === b.dataset.co);
      i.style.background = k[sombre ? 3 : 2];
    });
  };
  const groupe = (attr, set) => root.querySelectorAll(`[data-${attr}]`).forEach(b => b.onclick = () => {
    set(b.dataset[attr]);
    root.querySelectorAll(`[data-${attr}]`).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    pastilles();
  });
  groupe('th', setTheme);
  groupe('co', k => { if (k === 'desert') localStorage.removeItem('couleur'); else store.set('couleur', k); applyTheme(); });
  groupe('li', k => { if (k === 'normale') localStorage.removeItem('lisib'); else store.set('lisib', k); applyTheme(); });
  pastilles();
}
// Police (lot 7, D8 ; 2.0.5 : version Next, plus fine) : Atkinson Hyperlegible Next livrée avec l'app, ou celle du téléphone.
function setFont(k) {
  if (k === 'system') { store.set('font', 'system'); document.documentElement.dataset.font = 'system'; }
  else { localStorage.removeItem('font'); delete document.documentElement.dataset.font; }
}
function setTheme(k) {
  if (k === 'auto') localStorage.removeItem('theme'); else store.set('theme', k);
  applyTheme();
}
darkQuery.addEventListener('change', applyTheme);
applyTheme();
// Migration des données de la 1.86 (refonte, lot 4), une seule fois : le tiroir n'existe plus.
if (store.get('migration', 0) < 4) {
  ['menuOpen', 'menuSub'].forEach(k => { try { localStorage.removeItem(k); } catch { } });
  store.set('migration', 4);
}
// Lot 5 : un utilisateur existant qui n'avait jamais choisi ses raccourcis garde ceux qu'il voyait.
if (store.get('migration', 0) < 5) {
  if (store.get('welcomed', false) && store.get('home', null) === null) store.set('home', ['#/manuel', '#/c/Encyclopedie', '#/boussole', '#/carte', '#/meteo', '#/outils']);
  store.set('migration', 5);
}
// Lot 6 (R2) : les deux catégories de médicaments n'en font plus qu'une ; l'état replié suit.
if (store.get('migration', 0) < 6) {
  const f = store.get('fold', {});
  ['med:Soins et médicaments', 'med:Médicaments courants'].forEach(k => { if (f[k]) { delete f[k]; f['med:Médicaments et soins'] = 1; } });
  store.set('fold', f);
  store.set('migration', 6);
}
document.querySelectorAll('.theme').forEach(b => b.addEventListener('click', toggleTheme));

// ---------- Favoris ----------
const favs = () => store.get('favs', []);
function toggleFav(id) {
  const f = favs();
  store.set('favs', f.includes(id) ? f.filter(x => x !== id) : [...f, id]);
}

// ---------- Recherche ----------
const INDEX = [...CHAPTERS.filter(([id]) => CONTENT[id]), ...MED_IDS.map(id => [id, TITLE[id]])].map(([id, title]) => {
  const text = MD.plain(CONTENT[id]);
  return { id, title, text, folded: fold(text), ftitle: fold(title), med: !!MED.art[id] };
});

// Recherche par début de mot : « eau » trouve « eau », « eaux », « l'eau », mais pas « peau » ni « bureau ».
// Les mots de la recherche (deux lettres au moins) doivent tous être présents.
const WORD_CH = 'a-z0-9œæ';
const queryWords = q => fold(q.trim()).split(/[^a-z0-9œæ]+/).filter(w => w.length >= 2);
function wordRe(w, whole) {
  return new RegExp(`(^|[^${WORD_CH}])(${w})${whole ? `[sx]?(?![${WORD_CH}])` : ''}`, 'g');
}
// Positions [début, longueur] des mots trouvés dans un texte replié.
function wordHits(folded, w) {
  return [...folded.matchAll(wordRe(w))].map(m => [m.index + m[1].length, m[2].length]);
}
// Synonymes de recherche (2.0) : « cabane » trouve le chapitre Abris, qui dit « abri » et « hutte ». Mots repliés.
const SEARCH_SYN = {
  cabane: ['abri', 'hutte', 'appentis'], hutte: ['cabane', 'abri'], abri: ['cabane', 'hutte', 'appentis'],
  tente: ['abri', 'bivouac'], bivouac: ['abri', 'campement'], corde: ['cordage', 'ficelle', 'paracorde'],
};
// Un mot de la recherche devient un motif : ses synonymes, et « oe » ou « œ » indifféremment (noeud, nœud).
const searchPat = w => {
  const alts = [w, ...(SEARCH_SYN[w] || [])].map(x => x.replace(/oe|œ/g, '(?:oe|œ)').replace(/ae|æ/g, '(?:ae|æ)'));
  return alts.length > 1 ? `(?:${alts.join('|')})` : alts[0];
};
function search(q) {
  const words = queryWords(q).map(searchPat);
  if (!words.length) return [];
  const res = [], fq = fold(q.trim());
  for (const c of INDEX) {
    // Survie passe devant les encyclopédies (le mode d'emploi et les crédits non) ; une fiche dont le titre est la
    // recherche, ou contient tous ses mots, passe devant tout (2.52 : « Aspirine » arrivait après trois fiches de Survie).
    let score = c.med || c.id === 'Guide' || c.id === 'Credits' ? 0 : 1e6, count = 0, first = null, ok = true, allTitle = true;
    for (const w of words) {
      const hits = wordHits(c.folded, w), inTitle = wordRe(w).test(c.ftitle);
      if (!hits.length && !inTitle) { ok = false; break; }
      if (!inTitle) allTitle = false;
      const whole = (c.folded.match(wordRe(w, true)) || []).length;
      count += hits.length;
      score += (inTitle ? 1000 : 0) + (wordRe(w, true).test(c.ftitle) ? 1000 : 0) + whole * 3 + hits.length;
      if (first == null && hits.length) first = hits[0];
    }
    if (!ok) continue;
    if (c.ftitle === fq) score += 1e7; else if (allTitle) score += 2e6;
    let snippet = '';
    if (first) {
      // Positions ramenées au texte d'origine (un caractère replié peut changer de longueur).
      // On ne replie que le passage autour de la position trouvée, pour rester rapide.
      const from = Math.max(0, first[0] - 200), part = c.text.slice(from, first[0] + 300);
      const fm = foldMap(part), o = fm.orig;
      const h = wordHits(fm.folded, words.find(w => wordHits(fm.folded, w).length) || words[0])[0];
      if (h) {
        const s = fm.map[h[0]], e = fm.map[h[0] + h[1] - 1] + 1;
        const a = Math.max(0, s - 60), b = Math.min(o.length, e + 90);
        snippet = (a || from ? '…' : '') + escapeHtml(o.slice(a, s).join('')) + '<mark>' +
          escapeHtml(o.slice(s, e).join('')) + '</mark>' +
          escapeHtml(o.slice(e, b).join('')) + (b < o.length || from + part.length < c.text.length ? '…' : '');
      }
    }
    res.push({ ...c, count, snippet, score });
  }
  return res.sort((x, y) => y.score - x.score);
}
// Outils, pages et lieux de la carte, retrouvés par leur nom ou leurs mots-clés.
const TOOL_WORDS = {
  '#/boussole': 'nord cap direction orientation coordonnées gps altitude position',
  '#/vitesse': 'vitesse compteur km/h kilomètres heure distance moyenne maximum voiture vélo',
  '#/meteo': 'temps prévisions pluie vent baromètre pression température',
  '#/trajet': 'itinéraire route prévisions pluie',
  '#/soleil': 'lever coucher jour nuit lune phase crépuscule',
  '#/ciel': 'ciel carte étoiles constellations planètes étoile polaire nuit caméra appareil photo réalité augmentée soleil lune trajectoire azimut hauteur',
  '#/lampe': 'torche flash lumière éclairer sos signal',
  '#/sifflet': 'son alerte sos signal détresse',
  '#/foudre': 'orage éclair tonnerre distance',
  '#/eau': 'potable bouillir ébullition minuteur purifier',
  '#/niveau': 'pente inclinaison horizontal',
  '#/podometre': 'pas marche compteur distance',
  '#/sonometre': 'bruit décibels son micro audition veille alarme surveillance campement nuit',
  '#/luxmetre': 'lumière luminosité éclairement panneau solaire',
  '#/carburants': 'essence gazole prix station service',
  '#/antennes': 'réseau mobile signal 4g 5g opérateur téléphone',
  '#/satellites': 'gps galileo glonass beidou',
  '#/notes': 'texte écrire',
  '#/taches': 'liste faire todo',
  '#/stock': 'réserve provisions nourriture aliments courses péremption dlc ddm date limite code-barres conserves rotation',
  '#/calendrier': 'agenda rendez-vous événement rappel date',
  '#/conversion': 'unités monnaie devise change euro dollar mesure',
  '#/calculatrice': 'calcul compter',
  '#/trace': 'randonnée rando parcours enregistrer gpx dénivelé',
  '#/aller': 'destination guidage direction retour',
  '#/points': 'lieux coordonnées adresse position enregistrer',
  '#/radio': 'fm fréquence ici france bleu information',
  '#/morse': 'sos code signal',
  '#/traduction': 'traduire langue anglais traducteur',
  '#/dictionnaire': 'dictionnaire mot definition terme medical vocabulaire anglais espagnol allemand italien',
  '#/documents': 'fichiers dossier pdf word papiers',
  '#/medicaments': 'medicament molecule substance generique notice pharmacie boite',
  '#/lsf': 'sourd alphabet dactylologie signes',
  '#/pims': 'pims pfms plan familial mise en sûreté sécurité crise urgence famille rendez-vous évacuation abri',
  '#/kit': 'kit urgence sac évacuation trousse provisions eau piles péremption',
  '#/applis': 'comaps f-droid installer croix-rouge',
  '#/risques': 'seveso usine industrie icpe nucléaire centrale inondation séisme radon argile pollution géorisques danger',
  '#/ressources': 'rivière lac étang source forêt bois château eau gare gendarmerie marché ferme pont centrale rupture',
  '#/observatoire': 'électricité ecowatt coupure gaz carburant pénurie sécheresse restriction crue vigilance météo rappel alimentation',
  '#/carte': 'comaps plan lieux autour',
  '#/map': 'plan ign relief dénivelé courbes niveau altitude photo aérienne satellite vue ciel hors ligne',
  '#/actualiser': 'tout actualiser mise à jour application version nouvelle internet connexion télécharger gps',
  '#/sauvegarde': 'sauvegarder exporter importer restaurer données nouveau téléphone réinstaller copie',
  '#/urgence': 'sos secours appeler 112 15 18 17 114 samu pompiers police gendarmerie position défibrillateur fiche médicale',
  '#/partager': 'qr code envoyer bluetooth',
  '#/c/Guide': 'aide mode emploi utilisation',
  'Station-service': 'essence carburant gazole diesel',
  'École': 'école primaire maternelle élémentaire scolaire enfants', 'Collège': 'collège scolaire', 'Lycée': 'lycée scolaire',
  'Autre établissement scolaire': 'école scolaire établissement', 'Enseignement supérieur': 'université faculté fac IUT BTS école supérieure',
  'Supermarché': 'courses magasin nourriture',
  'Boulangerie': 'pain nourriture',
  'Hôpital': 'urgences santé',
  'Médecin': 'docteur santé',
  'Défibrillateur': 'dae cardiaque',
  'Eau potable': 'fontaine boire',
  'Refuge': 'abri',
  'Toilettes': 'wc',
};
function toolEntries() {
  return [
    ...TOOL_ALL.filter(toolVu).map(([h, k, l]) => [h, k, l, TOOL_WORDS[h]]),
    ...TOOL_LIST.filter(toolVu).filter(([h, , l]) => !TOOL_ALL.some(x => x[2] === l) && h !== '#/carte').map(([h, k, l]) => [h, k, l, TOOL_WORDS[h] || '']),
    ['#/carte', 'pin', 'Lieux', TOOL_WORDS['#/carte']], ['#/actualiser?go=1', 'backup', 'Synchronisation', TOOL_WORDS['#/actualiser']],
    ['#/sauvegarde', 'backup', 'Sauvegarde', TOOL_WORDS['#/sauvegarde']],
    // Rangés dans la Bibliothèque, toujours trouvés par la recherche.
    ['#/dictionnaire', 'book', 'Dictionnaire', TOOL_WORDS['#/dictionnaire']], ['#/medicaments', 'pill', 'Médicaments', TOOL_WORDS['#/medicaments']],
    ['#/urgence', 'risk', 'Urgence', TOOL_WORDS['#/urgence']], ['#/partager', 'apps', 'Partager l\x27application', TOOL_WORDS['#/partager']],
    ['#/c/Guide', 'book', 'Mode d’emploi', TOOL_WORDS['#/c/Guide']],
    ...MAP_CATS.map(([l]) => [`#/carte?c=${encodeURIComponent(l)}`, 'pin', l, TOOL_WORDS[l]]),
    ...RES_LIST.map(([l]) => [`#/ressources?c=${encodeURIComponent(l)}`, 'leaf', l, '']),
  ];
}
function searchTools(q) {
  const words = queryWords(q);
  if (!words.length) return [];
  return toolEntries().map(([h, k, l, kw]) => {
    const fl = fold(l), fk = fold(kw || '');
    let score = 0;
    for (const w of words) {
      if (wordRe(w).test(fl)) score += wordRe(w, true).test(fl) ? 3 : 2;
      else if (wordRe(w).test(fk)) score += 1;
      else return null;
    }
    return { h, k, l, score };
  }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 8);
}

// ---------- Liens entre le manuel et l'encyclopédie ----------
// Chaque article a ses mots clés ; un mot entier (pluriel en s/x accepté) mène à l'article.
const TERMS = new Map();
for (const id of MED_IDS) for (const k of MED.art[id].k) TERMS.set(fold(k).replace(/’/g, "'"), id);
const TERM_RE = TERMS.size ? new RegExp('(?<![\\p{L}\\p{N}])(' +
  [...TERMS.keys()].sort((a, b) => b.length - a.length).map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') +
  ')(?:s|x)?(?![\\p{L}\\p{N}])', 'gu') : null;
// Expressions où le mot n'a pas le sens de l'article (« brûlures aux yeux »).
const EXCL = Object.fromEntries(MED_IDS.map(id => [id, (MED.art[id].x || []).map(x => fold(x).replace(/’/g, "'"))]));
const excluded = (folded, m, id) => EXCL[id].some(x => {
  const p = folded.indexOf(x, Math.max(0, m.index - x.length));
  return p !== -1 && p <= m.index && p + x.length >= m.index + m[0].length;
});

// Première apparition de chaque article dans chaque partie (titre de niveau 1 à 3).
function linkify(root, self) {
  if (!TERM_RE) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: n => n.nodeType === 1 && n.matches('a, h1, h2, h3, h4, h5, h6, label, code, .med-foot')
      ? (/^H[1-3]$/.test(n.tagName) ? NodeFilter.FILTER_SKIP : NodeFilter.FILTER_REJECT)
      : NodeFilter.FILTER_ACCEPT,
  });
  // FILTER_SKIP ne rend pas le titre lui-même : on le repère par sa position dans le document.
  const heads = [...root.querySelectorAll('h1, h2, h3')];
  const texts = [];
  for (let n; (n = walker.nextNode());) if (n.nodeType === 3 && !n.parentElement.closest('h1, h2, h3')) texts.push(n);
  const used = new Set();
  let h = 0;
  for (const n of texts) {
    while (h < heads.length && heads[h].compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING) { used.clear(); h++; }
    const { orig, folded, map } = foldMap(n.data);
    const hits = [];
    for (const m of folded.matchAll(TERM_RE)) {
      const id = TERMS.get(m[1]);
      if (id === self || used.has(id) || excluded(folded, m, id)) continue;
      used.add(id);
      hits.push([map[m.index], map[m.index + m[0].length - 1] + 1, id]);
    }
    if (!hits.length) continue;
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const [a, b, id] of hits) {
      frag.append(orig.slice(last, a).join(''));
      const link = document.createElement('a');
      link.className = 'kw';
      link.href = '#/c/' + id;
      link.textContent = orig.slice(a, b).join('');
      frag.append(link);
      last = b;
    }
    frag.append(orig.slice(last).join(''));
    n.replaceWith(frag);
  }
}

// Parties du manuel qui citent chaque article, calculées une fois à la demande.
let backlinks = null;
function getBacklinks() {
  if (backlinks) return backlinks;
  backlinks = {};
  if (!TERM_RE) return backlinks;
  for (const [id] of CHAPTERS) {
    if (!CONTENT[id]) continue;
    let sec = '', buf = [];
    const flush = () => {
      const seen = new Set();
      const folded = fold(MD.plain(buf.join('\n'))).replace(/’/g, "'");
      for (const m of folded.matchAll(TERM_RE)) {
        const art = TERMS.get(m[1]);
        if (seen.has(art) || excluded(folded, m, art)) continue;
        seen.add(art);
        (backlinks[art] ||= []).push({ id, sec });
      }
      buf = [];
    };
    for (const line of CONTENT[id].split('\n')) {
      const hd = line.replace(/^\s{0,3}(>\s?)*/, '').match(/^#{1,3}\s+(.*?)\s*#*\s*$/);
      if (hd) { flush(); sec = MD.plain(hd[1]).trim(); } else buf.push(line);
    }
    flush();
  }
  return backlinks;
}

// ---------- Accueil ----------
function chapterLink(id, title) {
  return `<a class="chap" href="#/c/${id}"><span>${title}</span>${favs().includes(id) ? `<i class="star on" aria-label="Favori">${icon('star-on')}</i>` : ''}</a>`;
}

// ---------- Accueil ----------
// ICON et icon() : jeu d'icônes dans ui.js (refonte, lot 3).

// Applications externes : [paquet F-Droid, nom, rôle, autres paquets qui font l'affaire].
const APPS = [
  ['app.comaps.fdroid', 'CoMaps', 'Carte hors ligne avec relief, recherche et itinéraires',
    ['app.comaps', 'app.comaps.google', 'app.organicmaps', 'app.organicmaps.web']],
  ['com.cube.gdpc.fa', 'Premiers Secours (Croix-Rouge)', 'Gestes de premiers secours de la Croix-Rouge, lisibles hors ligne', [], 'play'],
  ['org.fdroid.fdroid', 'F-Droid', 'Magasin d\'applications libres, pour les mettre à jour plus tard', []],
  ['com.foobnix.pro.pdf.reader', 'Librera', 'Lire les livres EPUB d\x27Offline (encyclopédies, mode d\x27emploi) et les PDF, taille du texte réglable, hors ligne', []],
  ['org.localsend.localsend_app', 'LocalSend', 'Envoyer fichiers et photos aux appareils proches par le Wi-Fi local, sans internet', []],
  ['com.geeksville.mesh', 'Meshtastic', 'Messages texte sans réseau mobile, par radio LoRa (avec un boîtier Meshtastic)', []],
  ['org.briarproject.briar.android', 'Briar', 'Messagerie sécurisée avec vos proches, par Tor, Wi-Fi ou Bluetooth, sans serveur', []],
  ['com.bitchat.droid', 'Bitchat', 'Messagerie entre téléphones proches par Bluetooth, sans internet ni réseau mobile', [], 'play'],
  ['com.labs.merlinbirdid.app', 'Merlin Bird ID', 'Reconnaître les oiseaux à leur chant ou en photo, hors ligne avec le pack Europe', [], 'play'],
  ['org.inaturalist.seek', 'Seek', 'Reconnaître plantes et animaux à l\x27appareil photo, sur le téléphone. Jamais pour décider de manger une plante ou un champignon', [], 'play'],
  ['com.t11.skyviewfree', 'SkyView Lite', 'Reconnaître étoiles, planètes et constellations en pointant le téléphone vers le ciel, hors ligne', ['com.t11.skyview'], 'play'],
];
// Le cinquième champ « play » marque une application absente de F-Droid : on ouvre sa fiche Google Play.
function missingApps() {
  const all = APPS.flatMap(([p, , , alt]) => [p, ...alt]);
  const have = new Set(window.Apps ? Apps.installed(all.join(',')).split(',') : []);
  return APPS.filter(([p, , , alt]) => ![p, ...alt].some(x => have.has(x)));
}
function installApps(list) {
  if (!window.Apps) return;
  const fdroid = list.filter(a => a[4] !== 'play'), play = list.filter(a => a[4] === 'play');
  if (fdroid.length) Apps.install(JSON.stringify(fdroid.map(([p, n]) => [p, n])));
  else if (play.length) Apps.openStore(play[0][0]);
}
const APPS_NOTE = 'Certaines fonctions d\'Offline s\'appuient sur des applications externes : CoMaps pour les itinéraires, Premiers Secours de la Croix-Rouge pour les gestes d\'urgence. Installez-les tant que vous avez internet.';
// Les applications tierces sont un plus : les boutons qui ouvrent CoMaps ne s'affichent que si une carte est
// installée (CoMaps ou Organic Maps). Tout le reste d'Offline fonctionne sans elles (1.75).
function mapsCheck() {
  const a = APPS.find(x => x[1] === 'CoMaps'), all = a ? [a[0], ...a[3]] : [];
  const ok = !window.Apps || !all.length || Apps.installed(all.join(',')).split(',').some(Boolean);
  document.documentElement.dataset.maps = ok ? '1' : '0';
}
window.onApps = () => {
  mapsCheck();
  if (document.body.classList.contains('home')) renderHome();
  else if (location.hash.startsWith('#/applis')) renderApps();
};
// Lieux autour de soi : [libellé, recherche dans CoMaps (si différente du libellé), étiquette OpenStreetMap].
const MAP_SEARCH = [
  ['Eau et hygiène', [['Eau potable', '', 'amenity=drinking_water'], ['Source', '', 'natural=spring'], ['Point d\x27eau', '', 'amenity=water_point'],
    ['Toilettes', '', 'amenity=toilets'], ['Douche', '', 'amenity=shower']]],
  ['Secours et santé', [['Hôpital', '', 'amenity=hospital'], ['Pharmacie', '', 'amenity=pharmacy'], ['Défibrillateur', '', 'emergency=defibrillator'],
    ['Médecin', 'Cabinet médical', 'amenity=doctors'], ['Police', '', 'amenity=police'], ['Pompiers', 'Caserne de pompiers', 'amenity=fire_station'],
    ['Téléphone d\x27urgence', '', 'emergency=phone']]],
  ['Abri', [['Refuge', '', 'amenity=shelter'], ['Refuge de montagne', '', 'tourism=alpine_hut'], ['Refuge non gardé', '', 'tourism=wilderness_hut'],
    ['Camping', '', 'tourism=camp_site'], ['Point de rassemblement', 'Point de rassemblement d\x27urgence', 'emergency=assembly_point']]],
  ['Établissements scolaires', [['École', '', 'scol=ecole'], ['Collège', '', 'scol=college'], ['Lycée', '', 'scol=lycee'],
    ['Autre établissement scolaire', 'École', 'scol=autre'], ['Enseignement supérieur', 'Université', 'scol=sup']]],
];
// Établissements scolaires : niveau donné par l'étiquette school:FR d'OpenStreetMap, sinon deviné d'après le nom.
function scolTags(amenity, fr, name) {
  if (amenity === 'college' || amenity === 'university') return ['scol=sup'];
  if (amenity !== 'school') return [];
  const t = [], v = (fr || '').toLowerCase(), n = (name || '').toLowerCase();
  if (/maternelle|élémentaire|elementaire|primaire/.test(v)) t.push('scol=ecole');
  if (/collège|college|secondaire/.test(v)) t.push('scol=college');
  if (/lycée|lycee|secondaire/.test(v)) t.push('scol=lycee');
  if (!t.length) {
    if (/coll[èe]ge/.test(n)) t.push('scol=college');
    if (/lyc[ée]e/.test(n)) t.push('scol=lycee');
    if (!t.length && /[ée]cole|groupe scolaire|maternelle/.test(n)) t.push('scol=ecole');
  }
  return t.length ? t : ['scol=autre'];
}
// Stations-service : lieux de la Carte, affichés dans la rubrique Carburant des ressources.
const MAP_FUEL = ['Station-service', '', 'amenity=fuel'];
// Commerces d'alimentation : lieux de la Carte, affichés en tête de la rubrique Alimentation des ressources.
const MAP_FOOD = [['Supermarché', '', 'shop=supermarket'], ['Boulangerie', '', 'shop=bakery']];
const MAP_CATS = [...MAP_SEARCH.flatMap(([, items]) => items), ...MAP_FOOD, MAP_FUEL];

// Lieux téléchargés par Places.java (OpenStreetMap, 15 km autour d'une position), lus une fois puis gardés en mémoire.
// Ligne : type|lat|lon|amenity|natural|emergency|tourism|shop|shelter_type|name|brand|opening_hours|school:FR
let placesCache = null, placesBusy = false;
function placesMeta() { try { const m = window.Lieux ? Lieux.meta() : ''; return m ? JSON.parse(m) : null; } catch { return null; } }
function allPlaces() {
  const meta = placesMeta();
  if (!meta) return null;
  if (placesCache && placesCache.at === meta.at) return placesCache;
  const keys = ['amenity', 'natural', 'emergency', 'tourism', 'shop'];
  const list = [], towns = [];
  for (const line of Lieux.data().split('\n')) {
    // Overpass met entre guillemets les valeurs qui contiennent des espaces ou des points-virgules.
    const f = line.split('|').map(v => v.length > 1 && v[0] === '"' && v.endsWith('"') ? v.slice(1, -1).replace(/""/g, '"') : v);
    if (f.length < 12 || !f[1]) continue;
    // Villes et villages (colonne « place », depuis la 1.75) : repères pour situer un lieu sans adresse.
    if (f[13]) { if (f[9]) towns.push({ lat: +f[1], lon: +f[2], name: f[9] }); continue; }
    // Abris de bus (nombreux en ville) et abris pour le bétail : sans intérêt comme refuge.
    if (f[3] === 'shelter' && ['public_transport', 'field_shelter'].includes(f[8])) continue;
    const tags = [...keys.map((k, i) => f[3 + i] ? `${k}=${f[3 + i]}` : '').filter(Boolean), ...scolTags(f[3], f[12], f[9])];
    list.push({ lat: +f[1], lon: +f[2], tags, name: f[9], brand: f[10], hours: f[11], street: [f[14], f[15]].filter(Boolean).join(' '), city: f[16] || '' });
  }
  placesCache = { at: meta.at, meta, list, towns };
  return placesCache;
}
// Position de référence : la dernière position GPS, sinon le lieu du téléchargement.
const placesFrom = meta => lastFix || (meta ? { lat: meta.lat, lon: meta.lon, center: true } : null);
// Où se trouve un lieu : son adresse OpenStreetMap si elle existe, sinon la ville ou le village le plus proche.
function placeWhere(x) {
  const p = allPlaces();
  let town = x.city, near = '';
  if (!town && p && p.towns.length) {
    let best = null;
    for (const t of p.towns) { const d = distM(x, t); if (!best || d < best.d) best = { d, name: t.name }; }
    if (best && best.d < 8000) { town = best.name; near = x.street ? '' : /^[aeiouyhéèêâîôû]/i.test(town) ? 'près d’' : 'près de '; }
  }
  return [x.street, town ? near + town : ''].filter(Boolean).join(', ');
}
function nearby(tag, from) {
  const p = allPlaces();
  if (!p || !from) return [];
  return p.list.filter(x => x.tags.includes(tag)).map(x => ({ ...x, d: distM(from, x) })).sort((a, b) => a.d - b.d);
}
function placesDownload() {
  if (!window.Lieux || placesBusy) return false;
  let from = lastFix;
  if (!from) { const d = ownForecast(); if (d) from = { lat: d.latitude, lon: d.longitude }; }
  if (!from) { toast('Position inconnue'); return false; }
  placesBusy = true;
  Lieux.refresh(from.lat, from.lon);
  // Les ressources de la Carte (eau, nature, équipements…) se téléchargent en même temps.
  if (window.Donnees) resDownload();
  return true;
}
window.onPlacesData = r => {
  placesBusy = false;
  if (window.carteLieuxMaj && location.hash.startsWith('#/map')) carteLieuxMaj();
  if (location.hash.startsWith('#/urgence') && !document.querySelector('.modal')) renderUrgence();
  refreshMark('lieux', !r.error, r.error ? 'Pas de connexion' : `À jour (${(allPlaces() || { list: [] }).list.length} lieux)`);
  if (location.hash.startsWith('#/carte')) renderMap(new URLSearchParams(location.hash.split('?')[1] || '').get('s'));
};
function placesStatus(meta, from) {
  const far = meta && lastFix && distM(lastFix, meta) > 5000;
  const btn = `<button class="btn${!meta || far ? ' solid' : ''}" id="plget"${placesBusy ? ' disabled' : ''}>${placesBusy ? 'Téléchargement…' : meta ? 'Actualiser autour de moi' : 'Télécharger les lieux autour de moi'}</button>`;
  const when = meta ? new Date(meta.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  return `<div class="actions">${btn}</div>${meta ? `<p class="attrib">${meta.r / 1000} km autour du point téléchargé le ${when}${from && from.center ? ' · distances depuis ce point' : ''} · © contributeurs OpenStreetMap, ODbL</p>` : ''}`;
}
function renderMap(s) {
  const cat = new URLSearchParams(location.hash.split('?')[1] || '').get('c');
  const item = cat && MAP_CATS.find(c => c[0] === cat);
  if (item) return renderPlaces(item);
  const meta = placesMeta(), from = placesFrom(meta);
  // Dans chaque rubrique, les catégories vont de la plus proche à la plus lointaine ; « Aucun » à la fin (1.75).
  const line = (l, href, n) => ({ d: n.length ? n[0].d : Infinity, h: `<a class="prow" href="${href}"><span>${l}</span>
      ${meta || n.length ? `<small>${n.length ? `${n.length} · ${fmtDist(n[0].d)}` : 'Aucun'}</small>` : ''}<i class="chev" aria-hidden="true">${CHEV}</i></a>` });
  const sorted = lines => lines.sort((a, b) => a.d - b.d).map(x => x.h).join('');
  const row = ([l, , tag]) => line(l, `#/carte?c=${encodeURIComponent(l)}`, meta ? nearby(tag, from) : []);
  const res = ([l]) => line(l, `#/ressources?c=${encodeURIComponent(l)}`, from ? resNearby(l, from) : []);
  renderPage('Lieux', `<div class="actions map-top"><a class="btn solid" href="#/map?f=tout">Voir sur la carte</a></div>` + placesStatus(meta, from) +
    MAP_SEARCH.map(([g, items]) => groupFold('map:' + g, g, `<div class="plist">${sorted(items.map(row))}</div>`)).join('')
    // Ressources (eau, nature, équipements, énergie, carburant) : même page, même bouton de téléchargement.
    + RES_CATS.map(([g, items]) => groupFold('res:' + g, g === 'Eau' ? 'Eau dans la nature' : g,
      `<div class="plist">${sorted([...(g === 'Carburant' ? [line('Station-service', '#/carburants', meta ? nearby('amenity=fuel', from) : [])] : g === 'Alimentation' ? MAP_FOOD.map(row) : []), ...(g === 'Carburant' ? [] : items).map(res)])}</div>`)).join(''), s);
  const get = $('#plget');
  if (get) get.onclick = () => { if (placesDownload()) renderMap(s); };
  // Premier téléchargement automatique, une fois, dès que réseau et position sont là.
  if (!meta && lastFix && !placesBusy && window.Maint && Maint.online() && !store.get('placesAuto', false)) {
    store.set('placesAuto', true);
    if (placesDownload()) return renderMap(s);
  }
  mapFix(() => { if (location.hash === '#/carte' || location.hash.startsWith('#/carte?s=')) renderMap(s); });
}
// Position GPS pour les distances : la page est redessinée à la première position reçue.
function mapFix(redraw) {
  let first = !lastFix;
  onFix = st => {
    if (st.lat == null) return;
    lastFix = { lat: st.lat, lon: st.lon };
    if (first) { first = false; redraw(); }
  };
  if (window.Offline) Offline.start();
}
// Détail d'un lieu : rupture et prix (stations-service, flux du ministère à moins de 150 m), enseigne, horaires.
function lieuDetail(x, tag) {
  if (tag !== 'amenity=fuel') return [x.brand && x.brand !== x.name ? x.brand : '', frHours(x.hours)].filter(Boolean).join(' · ');
  const outs = (store.get('carbuNear', null) || { list: [] }).list, prix = (store.get('carbuPrix', null) || { list: [] }).list;
  const o = outs.find(([, lat, lon]) => distM(x, { lat, lon }) < 150), p = prix.find(([lat, lon]) => distM(x, { lat, lon }) < 150);
  const price = p ? ['Gazole', 'E10', 'SP95', 'SP98'].map((l, i) => p[2 + i] ? `${l} ${num(p[2 + i], 3)} €` : '').filter(Boolean).join(' · ') : '';
  return [o ? 'Rupture : ' + o[3].replace(/;/g, ', ') : '', price, x.brand && x.brand !== x.name ? x.brand : '', frHours(x.hours)].filter(Boolean).join(' · ');
}
function renderPlaces([label, q, tag]) {
  const meta = placesMeta(), from = placesFrom(meta);
  const list = nearby(tag, from).slice(0, 60);
  const sub = x => escapeHtml(lieuDetail(x, tag));
  renderPage(label, `<div class="notes">
    ${list.length ? '<button class="btn wide" id="pvoir">Voir sur la carte</button>' : ''}
    ${!meta ? placesStatus(meta, from) : list.length ? `<div class="plist places">${list.map((x, i) => `<div class="prow2"><button class="prow place" data-i="${i}">
      <span><b>${escapeHtml(x.name || label)}</b>${placeWhere(x) ? `<small>${escapeHtml(placeWhere(x))}</small>` : ''}${sub(x) ? `<small>${sub(x)}</small>` : ''}</span>
      <span class="pd"><b>${fmtDist(x.d)}</b><small>${DIRS[Math.round(bearing(from, x) / 22.5) % 16]}</small></span></button>
      <a class="pmap" href="geo:${x.lat},${x.lon}?z=17&q=${x.lat},${x.lon}(${encodeURIComponent(x.name || label)})" aria-label="Itinéraire dans CoMaps">${icon('route')}</a></div>`).join('')}</div>
      <p class="attrib">${from.center ? 'Distances depuis le point téléchargé · ' : ''}À vol d\x27oiseau · © contributeurs OpenStreetMap, ODbL</p>`
      : `<p class="empty">Aucun lieu à moins de ${meta.r / 1000} km</p>`}
  </div>`);
  document.querySelectorAll('.place').forEach(b => b.onclick = () => { const x = list[+b.dataset.i]; goToward(x.name || label, x.lat, x.lon); });
  const voir = $('#pvoir');
  if (voir) voir.onclick = () => cartePoints(label, list.map(x => ({ lat: x.lat, lon: x.lon, name: x.name || label, desc: lieuDetail(x, tag), c: label })));
  const get = $('#plget');
  if (get) get.onclick = () => { if (placesDownload()) renderPlaces([label, q, tag]); };
  mapFix(() => { if (location.hash.startsWith('#/carte?c=')) renderPlaces([label, q, tag]); });
}
// Horaires OpenStreetMap (« Mo-Fr 08:00-19:00; Sa 09:00-12:00 ») en français abrégé.
function frHours(h) {
  if (!h) return '';
  if (h.trim() === '24/7') return '24 h/24';
  const D = { Mo: 'lun', Tu: 'mar', We: 'mer', Th: 'jeu', Fr: 'ven', Sa: 'sam', Su: 'dim', PH: 'fériés' };
  return h.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, d => D[d]).replace(/\boff\b/g, 'fermé').replace(/\b(\d\d):(\d\d)\b/g, (m, a, b) => `${+a} h${b === '00' ? '' : ' ' + b}`)
    .replace(/;\s*/g, ' ; ').replace(/,(?=\S)/g, ', ').replace(/-/g, '–');
}
// Toucher un lieu : Aller vers guide jusqu'au lieu ; la trace se démarre depuis Aller vers, si on le veut.
function goToward(name, lat, lon) {
  location.hash = `#/aller?lat=${lat}&lon=${lon}&n=${encodeURIComponent(name)}`;
}
const COMPASS = 'Boussole';

// Accès directs de l'accueil : [lien, icône, libellé]. L'utilisateur choisit lesquels et leur ordre.
function shortcuts() {
  return [
    ['#/manuel', 'book', MANUAL],
    ...(MED_IDS.length ? [[`#/c/${ENCYCLO}`, 'med', ENCYCLO_TITLE]] : []),
    ...(AUTO_IDS.length ? [[`#/c/${AUTO}`, 'leaf', AUTO_TITLE]] : []),
    ...toolShortcuts(),
  ];
}
// Chaque outil, onglets compris : la tuile d'un outil regroupé, puis ses autres onglets juste après.
const TAB_TILE = { '#/trace': ['route', 'Mes traces'], '#/carburants-prix': ['fuel', 'Carburant le moins cher'], '#/carburants-fav': ['fuel', 'Stations favorites'] };
function toolShortcuts() {
  const all = Object.fromEntries(TOOL_ALL.map(([h, k, l]) => [h, [k, l]]));
  return TOOL_LIST.filter(toolVu).flatMap(t => {
    const g = TOOL_TABS.find(([, tabs]) => tabs[0] === t[0]);
    return [t, ...(g ? g[1].slice(1).map(h => [h, ...(TAB_TILE[h] || all[h])]) : [])];
  });
}
// Raccourcis par défaut (refonte, lot 5) : préparation et sortie, sans doubler la navigation du bas.
const HOME_DEFAULT = ['#/meteo', '#/boussole', '#/points', '#/carte', '#/pims', '#/notes'];
// Deux rangées de quatre, toutes au choix ; le crayon au-dessus ouvre le choix.
const HOME_MAX = 8;
function homeTiles() {
  const all = Object.fromEntries(shortcuts().map(s => [s[0], s]));
  const list = [...new Set(store.get('home', HOME_DEFAULT).map(h => all[h] ? h : TOOL_MOVED[h] || h))];
  return list.filter(h => all[h]).slice(0, HOME_MAX).map(h => all[h]);
}

function renderHome() {
  const f = favs().filter(id => TITLE[id]);
  const tile = (href, k, label, cls = '') => `<a class="tile${cls}" href="${href}">${icon(k)}<span>${label}</span></a>`;
  // Un point sur Outils et Applications tierces utiles tant qu'une application externe manque.
  const dot = missingApps().length ? ' dot' : '';
  $('#toc').innerHTML = '<div class="tiles">' +
    homeTiles().map(([h, k, l]) => tile(h, k, l, ['#/outils', '#/applis'].includes(h) ? dot : '')).join('') +
    // Places libres (2.0.7) : une tuile en pointillés « + » par place, qui ouvre le choix des raccourcis.
    `<a class="tile edit" href="#/accueil" aria-label="Ajouter un raccourci">${icon('plus')}</a>`.repeat(Math.max(0, HOME_MAX - homeTiles().length)) +
    '</div>';
  // Appui long sur un raccourci (2.0.7, à la place du crayon) : ouvre le choix des raccourcis.
  document.querySelectorAll('#toc .tile:not(.edit)').forEach(a => a.addEventListener('contextmenu', e => { e.preventDefault(); location.hash = '#/accueil'; }));
  $('#ann').innerHTML = annoncesNonLues().map(a => `<a class="ann" href="#/annonces?id=${encodeURIComponent(a.id)}"><b>${escapeHtml(a.titre || 'Offline')}</b><span>${escapeHtml(a.texte || '')}</span></a>`).join('');
  $('#dash').innerHTML = homeDash().join('');
  hudRender();
  // Troisième écran (2.0.43) : agenda, tâches et favoris, à droite de l'accueil.
  $('#favs').innerHTML = f.length ? `<nav class="toc"><section><h2>Favoris</h2>${f.map(id => chapterLink(id, TITLE[id])).join('')}</section></nav>`
    : $('#dash').innerHTML ? '' : '<p class="empty">Aucun favori</p>';
  requestAnimationFrame(homeHint);
}
// Flèche « la suite est plus bas » (2.0.5) : en bas au centre de l'accueil, tant que la page n'a pas défilé et qu'il reste
// du contenu sous l'écran ; un appui fait descendre d'un demi-écran.
function homeHint() {
  let b = document.getElementById('hint');
  if (!b) {
    b = document.createElement('button');
    b.id = 'hint'; b.className = 'scroll-hint'; b.setAttribute('aria-label', 'Voir la suite');
    b.innerHTML = icon('chev-down');
    b.onclick = () => window.scrollBy({ top: innerHeight * 0.5, behavior: 'smooth' });
    document.body.append(b);
  }
  const reste = document.documentElement.scrollHeight - (window.scrollY + innerHeight);
  b.hidden = !(document.body.classList.contains('home') && window.scrollY < 40 && reste > 60);
}
addEventListener('resize', () => homeHint());

// ---------- Choix des accès directs ----------
function renderHomeEdit() {
  const chosen = homeTiles().map(s => s[0]);
  // Accès choisis : dans l'ordre de l'accueil ; les autres par ordre alphabétique.
  const rest = shortcuts().filter(s => !chosen.includes(s[0])).sort((a, b) => a[2].localeCompare(b[2], 'fr', { sensitivity: 'base' }));
  const full = chosen.length >= HOME_MAX;
  const row = ([h, k, l], on, i, n) => `<div class="pick${on ? ' on' : ''}">
    <label><input type="checkbox" data-h="${h}"${on ? ' checked' : full ? ' disabled' : ''}>${icon(k)}<span>${l}</span></label>
    ${on ? `<button class="mv" data-up="${h}" aria-label="Monter"${i ? '' : ' disabled'}>${icon('up')}</button>
      <button class="mv" data-down="${h}" aria-label="Descendre"${i < n - 1 ? '' : ' disabled'}>${icon('down')}</button>` : ''}</div>`;
  const sel = homeTiles();
  renderPage('Accès directs', `<div class="picks">${sel.map((s, i) => row(s, true, i, sel.length)).join('')}
    ${rest.map(s => row(s, false)).join('')}</div>`);
  const save = list => { store.set('home', list); const y = window.scrollY; renderHomeEdit(); window.scrollTo(0, y); };
  document.querySelectorAll('.pick input').forEach(c => c.onchange = () => {
    const h = c.dataset.h;
    save(c.checked ? [...chosen, h] : chosen.filter(x => x !== h));
  });
  document.querySelectorAll('[data-up],[data-down]').forEach(b => b.onclick = () => {
    const h = b.dataset.up || b.dataset.down, i = chosen.indexOf(h), j = i + (b.dataset.up ? -1 : 1);
    const list = [...chosen];
    [list[i], list[j]] = [list[j], list[i]];
    save(list);
  });
}

// ---------- Applications tierces utiles ----------
function renderApps() {
  const missing = new Set(missingApps().map(([p]) => p));
  renderPage('Applications conseillées', `<div class="notice"><p>${APPS_NOTE}</p>
    ${missing.size ? '<div class="actions"><button class="btn solid" id="getapps">Tout installer</button></div>' : ''}</div>
    <div class="apps">${APPS.map(([p, n, d, alt]) => `<div class="app"><div><b>${n}</b><span>${d}</span></div>
      ${missing.has(p) ? `<button class="btn" data-p="${p}">Installer</button>`
        : `<button class="btn solid" data-open="${[p, ...alt].join(',')}">Ouvrir</button>`}</div>`).join('')}</div>`);
  const get = $('#getapps');
  if (get) get.onclick = () => installApps(missingApps());
  document.querySelectorAll('.app [data-p]').forEach(b => {
    b.onclick = () => installApps(APPS.filter(([p]) => p === b.dataset.p));
  });
  document.querySelectorAll('.app [data-open]').forEach(b => {
    b.onclick = () => window.Apps && Apps.open(b.dataset.open);
  });
}

// ---------- Météo ----------
// Prévisions téléchargées par Weather.java (Open-Meteo), relevés de pression par Barometer.java.
const WMO = {
  0: ['Ciel dégagé', 'wx-sun'], 1: ['Peu nuageux', 'wx-sun-cloud'], 2: ['Partiellement nuageux', 'wx-sun-cloud'], 3: ['Couvert', 'wx-cloud'],
  45: ['Brouillard', 'wx-fog'], 48: ['Brouillard givrant', 'wx-fog'],
  51: ['Bruine légère', 'wx-drizzle'], 53: ['Bruine', 'wx-drizzle'], 55: ['Bruine dense', 'wx-drizzle'],
  56: ['Bruine verglaçante', 'wx-ice'], 57: ['Bruine verglaçante', 'wx-ice'],
  61: ['Pluie faible', 'wx-rain'], 63: ['Pluie', 'wx-rain'], 65: ['Pluie forte', 'wx-rain'],
  66: ['Pluie verglaçante', 'wx-ice'], 67: ['Pluie verglaçante', 'wx-ice'],
  71: ['Neige faible', 'wx-snow'], 73: ['Neige', 'wx-snow'], 75: ['Neige forte', 'wx-snow'], 77: ['Grains de neige', 'wx-snow'],
  80: ['Averses', 'wx-showers'], 81: ['Averses', 'wx-showers'], 82: ['Fortes averses', 'wx-storm'],
  85: ['Averses de neige', 'wx-snow'], 86: ['Fortes averses de neige', 'wx-snow'],
  95: ['Orage', 'wx-storm'], 96: ['Orage avec grêle', 'wx-storm'], 99: ['Orage avec grêle', 'wx-storm'],
};
const wmo = c => WMO[c] || ['—', ''];
// Symbole selon l'heure : la nuit (entre le coucher et le lever du soleil, calculés sur place), lune au lieu du soleil.
// Couleurs de la météo (2.0.43, demande de Jim) : température en classe t0 (glacial) à t7 (canicule), fond des heures
// selon le temps (soleil, nuit, nuages, pluie, neige, orage). Couleurs dans style.css, neutralisées en Nuit rouge.
const tcls = t => `t${t <= -5 ? 0 : t <= 0 ? 1 : t <= 7 ? 2 : t <= 13 ? 3 : t <= 19 ? 4 : t <= 25 ? 5 : t <= 31 ? 6 : 7}`;
const wxBg = (code, sym) => /wx-m"/.test(sym) ? 'wb-nuit' : { soleil: 'wb-soleil', nuages: 'wb-nuages', brouillard: 'wb-nuages', pluie: 'wb-pluie', verglas: 'wb-pluie', neige: 'wb-neige', orage: 'wb-orage' }[WX_KIND(code)] || '';
function wsym(code, when, lat, lon) {
  const sym = wmo(code)[1];
  if (code > 2 || lat == null) return icon(sym);
  const t = new Date(when), noon = new Date(t); noon.setHours(12, 0, 0, 0);
  const sun = sunTimes(noon, lat, lon).sun;
  const night = sun === 'down' || (Array.isArray(sun) && (t < sun[0] || t > sun[1]));
  return icon(night ? (code === 0 ? 'wx-moon' : code === 1 ? 'wx-moon-cloud' : 'wx-cloud') : sym);
}
const r0 = v => v == null ? '—' : Math.round(v);
let weatherBusy = false;

// Villes favorites : [{ id, name, sub, lat, lon }] ; prévisions gardées dans « wxc_<id> ».
const cities = () => store.get('cities', []);
let wxSel = '';
const cityRaw = id => { const c = store.get('wxc_' + id, null); return c ? JSON.stringify(c) : ''; };
function renderWeather() {
  const list = cities();
  if (wxSel && !list.some(c => c.id === wxSel)) wxSel = '';
  const sel = list.find(c => c.id === wxSel);
  renderPage(sel ? sel.name : 'Météo', `<div class="chips note-cats wx-cities">
      <button class="chip${wxSel ? '' : ' on'}" data-city="">Ma position</button>
      ${list.map(c => `<button class="chip${c.id === wxSel ? ' on' : ''}" data-city="${c.id}">${escapeHtml(c.name)}</button>`).join('')}
      <button class="chip" id="wxadd">+ Ville</button></div>
    <form class="todo-add" id="wxsearch" hidden><div class="todo-row"><input id="wxq" placeholder="Nom de la ville" autocomplete="off"><button class="btn solid">Chercher</button></div></form>
    <div id="wxplaces"></div>
    <div id="wx"></div>${sel ? '<button class="btn" id="wxdel">Retirer des favoris</button>' : '<div id="baro"></div>'}
    <a class="btn wide" href="#/observatoire?d=meteo">Vigilance météo</a>`);
  document.querySelectorAll('[data-city]').forEach(b => b.onclick = () => { wxSel = b.dataset.city; renderWeather(); });
  $('#wxadd').onclick = () => { $('#wxsearch').hidden = false; $('#wxq').focus(); };
  $('#wxsearch').onsubmit = e => {
    e.preventDefault();
    const q = $('#wxq').value.trim();
    if (!q || !window.Meteo) return;
    $('#wxplaces').innerHTML = '<p class="empty">Recherche…</p>';
    Meteo.places(q);
  };
  if (sel) armDelete($('#wxdel'), 'Retirer des favoris', () => { store.set('cities', cities().filter(c => c.id !== sel.id)); wxSel = ''; renderWeather(); });
  drawWeather(sel ? cityRaw(sel.id) : (window.Meteo ? Meteo.load() : ''));
  if (!sel) drawBaro();
}
// Résultats de la recherche de ville : un appui l'ajoute aux favoris et télécharge ses prévisions.
const placeSub = p => [p.admin1, p.country].filter(Boolean).join(', ');
let placeHandler = null;
window.onPlaces = r => {
  if (placeHandler) return placeHandler(r);
  const box = $('#wxplaces');
  if (!box) return;
  if (r.error) { box.innerHTML = '<p class="wx-err">Pas de connexion</p>'; return; }
  const res = r.results || [];
  box.innerHTML = res.length ? res.map((p, i) => `<button class="todo ev" data-p="${i}"><span><b>${escapeHtml(p.name)}</b><small>${escapeHtml(placeSub(p))}</small></span></button>`).join('')
    : '<p class="empty">Aucune ville trouvée</p>';
  box.querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
    const p = res[+b.dataset.p], id = String(p.id);
    if (!cities().some(c => c.id === id)) store.set('cities', [...cities(), { id, name: p.name, sub: placeSub(p), lat: p.latitude, lon: p.longitude }]);
    wxSel = id;
    weatherBusy = true;
    renderWeather();
    Meteo.many('city:' + id, String(p.latitude), String(p.longitude));
  });
};
window.onWeatherMany = r => {
  if (r.key === 'route') return routeResult(r);
  weatherBusy = false;
  if (r.key === 'cities') refreshMark('villes', !r.error, r.error ? 'Pas de connexion' : `À jour (${cities().length})`);
  if (!r.error) {
    if (r.key === 'cities') cities().forEach((c, i) => r.data[i] && store.set('wxc_' + c.id, { at: r.at, data: r.data[i] }));
    else store.set('wxc_' + r.key.slice(5), { at: r.at, data: r.data[0] });
  }
  if (location.hash.startsWith('#/meteo') && $('#wx')) {
    const sel = cities().find(c => c.id === wxSel);
    drawWeather(sel ? cityRaw(sel.id) : Meteo.load(), r.error && (sel ? r.key !== 'cities' : false) ? 'reseau' : undefined);
  }
};

function drawWeather(raw, error) {
  const box = $('#wx');
  if (!box) return;
  const w = raw ? JSON.parse(raw) : null;
  const btn = `<button class="btn${w ? '' : ' solid'}" id="wxget"${weatherBusy ? ' disabled' : ''}>${weatherBusy ? 'Téléchargement…' : w ? 'Actualiser' : 'Télécharger les prévisions'}</button>`;
  const err = error === 'position' ? 'Position inconnue' : error === 'reseau' ? 'Pas de connexion' : '';
  let html = '';
  if (w) {
    const d = w.data, now = Date.now();
    const at = new Date(w.at);
    const h = d.hourly.time.map((t, i) => ({ t: new Date(t), i })).filter(x => x.t.getTime() > now - 3600000);
    const mc = meteoChange(d, now);
    if (mc) html += `<div class="alert ${mc.warn ? 'lvl-1' : 'lvl-i'} wx-chg">${icon(mc.ic)}<span><b>${mc.txt}</b>${mc.sub ? `<small>${mc.sub}</small>` : ''}</span></div>`;
    if (h.length) {
      const c = h[0].i;
      const label = wmo(d.hourly.weather_code[c])[0], sym = wsym(d.hourly.weather_code[c], h[0].t, d.latitude, d.longitude);
      html += `<div class="wx-now ${wxBg(d.hourly.weather_code[c], sym)}"><span class="sym">${sym}</span><b class="${tcls(d.hourly.temperature_2m[c])}">${r0(d.hourly.temperature_2m[c])}°</b>
        <div><span>${label}</span><span>Vent ${r0(d.hourly.wind_speed_10m[c])} km/h</span></div></div>`;
      html += '<div class="wx-hours">' + h.slice(0, 24).map(({ t, i }) => { const s = wsym(d.hourly.weather_code[i], t, d.latitude, d.longitude); return `<div class="${wxBg(d.hourly.weather_code[i], s)}"><span>${t.getHours()} h</span>
        <span class="sym">${s}</span><b class="${tcls(d.hourly.temperature_2m[i])}">${r0(d.hourly.temperature_2m[i])}°</b>
        <small>${d.hourly.precipitation_probability[i] ? d.hourly.precipitation_probability[i] + ' %' : ''}</small></div>`; }).join('') + '</div>';
    }
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const days = d.daily.time.map((t, i) => ({ t: new Date(t + 'T00:00'), i })).filter(x => x.t >= today);
    html += '<div class="wx-days">' + days.map(({ t, i }) => {
      const dd = d.daily;
      const name = t.getTime() === today.getTime() ? 'Aujourd\'hui' : t.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
      return `<div class="wx-day"><span class="dn">${name}</span><span class="sym">${icon(wmo(dd.weather_code[i])[1])}</span>
        <span class="dl">${wmo(dd.weather_code[i])[0]}<small>${dd.precipitation_sum[i] >= 0.1 ? num(dd.precipitation_sum[i], 1) + ' mm · ' : ''}vent ${r0(dd.wind_speed_10m_max[i])}, rafales ${r0(dd.wind_gusts_10m_max[i])} km/h</small></span>
        <span class="tt"><b class="${tcls(dd.temperature_2m_max[i])}">${r0(dd.temperature_2m_max[i])}°</b> <span class="${tcls(dd.temperature_2m_min[i])}">${r0(dd.temperature_2m_min[i])}°</span></span></div>`;
    }).join('') + '</div>';
    if (!days.length) html += '<p class="empty">Prévisions expirées</p>';
    html += `<p class="attrib">Prévisions du ${at.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} à ${at.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
      · ${num(d.latitude, 2)}, ${num(d.longitude, 2)} · Open-Meteo · CC BY 4.0</p>`;
  }
  box.innerHTML = html + `<div class="actions">${btn}</div>${err ? `<p class="wx-err">${err}</p>` : ''}`;
  $('#wxget').onclick = () => {
    if (!window.Meteo) return;
    weatherBusy = true;
    drawWeather(raw);
    const sel = cities().find(c => c.id === wxSel);
    if (sel) { Meteo.many('city:' + sel.id, String(sel.lat), String(sel.lon)); return; }
    Meteo.refresh();
    // Les villes favorites sont actualisées en même temps, en une demande.
    const cs = cities();
    if (cs.length) Meteo.many('cities', cs.map(c => c.lat).join(','), cs.map(c => c.lon).join(','));
  };
}
window.onWeather = res => {
  weatherBusy = false;
  refreshMark('meteo', !res.error, res.error === 'position' ? 'Position inconnue' : res.error ? 'Pas de connexion' : 'À jour');
  tick();
  drawWeather(res.error ? (window.Meteo ? Meteo.load() : '') : JSON.stringify(res), res.error);
};

// ----- Météo d'un trajet -----
// Points tous les N km, en ligne droite de A à B ou le long d'une trace ; météo à l'heure de passage
// estimée d'après l'allure et l'heure de départ.
// [clé, libellé, km/h, écart de départ en km] ; l'écart entre deux points se règle ensuite au curseur, de 1 à 30 km
// (2.0.12) ; changer d'allure remet le curseur à l'écart de cette allure.
const SPEEDS = [['pied', 'À pied', 4, 1], ['velo', 'Vélo', 15, 5], ['auto', 'Voiture', 70, 20]];
let trip = { kind: 'ab', from: 'pos', to: '', trace: '', rev: false, step: 1, mode: 'pied', later: false, depart: '' };
let routeData = null;
function routePlaces() {
  const own = window.Meteo && Meteo.load() ? JSON.parse(Meteo.load()).data : null;
  return [
    ...(lastFix ? [['pos', 'Ma position', lastFix.lat, lastFix.lon]] : own ? [['pos', 'Ma position (dernière météo)', own.latitude, own.longitude]] : []),
    ...points().map(p => ['pt:' + p.id, p.name, p.lat, p.lon]),
    ...cities().map(c => ['city:' + c.id, c.name, c.lat, c.lon]),
  ];
}
function routeSamples() {
  let step = trip.step * 1000;
  if (trip.kind === 'trace' && trip.trace) {
    let segs = parseTrack(window.Track ? Track.points(trip.trace) : '');
    if (trip.rev) segs = segs.map(x => [...x].reverse()).reverse();
    const long = segs.reduce((t, x) => t + x.reduce((u, p, i) => i ? u + distM(x[i - 1], p) : u, 0), 0);
    if (long / step > 50) step = long / 50;
    const out = []; let cum = 0, next = 0;
    segs.forEach(s => s.forEach((p, i) => {
      if (i) cum += distM(s[i - 1], p);
      if (cum >= next) { out.push({ lat: p.lat, lon: p.lon, cum }); next += step; }
    }));
    const last = segs.flat().pop();
    if (last && out.length && cum - out[out.length - 1].cum > 200) out.push({ lat: last.lat, lon: last.lon, cum });
    return out;
  }
  const pl = routePlaces(), a = pl.find(p => p[0] === trip.from), b = pl.find(p => p[0] === trip.to);
  if (!a || !b) return [];
  const A = { lat: a[2], lon: a[3] }, B = { lat: b[2], lon: b[3] }, total = distM(A, B);
  if (total / step > 50) step = total / 50;
  const n = Math.max(1, Math.ceil(total / step)), out = [];
  for (let i = 0; i <= n; i++) {
    const f = Math.min(1, (i * step) / total || 0);
    out.push({ lat: A.lat + (B.lat - A.lat) * f, lon: A.lon + (B.lon - A.lon) * f, cum: total * f });
    if (f >= 1) break;
  }
  return out;
}
// Écran du trajet (2.0.10) : sur un seul écran, deux rangées de puces et un ou deux choix ; lieux et traces se
// choisissent dans une feuille, avec la recherche de ville. Les résultats s'affichent dessous.
function renderRoute() {
  const pl = routePlaces(), tr = traces();
  if (!pl.some(p => p[0] === trip.from)) trip.from = pl.length ? pl[0][0] : '';
  if (trip.kind === 'trace' && !tr.some(t => t.id === trip.trace)) trip.trace = tr.length ? tr[0].id : '';
  const nom = k => (pl.find(p => p[0] === k) || [])[1] || '';
  const t = tr.find(x => x.id === trip.trace);
  if (!trip.depart) { const d = new Date(Date.now() + 60 * 60000); d.setMinutes(0, 0, 0); trip.depart = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }
  const puces = (titre, cle, liste) => chipGroup(titre, liste.map(([k, l]) => chip(l, { on: String(trip[cle]) === String(k), data: { tk: cle, tv: k } })));
  renderPage('Météo du trajet', `<div class="notes settings route">
    ${puces('Trajet', 'kind', [['ab', 'D’un lieu à un autre'], ['trace', 'Le long d’une trace']])}
    <div class="plist">${trip.kind === 'ab'
      ? listRow({ title: nom(trip.from) || 'Choisir', sub: 'Départ', data: { tp: 'from' } }) + listRow({ title: nom(trip.to) || 'Choisir un point ou une ville', sub: 'Arrivée', data: { tp: 'to' } })
      : listRow({ title: t ? traceName(t) : 'Aucune trace enregistrée', sub: 'Trace', data: tr.length ? { tt: 1 } : undefined })}</div>
    ${trip.kind === 'trace' ? `<div class="route-l"><h2 class="set-h">Sens</h2>${puces('Sens', 'rev', [[false, 'Aller'], [true, 'À l’envers']])}</div>` : ''}
    <div class="route-l"><h2 class="set-h">Allure</h2>${puces('Allure', 'mode', SPEEDS.map(([k, l]) => [k, l]))}</div>
    <div class="route-l route-km"><h2 class="set-h">Écart</h2><input id="rkm" type="range" min="1" max="30" step="1" value="${trip.step}" aria-label="Écart entre deux points, en km"><output id="rkmv">${trip.step} km</output></div>
    <div class="route-l"><h2 class="set-h">Départ</h2>${puces('Départ', 'later', [[false, 'Maintenant'], [true, 'Plus tard']])}</div>
    ${trip.later ? `<input id="rdep" class="route-dep" type="datetime-local" value="${trip.depart}" aria-label="Heure de départ">` : ''}
    <button class="btn solid wide" id="rgo">Calculer</button>
    <p class="wx-err" id="rerr" hidden></p>
    <div id="rout"></div></div>`);
  document.querySelectorAll('[data-tk]').forEach(c => c.onclick = () => {
    const k = c.dataset.tk, v = c.dataset.tv;
    trip[k] = k === 'rev' || k === 'later' ? v === 'true' : v;
    if (k === 'mode') trip.step = SPEEDS.find(x => x[0] === v)[3];
    renderRoute();
  });
  $('#rkm').oninput = () => { trip.step = +$('#rkm').value; $('#rkmv').textContent = trip.step + ' km'; };
  if ($('#rdep')) $('#rdep').onchange = () => { trip.depart = $('#rdep').value; };
  document.querySelectorAll('[data-tp]').forEach(r => r.onclick = () => routePick(r.dataset.tp));
  const tt = document.querySelector('[data-tt]');
  if (tt) tt.onclick = routePickTrace;
  $('#rgo').onclick = () => {
    const sm = routeSamples();
    const err = msg => { $('#rerr').textContent = msg; $('#rerr').hidden = false; };
    if (sm.length < 2) return err(trip.kind === 'trace' ? 'Trace trop courte' : 'Choisissez un départ et une arrivée');
    if (!window.Meteo) return;
    $('#rerr').hidden = true;
    $('#rgo').disabled = true; $('#rgo').textContent = 'Téléchargement…';
    routeData = sm;
    Meteo.many('route', sm.map(p => p.lat.toFixed(4)).join(','), sm.map(p => p.lon.toFixed(4)).join(','));
  };
  onFix = f => { if (f.lat != null) lastFix = { lat: f.lat, lon: f.lon }; };
  if (window.Offline && !lastFix) Offline.start();
}
// Feuille de choix d'un lieu (départ ou arrivée) : recherche de ville, puis Ma position, Mes points, villes favorites.
function routePick(cible) {
  const pl = routePlaces();
  const box = document.createElement('div');
  box.className = 'modal sheet';
  const ligne = ([k, l]) => listRow({ title: l, data: { pk: k } });
  const groupe = (titre, f) => { const l = pl.filter(p => f(p[0])); return l.length ? `<h3 class="sheet-h">${titre}</h3><div class="plist">${l.map(ligne).join('')}</div>` : ''; };
  box.innerHTML = `<div class="modal-card"><h2>${cible === 'from' ? 'Départ' : 'Arrivée'}</h2>
    <form class="todo-add" id="rsearch"><div class="todo-row"><input id="rq" type="search" placeholder="Rechercher une ville" autocomplete="off"><button class="btn">Chercher</button></div></form>
    <div id="rplaces"></div>
    ${groupe('Ma position', k => k === 'pos')}${groupe('Mes points', k => k.startsWith('pt:'))}${groupe('Villes favorites', k => k.startsWith('city:'))}
    <div class="actions">${btn('Fermer', { id: 'rpclose' })}</div></div>`;
  openDialog(box);
  const close = () => box.remove();
  const choisit = k => { trip[cible] = k; close(); uiAfterClose(renderRoute); };
  box.querySelector('#rpclose').onclick = close;
  box.addEventListener('click', e => { if (e.target === box) close(); });
  box.querySelectorAll('[data-pk]').forEach(r => r.onclick = () => choisit(r.dataset.pk));
  box.querySelector('#rsearch').onsubmit = e => {
    e.preventDefault();
    const q = box.querySelector('#rq').value.trim();
    if (!q || !window.Meteo) return;
    const out = box.querySelector('#rplaces');
    out.innerHTML = '<p class="empty">Recherche…</p>';
    placeHandler = r => {
      placeHandler = null;
      const res = r.results || [];
      out.innerHTML = r.error ? '<p class="wx-err">Pas de connexion</p>' : res.length
        ? `<div class="plist">${res.map((p, i) => listRow({ title: p.name, sub: placeSub(p), data: { pr: i } })).join('')}</div>` : '<p class="empty">Aucune ville trouvée</p>';
      out.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => {
        const p = res[+b.dataset.pr], id = String(p.id);
        if (!cities().some(c => c.id === id)) store.set('cities', [...cities(), { id, name: p.name, sub: placeSub(p), lat: p.latitude, lon: p.longitude }]);
        choisit('city:' + id);
      });
    };
    Meteo.places(q);
  };
}
// Feuille de choix d'une trace enregistrée.
function routePickTrace() {
  const box = document.createElement('div');
  box.className = 'modal sheet';
  box.innerHTML = `<div class="modal-card"><h2>Trace</h2><div class="plist">${traces().slice(0, 15).map(t => listRow({ title: traceName(t), sub: new Date(t.start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }), data: { pt: t.id } })).join('')}</div>
    <div class="actions">${btn('Fermer', { id: 'rpclose' })}</div></div>`;
  openDialog(box);
  const close = () => box.remove();
  box.querySelector('#rpclose').onclick = close;
  box.addEventListener('click', e => { if (e.target === box) close(); });
  box.querySelectorAll('[data-pt]').forEach(r => r.onclick = () => { trip.trace = r.dataset.pt; close(); uiAfterClose(renderRoute); });
}
function routeResult(r) {
  if (!location.hash.startsWith('#/trajet') || !$('#rout')) return;
  $('#rgo').disabled = false; $('#rgo').textContent = 'Calculer';
  if (r.error) { $('#rerr').textContent = 'Pas de connexion'; $('#rerr').hidden = false; return; }
  const speed = SPEEDS.find(s => s[0] === trip.mode)[2], dep = trip.later ? new Date(trip.depart).getTime() || Date.now() : Date.now();
  const rows = routeData.map((p, i) => {
    const d = r.data[i], eta = dep + p.cum / 1000 / speed * 3600000;
    const times = d.hourly.time.map(t => new Date(t).getTime());
    let k = times.findIndex(t => t > eta - 1800000);
    if (k < 0) return { p, eta, none: true };
    const h = d.hourly;
    return { p, eta, code: h.weather_code[k], t: h.temperature_2m[k], rain: h.precipitation[k], prob: h.precipitation_probability[k], wind: h.wind_speed_10m[k], gust: h.wind_gusts_10m[k] };
  });
  const ok = rows.filter(x => !x.none);
  // Points à surveiller : valeurs les plus fortes du trajet, sans seuil d'alerte inventé.
  const top = (key) => ok.reduce((m, x) => (x[key] ?? -1e9) > (m ? m[key] : -1e9) ? x : m, null);
  const km = x => `km ${num(x.p.cum / 1000, x.p.cum < 10000 ? 1 : 0)}`;
  const notes = [];
  ok.filter(x => x.code >= 95).slice(0, 1).forEach(x => notes.push(`Orage au ${km(x)}`));
  const rain = top('rain'); if (rain && rain.rain >= 0.1) notes.push(`Pluie la plus forte : ${num(rain.rain, 1)} mm/h au ${km(rain)}`);
  const gust = top('gust'); if (gust) notes.push(`Rafales les plus fortes : ${r0(gust.gust)} km/h au ${km(gust)}`);
  const cold = ok.reduce((m, x) => x.t < (m ? m.t : 1e9) ? x : m, null); if (cold && cold.t <= 0) notes.push(`Gel : ${r0(cold.t)} °C au ${km(cold)}`);
  $('#rout').innerHTML = `${notes.length ? `<div class="notice">${notes.map(n => `<p>${n}</p>`).join('')}</div>` : ''}
    ${rows.map(x => `<div class="wx-day"><span class="dn">${km(x)}<small>${fmtTime(new Date(x.eta))}</small></span>
      ${x.none ? '<span class="dl">Hors des prévisions</span>' : `<span class="sym">${wsym(x.code, x.eta, x.p.lat, x.p.lon)}</span>
      <span class="dl">${wmo(x.code)[0]}<small>${x.rain >= 0.1 ? num(x.rain, 1) + ' mm · ' : ''}${x.prob ? x.prob + ' % · ' : ''}vent ${r0(x.wind)}, rafales ${r0(x.gust)} km/h</small></span>
      <span class="tt"><b>${r0(x.t)}°</b></span>`}</div>`).join('')}
    <p class="attrib">${trip.kind === 'trace' ? `Le long de la trace${trip.rev ? ', à l’envers' : ''}` : 'En ligne droite de A à B'} · ${fmtDist(routeData[routeData.length - 1].cum)} · Open-Meteo · CC BY 4.0</p>`;
}

// Tendance sur 3 h, d'après les seuils du Met Office.
function tendency(dp) {
  const a = Math.abs(dp), way = dp > 0 ? 'hausse' : 'baisse';
  if (a < 0.1) return 'Stable';
  if (a <= 1.5) return `En ${way} lente`;
  if (a <= 3.5) return `En ${way}`;
  if (a <= 6) return `En ${way} rapide`;
  return `En ${way} très rapide`;
}

function drawBaro() {
  const box = $('#baro');
  if (!box || !window.Baro) return;
  const b = JSON.parse(Baro.data());
  if (!b.has) { box.innerHTML = '<h2 class="wx-h">Baromètre</h2><p class="empty">Pas de baromètre sur ce téléphone</p>'; return; }
  const s = b.s;
  let html = '<h2 class="wx-h">Baromètre</h2>';
  if (!s.length) { box.innerHTML = html + '<p class="empty">Premier relevé en cours</p>'; return; }
  const [tl, pl] = s[s.length - 1];
  const target = tl - 3 * 3600000;
  const past = s.filter(([t]) => Math.abs(t - target) <= 30 * 60000).sort((a, c) => Math.abs(a[0] - target) - Math.abs(c[0] - target))[0];
  html += `<div class="baro-now"><b>${num(pl, 1)}</b> hPa`;
  if (past) {
    const dp = pl - past[1];
    html += `<span>${tendency(dp)} · ${dp >= 0 ? '+' : '−'}${num(Math.abs(dp), 1)} hPa en 3 h</span>`;
  } else html += '<span>Tendance après 3 h de relevés</span>';
  html += '</div>';
  if (s.length > 1) {
    const t0 = s[0][0], t1 = tl, ps = s.map(x => x[1]);
    const lo = Math.min(...ps) - 0.5, hi = Math.max(...ps) + 0.5;
    const pts = s.map(([t, p]) => `${((t - t0) / Math.max(t1 - t0, 1) * 300).toFixed(1)},${(60 - (p - lo) / (hi - lo) * 60).toFixed(1)}`).join(' ');
    const hours = Math.round((t1 - t0) / 3600000);
    html += axisWrap(`<svg class="spark" viewBox="0 -4 300 68" preserveAspectRatio="none"><polyline points="${pts}"/></svg>`,
      `${num(hi, 1)} hPa`, `${num(lo, 1)} hPa`, `il y a ${hours} h`, 'maintenant')
      + `<p class="attrib">${hours} dernières heures · de ${num(Math.min(...ps), 1)} à ${num(Math.max(...ps), 1)} hPa</p>`;
  }
  box.innerHTML = html;
}

// Salut, heure et date de l'accueil.
function greeting(h) {
  if (h >= 5 && h < 12) return 'Bonjour';
  if (h >= 12 && h < 18) return 'Bon après-midi';
  if (h >= 18 && h < 22) return 'Bonsoir';
  return 'Bonne nuit';
}
// Téléphone couché (2.0.34) : barres d'Offline masquées partout ; un appui hors bouton, lien ou champ les montre ou les cache.
// La carte gère ses appuis elle-même (carte.js). Elles se masquent à nouveau en changeant de page (body.className).
document.addEventListener('click', e => {
  if (!matchMedia('(orientation: landscape)').matches || String(getSelection())) return;
  const t = e.target;
  if (!(t instanceof Element) || t.closest('#fullmap, a, button, input, select, textarea, label, summary, [role="button"], [contenteditable], .modal, .bar, .bottomnav')) return;
  if (getComputedStyle(t).cursor === 'pointer') return;
  document.body.classList.toggle('mbarres');
});
function tick() {
  const now = new Date();
  // Heure dans la barre du haut (2.0.9), masquée depuis 2.0.34 : les barres d'Android sont toujours affichées.
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  document.querySelectorAll('.bar-clock').forEach(e => { if (e.textContent !== hm) e.textContent = hm; });
  // État du réseau revérifié avec l'horloge (icône ⟳ verte ou grise).
  if (window.Maint && window.onNet) onNet(Maint.online());
  homeStats(now);
}
// Durée écoulée, courte : « à l'instant », « il y a 12 min », « il y a 3 h », « il y a 3 j ».
const ago = ms => ms < 60e3 ? 'à l’instant' : ms < 3600e3 ? `il y a ${Math.floor(ms / 60e3)} min` : ms < 864e5 ? `il y a ${Math.floor(ms / 3600e3)} h` : `il y a ${Math.floor(ms / 864e5)} j`;
// Jauges de l'accueil (2.58). Anneau : batterie ; demi-arc : course du soleil ; deux flèches en cercle : fraîcheur des données,
// pleines juste après une synchronisation, vides au bout de 7 jours.
const gaugeBox = (href, cls, svg, ic, label, value) =>
  `<a class="gauge${cls ? ' ' + cls : ''}" href="${href}" aria-label="${label} : ${value}">${svg}<span class="gauge-l">${icon(ic)}${label}</span></a>`;
function gaugeRing(f, value, label, ic, cls, href) {
  const C = 213.6;
  return gaugeBox(href, cls, `<svg viewBox="0 0 84 84" aria-hidden="true"><circle class="g-track" cx="42" cy="42" r="34"/>`
    + `<circle class="g-val" cx="42" cy="42" r="34" transform="rotate(-90 42 42)" stroke-dasharray="${C}" stroke-dashoffset="${(C * (1 - Math.min(1, f))).toFixed(1)}"/>`
    + `<text x="42" y="48">${value}</text></svg>`, ic, label, value);
}
function gaugeSun(f, value, label, nuit) {
  f = Math.min(1, Math.max(0, f));
  const a = Math.PI * (1 - f), x = (70 + 56 * Math.cos(a)).toFixed(1), y = (66 - 56 * Math.sin(a)).toFixed(1), L = Math.PI * 56;
  return gaugeBox('#/soleil', nuit ? 'nuit' : '', `<svg class="g-wide" viewBox="0 -14 140 88" aria-hidden="true">`
    + `<path class="g-dash" d="M14 66 A56 56 0 0 1 126 66"/><path class="g-arc" d="M14 66 A56 56 0 0 1 126 66" stroke-dasharray="${L.toFixed(1)}" stroke-dashoffset="${(L * (1 - f)).toFixed(1)}"/>`
    + `<line class="g-hz" x1="4" y1="66" x2="136" y2="66"/><circle class="g-halo" cx="${x}" cy="${y}" r="14"/><circle class="g-sun" cx="${x}" cy="${y}" r="9"/>`
    + `<text x="70" y="59">${value}</text></svg>`, nuit ? 'sunrise' : 'sunset', label, value);
}
function gaugeSync(f, value, cls) {
  const L = 73.3, f1 = Math.min(f * 2, 1), f2 = Math.max(f * 2 - 1, 0);
  const arc = (d, k) => `<path class="g-track" d="${d}"/><path class="g-val" d="${d}" stroke-dasharray="${L}" stroke-dashoffset="${(L * (1 - k)).toFixed(1)}"/>`;
  return gaugeBox('#/actualiser', cls, `<svg viewBox="0 0 84 84" aria-hidden="true">${arc('M13.8 31.7 A30 30 0 0 1 70.2 31.7', f1)}`
    + `<polygon class="${f1 >= 1 ? 'g-on' : 'g-off'}" points="72.3,38.6 76.5,29.4 64.6,33.8"/>${arc('M70.2 52.3 A30 30 0 0 1 13.8 52.3', f2)}`
    + `<polygon class="${f2 >= 1 ? 'g-on' : 'g-off'}" points="11.7,45.4 7.5,54.6 19.4,50.2"/><text class="g-small" x="42" y="48">${value}</text></svg>`, 'sync', 'Synchro', value);
}
// Pastilles de l'accueil : quelques chiffres lus d'un coup d'œil, sans réseau. Une pastille sans donnée n'apparaît pas ;
// trace, rappel, pression et données anciennes n'apparaissent que lorsqu'ils disent quelque chose.
function homeStats(now) {
  const el = $('#stats');
  if (!el || !document.body.classList.contains('home')) return;
  const out = [];
  const pill = (href, cls, html) => out.push(`<a class="stat${cls ? ' ' + cls : ''}" href="${href}">${html}</a>`);
  const t = now.getTime();
  // Météo de l'heure en cours, tirée des prévisions déjà téléchargées.
  const w = ownWeatherAt(t);
  if (w) pill('#/meteo', '', `<span class="sym">${wsym(w.code, now, w.lat, w.lon)}</span><span class="${tcls(w.t)}">${r0(w.t)}°</span>${w.g >= 40 ? ` · rafales ${r0(w.g)} km/h` : ''}`);
  // Prochain changement de temps (2.0.4) : « Pluie dans 2 h », « Soleil dans 3 h »… ambre pour orage, neige, verglas, rafales.
  const mc = meteoChange(ownForecast(), t);
  if (mc) pill('#/meteo', mc.warn ? 'warn' : '', `${icon(mc.ic)} ${mc.txt}`);
  // Soleil : coucher du jour, ou lever suivant une fois la nuit tombée.
  const pos = lastFix || (w ? { lat: w.lat, lon: w.lon } : null);
  // Jauges (2.58) : batterie, course du soleil, fraîcheur des données, dans un bandeau au-dessus des pastilles.
  const gauges = [];
  if (pos) {
    const day = d => { const x = sunTimes(d, pos.lat, pos.lon).sun; return Array.isArray(x) ? x.map(v => v.getTime()) : null; };
    const today = day(now);
    if (today) {
      const [rise, set] = today;
      if (t >= rise && t < set) gauges.push(gaugeSun((t - rise) / (set - rise), fmtTime(new Date(set)), 'Coucher', false));
      else {
        // Nuit : l'arc compte du coucher de la veille (ou du jour) jusqu'au lever suivant.
        const prev = t < rise ? day(new Date(t - 864e5)) : today, next = t < rise ? today : day(new Date(t + 864e5));
        if (prev && next) gauges.push(gaugeSun((t - prev[1]) / (next[0] - prev[1]), fmtTime(new Date(next[0])), 'Lever', true));
      }
    }
  }
  // Batterie : rouge à 20 % et moins, hors charge.
  const b = window.Device && Device.battery ? Device.battery() : 0;
  if (b) gauges.unshift(gaugeRing(Math.abs(b) / 100, `${Math.abs(b)} %`, 'Batterie', b < 0 ? 'charging' : 'battery', b > 0 && b <= 20 ? 'low' : '', '#/'));
  // État du pays : niveaux de la Veille nationale, montrés par la rangée d'icônes au-dessus (fin de la fonction).
  const obs = store.get('obs', null);
  const L = obs ? obsLevels(obs) : {};
  // Trace en cours : distance et durée, pour ne pas l'oublier allumée.
  if (traceState() !== 'idle') {
    const segs = parseTrack(window.Track ? Track.points('') : '');
    const pts = segs.flat(), st = trackStats(segs);
    const dur = pts.length ? fmtClock(t - pts[0].t).replace(/:\d\d$/, '') : '';
    pill('#/trace', 'rec', `${icon('rec')} ${fmtDist(st.dist)}${dur ? ' · ' + dur : ''}`);
  }
  // Suivi d'une trace en cours (FollowService) : un appui y revient.
  const fol = store.get('follow', null);
  if (fol && (!window.Follow || Follow.running())) pill(`#/suivre?t=${fol.t}${fol.r ? '&r=1' : ''}`, 'rec', '↝ Suivi en cours');
  else if (fol && window.Follow) store.set('follow', null);
  // Pression en chute rapide (3 hPa ou plus en 3 heures) : le temps se gâte.
  try {
    const ba = window.Baro ? JSON.parse(Baro.data()) : null;
    if (ba && ba.has && ba.s.length > 1) {
      const [tl, pl] = ba.s[ba.s.length - 1];
      const old = ba.s.filter(([ts]) => ts <= tl - 3 * 3600e3).pop();
      if (old && pl - old[1] <= -3) pill('#/meteo', 'warn', `${icon('trend-down')} ${Math.round(pl)} hPa`);
    }
  } catch {}
  // Dernière synchronisation réussie (toutes lignes de « Synchronisation » confondues), toujours affichée ; ambre après 7 jours.
  const syncs = REFRESH.map(([k]) => lastSync(k)).filter(Boolean);
  const last = syncs.length ? Math.max(...syncs) : 0;
  // Court (2.0.43) : « 3 min », pour tenir sur la même ligne que les autres pastilles.
  gauges.push(gaugeSync(last ? Math.max(0, 1 - (t - last) / (7 * 864e5)) : 0, last ? ago(t - last).replace(/^il y a /, '').replace(/^à l’instant$/, '0 min') : 'jamais', last && t - last <= 7 * 864e5 ? '' : 'warn'));
  const g = $('#gauges');
  if (g) { g.innerHTML = gauges.join(''); g.hidden = !gauges.length; }
  el.innerHTML = out.join('');
  el.hidden = !out.length;
  // Veille nationale (2.0.4) : une icône par domaine, à la couleur de son niveau (vert normal, jaune vigilance, orange
  // alerte, rouge critique, bleu information, gris sans données) ; un appui ouvre son détail.
  const detail = { eau: obs && obs.vigieau && obs.vigieau.lvl >= 1 ? `Restrictions d\x27eau : ${obs.vigieau.label.toLowerCase()}` : 'Vigilance crues',
    meteo: obs && obs.meteo ? `Vigilance ${['', 'verte', 'jaune', 'orange', 'rouge'][obs.meteo.dep || 0]}${obs.meteo.phen && obs.meteo.phen.length ? ' · ' + obs.meteo.phen.map(x => x[0].toLowerCase()).join(', ') : ''}` : '',
    elec: 'Signal Ecowatt', carbu: L.carbu ? L.carbu[1].replace(/\n/g, ' · ') : '' };
  const row = $('#alerts');
  row.innerHTML = OBS_DOMAINS.map(([k, label, ic]) => {
    const l = L[k] ? L[k][0] : null;
    return `<button class="vic ${lvlClass(l)}" data-v="${k}" aria-label="${label} : ${lvlText(l)}"><i>${icon(ic)}</i><span>${VEILLE_COURT[k] || label}</span></button>`;
  }).join('');
  row.hidden = false;
  row.querySelectorAll('[data-v]').forEach(b => b.onclick = () => openVeille(b.dataset.v, L, detail));
}
const VEILLE_COURT = { alim: 'Aliments' };
// Détail d'un domaine de la Veille nationale, en feuille comme le panneau d'état.
function openVeille(k, L, detail) {
  const [, label, ic] = OBS_DOMAINS.find(d => d[0] === k);
  const [l, txt, t] = L[k] || [null, '', 0];
  // Texte de la carte de la Veille ; en plus, les phénomènes pour la météo et le signal Ecowatt pour l'électricité.
  const lignes = [...String(txt || '').split('\n'), ['meteo', 'elec'].includes(k) ? detail[k] : ''].filter(Boolean);
  const box = document.createElement('div');
  box.className = 'modal sheet';
  box.innerHTML = `<div class="modal-card vsheet ${lvlClass(l)}"><div class="vsheet-h">${icon(ic)}<h2>${label}</h2><span class="lvl-pill">${lvlText(l)}</span></div>
    ${lignes.map(x => `<p>${escapeHtml(x)}</p>`).join('')}${t ? `<p class="vsheet-t">Données du ${dataWhen(t)}</p>` : ''}
    <div class="actions">${btn('Fermer', { id: 'vclose' })}${btn('Veille nationale', { kind: 'solid', id: 'vgo' })}</div></div>`;
  openDialog(box);
  const close = () => box.remove();
  box.querySelector('#vclose').onclick = close;
  box.querySelector('#vgo').onclick = () => { close(); uiAfterClose(() => { location.hash = `#/observatoire?d=${k}`; }); };
  box.addEventListener('click', e => { if (e.target === box) close(); });
}
// Les pages qui glissaient (alertes, agenda, tâches) ont laissé place à une seule page (refonte, lot 5).
// Tâche cochée depuis l'accueil.
$('#dash').addEventListener('change', e => {
  const c = e.target.closest('[data-todo]');
  if (!c) return;
  store.set('todos', todos().map(t => t.id === c.dataset.todo ? { ...t, done: true } : t));
  setTimeout(renderHome, 400);
});
// Bloc « Aujourd'hui » de l'accueil : prochains rendez-vous (4 au plus) et tâches à faire (4 au plus, cochables).
function homeDash() {
  const now = Date.now(), today = new Date().toDateString(), tomorrow = new Date(now + 864e5).toDateString();
  const day = at => { const d = new Date(at); const ds = d.toDateString(); return ds === today ? 'Auj.' : ds === tomorrow ? 'Demain' : d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }); };
  const rdv = events().map(e => ({ e, at: new Date(`${e.date}T${e.time || '00:00'}`).getTime() }))
    .filter(x => x.at >= now - 3600e3 || (!x.e.time && new Date(x.at).toDateString() === today)).sort((a, b) => a.at - b.at);
  const open = todos().filter(t => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const ymd = new Date(now - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const out = [];
  if (rdv.length) out.push(`<div class="blk"><a class="dash-h" href="#/calendrier"><b>Agenda</b><small>${rdv.length > 4 ? `+${rdv.length - 4}` : ''}</small></a><div class="dash">`
    + rdv.slice(0, 4).map(({ e, at }) => `<a class="dash-r" href="#/calendrier"><span class="dash-t">${day(at)}${e.time ? `<b>${e.time.replace(':', ' h ')}</b>` : ''}</span><span>${escapeHtml(e.title)}</span></a>`).join('') + '</div></div>');
  if (open.length) out.push(`<div class="blk"><a class="dash-h" href="#/taches"><b>Tâches</b><small>${open.length > 4 ? `+${open.length - 4}` : ''}</small></a><div class="dash">`
    + open.slice(0, 4).map(t => `<label class="dash-r task"><input type="checkbox" data-todo="${t.id}"><span>${escapeHtml(t.text)}</span>${t.due ? `<small class="${t.due < ymd ? 'late' : ''}">${day(new Date(`${t.due}T12:00`).getTime())}</small>` : ''}</label>`).join('') + '</div></div>');
  return out;
}
// Prévisions de ma position (Meteo.load) : heure la plus proche, ou jour donné (AAAA-MM-JJ).
// Prochain changement de temps (2.0.4), sur les 12 heures à venir, tiré des prévisions heure par heure. Par ordre
// d'importance : orage, neige, verglas, rafales de 60 km/h et plus, pluie, brouillard, retour du soleil (de jour).
// Une heure compte comme pluvieuse par son code (pluie, averses, bruine) ou si la pluie est probable à plus de 50 %
// avec au moins 0,2 mm. Renvoie { txt, sub, ic, warn }, ou null si rien ne change.
const WX_KIND = c => c >= 95 ? 'orage' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'neige' : [56, 57, 66, 67].includes(c) ? 'verglas'
  : (c >= 51 && c <= 65) || (c >= 80 && c <= 82) ? 'pluie' : c === 45 || c === 48 ? 'brouillard' : c <= 1 ? 'soleil' : 'nuages';
const WX_NOM = { orage: 'Orage', neige: 'Neige', verglas: 'Verglas', pluie: 'Pluie', brouillard: 'Brouillard', soleil: 'Soleil' };
const WX_IC = { orage: 'wx-storm', neige: 'wx-snow', verglas: 'wx-ice', pluie: 'wx-rain', brouillard: 'wx-fog', soleil: 'wx-sun', rafales: 'wx-wind' };
const WX_PUIS = { soleil: 'éclaircies', nuages: 'temps couvert', pluie: 'pluie', neige: 'neige', verglas: 'verglas', orage: 'orage', brouillard: 'brouillard' };
function meteoChange(d, now = Date.now()) {
  const H = d && d.hourly;
  if (!H || !H.time) return null;
  const i0 = H.time.findIndex(t => new Date(t).getTime() > now - 3600e3);
  if (i0 < 0) return null;
  const hs = [];
  for (let i = i0; i < Math.min(H.time.length, i0 + 13); i++) {
    let k = WX_KIND(H.weather_code[i]);
    const pp = (H.precipitation_probability || [])[i], pr = (H.precipitation || [])[i];
    if ((k === 'soleil' || k === 'nuages') && pp > 50 && pr >= 0.2) k = 'pluie';
    hs.push({ t: new Date(H.time[i]), k, g: (H.wind_gusts_10m || [])[i] || 0 });
  }
  if (hs.length < 2) return null;
  const hh = t => `${t.getHours()} h`;
  const dans = t => `dans ${Math.max(1, Math.round((t - now) / 3600e3))} h`;
  const jour = t => { const s = sunTimes(t, d.latitude, d.longitude).sun; return Array.isArray(s) ? t >= s[0] && t < s[1] : true; };
  // Fin d'un épisode commencé à l'heure j : première heure suivante où il ne vaut plus.
  const finDe = (j, vaut) => { for (let x = j + 1; x < hs.length; x++) if (!vaut(hs[x])) return x; return -1; };
  const cur = hs[0];
  for (const k of ['orage', 'neige', 'verglas', 'rafales', 'pluie', 'brouillard', 'soleil']) {
    const vaut = k === 'rafales' ? x => x.g >= 60 : x => x.k === k;
    const warn = ['orage', 'neige', 'verglas', 'rafales'].includes(k);
    const nom = k === 'rafales' ? `Rafales ${Math.round(Math.max(...hs.filter(vaut).map(x => x.g), 0))} km/h` : WX_NOM[k];
    if (vaut(cur)) {
      if (k === 'soleil') continue;
      const f = finDe(0, vaut);
      if (f < 0) return { txt: `${nom} encore 12 h`, sub: 'Sans interruption sur les 12 prochaines heures', ic: WX_IC[k], warn };
      const n = Math.round((hs[f].t - now) / 3600e3);
      return { txt: n <= 6 ? `${nom} jusqu'à ${hh(hs[f].t)}` : `${nom} encore ${n} h`, sub: k === 'rafales' ? '' : `Puis ${WX_PUIS[hs[f].k]}`, ic: WX_IC[k], warn };
    }
    const j = hs.findIndex((x, i) => i > 0 && vaut(x) && (k !== 'soleil' || jour(x.t)));
    if (j < 0) continue;
    const f = finDe(j, vaut);
    const sub = f < 0 ? `À partir de ${hh(hs[j].t)}` : `De ${hh(hs[j].t)} à ${hh(hs[f].t)}${k === 'soleil' || k === 'rafales' ? '' : ` · puis ${WX_PUIS[hs[f].k]}`}`;
    return { txt: k === 'brouillard' ? `Brouillard dès ${hh(hs[j].t)}` : `${nom} ${dans(hs[j].t)}`, sub, ic: WX_IC[k], warn };
  }
  return null;
}
function ownForecast() {
  try { const raw = window.Meteo ? Meteo.load() : ''; return raw ? JSON.parse(raw).data : null; } catch { return null; }
}
function ownWeatherAt(ms) {
  const d = ownForecast();
  if (!d || !d.hourly) return null;
  const i = d.hourly.time.findIndex(t => new Date(t).getTime() > ms - 3600000);
  return i < 0 ? null : { code: d.hourly.weather_code[i], t: d.hourly.temperature_2m[i], g: (d.hourly.wind_gusts_10m || [])[i], lat: d.latitude, lon: d.longitude };
}
function ownDay(day) {
  const d = ownForecast();
  if (!d || !d.daily) return null;
  const i = d.daily.time.indexOf(day);
  return i < 0 ? null : { code: d.daily.weather_code[i], max: d.daily.temperature_2m_max[i], min: d.daily.temperature_2m_min[i] };
}

// Outils qui servent chaque niveau du manuel : [lien, icône, libellé].
const NEED_TOOLS = {
  '1 · Urgence vitale': [['#/urgence', 'risk', 'Urgence'], ['#/c/Encyclopedie', 'med', ENCYCLO_TITLE], ['#/pims', 'shield', 'PFMS'], ['#/kit', 'bag', 'Kit d\'urgence'], ['#/radio', 'radio', 'Radio']],
  '2 · Se protéger': [['#/meteo', 'meteo', 'Météo'], ['#/foudre', 'bolt', 'Foudre'], ['#/carte?c=Refuge', 'pin', 'Refuges']],
  '3 · Boire': [['#/eau', 'drop', 'Ébullition'], ['#/carte?c=Eau%20potable', 'pin', 'Eau potable'], ['#/ressources?c=Source', 'leaf', 'Sources']],
  '4 · Manger': [['#/c/Autonomie', 'leaf', AUTO_TITLE], ['#/carte?s=Alimentation', 'pin', 'Alimentation'], ['#/ressources?c=March%C3%A9', 'leaf', 'Marchés']],
  '5 · Se mettre en sécurité': [['#/risques', 'risk', 'Risques'], ['#/observatoire', 'gauge', 'Veille nationale']],
  '6 · Être secouru et se déplacer': [['#/lampe', 'torch', 'Signaux'], ['#/boussole', 'compass', COMPASS], ['#/points', 'route', 'Mes parcours']],
  '7 · Tenir dans la durée': [['#/notes', 'note', 'Carnet'], ['#/applis', 'apps', 'Applications conseillées']],
};
function manualIndex() {
  const group = ([name, list]) => {
    const items = list.filter(([id]) => CONTENT[id]);
    const tools = (NEED_TOOLS[name] || []).map(([h, k, l]) => `<a class="need-t" href="${h}">${icon(k)}${l}</a>`).join('');
    return items.length ? groupFold('man:' + name, name, `<section>${items.map(([id, t]) => chapterLink(id, t)).join('')}${tools ? `<div class="need">${tools}</div>` : ''}</section>`, first(name)) : '';
  };
  const first = foldFirst('man:', GROUPS.filter(([, l]) => l.some(([id]) => CONTENT[id])).map(([n]) => n));
  return '<nav class="toc">' + GROUPS.map(group).join('') + '</nav>';
}

// ---------- Menu ----------
// Chaque rubrique se replie ; pour ajouter une fonction, ajouter une rubrique à cette liste.
// Tiroir supprimé (refonte, lot 4) : navigation du bas, Bibliothèque et Réglages le remplacent.

function encycloIndex(enc) {
  // Catégories repliables (état gardé) ; la première est ouverte tant qu'aucune ne l'a été (lot 6).
  const cats = MED.cats.filter(c => (c[2] || '') === enc);
  const first = foldFirst('med:', cats.map(([c]) => c));
  return '<nav class="toc">' + cats.map(([cat, ids]) => groupFold('med:' + cat, cat,
    `${seeAlsoCat(cat)}<section>${ids.map(id => chapterLink(id, TITLE[id])).join('')}</section>`, first(cat))).join('') + '</nav>';
}
// Première catégorie d'un index ouverte, si aucune de ses catégories n'est encore dépliée.
function foldFirst(prefix, names) {
  const f = store.get('fold', {});
  const none = !names.some(n => f[prefix + n]);
  return n => none && n === names[0];
}

// ----- Liens croisés Santé / Autonomie (refonte, lot 6, R3) -----
// L'intoxication relève de la santé, l'identification de l'autonomie : chaque fiche renvoie à l'autre côté.
const SEE_ALSO = [['m-amanite-phalloide', 'Champignons'], ['m-intoxication-par-les-champignons', 'Champignons'], ['m-grande-cigue', 'Plantes toxiques']]
  .filter(([id]) => MED.art[id]);
function seeAlsoChips(links) {
  return links.length ? `<div class="chips see-also"><span class="chips-ico" aria-hidden="true">${icon('link')}</span>${links.join('')}</div>` : '';
}
function seeAlsoCat(cat) {
  return seeAlsoChips(SEE_ALSO.filter(([, c]) => c === cat).map(([id]) => `<a class="chip" href="#/c/${id}">${ENCYCLO_TITLE} › ${escapeHtml(TITLE[id])}</a>`));
}

// ----- Fil d'Ariane (refonte, lot 6) -----
// Fiche : encyclopédie › catégorie ; chapitre du manuel : Survie › niveau. Ni le mode d'emploi ni les crédits.
function crumbs(id) {
  let parts;
  if (MED.art[id]) {
    const enc = encOf(id), cat = MED.art[id].cat, book = enc ? AUTO : ENCYCLO;
    parts = [[`#/c/${book}`, TITLE[book]], [`#/c/${book}?s=${encodeURIComponent(cat)}`, cat]];
  } else {
    const g = GROUPS.find(([name, l]) => name !== ABOUT && l.some(([c]) => c === id));
    if (!g) return '';
    parts = [['#/manuel', MANUAL], [`#/manuel?s=${encodeURIComponent(g[0])}`, g[0]]];
  }
  return `<nav class="crumbs" aria-label="Fil d’Ariane">${parts.map(([h, l]) => `<a href="${h}">${escapeHtml(l)}</a>`).join('<span aria-hidden="true">›</span>')}</nav>`;
}
// Fiches de Santé : avertissement et date de la version (Q3) ; date de relecture si la fiche a été relue.
function healthNote(id) {
  const a = MED.art[id];
  if (!a || encOf(id)) return '';
  return `<aside class="health" role="note"><strong>Ne remplace pas un avis médical</strong><small>Mise à jour le ${a.date}${a.relu ? ` · Relue le ${a.relu}` : ''}</small></aside>`;
}

function medFoot(id) {
  const a = MED.art[id];
  // Au plus trois parties par chapitre, douze au total.
  const perChap = {};
  const links = (getBacklinks()[id] || []).filter(l => (perChap[l.id] = (perChap[l.id] || 0) + 1) <= 3).slice(0, 12);
  const chips = links.map(l => `<a class="chip" href="#/c/${l.id}?s=${encodeURIComponent(l.sec)}">${TITLE[l.id]}${l.sec ? ' › ' + escapeHtml(l.sec) : ''}</a>`).join('');
  const also = seeAlsoChips(SEE_ALSO.filter(([m]) => m === id).map(([, c]) => `<a class="chip" href="#/c/${AUTO}?s=${encodeURIComponent(c)}">${AUTO_TITLE} › ${escapeHtml(c)}</a>`));
  return `<div class="med-foot">${also}${chips ? `<div class="chips"><span class="chips-ico" aria-hidden="true">${icon('link')}</span>${chips}</div>` : ''}
    <p class="attrib">Wikipédia · ${escapeHtml(a.w)} · version ${a.rev} du ${a.date} · CC BY-SA 4.0${a.mod ? ' · modifié' : ''}</p></div>`;
}

// Résultats de recherche, communs à l'accueil et à la Bibliothèque ; le nombre est annoncé.
function resultsHtml(q, results, tools = []) {
  return (tools.length ? `<div class="tool-res">${tools.map(t =>
      `<a class="tool-r" href="${t.h}">${icon(t.k)}<span>${t.l}</span></a>`).join('')}</div>` : '') + (results.length
    ? results.map(r => `<a class="result" href="#/c/${r.id}?q=${encodeURIComponent(q.trim())}">
        <span class="rt">${r.title}<small>${r.med ? `<i class="wtag">${encOf(r.id) ? AUTO_TITLE : ENCYCLO_TITLE}</i>` : ''}${r.count || ''}</small></span>
        ${r.snippet ? `<span class="rs">${r.snippet}</span>` : ''}</a>`).join('')
    : (q.trim().length >= 2 && !tools.length ? '<p class="empty">Aucun résultat. Vérifiez l’orthographe ou essayez un mot plus court.</p>' : ''));
}
function sayResults(q, n) {
  clearTimeout(searchSay);
  if (q.trim().length >= 2) searchSay = setTimeout(() => announce(n ? `${n} résultat${n > 1 ? 's' : ''}` : 'Aucun résultat'), 700);
}
function renderResults() {
  const q = $('#q').value;
  const results = search(q), tools = searchTools(q);
  $('#panes').hidden = $('#paneDots').hidden = !!q.trim();
  $('#results').hidden = !q.trim();
  // Mes documents et Médicaments (2.0.35, documents.js) : sous les résultats de la bibliothèque.
  const extra = rechercheExtraHtml(q);
  $('#results').innerHTML = (extra && !results.length && !tools.length ? '' : resultsHtml(q, results, tools)) + extra;
  rechercheExtraClic($('#results'));
  sayResults(q, results.length + tools.length + (extra ? 1 : 0));
}
let searchSay;

$('#q').addEventListener('input', () => {
  renderResults();
  history.replaceState(null, '', $('#q').value.trim() ? '#/?q=' + encodeURIComponent($('#q').value) : '#/');
});

// ---------- Chapitre ----------
function renderChapter(id, q, s) {
  const isMed = !!MED.art[id];
  const seq = isMed ? MED_IDS.filter(m => encOf(m) === encOf(id)).map(m => [m, TITLE[m]]) : id === ENCYCLO || id === AUTO ? [] : CHAPTERS;
  const idx = seq.findIndex(([c]) => c === id);
  let taskN = 0;
  const ctx = {
    img: src => 'img/' + src.replace(/^.*\//, ''),
    link: (t, href) => {
      if (href.startsWith('#/')) return `<a href="${href}">${t}</a>`;
      if (href.startsWith('#')) return `<a href="#" data-anchor="${href.slice(1)}">${t}</a>`;
      if (CONTENT[href]) return `<a href="#/c/${href}">${t}</a>`;
      return t;
    },
    task: () => `${id}:${taskN++}`,
  };
  $('#title').textContent = TITLE[id];
  // Fiches et chapitres : colonne de lecture d'environ 70 caractères sur grand écran (lot 9) ; pas les index.
  document.body.classList.toggle('chapter', id !== ENCYCLO && id !== AUTO);
  if (id === ENCYCLO || id === AUTO) $('#content').innerHTML = encycloIndex(id === AUTO ? 'auto' : '');
  else {
    // Mode d'emploi : en-tête de l'export PDF (menu ⋮, style.css @media print).
    const pdf = id === 'Guide' ? `<h1 class="print-only">Offline · Mode d’emploi</h1><p class="print-only attrib">Version ${versionTxt()} · ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</p>` : '';
    $('#content').innerHTML = pdf + crumbs(id) + healthNote(id) + MD.render(CONTENT[id], ctx) + (isMed ? medFoot(id) : '');
    linkify($('#content'), id);
    chapterToc();
    voixInit();
  }

  const prev = seq[idx - 1], next = seq[idx + 1];
  $('#pager').innerHTML =
    (prev ? `<a href="#/c/${prev[0]}" class="prev">${icon('back')} ${prev[1]}</a>` : '<span></span>') +
    (next ? `<a href="#/c/${next[0]}" class="next">${next[1]} ${CHEV}</a>` : '<span></span>');

  // Favoris (2.0.15) : dans le menu ⋮ de chaque fiche, et non plus en étoile dans la barre (aucune icône au milieu).
  $('#fav').hidden = true;
  const plus = MORE['/c/' + id] || [];
  const ouvreMenu = () => openMore([...plus, ...(id === ENCYCLO || id === AUTO ? [] : voixMenu()), [favs().includes(id) ? 'Retirer des favoris' : 'Ajouter aux favoris', () => {
    toggleFav(id);
    toast(favs().includes(id) ? 'Ajouté aux favoris' : 'Retiré des favoris');
  }]]);
  $('#more').hidden = false;
  $('#more').onclick = ouvreMenu;

  const checks = store.get('tasks', {});
  const boxes = [...document.querySelectorAll('#content input[data-task]')];
  boxes.forEach(b => {
    b.checked = !!checks[b.dataset.task];
    b.addEventListener('change', () => {
      const c = store.get('tasks', {});
      if (b.checked) c[b.dataset.task] = 1; else delete c[b.dataset.task];
      store.set('tasks', c);
      syncReset();
    });
  });
  const reset = $('#reset');
  const syncReset = () => { reset.hidden = !boxes.some(b => b.checked); };
  reset.onclick = () => {
    const c = store.get('tasks', {});
    boxes.forEach(b => { b.checked = false; delete c[b.dataset.task]; });
    store.set('tasks', c);
    syncReset();
  };
  syncReset();

  const norm = t => t.replace(/\s+/g, ' ').trim();
  // Encyclopédies : ?s=<catégorie> (menu Apprendre) déplie la catégorie et l'affiche en haut.
  const cat = s && [...document.querySelectorAll('#content details[data-fold]')].find(d => d.dataset.fold === 'med:' + s);
  if (cat) cat.open = true;
  const target = cat || (s && [...document.querySelectorAll('#content h1, #content h2, #content h3')].find(h => norm(h.textContent) === norm(s)));
  if (q) highlight(q);
  else if (target) target.scrollIntoView({ block: 'start' });
  else {
    const pos = store.get('scroll', {})[id];
    window.scrollTo(0, pos || 0);
  }
}

function highlight(q) {
  const words = queryWords(q).map(searchPat);
  if (!words.length) return;
  const walker = document.createTreeWalker($('#content'), NodeFilter.SHOW_TEXT);
  const hits = [], nodes = [];
  for (let n; (n = walker.nextNode());) nodes.push(n);
  for (const n of nodes) {
    // Correspondance insensible aux accents : on replie caractère par caractère pour garder les positions.
    const chars = [...n.data].map(ch => fold(ch));
    const folded = chars.join('');
    // Débuts de mots seulement, comme la recherche ; positions triées, sans chevauchement.
    const ranges = words.flatMap(w => wordHits(folded, w)).sort((x, y) => x[0] - y[0])
      .filter((r, i, all) => !i || r[0] >= all[i - 1][0] + all[i - 1][1]);
    if (!ranges.length) continue;
    const map = [];
    chars.forEach((c, i) => { for (let k = 0; k < c.length; k++) map.push(i); });
    const orig = [...n.data];
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const [r, len] of ranges) {
      const a = map[r], b = map[r + len - 1] + 1;
      if (a < last) continue;
      frag.append(orig.slice(last, a).join(''));
      const m = document.createElement('mark');
      m.textContent = orig.slice(a, b).join('');
      frag.append(m);
      hits.push(m);
      last = b;
    }
    frag.append(orig.slice(last).join(''));
    n.replaceWith(frag);
  }
  if (hits.length) {
    const details = hits[0].closest('details');
    if (details) details.open = true;
    hits[0].classList.add('current');
    hits[0].scrollIntoView({ block: 'center' });
  } else window.scrollTo(0, 0);
}

$('#content').addEventListener('click', e => {
  const a = e.target.closest('a[data-anchor]');
  if (!a) return;
  e.preventDefault();
  const t = document.getElementById(a.dataset.anchor) || document.querySelector(`[name="${CSS.escape(a.dataset.anchor)}"]`);
  // Un appui dans le sommaire le referme, pour ne pas le retrouver ouvert en remontant.
  const toc = a.closest('details.ch-toc');
  if (toc) toc.open = false;
  if (t) t.scrollIntoView({ block: 'start' });
});

// ----- Sommaire d'un chapitre, d'une fiche ou du mode d'emploi (2.0) -----
// Liste déroulante en tête de page, à partir de trois titres : sections (h2) et sous-sections (h3, en retrait).
// Jusqu'à quatre niveaux (h1 à h4) : le plus haut niveau présent dans la page est le premier niveau du sommaire.
function chapterToc() {
  const hs = [...document.querySelectorAll('#content h1, #content h2, #content h3, #content h4')].filter(h => !h.closest('.med-foot, .print-only, details') && h.textContent.trim());
  if (hs.length < 3) return;
  hs.forEach((h, i) => { if (!h.id) h.id = `sec-${i}`; });
  const top = Math.min(...hs.map(h => +h.tagName[1]));
  const d = document.createElement('details');
  d.className = 'ch-toc';
  d.innerHTML = `<summary>Sommaire<small>${hs.length} parties</small></summary><nav aria-label="Sommaire"><ol>${hs.map(h =>
    `<li class="n${Math.min(+h.tagName[1] - top, 3)}"><a href="#" data-anchor="${h.id}">${escapeHtml(h.textContent.trim())}</a></li>`).join('')}</ol></nav>`;
  // Après le fil d'Ariane et l'encadré santé, avant le texte.
  const after = [...document.querySelectorAll('#content > .crumbs, #content > .health, #content > .print-only')].pop();
  if (after) after.after(d); else $('#content').prepend(d);
}

// ---------- Pages simples (Manuel, Boussole) ----------
// Rubrique repliable (Carte, Ressources) : fermée par défaut, état gardé.
function groupFold(k, title, inner, open = false) {
  return `<details class="gfold" data-fold="${escapeHtml(k)}"${open || store.get('fold', {})[k] ? ' open' : ''}><summary class="wx-h">${title}</summary>${inner}</details>`;
}
document.addEventListener('toggle', e => {
  const d = e.target;
  if (!d.dataset || !d.dataset.fold) return;
  const f = store.get('fold', {});
  if (d.open) f[d.dataset.fold] = 1; else delete f[d.dataset.fold];
  store.set('fold', f);
  // Carte : ouvrir une rubrique referme les autres (1.75).
  if (d.open && /^(map|res):/.test(d.dataset.fold)) document.querySelectorAll('#content details[data-fold][open]').forEach(o => { if (o !== d && /^(map|res):/.test(o.dataset.fold)) o.open = false; });
}, true);
// Outils à onglets : glisser le doigt à gauche ou à droite passe à l'onglet voisin (1.75).
let swipe = null;
// Un glissement dans une zone qui défile sur le côté (heures de la Météo…) la fait défiler, sans changer d'onglet.
const inHScroll = el => {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
  }
  return false;
};
document.addEventListener('touchstart', e => {
  const t = e.touches[0];
  swipe = e.touches.length === 1 && !document.body.classList.contains('home') && $('#content .tabs') && !e.target.closest('input, textarea, select, .tabs, .ckeys, .chips, .seg') && !inHScroll(e.target)
    ? { x: t.clientX, y: t.clientY, t: Date.now() } : null;
}, { passive: true });
document.addEventListener('touchend', e => {
  if (!swipe) return;
  const t = e.changedTouches[0], dx = t.clientX - swipe.x, dy = t.clientY - swipe.y, dt = Date.now() - swipe.t;
  swipe = null;
  if (Math.abs(dx) < 80 || Math.abs(dx) < 2 * Math.abs(dy) || dt > 600) return;
  const tabs = [...document.querySelectorAll('#content .tabs a')], next = tabs[tabs.findIndex(a => a.classList.contains('on')) + (dx < 0 ? 1 : -1)];
  if (next) location.replace(next.getAttribute('href'));
}, { passive: true });
function renderPage(title, html, s) {
  const tabs = toolTabs('#' + location.hash.replace(/^#/, '').split('?')[0]);
  if (tabs) { if (title === tabs[2]) title = tabs[0]; html = tabs[1] + html; }
  $('#title').textContent = title;
  $('#fav').hidden = true;
  $('#reset').hidden = true;
  $('#pager').innerHTML = '';
  $('#content').innerHTML = html;
  // Changer d'onglet ne s'ajoute pas à l'historique : « Retour » quitte l'outil.
  document.querySelectorAll('#content .tabs a').forEach(a => a.onclick = e => { e.preventDefault(); location.replace(a.getAttribute('href')); });
  const target = s && [...document.querySelectorAll('#content h2, #content summary')].find(h => h.textContent === s);
  if (target && target.parentElement.tagName === 'DETAILS') target.parentElement.open = true;
  if (target) target.scrollIntoView({ block: 'start' });
  else window.scrollTo(0, 0);
}

// ---------- Boussole ----------
// Les mesures viennent de Sensors.java, qui appelle window.onSensors.
const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const deg = v => (Math.round(v) % 360 + 360) % 360;
const num = (v, n) => v.toFixed(n).replace('.', ',');

function roseSvg(extra = '', over = '') {
  let g = '';
  for (let a = 0; a < 360; a += 5) {
    const r = a % 30 === 0 ? 76 : a % 10 === 0 ? 81 : 84;
    g += `<line class="${a % 30 ? 'tk' : 'tk l'}" y1="-88" y2="-${r}" transform="rotate(${a})"/>`;
  }
  g += [['N', 0], ['E', 90], ['S', 180], ['O', 270]]
    .map(([l, a]) => `<text class="cd${l === 'N' ? ' n' : ''}" transform="rotate(${a}) translate(0 -61)">${l}</text>`).join('');
  g += [30, 60, 120, 150, 210, 240, 300, 330]
    .map(a => `<text class="nm" transform="rotate(${a}) translate(0 -65)">${a}</text>`).join('');
  // extra : dessin qui tourne avec la rose (repère de destination) ; over : dessin fixe par-dessus (flèche d'Aller vers).
  return `<svg class="rose" viewBox="-100 -100 200 200" aria-hidden="true">
    <circle class="ring" r="92"/><g id="rose">${g}${extra}</g>
    <path class="lubber" d="M0 -99 L-7 -86 L7 -86 Z"/>${over || '<circle class="hub" r="3"/><line class="axis" y1="-40" y2="40"/>'}</svg>`;
}

function dms(v, pos, neg) {
  const t = Math.round(Math.abs(v) * 36000); // dixièmes de seconde
  const d = Math.floor(t / 36000), m = Math.floor(t % 36000 / 600), s = t % 600 / 10;
  return `${d}°${String(m).padStart(2, '0')}′${num(s, 1).padStart(4, '0')}″ ${v >= 0 ? pos : neg}`;
}

function renderCompass() {
  renderPage(COMPASS, `<div class="compass">
    ${roseSvg()}
    <p class="hdg" id="hsay" role="button" tabindex="0" aria-label="Cap actuel : toucher pour l’entendre"><b id="hdg">—</b> <span id="hdir"></span></p>
    <p class="hsub" id="hsub"></p>
    <p class="cal" id="cal" hidden>Calibrer : tracer un 8 avec le téléphone</p>
    <dl class="coords">
      <dt>Coordonnées</dt><dd id="dec">—</dd>
      <dt>Degrés, minutes, secondes</dt><dd id="dms">—</dd>
      <dt>Altitude</dt><dd id="alt">—</dd>
      <dt>Précision</dt><dd id="acc">—</dd>
      <dt>Satellites utilisés / captés</dt><dd id="sats">—</dd>
    </dl>
    <div class="actions"><button id="copy" class="btn" disabled>Copier</button><a id="onmap" class="btn" href="#/map">Voir sur la carte</a></div>
  </div>`);
  rot = null;
  // TalkBack : le cap change sans cesse, il n'est annoncé que sur demande.
  const say = () => announce(`Cap ${$('#hdg').textContent} ${$('#hdir').textContent}`.trim());
  $('#hsay').onclick = say;
  $('#hsay').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); say(); } };
  $('#copy').onclick = () => {
    const text = `${$('#dec').textContent} (${$('#dms').textContent})`;
    if (window.Offline) Offline.copy(text); else navigator.clipboard?.writeText(text);
    $('#copy').textContent = 'Copié';
    announce('Position copiée');
    setTimeout(() => { if ($('#copy')) $('#copy').textContent = 'Copier'; }, 1500);
  };
  if (window.Offline) Offline.start();
}

let rot = null;
let onFix = null; // outil qui attend la position (soleil, ébullition)
window.onSensors = s => {
  hudSensors(s);
  refreshOnFix(s);
  if (onFix) onFix(s);
  if (!$('#hdg')) return;
  if (s.h != null) {
    const known = s.d != null;
    const h = known ? s.h + s.d : s.h;
    rot = turnTo(rot, -h, 1);
    $('#rose').setAttribute('transform', `rotate(${rot})`);
    $('#hdg').textContent = deg(h) + '°';
    $('#hdir').textContent = DIRS[Math.round(deg(h) / 22.5) % 16];
    $('#hsub').textContent = known
      ? `Nord géographique · magnétique ${deg(s.h)}° · déclinaison ${s.d >= 0 ? '+' : '−'}${num(Math.abs(s.d), 1)}°`
      : 'Nord magnétique';
  }
  $('#cal').hidden = !s.cal;
  $('#sats').textContent = satSummary(s);
  const has = s.lat != null;
  $('#copy').disabled = !has;
  if (!has) {
    $('#dec').textContent = s.perm ? 'Recherche GPS…' : 'Position non autorisée';
    return;
  }
  const lat = s.lat.toFixed(5), lon = s.lon.toFixed(5);
  $('#dec').textContent = `${lat}, ${lon}`;
  $('#dms').textContent = `${dms(s.lat, 'N', 'S')} ${dms(s.lon, 'E', 'O')}`;
  $('#alt').textContent = s.alt != null ? `${Math.round(s.alt)} m` : '—';
  const age = Math.round((Date.now() - s.t) / 60000);
  $('#acc').textContent = (s.acc != null ? `± ${Math.round(s.acc)} m` : '—') + (age >= 2 ? ` · il y a ${age} min` : '');
};

// Satellites par constellation, venant de Sensors.java : { nom: [captés, utilisés, somme des signaux] }.
const satList = s => Object.entries(s.sat || {}).map(([n, [seen, used, cn0]]) => ({ n, seen, used, sig: seen ? cn0 / seen : 0 }))
  .sort((a, b) => b.used - a.used || b.seen - a.seen);
function satSummary(s) {
  const l = satList(s);
  if (s.prov === 'network' && !l.some(x => x.used)) return 'Position par le réseau mobile, sans satellite';
  return l.length ? l.map(x => `${x.n} ${x.used}/${x.seen}`).join(' · ') : '—';
}

// ---------- Outils ----------
const fmtTime = d => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const fmtDur = ms => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };

// Rythmes de signalisation, en millisecondes : [allumé, éteint, allumé, éteint, …], joués en boucle.
// SOS : trois courts, trois longs, trois courts (morse). Montagne : six signaux par minute, puis une minute
// de pause (voir le chapitre Signalisation).
function morseSOS(unit) {
  const dot = [unit, unit], dash = [unit * 3, unit];
  const seq = [...dot, ...dot, ...dot, ...dash, ...dash, ...dash, ...dot, ...dot, ...dot];
  seq[seq.length - 1] = unit * 7;
  return seq;
}
const MOUNTAIN = blast => { const s = []; for (let i = 0; i < 6; i++) s.push(blast, 10000 - blast); s[s.length - 1] += 60000; return s; };

let signalTimer = null, signalStep = null;
function playPattern(seq, set) {
  stopPattern();
  let i = 0;
  signalStep = set;
  const step = () => {
    set(i % 2 === 0);
    signalTimer = setTimeout(step, seq[i % seq.length]);
    i = (i + 1) % seq.length;
  };
  step();
}
function stopPattern() {
  clearTimeout(signalTimer);
  signalTimer = null;
  if (signalStep) signalStep(false);
  signalStep = null;
}

// Son de sifflet : deux fréquences proches et un léger trémolo, au volume maximum.
let audio = null, whistle = null;
function whistleOn(on) {
  if (on && !whistle) {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const g = audio.createGain();
    g.gain.value = 0.9;
    const trem = audio.createOscillator(), tg = audio.createGain();
    trem.frequency.value = 28; tg.gain.value = 0.25;
    trem.connect(tg).connect(g.gain);
    const oscs = [3150, 3350].map(f => { const o = audio.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(g); return o; });
    g.connect(audio.destination);
    [trem, ...oscs].forEach(o => o.start());
    whistle = { stop: () => { [trem, ...oscs].forEach(o => o.stop()); g.disconnect(); } };
  } else if (!on && whistle) {
    whistle.stop();
    whistle = null;
  }
}
function beep(n = 3) {
  audio = audio || new (window.AudioContext || window.webkitAudioContext)();
  for (let i = 0; i < n; i++) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 1000; g.gain.value = 0.8;
    o.connect(g).connect(audio.destination);
    const t = audio.currentTime + i * 0.5;
    o.start(t); o.stop(t + 0.3);
  }
}

let boilTimer = null;
function stopTools() {
  carteStop();
  stopPattern();
  whistleOn(false);
  toneOn(false);
  clearInterval(boilTimer);
  boilTimer = null;
  clearInterval(cellTimer);
  clearInterval(traceTimer);
  cellTimer = null;
  if (window.Steps) Steps.stop();
  if (window.Mesures) { Mesures.sound(false); Mesures.light(false); }
  if (window.Dictee) Dictee.stop();
  window.onSound = window.onLux = null;
  if (window.Device) { Device.torch(false); Device.keepAwake(false); }
  arCamera(false);
}

// Boutons à choix unique : [{ id, label }] ; le bouton actif porte la classe « on ».
function modeButtons(modes) {
  return `<div class="modes">${modes.map(([k, l]) => `<button class="mode" data-k="${k}">${l}</button>`).join('')}</div>`;
}
function bindModes(onPick) {
  const btns = [...document.querySelectorAll('.mode')];
  btns.forEach(b => b.onclick = () => {
    const was = b.classList.contains('on');
    btns.forEach(x => x.classList.remove('on'));
    if (!was) b.classList.add('on');
    onPick(was ? null : b.dataset.k);
  });
}

// ----- Lampe -----
function renderTorch() {
  renderPage('Lampe', `<div class="tool">${window.Device && !Device.hasTorch() ? '<p class="empty">Pas de flash sur ce téléphone</p>' : ''}
    ${modeButtons([['on', 'Allumer'], ['sos', 'SOS'], ['mountain', 'Détresse en montagne']])}</div>`);
  const set = on => window.Device && Device.torch(on);
  bindModes(k => {
    const onBtn = document.querySelector('.mode[data-k="on"]');
    if (onBtn) onBtn.textContent = k === 'on' ? 'Éteindre' : 'Allumer';
    stopPattern();
    set(false);
    if (window.Device) Device.keepAwake(!!k);
    if (k === 'on') set(true);
    if (k === 'sos') playPattern(morseSOS(250), set);
    if (k === 'mountain') playPattern(MOUNTAIN(1000), set);
  });
}

// ----- Sifflet -----
function renderWhistle() {
  renderPage('Sifflet', `<div class="tool">
    <button class="hold" id="hold" aria-label="Siffler (maintenir appuyé)">${icon('whistle')}</button>
    ${modeButtons([['sos', 'SOS'], ['mountain', 'Détresse en montagne']])}</div>`);
  const loud = () => window.Device && Device.maxVolume();
  const hold = $('#hold');
  const down = e => { e.preventDefault(); stopPattern(); document.querySelectorAll('.mode').forEach(x => x.classList.remove('on')); loud(); whistleOn(true); hold.classList.add('on'); };
  const up = () => { whistleOn(false); hold.classList.remove('on'); };
  hold.addEventListener('pointerdown', down);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => hold.addEventListener(ev, up));
  bindModes(k => {
    stopPattern();
    if (window.Device) Device.keepAwake(!!k);
    if (!k) return;
    loud();
    playPattern(k === 'sos' ? morseSOS(300) : MOUNTAIN(1500), whistleOn);
  });
}

// ----- Soleil et lune -----
// Position du soleil : formules d'astronomie classiques (Astronomy Answers, J. Giesen),
// précises à une ou deux minutes près en France, quelques minutes près des pôles.
const RAD = Math.PI / 180, DAY = 864e5, J1970 = 2440588, J2000 = 2451545, OBL = RAD * 23.4397;
const toDays = d => d.valueOf() / DAY - 0.5 + J1970 - J2000;
const fromJulian = j => new Date((j + 0.5 - J1970) * DAY);
function sunTimes(date, lat, lon) {
  const lw = RAD * -lon, phi = RAD * lat, d = toDays(date);
  const n = Math.round(d - 0.0009 - lw / (2 * Math.PI));
  const ds = 0.0009 + lw / (2 * Math.PI) + n;
  const M = RAD * (357.5291 + 0.98560028 * ds);
  const L = M + RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + RAD * 102.9372 + Math.PI;
  const dec = Math.asin(Math.sin(OBL) * Math.sin(L));
  const transit = j => J2000 + j + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
  const noon = transit(ds);
  const at = h => {
    const c = (Math.sin(h * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
    if (c < -1) return 'up';      // soleil toujours au-dessus de l'angle
    if (c > 1) return 'down';     // toujours en dessous
    const set = transit(0.0009 + (Math.acos(c) + lw) / (2 * Math.PI) + n);
    return [fromJulian(noon - (set - noon)), fromJulian(set)];
  };
  return { noon: fromJulian(noon), sun: at(-0.833), civil: at(-6) };
}
// Phase de la lune : âge depuis une nouvelle lune de référence (6 janvier 2000), mois lunaire moyen.
const SYNODIC = 29.530588853;
function moonPhase(date) {
  const age = ((((date.valueOf() / DAY + J1970 - 2451550.1) / SYNODIC) % 1) + 1) % 1;
  const names = ['Nouvelle lune', 'Premier croissant', 'Premier quartier', 'Lune gibbeuse croissante',
    'Pleine lune', 'Lune gibbeuse décroissante', 'Dernier quartier', 'Dernier croissant'];
  const idx = Math.floor(age * 8 + 0.5) % 8;
  const next = target => new Date(date.valueOf() + ((target - age + 1) % 1) * SYNODIC * DAY);
  return { age, name: names[idx], lit: (1 - Math.cos(2 * Math.PI * age)) / 2, full: next(0.5), newMoon: next(0) };
}
// Lever, passage au plus haut et coucher de la lune : position simplifiée (termes principaux de Meeus),
// hauteur calculée toutes les 10 minutes sur la journée locale, croisements de l'horizon interpolés.
// Le lever compte quand le haut du disque apparaît (hauteur géocentrique +0,125°, parallaxe et réfraction comprises).
function moonAltitude(date, lat, lon) { return moonPos(date, lat, lon)[0]; }
// [hauteur en degrés, angle horaire en degrés entre −180 et 180 (0 : plein sud, passage au plus haut),
//  azimut en degrés depuis le nord vers l'est].
function moonPos(date, lat, lon) {
  const d = toDays(date), lw = RAD * -lon, phi = RAD * lat;
  const L = RAD * (218.316 + 13.176396 * d), M = RAD * (134.963 + 13.064993 * d), F = RAD * (93.272 + 13.229350 * d);
  const D = RAD * (297.850 + 12.190749 * d), Ms = RAD * (357.529 + 0.98560028 * d);
  // Longitude : équation du centre, évection, variation, équation annuelle, réduction à l'écliptique.
  const l = L + RAD * (6.289 * Math.sin(M) + 1.274 * Math.sin(2 * D - M) + 0.658 * Math.sin(2 * D)
    + 0.214 * Math.sin(2 * M) - 0.186 * Math.sin(Ms) - 0.114 * Math.sin(2 * F));
  const b = RAD * (5.128 * Math.sin(F) + 0.281 * Math.sin(M + F) + 0.278 * Math.sin(M - F) + 0.173 * Math.sin(2 * D - F));
  const ra = Math.atan2(Math.sin(l) * Math.cos(OBL) - Math.tan(b) * Math.sin(OBL), Math.cos(l));
  const dec = Math.asin(Math.sin(b) * Math.cos(OBL) + Math.cos(b) * Math.sin(OBL) * Math.sin(l));
  const H = RAD * (280.16 + 360.9856235 * d) - lw - ra;
  return [Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)) / RAD,
    ((H / RAD) % 360 + 540) % 360 - 180, azimuth(H, dec, phi)];
}
// Azimut depuis le nord vers l'est, en degrés, d'après l'angle horaire et la déclinaison (radians).
function azimuth(H, dec, phi) {
  return (Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) / RAD + 540) % 360;
}
// Soleil à un instant (mêmes formules que sunTimes) : [hauteur, azimut] en degrés.
function sunPos(date, lat, lon) {
  const d = toDays(date), lw = RAD * -lon, phi = RAD * lat;
  const M = RAD * (357.5291 + 0.98560028 * d);
  const L = M + RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + RAD * 102.9372 + Math.PI;
  const dec = Math.asin(Math.sin(OBL) * Math.sin(L)), ra = Math.atan2(Math.sin(L) * Math.cos(OBL), Math.cos(L));
  const H = RAD * (280.16 + 360.9856235 * d) - lw - ra;
  return [Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)) / RAD, azimuth(H, dec, phi)];
}
function moonTimes(day, lat, lon) {
  const t0 = new Date(day); t0.setHours(0, 0, 0, 0);
  const H0 = 0.125, step = 10 * 60000, out = { rise: null, set: null, transit: null };
  const a = [], ha = [];
  for (let i = -1; i <= 145; i++) { const [h, H] = moonPos(new Date(t0.getTime() + i * step), lat, lon); a.push(h - H0); ha.push(H); }
  // a[k] : hauteur à t0 + (k − 1) × 10 min ; la journée va de k = 1 à k = 145.
  const at = k => new Date(t0.getTime() + (k - 1) * step);
  for (let k = 2; k <= 145; k++) {
    const p = a[k - 1], h = a[k], f = p / (p - h);
    if (p < 0 && h >= 0 && !out.rise) out.rise = new Date(at(k - 1).getTime() + step * f);
    if (p >= 0 && h < 0 && !out.set) out.set = new Date(at(k - 1).getTime() + step * f);
    // Passage au plus haut : l'angle horaire passe de négatif à positif (lune plein sud), lune au-dessus de l'horizon.
    if (ha[k - 1] < 0 && ha[k] >= 0 && ha[k] - ha[k - 1] < 90 && !out.transit) {
      const tt = new Date(at(k - 1).getTime() + step * -ha[k - 1] / (ha[k] - ha[k - 1]));
      if (moonAltitude(tt, lat, lon) > 0) out.transit = tt;
    }
  }
  return out;
}
function moonSvg(age) {
  // Partie éclairée : demi-disque + ellipse dont la largeur suit la phase.
  const k = Math.cos(2 * Math.PI * age), waxing = age < 0.5;
  const rx = Math.abs(k) * 40;
  const side = waxing ? 1 : 0, inner = k > 0 ? (waxing ? 0 : 1) : (waxing ? 1 : 0);
  return `<svg class="moon" viewBox="-50 -50 100 100" aria-hidden="true"><circle r="40" class="dark"/>
    <path class="lit" d="M0 -40 A40 40 0 0 ${side} 0 40 A${rx} 40 0 0 ${inner} 0 -40Z"/></svg>`;
}

function renderSun() {
  renderPage('Soleil et lune', '<div class="tool sky" id="sky"><p class="empty">Recherche GPS…</p></div>');
  const draw = s => {
    if (s.lat == null) { if (!s.perm) $('#sky').innerHTML = '<p class="empty">Position non autorisée</p>'; return; }
    const now = new Date(), noonToday = new Date(now); noonToday.setHours(12, 0, 0, 0);
    const t = sunTimes(noonToday, s.lat, s.lon), m = moonPhase(now), mt = moonTimes(now, s.lat, s.lon);
    const hm = d => d ? fmtTime(d) : '—';
    const times = list => `<div class="astro-t">${list.map(([v, l]) => `<span><b>${v}</b>${l}</span>`).join('')}</div>`;
    // En haut : temps restant avant le prochain coucher ou lever du soleil.
    let big = '';
    if (Array.isArray(t.sun)) {
      const [rise, set] = t.sun;
      const tomorrow = new Date(noonToday.getTime() + DAY), t2 = sunTimes(tomorrow, s.lat, s.lon).sun;
      big = now < rise ? `<b>${fmtDur(rise - now)}</b><span>avant le lever du soleil</span>`
        : now < set ? `<b>${fmtDur(set - now)}</b><span>avant le coucher du soleil</span>`
        : Array.isArray(t2) ? `<b>${fmtDur(t2[0] - now)}</b><span>avant le lever du soleil</span>` : '<b>Nuit</b>';
    } else big = `<b>${t.sun === 'up' ? 'Jour polaire' : 'Nuit polaire'}</b>`;
    const sunRow = `<div class="astro"><svg class="astro-i sun-i" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="15"/></svg>
      <div><p class="astro-h"><b>Soleil</b>${Array.isArray(t.sun) ? ` · ${fmtDur(t.sun[1] - t.sun[0])} de jour` : ''}</p>
      ${times(Array.isArray(t.sun) ? [[hm(t.sun[0]), 'Lever'], [hm(t.noon), 'Zénith'], [hm(t.sun[1]), 'Coucher']] : [['—', 'Lever'], [hm(t.noon), 'Zénith'], ['—', 'Coucher']])}
      ${Array.isArray(t.civil) ? `<p class="astro-s">Fin du crépuscule civil ${fmtTime(t.civil[1])}</p>` : ''}</div></div>`;
    const day = d => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    const moonRow = `<div class="astro">${moonSvg(m.age).replace('class="moon"', 'class="moon astro-i"')}
      <div><p class="astro-h"><b>Lune</b> · ${m.name} (${Math.round(m.lit * 100)} %)</p>
      ${times([[hm(mt.rise), 'Lever'], [hm(mt.transit), 'Zénith'], [hm(mt.set), 'Coucher']])}
      <p class="astro-s">${[['Pleine lune', m.full], ['Nouvelle lune', m.newMoon]].sort((x, y) => x[1] - y[1]).map(([n, d]) => `${n} vers le ${day(d)}`).join(' · ')}</p></div></div>`;
    $('#sky').innerHTML = `<div class="sky-big">${big}</div><div class="astro-list">${sunRow}${moonRow}</div>`;
  };
  onFix = draw;
  if (window.Offline) Offline.start();
}

// ----- Ciel : carte du ciel, sur l'image de l'appareil photo ou seule -----
// Orientation : matrice de rotation de Sensors.java (axes de l'écran → est, nord magnétique, haut), corrigée de la
// déclinaison (s.d). Un astre (hauteur, azimut) passe dans les axes de l'écran par la transposée, puis est projeté
// comme par l'objectif : focale tirée du champ de vision de l'appareil photo (Device.cameraFov), 66° à défaut.
// Hauteurs apparentes : réfraction près de l'horizon (Bennett), parallaxe de la lune (~1°).
// Étoiles et constellations : ciel.js (d3-celestial, catalogue Hipparcos), coordonnées J2000 ramenées à la date
// (précession, formule approchée). Planètes : éléments orbitaux approchés du JPL (1800-2050), à une minute d'arc près.
let arStream = null;
const refraction = h => h > -2 ? 1.02 / Math.tan(RAD * (h + 10.3 / (h + 5.11))) / 60 : 0;
const sunApp = (t, lat, lon) => { const [h, a] = sunPos(t, lat, lon); return [h + refraction(h), a]; };
const moonApp = (t, lat, lon) => { const [h, , a] = moonPos(t, lat, lon), ht = h - 0.95 * Math.cos(h * RAD); return [ht + refraction(ht), a]; };
// Ascension droite et déclinaison (degrés) → [hauteur apparente, azimut] au lieu et à l'instant donnés.
function eqToHor(ra, dec, t, lat, lon) {
  const d = toDays(t), phi = RAD * lat, H = RAD * (280.16 + 360.9856235 * d + lon - ra), de = RAD * dec;
  const h = Math.asin(Math.sin(phi) * Math.sin(de) + Math.cos(phi) * Math.cos(de) * Math.cos(H)) / RAD;
  return [h + refraction(h), azimuth(H, de, phi)];
}
// Précession depuis J2000 (formules du premier ordre).
function precess(ra, dec, t) {
  const y = toDays(t) / 365.25, a = RAD * ra, dd = RAD * dec;
  return [ra + y * (46.1 + 20.04 * Math.sin(a) * Math.tan(dd)) / 3600, dec + y * 20.04 * Math.cos(a) / 3600];
}
// Planètes visibles à l'œil nu : a, e, I, L, ϖ, Ω à J2000, puis leur variation par siècle.
const PLANETES = [
  ['Mercure', '#d8cbb6', [0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593], [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
  ['Vénus', '#fff6d8', [0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255], [0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418]],
  ['Mars', '#ff8a5c', [1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891], [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
  ['Jupiter', '#ffe2b0', [5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
  ['Saturne', '#f3d98e', [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], [-0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]],
];
const TERRE = [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0], [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0]];
// Position héliocentrique écliptique (unités astronomiques).
function orbite([e0, de], T) {
  const [a, e, I, L, w, O] = e0.map((v, i) => v + de[i] * T);
  let M = ((L - w) % 360 + 540) % 360 - 180, E = M + e / RAD * Math.sin(M * RAD);
  for (let k = 0; k < 6; k++) E -= (E - e / RAD * Math.sin(E * RAD) - M) / (1 - e * Math.cos(E * RAD));
  const x = a * (Math.cos(E * RAD) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E * RAD);
  const om = RAD * (w - O), Om = RAD * O, i = RAD * I;
  const co = Math.cos(om), so = Math.sin(om), cO = Math.cos(Om), sO = Math.sin(Om), ci = Math.cos(i), si = Math.sin(i);
  return [(co * cO - so * sO * ci) * x + (-so * cO - co * sO * ci) * y, (co * sO + so * cO * ci) * x + (-so * sO + co * cO * ci) * y, so * si * x + co * si * y];
}
// [ascension droite, déclinaison] géocentriques d'une planète, en degrés.
function planetEq(p, t) {
  const T = toDays(t) / 36525, P = orbite([p[2], p[3]], T), E = orbite(TERRE, T);
  const x = P[0] - E[0], y = P[1] - E[1], z = P[2] - E[2];
  const ye = y * Math.cos(OBL) - z * Math.sin(OBL), ze = y * Math.sin(OBL) + z * Math.cos(OBL);
  return [(Math.atan2(ye, x) / RAD + 360) % 360, Math.atan2(ze, Math.hypot(x, ye)) / RAD];
}
// Couleur d'une étoile d'après son indice B−V : bleutée, blanche, jaune, orangée.
function starColor(bv) {
  const k = Math.max(0, Math.min(1, (bv + 0.3) / 1.9));
  const c = [[170, 191, 255], [255, 255, 255], [255, 236, 200], [255, 190, 130]], f = k * 3, i = Math.min(2, Math.floor(f)), u = f - i;
  return `rgb(${c[i].map((v, j) => Math.round(v + (c[i + 1][j] - v) * u)).join(',')})`;
}
function arCamera(on) {
  if (!on || !$('#ciel') || !store.get('cielCam', true)) { if (arStream) arStream.getTracks().forEach(t => t.stop()); arStream = null; const v = $('#ciel video'); if (v) v.srcObject = null; return; }
  if (arStream || !navigator.mediaDevices) return;
  navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
    .then(st => {
      const v = $('#ciel video');
      if (!v || document.hidden || !store.get('cielCam', true)) return st.getTracks().forEach(t => t.stop());
      arStream = st; v.srcObject = st; v.play().catch(() => {});
    }).catch(() => {});
}
document.addEventListener('visibilitychange', () => arCamera(!document.hidden));
// Ce que montre le Ciel : chaque couche s'affiche ou se masque, choix gardé.
const CIEL_COUCHES = [['etoiles', 'Étoiles'], ['noms', 'Noms des étoiles'], ['const', 'Constellations'], ['planetes', 'Planètes'],
  ['soleil', 'Soleil'], ['lune', 'Lune'], ['grille', 'Repères']];
const cielCouches = () => ({ ...Object.fromEntries(CIEL_COUCHES.map(([k]) => [k, true])), ...store.get('cielCouches', {}) });
function renderSky() {
  renderPage('Ciel', `<div id="ciel"><video muted playsinline></video><canvas></canvas>
    <div class="ar-hud" id="ar-hud"></div><div class="ar-info" id="ar-info" hidden></div>
    <div class="ar-warn" id="ar-warn" hidden>Boussole à calibrer</div>
    <button class="sky-btn" id="ar-cam" aria-label="Appareil photo">${icon('camera')}</button>
    <button class="sky-btn" id="ar-lay" aria-label="Affichage" aria-expanded="false">${icon('layers')}</button>
    <div class="ar-lays" id="ar-lays" role="group" aria-label="Affichage" hidden>${CIEL_COUCHES.map(([k, l]) => `<button data-cc="${k}" aria-pressed="false">${l}</button>`).join('')}</div>
    <div class="ar-time"><div class="ar-track"><div class="ar-ev" id="ar-ev"></div><input type="range" id="ar-t" min="0" max="1439" step="1" aria-label="Heure"></div>
    <button class="ar-now" id="ar-now" hidden>Maintenant</button><b id="ar-tl"></b></div></div>`);
  document.body.className = 'skyfull';
  const box = $('#ciel'), cv = $('#ciel canvas'), ctx = cv.getContext('2d'), vid = $('#ciel video'), slider = $('#ar-t');
  const fov = (window.Device && Device.cameraFov && Device.cameraFov()) || 66;
  if (window.Device) Device.keepAwake(true);
  const camBtn = () => $('#ar-cam').classList.toggle('on', store.get('cielCam', true));
  $('#ar-cam').onclick = () => { store.set('cielCam', !store.get('cielCam', true)); camBtn(); arCamera(true); paint(); };
  camBtn(); arCamera(true);
  let L = cielCouches();
  const layBtns = () => document.querySelectorAll('#ar-lays [data-cc]').forEach(b => { b.classList.toggle('on', !!L[b.dataset.cc]); b.setAttribute('aria-pressed', !!L[b.dataset.cc]); });
  $('#ar-lay').onclick = () => { const o = $('#ar-lays').hidden; $('#ar-lays').hidden = !o; $('#ar-lay').classList.toggle('on', o); $('#ar-lay').setAttribute('aria-expanded', o); };
  document.querySelectorAll('#ar-lays [data-cc]').forEach(b => b.onclick = () => { L = { ...L, [b.dataset.cc]: !L[b.dataset.cc] }; store.set('cielCouches', L); layBtns(); paint(); });
  layBtns();
  const C = window.CIEL || { stars: [], noms: {}, lines: [], cons: [] };
  const CARD = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const ring = h => Array.from({ length: 73 }, (_, i) => [h, i * 5]);
  const grid = [ring(30), ring(60), ...Array.from({ length: 8 }, (_, k) => Array.from({ length: 18 }, (_, i) => [i * 5, k * 45]))];
  // Visée par défaut (plein sud, 30° de haut) jusqu'aux premières mesures des capteurs.
  const vise = (az, h) => {
    const A = RAD * az, e = RAD * h, X = [Math.cos(A), -Math.sin(A), 0], Z = [-Math.sin(A) * Math.cos(e), -Math.cos(A) * Math.cos(e), -Math.sin(e)];
    const Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]];
    return [X[0], Y[0], Z[0], X[1], Y[1], Z[1], X[2], Y[2], Z[2]];
  };
  let pos = null, decl = 0, cal = true, target = vise(180, 30), cur = target.slice(), live = true, chosen = null, sky = null, raf = 0;
  // Vecteur unitaire (est, nord, haut) dans le repère magnétique des capteurs.
  const vec = ([h, az]) => { const a = RAD * (az - decl), c = Math.cos(h * RAD); return [c * Math.sin(a), c * Math.cos(a), Math.sin(h * RAD)]; };
  // Positions de l'instant choisi : recalculées toutes les 30 s, au changement d'heure ou de lieu.
  const compute = () => {
    if (!pos) return;
    const t = live ? new Date() : chosen, t0 = new Date(t); t0.setHours(0, 0, 0, 0);
    const at = k => new Date(t0.getTime() + k * 6e5), { lat, lon } = pos;
    const noon = new Date(t0); noon.setHours(12);
    const st = sunTimes(noon, lat, lon), mt = moonTimes(t0, lat, lon), ph = moonPhase(t);
    const hor = (ra, dec) => { const [r, d] = precess(ra, dec, t); return eqToHor(r, d, t, lat, lon); };
    const stars = [];
    for (let i = 0; i < C.stars.length; i += 4) {
      const p = hor(C.stars[i], C.stars[i + 1]);
      stars.push({ p, mag: C.stars[i + 2], col: starColor(C.stars[i + 3]), nom: C.noms[i / 4] });
    }
    sky = {
      t, ph, stars,
      lines: C.lines.map(l => { const o = []; for (let i = 0; i < l.length; i += 2) o.push(hor(l[i], l[i + 1])); return o; }),
      cons: C.cons.map(([n, ra, dec]) => [n, hor(ra, dec)]),
      planets: PLANETES.map(p => { const [ra, dec] = planetEq(p, t); return [p[0], p[1], eqToHor(ra, dec, t, lat, lon)]; }),
      sunPath: Array.from({ length: 145 }, (_, k) => sunApp(at(k), lat, lon)),
      moonPath: Array.from({ length: 145 }, (_, k) => moonApp(at(k), lat, lon)),
      sun: sunApp(t, lat, lon), moon: moonApp(t, lat, lon),
    };
    if (live) slider.value = t.getHours() * 60 + t.getMinutes();
    $('#ar-tl').textContent = fmtTime(t);
    $('#ar-now').hidden = live;
    const mark = (d, html, cls) => d ? `<span class="${cls}" style="left:${(d - t0) / DAY * 100}%">${html}</span>` : '';
    const sun = Array.isArray(st.sun) ? st.sun : [];
    $('#ar-ev').innerHTML = mark(sun[0], icon('sunrise'), 'ev-sun') + mark(sun[1], icon('sunset'), 'ev-sun')
      + mark(mt.rise, '', 'ev-moon') + mark(mt.set, '', 'ev-moon');
    paint();
  };
  slider.oninput = () => {
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    chosen = new Date(t0.getTime() + slider.value * 6e4); live = false; compute();
  };
  $('#ar-now').onclick = () => { live = true; compute(); };
  const tick = setInterval(() => { if (!$('#ciel')) return clearInterval(tick); if (live) compute(); }, 30000);
  const paint = () => { if (!raf) raf = requestAnimationFrame(draw); };
  const draw = () => {
    raf = 0;
    if (!$('#ciel')) return;
    // Lissage selon l'écart : le bruit des capteurs (petits écarts, téléphone immobile) est moyenné, un vrai
    // mouvement est suivi vite.
    const ecart = target.reduce((t, v, i) => Math.max(t, Math.abs(v - cur[i])), 0);
    const k = Math.min(0.35, Math.max(0.03, (ecart - 0.004) * 6));
    for (let i = 0; i < 9; i++) cur[i] += (target[i] - cur[i]) * k;
    const m = cur, W = box.clientWidth, H = box.clientHeight, dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // Image de l'appareil photo seulement une fois le flux reçu ; sinon (refus, pas d'appareil) le ciel de nuit.
    const cam = !!(store.get('cielCam', true) && arStream);
    box.classList.toggle('cam', cam);
    const vw = vid.videoWidth, vh = vid.videoHeight;
    const long = cam && vw && vh ? Math.max(vw, vh) * Math.max(W / vw, H / vh) : Math.max(W, H);
    const f = long / 2 / Math.tan(fov / 2 * RAD);
    // [x, y, profondeur] : profondeur = cosinus de l'écart à l'axe de l'objectif, négative derrière soi.
    const projV = ([e, n, u]) => {
      const x = m[0] * e + m[3] * n + m[6] * u, y = m[1] * e + m[4] * n + m[7] * u, z = -(m[2] * e + m[5] * n + m[8] * u);
      return [W / 2 + f * x / Math.max(z, 1e-3), H / 2 - f * y / Math.max(z, 1e-3), z, x, y];
    };
    const proj = p => projV(vec(p));
    const inView = (x, y, z, pad = 30) => z > 0.2 && x > -pad && x < W + pad && y > -pad && y < H + pad;
    const path = (pts, keep = () => true) => {
      ctx.beginPath();
      let on = false;
      for (const p of pts) {
        const [x, y, z] = proj(p);
        if (z > 0.2 && keep(p)) { on ? ctx.lineTo(x, y) : ctx.moveTo(x, y); on = true; } else on = false;
      }
    };
    const label = (txt, x, y, font, color, align = 'left') => {
      ctx.font = font; ctx.textAlign = align; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.strokeText(txt, x, y);
      ctx.fillStyle = color; ctx.fillText(txt, x, y);
    };
    // Sol, sans l'appareil photo : sous l'horizon, du côté du nadir.
    if (!cam) {
      const nad = [-m[6], m[7]], nl = Math.hypot(...nad) || 1, far = 4 * Math.max(W, H);
      const hz = ring(0).map(proj).filter(q => q[2] > 0.05);
      ctx.fillStyle = 'rgba(22,30,24,.92)';
      if (hz.length > 1) {
        ctx.beginPath(); hz.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        for (let i = hz.length - 1; i >= 0; i--) ctx.lineTo(hz[i][0] + nad[0] / nl * far, hz[i][1] + nad[1] / nl * far);
        ctx.closePath(); ctx.fill();
      } else if (-m[8] < 0) ctx.fillRect(0, 0, W, H);
    }
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,.22)';
    if (L.grille) grid.forEach(g => { path(g); ctx.stroke(); });
    if (sky) {
      // Constellations : tracés, puis noms.
      ctx.strokeStyle = 'rgba(140,170,230,.45)'; ctx.lineWidth = 1;
      // Sous l'horizon : rien (le sol cache le ciel).
      const up = p => p[0] > -0.5;
      if (L.const) sky.lines.forEach(l => { path(l, up); ctx.stroke(); });
      if (L.const) sky.cons.forEach(([n, p]) => { const [x, y, z] = proj(p); if (up(p) && inView(x, y, z, 0)) label(n, x, y, '12px sans-serif', 'rgba(170,195,240,.8)', 'center'); });
      // Étoiles : taille et éclat selon la magnitude.
      for (const s of L.etoiles ? sky.stars : []) {
        if (!up(s.p)) continue;
        const [x, y, z] = proj(s.p);
        if (!inView(x, y, z, 4)) continue;
        const r = Math.max(0.6, (5.8 - s.mag) * 0.75);
        ctx.globalAlpha = Math.min(1, 0.35 + (5.5 - s.mag) / 4);
        ctx.fillStyle = s.col; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
        ctx.globalAlpha = 1;
        if (s.nom && L.noms) label(s.nom, x + r + 4, y + 4, '12px sans-serif', s.nom === 'Étoile Polaire' ? '#ffe9a0' : 'rgba(255,255,255,.85)');
      }
      ctx.lineCap = 'round';
      ctx.setLineDash([2, 6]); ctx.strokeStyle = 'rgba(201,211,230,.6)'; ctx.lineWidth = 2;
      if (L.lune) { path(sky.moonPath, p => p[0] > -1); ctx.stroke(); }
      ctx.setLineDash([]); ctx.strokeStyle = 'rgba(255,200,60,.55)'; ctx.lineWidth = 4;
      if (L.soleil) { path(sky.sunPath, p => p[0] > -1); ctx.stroke(); }
      ctx.lineCap = 'butt';
      if (L.soleil) sky.sunPath.forEach((p, k) => {
        if (k % 6 || p[0] < 0) return;
        const [x, y, z] = proj(p);
        if (!inView(x, y, z)) return;
        ctx.fillStyle = '#ffc83c'; ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill();
        label(`${k / 6} h`, x + 7, y - 6, '13px sans-serif', '#fff');
      });
      if (L.planetes) sky.planets.forEach(([n, col, p]) => {
        const [x, y, z] = proj(p);
        if (!up(p) || !inView(x, y, z)) return;
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 7); ctx.fill();
        label(n, x + 8, y + 4, '600 12px sans-serif', col);
      });
    }
    // Horizon et points cardinaux.
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.5;
    path(ring(0)); ctx.stroke();
    CARD.forEach((c, i) => { const [x, y, z] = proj([0, i * 45]); if (z > 0.2) label(c, x, y + 20, '600 16px sans-serif', '#fff', 'center'); });
    let info = '';
    if (sky) {
      // Astre visible : dessiné ; hors du cadre : pastille au bord, dans sa direction.
      const body = (p, drawIt, col) => {
        const [x, y, z, dx, dy] = proj(p);
        if (inView(x, y, z, 20)) { drawIt(x, y); return z; }
        const ang = Math.atan2(-dy, dx), c = Math.cos(ang), s = Math.sin(ang);
        // Marges : la direction visée en haut, le curseur de l'heure en bas.
        const k = Math.min((W / 2 - 24) / Math.abs(c || 1e-6), (H / 2 - (s > 0 ? 120 : 80)) / Math.abs(s || 1e-6));
        const ex = W / 2 + c * k, ey = H / 2 + s * k;
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(ex, ey, 9, 0, 7); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(ex + c * 12 - s * 6, ey + s * 12 + c * 6); ctx.lineTo(ex + c * 20, ey + s * 20); ctx.lineTo(ex + c * 12 + s * 6, ey + s * 12 - c * 6); ctx.stroke();
        return z;
      };
      const zm = !L.lune ? -1 : body(sky.moon, (x, y) => {
        const age = sky.ph.age, k = Math.cos(2 * Math.PI * age), R = 14, up = -Math.PI / 2;
        ctx.fillStyle = 'rgba(20,26,40,.85)'; ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fill();
        ctx.fillStyle = '#f1f4fa'; ctx.beginPath();
        ctx.arc(x, y, R, up, up + Math.PI, age >= 0.5);
        ctx.ellipse(x, y, Math.abs(k) * R, R, 0, Math.PI / 2, -Math.PI / 2, (k > 0) === (age < 0.5));
        ctx.fill();
      }, '#dfe6f3');
      const zs = !L.soleil ? -1 : body(sky.sun, (x, y) => {
        ctx.fillStyle = '#ffc83c'; ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 13, 0, 7); ctx.fill(); ctx.stroke();
      }, '#ffc83c');
      // Astre visé (moins de 5° du centre) : son nom, son heure, sa hauteur.
      const near = Math.cos(5 * RAD), hm = fmtTime(sky.t), haut = h => `${Math.round(h)}° de haut`;
      const vu = (p, lim = near) => projV(vec(p))[2] > lim;
      const pl = L.planetes && sky.planets.find(([, , p]) => vu(p, Math.cos(3 * RAD)));
      const et = L.etoiles && sky.stars.find(s => s.nom && vu(s.p, Math.cos(3 * RAD)));
      if (zs > near) info = `<b>Soleil</b><span>${hm} · ${haut(sky.sun[0])}</span>`;
      else if (zm > near) info = `<b>Lune</b><span>${hm} · ${sky.ph.name} (${Math.round(sky.ph.lit * 100)} %)</span><span>${haut(sky.moon[0])}</span>`;
      else if (pl) info = `<b>${pl[0]}</b><span>${hm} · ${haut(pl[2][0])}</span>`;
      else if (et) info = `<b>${et.nom}</b><span>${haut(et.p[0])}${et.nom === 'Étoile Polaire' ? ' · direction du nord' : ''}</span>`;
    }
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(W / 2, H / 2, 22, 0, 7); ctx.stroke();
    $('#ar-info').hidden = !info;
    $('#ar-info').innerHTML = info;
    // Direction visée : dos du téléphone.
    const az = (Math.atan2(-m[2], -m[5]) / RAD + decl + 360) % 360, alt = Math.asin(Math.max(-1, Math.min(1, -m[8]))) / RAD;
    $('#ar-hud').innerHTML = `<b>${Math.round(az) % 360}° ${DIRS[Math.round(az / 22.5) % 16]}</b><span>${Math.round(alt)}°</span>`;
    $('#ar-warn').hidden = cal;
    if (target.some((v, i) => Math.abs(v - cur[i]) > 1e-3)) paint();
  };
  const resize = () => { if (!$('#ciel')) return window.removeEventListener('resize', resize); paint(); };
  window.addEventListener('resize', resize);
  onFix = s => {
    if (s.lat != null && (!pos || Math.abs(s.lat - pos.lat) + Math.abs(s.lon - pos.lon) > 0.01)) { pos = { lat: s.lat, lon: s.lon }; compute(); }
    if (s.d != null && s.d !== decl) { decl = s.d; paint(); }
    cal = !s.cal;
    if (!s.m) return;
    target = s.m;
    paint();
  };
  // Dernière position connue, pour dessiner le ciel avant le premier point GPS.
  const der = window.Offline && Offline.derniere ? String(Offline.derniere()).split(',').map(Number) : [];
  if (der.length === 2 && der.every(isFinite)) { pos = { lat: der[0], lon: der[1] }; compute(); }
  paint();
  if (window.Offline) Offline.start();
}

// ----- Foudre -----
// Distance : secondes entre l'éclair et le tonnerre, divisées par 3, donnent des kilomètres (info.gouv.fr).
// 10 secondes ou moins : orage dangereusement proche (IRM, Belgique).
let flashAt = null, strikes = [];
function renderLightning() {
  flashAt = null;
  renderPage('Foudre', `<div class="tool">
    <div class="strike"><button class="big" id="flash">Éclair</button><button class="big" id="thunder" disabled>Tonnerre</button></div>
    <div id="strikes"></div></div>`);
  const draw = () => {
    $('#strikes').innerHTML = strikes.slice(0, 6).map((x, i) => {
      const prev = strikes[i + 1];
      const trend = prev && Math.abs(x.s - prev.s) >= 1 ? (x.s < prev.s ? ' · se rapproche' : ' · s\'éloigne') : '';
      return `<div class="hit${i ? '' : ' last'}${x.s <= 10 ? ' danger' : ''}"><b>${num(x.s / 3, 1)} km</b>
        <span>${num(x.s, 1)} s · ${fmtTime(x.at)}${trend}</span>
        ${!i && x.s <= 10 ? '<p>Orage dangereusement proche : mettez-vous à l\'abri</p>' : ''}</div>`;
    }).join('');
  };
  $('#flash').onclick = () => { flashAt = Date.now(); $('#thunder').disabled = false; $('#flash').classList.add('on'); };
  $('#thunder').onclick = () => {
    if (!flashAt) return;
    strikes.unshift({ s: (Date.now() - flashAt) / 1000, at: new Date() });
    flashAt = null;
    $('#thunder').disabled = true;
    $('#flash').classList.remove('on');
    draw();
  };
  draw();
}

// ----- Ébullition de l'eau -----
// Ébullition franche (à gros bouillons) : 1 minute, 3 minutes au-dessus d'environ 2 000 m (chapitre Eau, CDC).
function renderBoil() {
  renderPage('Ébullition', `<div class="tool">
    ${modeButtons([['1', 'Moins de 2 000 m · 1 min'], ['3', 'Plus de 2 000 m · 3 min']])}
    <p class="hsub" id="boilalt"></p>
    <div class="countdown" id="left">1:00</div>
    <button class="btn solid wide" id="boilgo">Démarrer</button></div>`);
  let minutes = 1, chosen = false;
  const pick = k => {
    document.querySelectorAll('.mode').forEach(b => b.classList.toggle('on', b.dataset.k === String(k)));
    minutes = k;
    if (!boilTimer) $('#left').textContent = `${k}:00`;
  };
  pick(1);
  document.querySelectorAll('.mode').forEach(b => b.onclick = () => { chosen = true; pick(+b.dataset.k); });
  onFix = s => {
    if (s.alt == null || chosen) return;
    $('#boilalt').textContent = `Altitude ${Math.round(s.alt)} m`;
    pick(s.alt > 2000 ? 3 : 1);
  };
  if (window.Offline) Offline.start();
  $('#boilgo').onclick = () => {
    if (boilTimer) { clearInterval(boilTimer); boilTimer = null; $('#boilgo').textContent = 'Démarrer'; pick(minutes); if (window.Device) Device.keepAwake(false); return; }
    const end = Date.now() + minutes * 60000;
    $('#boilgo').textContent = 'Arrêter';
    if (window.Device) Device.keepAwake(true);
    beep(0);
    let said = minutes;
    announce(`Ébullition lancée, ${minutes} minute${minutes > 1 ? 's' : ''}`);
    const tickBoil = () => {
      const left = Math.max(0, end - Date.now()), sec = Math.ceil(left / 1000);
      $('#left').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      // Annonce à chaque minute entière restante, puis à la fin.
      const m = Math.ceil(sec / 60);
      if (left > 0 && m < said) { said = m; announce(`${m} minute${m > 1 ? 's' : ''} restante${m > 1 ? 's' : ''}`); }
      if (left > 0) return;
      clearInterval(boilTimer); boilTimer = null;
      announce('Ébullition terminée');
      $('#left').textContent = 'Terminé';
      $('#boilgo').textContent = 'Démarrer';
      if (window.Device) Device.keepAwake(false);
      navigator.vibrate?.([400, 200, 400, 200, 400]);
      beep(3);
    };
    boilTimer = setInterval(tickBoil, 250);
    tickBoil();
  };
}

// ----- Niveau à bulle -----
// Inclinaisons venant de Sensors.java : p (avant-arrière, négatif quand le haut se lève),
// r (gauche-droite, positif quand le bord droit descend). La bulle monte vers le côté le plus haut.
function renderLevel() {
  renderPage('Niveau à bulle', `<div class="tool">
    <div class="level" id="level"><i class="cross"></i><i class="ring"></i><b id="bubble"></b></div>
    <div class="tube" id="tube" hidden><i class="mark"></i><b id="tbubble"></b></div>
    <p class="hdg"><b id="tilt">—</b></p>
    <p class="hsub" id="tiltsub"></p></div>`);
  let sp = 0, sr = 0, first = true, se = 0, firstE = true;
  onFix = s => {
    if (s.p == null) return;
    // Téléphone posé sur une tranche (écran à plus de 45° de l'horizontale) : niveau tubulaire.
    const u = s.u;
    if (u && Math.abs(u[2]) < 0.7) {
      const a = Math.atan2(u[0], u[1]) / RAD;   // 0 : téléphone debout ; ±90 : couché sur la grande tranche
      const q = Math.round(a / 90), dev = a - q * 90;
      se = firstE ? dev : se * 0.7 + dev * 0.3;
      firstE = false; first = true;
      const side = Math.abs(q) % 2 === 1;      // tube vertical à l'écran quand le téléphone est couché sans rotation d'écran
      $('#level').hidden = true;
      const tube = $('#tube');
      tube.hidden = false;
      tube.classList.toggle('vert', side);
      const lim = 10, off = Math.max(-1, Math.min(1, se / lim)) * 42 * (q < 0 ? -1 : 1);
      $('#tbubble').style.transform = side ? `translateY(${off * 3}px)` : `translateX(${off * 3}px)`;
      const ok = Math.abs(se) < 0.5;
      tube.classList.toggle('flat', ok);
      $('#tilt').textContent = ok ? 'À niveau' : `${num(Math.abs(se), 1)}°`;
      $('#tiltsub').textContent = `Sur la tranche · pente ${num(Math.abs(Math.tan(se * RAD) * 100), 1)} %`;
      return;
    }
    $('#level').hidden = false;
    $('#tube').hidden = true;
    firstE = true;
    // Léger lissage pour une bulle stable.
    sp = first ? s.p : sp * 0.7 + s.p * 0.3;
    sr = first ? s.r : sr * 0.7 + s.r * 0.3;
    first = false;
    const lim = 15, k = 150 / lim; // 15° amènent la bulle près du bord
    const clamp = v => Math.max(-lim * 1.15, Math.min(lim * 1.15, v));
    $('#bubble').style.transform = `translate(${-clamp(sr) * k}%, ${clamp(sp) * k}%)`;
    const tilt = Math.acos(Math.cos(sp * RAD) * Math.cos(sr * RAD)) / RAD;
    const flat = tilt < 1;
    $('#level').classList.toggle('flat', flat);
    $('#tilt').textContent = flat ? 'À niveau' : `${num(tilt, 1)}°`;
    $('#tiltsub').textContent = `Pente ${Math.round(Math.tan(tilt * RAD) * 100)} % · avant-arrière ${num(Math.abs(sp), 1)}° · gauche-droite ${num(Math.abs(sr), 1)}°`;
  };
  if (window.Offline) Offline.startMotion();
}

// ----- Podomètre -----
// Sessions : cumul de pas tenu par StepLog.java (il survit au redémarrage du téléphone) ; le cumul au départ
// est gardé, la différence s'affiche. Historique par jour : relevé du compteur toutes les heures (StepLog.java).
const pedoDist = (n, len) => { const m = n * len / 100; return m >= 1000 ? `${num(m / 1000, 2)} km` : `${Math.round(m)} m`; };
const pedoWhen = t => `${new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${fmtTime(new Date(t))}`;
function renderPedometer() {
  const st = store.get('pedo', { len: 70 });
  renderPage('Podomètre', `<div class="tool">
    <div class="countdown" id="steps">0</div><p class="hsub">pas</p>
    <dl class="coords"><dt>Distance</dt><dd id="pdist">—</dd><dt>Début</dt><dd id="psince">—</dd><dt id="pendt" hidden>Fin</dt><dd id="pend" hidden></dd>
      <dt>Longueur de pas</dt><dd><input id="plen" type="number" inputmode="numeric" min="30" max="150" value="${st.len}" aria-label="Longueur de pas en centimètres"> cm</dd></dl>
    <p class="wx-err" id="perr" hidden></p>
    <button class="btn solid wide" id="pgo"></button></div>
    <div class="notes"><div id="pdays"></div><div id="psess"></div></div>`);
  let cum = null;
  const days = () => { try { return JSON.parse(window.Steps && Steps.days ? Steps.days() : '{}'); } catch { return {}; } };
  const lists = () => {
    const s = store.get('pedo', { len: 70 });
    const d = days(), keys = Object.keys(d).sort().reverse();
    const today = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    const dayName = k => k === today ? 'Aujourd\x27hui' : fromYmd(k).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
    $('#pdays').innerHTML = keys.length ? `<h2 class="wx-h">Par jour</h2><div class="plist">${keys.map(k =>
      `<div class="prow"><span>${dayName(k)}</span><small>${d[k].toLocaleString('fr-FR')} pas · ${pedoDist(d[k], s.len)}</small></div>`).join('')}</div>` : '';
    const ss = store.get('pedoSess', []);
    $('#psess').innerHTML = ss.length ? `<h2 class="wx-h">Sessions</h2><div class="plist">${ss.map(([a, b, n]) =>
      `<div class="prow"><span>${new Date(a).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}<small>${fmtTime(new Date(a))} → ${new Date(b).toDateString() === new Date(a).toDateString() ? '' : new Date(b).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' '}${fmtTime(new Date(b))}</small></span>
      <small>${n.toLocaleString('fr-FR')} pas · ${pedoDist(n, s.len)}</small></div>`).join('')}</div>` : '';
  };
  const draw = () => {
    const s = store.get('pedo', { len: 70 });
    $('#pgo').textContent = s.run ? 'Arrêter' : 'Démarrer';
    $('#pgo').classList.toggle('solid', !s.run);
    const n = s.run ? (cum != null ? Math.max(0, cum - s.c0) : 0) : s.n || 0;
    $('#steps').textContent = n.toLocaleString('fr-FR');
    $('#pdist').textContent = s.start ? pedoDist(n, s.len) : '—';
    $('#psince').textContent = s.start ? pedoWhen(s.start) : '—';
    $('#pendt').hidden = $('#pend').hidden = s.run || !s.end;
    $('#pend').textContent = s.end ? pedoWhen(s.end) : '';
  };
  window.onSteps = r => {
    if (!$('#steps')) return;
    $('#perr').hidden = r.has && r.perm;
    $('#perr').textContent = !r.has ? 'Pas de compteur de pas sur ce téléphone' : 'Activité physique non autorisée';
    if (r.cum == null) return;
    const first = cum == null;
    cum = r.cum;
    const s = store.get('pedo', { len: 70 });
    // Ancien podomètre (version 1.53 et avant) : total du téléphone au départ → session en cours sur le cumul.
    if (s.base != null) {
      s.run = true;
      s.c0 = cum - (r.total >= s.base ? r.total - s.base : 0);
      delete s.base;
      store.set('pedo', s);
    }
    draw();
    if (first || !s.lastList || Date.now() - s.lastList > 60e3) { lists(); s.lastList = Date.now(); store.set('pedo', s); }
  };
  $('#plen').onchange = () => {
    const s = store.get('pedo', { len: 70 });
    s.len = Math.max(30, Math.min(150, +$('#plen').value || 70));
    store.set('pedo', s);
    draw();
    lists();
  };
  $('#pgo').onclick = () => {
    const s = store.get('pedo', { len: 70 });
    if (cum == null && window.Steps) return;
    const c = cum ?? 0;
    if (s.run) {
      s.run = false;
      s.end = Date.now();
      s.n = Math.max(0, c - s.c0);
      store.set('pedoSess', [[s.start, s.end, s.n], ...store.get('pedoSess', [])].slice(0, 50));
    } else {
      Object.assign(s, { run: true, c0: c, start: Date.now(), end: null, n: 0 });
    }
    store.set('pedo', s);
    draw();
    lists();
  };
  draw();
  lists();
  if (window.Steps) Steps.start();
}

// ----- Antennes-relais -----
const bars = level => `<svg class="bars" viewBox="0 0 24 20" aria-hidden="true">${[0, 1, 2, 3].map(i =>
  `<rect x="${i * 6 + 1}" y="${16 - i * 5}" width="4" height="${4 + i * 5}" rx="1" class="${i < level ? 'on' : ''}"/>`).join('')}</svg>`;
let cellTimer = null;
function renderCells() {
  renderPage('Antennes-relais', '<div class="tool cells" id="cells"><p class="empty">Recherche…</p></div><div id="antprob"></div><div class="notes" id="antnear"></div>');
  const sAnt = store.get('ant', null);
  const pos = () => lastFix || (sAnt ? { lat: sAnt.lat, lon: sAnt.lon, center: true } : null);
  const goBind = el => el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const [la, lo] = b.dataset.go.split(','); goToward(b.dataset.n, +la, +lo); });
  const siteSub = (x, op) => [x.ops.filter(([o]) => !op || o === op).map(([o, g]) => `${o} ${g}`).join(' · '), x.h ? `${x.h} m` : ''].filter(Boolean).join(' · ');
  const siteRow = (x, from, op) => `<button class="prow place" data-go="${x.lat},${x.lon}" data-n="${escapeHtml(x.lieu || 'Antenne')}"><span><b>${escapeHtml(x.lieu || 'Antenne')}</b><small>${escapeHtml(siteSub(x, op))}</small></span>
    <span class="pd"><b>${x.d < 30 ? 'Ici' : fmtDist(x.d)}</b><small>${x.d < 30 ? '' : dDir(from, x)}</small></span></button>`;
  const near = () => {
    const box = $('#antnear');
    if (!box) return;
    const from = pos(), s = store.get('ant', null), op = store.get('antOp', '');
    let h = '';
    if (s && from) {
      const all = antNear(from), ops = ANT_OPS.map(([o]) => o).filter(o => all.some(x => x.ops.some(([p]) => p === o)));
      const list = op ? all.filter(x => x.ops.some(([p]) => p === op)) : all;
      h += `<h2 class="wx-h">Autour de moi <small>${list.length}</small></h2>`
        + `<div class="chips">${['', ...ops].map(o => `<button class="chip${o === op ? ' on' : ''}" data-aop="${o}">${o || 'Tous'}</button>`).join('')}</div>`
        + `<div class="plist">${list.slice(0, 40).map(x => siteRow(x, from, op)).join('')}</div>`
        + `<p class="attrib">ANFR · ${dataWhen(s.at)}${from.center ? ' · distances depuis le point téléchargé' : ''}</p>`;
    }
    box.innerHTML = h + dataButton('antennes', s, 'Télécharger les antennes autour de moi');
    box.querySelectorAll('[data-aop]').forEach(b => b.onclick = () => { store.set('antOp', b.dataset.aop); near(); });
    goBind(box);
    dataBind(antDownload);
  };
  let probKey = '';
  const draw = () => {
    if (!$('#cells')) return;
    if (!window.Cells) { $('#cells').innerHTML = '<p class="empty">Aucune antenne captée</p>'; return; }
    const r = JSON.parse(Cells.read());
    if (!r.perm) { $('#cells').innerHTML = '<p class="empty">Position non autorisée</p>'; return; }
    const list = r.cells.sort((a, b) => (b.reg - a.reg) || (b.level - a.level));
    if (!list.length) { $('#cells').innerHTML = '<p class="empty">Aucune antenne captée</p>'; return; }
    const dist = c => c.min == null ? '' : ` · ${num(c.min / 1000, 2)} à ${num(c.max / 1000, 2)} km`;
    $('#cells').innerHTML = list.map((c, i) => `<div class="cell${c.reg ? ' reg' : ''}">${bars(c.level)}
      <div><b>${c.type}${c.reg && (c.op || r.op) ? ' · ' + escapeHtml(c.op || r.op) : ''}</b>
      <span>${c.level * 25} %${c.dbm != null ? ` · ${c.dbm} dBm` : ''}${dist(c)}${c.reg ? ' · utilisée' : ''}</span></div></div>`).join('');
    // Antenne utilisée : site probable d'après l'opérateur, la génération et la distance.
    const from = pos(), reg = list.find(c => c.reg);
    const prob = from && reg ? antProbable(from, reg, r.op) : [];
    const key = prob.map(x => `${x.lat},${x.lon},${Math.round(x.d / 10)}`).join('|');
    if (key === probKey) return;
    probKey = key;
    $('#antprob').innerHTML = prob.length ? `<h2 class="wx-h">Antenne utilisée${prob.length > 1 ? ', probablement l\'une de celles-ci' : ', probablement'}</h2><div class="plist">${prob.map(x => siteRow(x, from, antOp(reg.op || r.op))).join('')}</div>` : '';
    goBind($('#antprob'));
  };
  draw();
  near();
  cellTimer = setInterval(draw, 2000);
  mapFix(() => { if (location.hash.startsWith('#/antennes')) { probKey = ''; near(); draw(); } });
}

// ----- Satellites -----
const SAT_ORIGIN = {
  Galileo: 'Union européenne', GPS: 'États-Unis', GLONASS: 'Russie', BeiDou: 'Chine',
  QZSS: 'Japon', NavIC: 'Inde', SBAS: 'Correction de précision (EGNOS en Europe)',
};
function renderSats() {
  renderPage('Satellites', '<div class="tool cells" id="satbox"><p class="empty">Recherche GPS…</p></div>');
  onFix = s => {
    const l = satList(s);
    if (!l.length) { $('#satbox').innerHTML = `<p class="empty">${s.perm === false ? 'Position non autorisée' : 'Recherche GPS…'}</p>`; return; }
    const used = l.reduce((a, x) => a + x.used, 0), seen = l.reduce((a, x) => a + x.seen, 0);
    $('#satbox').innerHTML = `<div class="sky-big"><b>${used} / ${seen}</b><span>satellites utilisés / captés</span></div>` +
      l.map(x => `<div class="cell${x.used ? ' reg' : ''}">${bars(Math.max(0, Math.min(4, Math.round((x.sig - 20) / 6))))}
        <div><b>${x.n}${x.used ? ' · utilisé' : ''}</b><span>${SAT_ORIGIN[x.n] || ''}</span>
        <span>${x.used} / ${x.seen} · signal moyen ${Math.round(x.sig)} dB-Hz</span></div></div>`).join('');
  };
  if (window.Offline) Offline.start();
}

// ----- Notes -----
// Gardées dans le téléphone : [{ id, title, body, cat, at }], la plus récente en premier.
const notes = () => store.get('notes', []);
const noteCats = () => [...new Set(notes().map(n => n.cat).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
let noteFilter = '';
function renderNotes() {
  const cats = noteCats();
  if (noteFilter && !cats.includes(noteFilter)) noteFilter = '';
  const list = notes().filter(n => !noteFilter || n.cat === noteFilter).sort((a, b) => b.at - a.at);
  const when = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  renderPage('Notes', `<div class="notes">
    <a class="btn solid wide" href="#/note?id=new">Nouvelle note</a>
    ${cats.length ? `<div class="chips note-cats"><button class="chip${noteFilter ? '' : ' on'}" data-c="">Toutes</button>${cats.map(c =>
      `<button class="chip${c === noteFilter ? ' on' : ''}" data-c="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>` : ''}
    ${list.map(n => `<a class="note" href="#/note?id=${n.id}"><b>${escapeHtml(n.title || n.body.split('\n')[0] || 'Sans titre')}</b>
      <span>${n.cat ? `<i class="ncat">${escapeHtml(n.cat)}</i>` : ''}${when(n.at)} · ${escapeHtml(n.body.replace(/\s+/g, ' ').slice(0, 90))}</span></a>`).join('')}
    </div>`);
  document.querySelectorAll('.note-cats .chip').forEach(b => b.onclick = () => { noteFilter = b.dataset.c; renderNotes(); });
}
function renderNote() {
  const id = new URLSearchParams(location.hash.split('?')[1] || '').get('id');
  let n = notes().find(x => x.id === id);
  const isNew = !n;
  if (!n) n = { id: Date.now().toString(36), title: '', body: '', cat: noteFilter, at: Date.now() };
  renderPage(n.title || 'Nouvelle note', `<div class="note-edit">
    <input id="ntitle" placeholder="Titre" value="${escapeHtml(n.title)}">
    <input id="ncat" placeholder="Catégorie" list="ncats" value="${escapeHtml(n.cat || '')}">
    <datalist id="ncats">${noteCats().map(c => `<option value="${escapeHtml(c)}">`).join('')}</datalist>
    <textarea id="nbody" placeholder="Note">${escapeHtml(n.body)}</textarea>
    <div class="actions">${window.Dictee ? '<button class="btn" id="nmic">Dicter</button>' : ''}<button class="btn solid" id="nsave">${isNew ? 'Ajouter' : 'Enregistrer'}</button>
    ${isNew ? '' : '<button class="btn" id="ndel">Supprimer</button>'}</div></div>`);
  const save = () => {
    n = { ...n, title: $('#ntitle').value.trim(), cat: $('#ncat').value.trim(), body: $('#nbody').value, at: Date.now() };
    const all = notes().filter(x => x.id !== n.id);
    // Une note vide n'est pas gardée.
    store.set('notes', n.title || n.body.trim() ? [n, ...all] : all);
    $('#title').textContent = n.title || 'Nouvelle note';
  };
  ['#ntitle', '#ncat', '#nbody'].forEach(s => $(s).addEventListener('input', save));
  $('#nsave').onclick = () => { save(); location.hash = '#/notes'; };
  // Dictée : reconnaissance vocale d'Android (Dictee.java), hors ligne si la langue est téléchargée ; le texte s'ajoute à la note.
  let micOn = false;
  if ($('#nmic')) $('#nmic').onclick = () => { if (micOn) Dictee.stop(); else Dictee.listen(); };
  window.onDicteeState = on => { micOn = on; if ($('#nmic')) $('#nmic').textContent = on ? 'J\x27écoute… Arrêter' : 'Dicter'; };
  window.onDictee = (text, err) => {
    if (!$('#nbody')) return;
    if (err) {
      toast({ none: 'Reconnaissance vocale absente du téléphone', perm: 'Micro non autorisé', empty: 'Rien entendu',
        nomodel: 'Dictée hors ligne indisponible sur ce téléphone',
        download: window.Maint && Maint.online() ? 'Français en téléchargement : réessayez dans quelques minutes' : 'Français à installer : rappuyez sur Dicter avec Internet' }[err] || 'Rien entendu');
      return;
    }
    const b = $('#nbody');
    b.value = (b.value && !/\s$/.test(b.value) ? b.value + ' ' : b.value) + text;
    save();
  };
  // Suppression en deux appuis : le premier demande confirmation (pas de boîte système dans la WebView).
  if ($('#ndel')) $('#ndel').onclick = () => {
    const b = $('#ndel');
    if (!b.classList.contains('armed')) {
      b.classList.add('armed');
      b.textContent = 'Confirmer la suppression';
      setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = 'Supprimer'; } }, 4000);
      return;
    }
    store.set('notes', notes().filter(x => x.id !== n.id));
    location.hash = '#/notes';
  };
  const body = $('#nbody');
  const grow = () => { body.style.height = 'auto'; body.style.height = Math.max(240, body.scrollHeight) + 'px'; };
  body.addEventListener('input', grow);
  grow();
  if (!n.title && !n.body) $('#ntitle').focus();
}

// ----- Dates locales -----
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const dayLabel = s => {
  const t = ymd(new Date()), tm = ymd(new Date(Date.now() + DAY));
  return s === t ? 'Aujourd\'hui' : s === tm ? 'Demain' : fromYmd(s).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
};
// Bouton de suppression en deux appuis (pas de boîte système dans la WebView).
function armDelete(b, label, done) {
  b.onclick = e => {
    e.preventDefault();
    if (!b.classList.contains('armed')) {
      b.classList.add('armed');
      const aria = b.getAttribute('aria-label');
      b.textContent = 'Confirmer';
      b.setAttribute('aria-label', 'Confirmer la suppression');
      setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.innerHTML = label; if (aria) b.setAttribute('aria-label', aria); } }, 4000);
      return;
    }
    done();
  };
}

// ----- Tâches -----
// [{ id, text, cat, due (AAAA-MM-JJ ou ''), done, at }]
const todos = () => store.get('todos', []);
let todoView = 'todo', todoCat = '', todoEdit = null;
function renderTodos() {
  const all = todos();
  const cats = [...new Set(all.map(t => t.cat).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  if (todoCat && !cats.includes(todoCat)) todoCat = '';
  const today = ymd(new Date());
  const list = all.filter(t => (todoView === 'done') === !!t.done && (!todoCat || t.cat === todoCat))
    .sort((a, b) => (a.due || '9999') .localeCompare(b.due || '9999') || a.at - b.at);
  const nDone = all.filter(t => t.done).length;
  renderPage('Tâches', `<div class="notes">
    <form class="todo-add" id="tadd">
      <input id="ttext" placeholder="Nouvelle tâche" autocomplete="off">
      <div class="todo-row"><input id="tdue" type="date"><input id="tcat" placeholder="Catégorie" list="tcats">
      <button class="btn solid">Ajouter</button></div>
      <datalist id="tcats">${cats.map(c => `<option value="${escapeHtml(c)}">`).join('')}</datalist>
    </form>
    <div class="chips note-cats">
      <button class="chip${todoView === 'todo' ? ' on' : ''}" data-v="todo">À faire</button>
      <button class="chip${todoView === 'done' ? ' on' : ''}" data-v="done">Faites${nDone ? ` (${nDone})` : ''}</button>
      ${cats.map(c => `<button class="chip${c === todoCat ? ' on' : ''}" data-c="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}
    </div>
    ${list.map(t => t.id === todoEdit ? `<form class="todo-add ev-edit" id="tedit">
        <input id="etext" value="${escapeHtml(t.text)}" autocomplete="off">
        <div class="todo-row"><input id="edue" type="date" value="${t.due || ''}"><input id="ecat" placeholder="Catégorie" list="tcats" value="${escapeHtml(t.cat || '')}"></div>
        <div class="todo-row"><button class="btn solid">Enregistrer</button><button type="button" class="btn" id="tcancel">Annuler</button>
          <button type="button" class="mv del" data-del="${t.id}" aria-label="Supprimer">${icon('close')}</button></div></form>`
      : `<div class="todo${t.done ? ' done' : ''}${!t.done && t.due && t.due < today ? ' late' : ''}">
      <input type="checkbox" data-id="${t.id}"${t.done ? ' checked' : ''} aria-label="Faite">
      <button class="tbody" data-tedit="${t.id}"><b>${escapeHtml(t.text)}</b>
      ${t.due || t.cat ? `<small>${t.due ? dayLabel(t.due) : ''}${t.due && t.cat ? ' · ' : ''}${t.cat ? escapeHtml(t.cat) : ''}</small>` : ''}</button></div>`).join('')}
    ${todoView === 'done' && nDone ? '<button class="btn" id="tclear">Effacer les tâches faites</button>' : ''}
  </div>`);
  $('#tadd').onsubmit = e => {
    e.preventDefault();
    const text = $('#ttext').value.trim();
    if (!text) return;
    store.set('todos', [...todos(), { id: Date.now().toString(36), text, cat: $('#tcat').value.trim(), due: $('#tdue').value, done: false, at: Date.now() }]);
    todoView = 'todo';
    renderTodos();
    $('#ttext').focus();
  };
  document.querySelectorAll('.note-cats [data-v]').forEach(b => b.onclick = () => { todoView = b.dataset.v; renderTodos(); });
  document.querySelectorAll('.note-cats [data-c]').forEach(b => b.onclick = () => { todoCat = todoCat === b.dataset.c ? '' : b.dataset.c; renderTodos(); });
  document.querySelectorAll('.todo input[type=checkbox]').forEach(c => c.onchange = () => {
    store.set('todos', todos().map(t => t.id === c.dataset.id ? { ...t, done: c.checked } : t));
    setTimeout(renderTodos, 250);
  });
  document.querySelectorAll('[data-del]').forEach(b => armDelete(b, icon('close'), () => {
    store.set('todos', todos().filter(t => t.id !== b.dataset.del));
    todoEdit = null;
    renderTodos();
  }));
  // Modifier une tâche : un appui sur son texte ouvre ses champs.
  document.querySelectorAll('[data-tedit]').forEach(b => b.onclick = () => { todoEdit = b.dataset.tedit; renderTodos(); });
  const form = $('#tedit');
  if (form) {
    $('#tcancel').onclick = () => { todoEdit = null; renderTodos(); };
    form.onsubmit = e => {
      e.preventDefault();
      const text = $('#etext').value.trim();
      if (!text) return;
      store.set('todos', todos().map(t => t.id === todoEdit ? { ...t, text, due: $('#edue').value, cat: $('#ecat').value.trim() } : t));
      todoEdit = null;
      renderTodos();
    };
  }
  const clear = $('#tclear');
  if (clear) armDelete(clear, 'Effacer les tâches faites', () => { store.set('todos', todos().filter(t => !t.done)); renderTodos(); });
}

// ----- Calendrier -----
// Événements : [{ id, date (AAAA-MM-JJ), time (HH:MM ou ''), title }] ; les tâches à échéance s'y ajoutent.
const events = () => store.get('events', []);
let calMonth = null, calDay = null, calEdit = null;
// Rappels : minutes avant l'événement ; « » pour aucun. Programmés par ReminderReceiver (Android).
const REMS = [['0', 'À l\x27heure'], ['15', '15 min avant'], ['60', '1 h avant'], ['1440', 'La veille'], ['', 'Sans rappel']];
const remOptions = v => REMS.map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${l === 'Sans rappel' ? l : 'Rappel : ' + l.toLowerCase()}</option>`).join('');
function syncReminders() {
  if (!window.Rappels) return;
  const now = Date.now();
  const list = [...events().filter(e => e.time && e.rem !== '').map(e => {
    const [y, mo, d] = e.date.split('-').map(Number), [h, mi] = e.time.split(':').map(Number);
    const at = new Date(y, mo - 1, d, h, mi).getTime() - (+(e.rem ?? 0)) * 60000;
    return { id: e.id, at, title: e.title, text: `${dayLabel(e.date)} à ${e.time}` };
  }), ...stockReminders()].filter(r => r.at > now);
  Rappels.set(JSON.stringify(list.concat(pfRappels(now))));
}
function renderCalendar() {
  const today = ymd(new Date());
  calDay = calDay || today;
  calMonth = calMonth || calDay.slice(0, 7);
  const [y, m] = calMonth.split('-').map(Number);
  const first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // lundi en premier
  const ev = events(), td = todos().filter(t => t.due && !t.done);
  const busy = new Set([...ev.map(e => e.date), ...td.map(t => t.due)]);
  let grid = '';
  for (let i = 0; i < lead; i++) grid += '<span></span>';
  for (let d = 1; d <= days; d++) {
    const s = `${calMonth}-${String(d).padStart(2, '0')}`;
    const wd = ownDay(s);
    grid += `<button class="cday${s === today ? ' today' : ''}${s === calDay ? ' sel' : ''}${busy.has(s) ? ' busy' : ''}" data-d="${s}">${d}${wd ? `<i class="cwx">${icon(wmo(wd.code)[1])}</i>` : ''}</button>`;
  }
  const dayEv = ev.filter(e => e.date === calDay).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const dayTd = td.filter(t => t.due === calDay);
  const monthName = first.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  renderPage('Calendrier', `<div class="notes calview">
    <div class="cal-head"><button class="mv" id="cprev" aria-label="Mois précédent">${icon('back')}</button>
      <b>${monthName.charAt(0).toUpperCase() + monthName.slice(1)}</b>
      <button class="mv" id="cnext" aria-label="Mois suivant">${CHEV}</button></div>
    <div class="cal-grid">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<i>${x}</i>`).join('')}${grid}</div>
    <h2 class="wx-h">${dayLabel(calDay)}</h2>
    ${(w => w ? `<a class="cal-wx" href="#/meteo"><span class="sym">${icon(wmo(w.code)[1])}</span> ${wmo(w.code)[0]} · ${r0(w.max)}° / ${r0(w.min)}°</a>` : '')(ownDay(calDay))}
    ${dayEv.map(e => e.id === calEdit ? `<form class="todo-add ev-edit" id="cedit">
        <input id="etitle" value="${escapeHtml(e.title)}" autocomplete="off">
        <div class="todo-row"><input id="edate" type="date" value="${e.date}"><input id="etime" type="time" value="${e.time || ''}"></div>
        <select id="erem" class="wide-select">${remOptions(e.rem ?? '0')}</select>
        <div class="todo-row"><button class="btn solid">Enregistrer</button><button type="button" class="btn" id="ecancel">Annuler</button>
          <button type="button" class="mv del" data-del="${e.id}" aria-label="Supprimer">${icon('close')}</button></div></form>`
      : `<button class="todo ev" data-edit="${e.id}"><span><b>${escapeHtml(e.title)}</b>${e.time ? `<small>${e.time}${e.rem !== '' && e.rem != null ? ` · rappel ${REMS.find(x => x[0] === e.rem)[1].toLowerCase()}` : ''}</small>` : ''}</span></button>`).join('')}
    ${dayTd.map(t => `<a class="todo" href="#/taches"><span><b>${escapeHtml(t.text)}</b><small>Tâche${t.cat ? ' · ' + escapeHtml(t.cat) : ''}</small></span></a>`).join('')}
    <form class="todo-add" id="cadd"><input id="ctitle" placeholder="Nouvel événement" autocomplete="off">
      <div class="todo-row"><input id="ctime" type="time" aria-label="Heure"><select id="crem" class="wide-select" aria-label="Rappel">${remOptions('0')}</select></div>
      <button class="btn solid">Ajouter</button></form>
  </div>`);
  $('#cprev').onclick = () => { const d = new Date(y, m - 2, 1); calMonth = ymd(d).slice(0, 7); renderCalendar(); };
  $('#cnext').onclick = () => { const d = new Date(y, m, 1); calMonth = ymd(d).slice(0, 7); renderCalendar(); };
  document.querySelectorAll('.cday').forEach(b => b.onclick = () => { calDay = b.dataset.d; renderCalendar(); });
  $('#cadd').onsubmit = e => {
    e.preventDefault();
    const title = $('#ctitle').value.trim();
    if (!title) return;
    store.set('events', [...events(), { id: Date.now().toString(36), date: calDay, time: $('#ctime').value, rem: $('#crem').value, title }]);
    syncReminders();
    renderCalendar();
  };
  document.querySelectorAll('[data-del]').forEach(b => armDelete(b, icon('close'), () => {
    store.set('events', events().filter(x => x.id !== b.dataset.del));
    syncReminders();
    calEdit = null;
    renderCalendar();
  }));
  // Modifier un événement : un appui ouvre ses champs.
  document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { calEdit = b.dataset.edit; renderCalendar(); });
  const form = $('#cedit');
  if (form) {
    $('#ecancel').onclick = () => { calEdit = null; renderCalendar(); };
    form.onsubmit = e => {
      e.preventDefault();
      const title = $('#etitle').value.trim(), date = $('#edate').value || calDay;
      if (!title) return;
      store.set('events', events().map(x => x.id === calEdit ? { ...x, title, date, time: $('#etime').value, rem: $('#erem').value } : x));
      syncReminders();
      calEdit = null;
      calDay = date;
      calMonth = date.slice(0, 7);
      renderCalendar();
    };
  }
}

// ----- Conversion -----
// Facteurs vers l'unité de base de chaque grandeur (définitions exactes : yard et livre internationaux, mille marin).
const UNITS = {
  Longueur: [['mm', 0.001], ['cm', 0.01], ['m', 1], ['km', 1000], ['pouce', 0.0254], ['pied', 0.3048],
    ['yard', 0.9144], ['mile', 1609.344], ['mille marin', 1852]],
  Masse: [['g', 0.001], ['kg', 1], ['tonne', 1000], ['once', 0.028349523125], ['livre', 0.45359237]],
  Volume: [['mL', 0.001], ['cL', 0.01], ['L', 1], ['m³', 1000], ['once liquide US', 0.0295735295625],
    ['pinte US', 0.473176473], ['gallon US', 3.785411784], ['gallon UK', 4.54609]],
  Température: [['°C'], ['°F'], ['K']],
  Vitesse: [['km/h', 1 / 3.6], ['m/s', 1], ['mph', 0.44704], ['nœud', 1852 / 3600]],
  Surface: [['m²', 1], ['are', 100], ['hectare', 1e4], ['km²', 1e6], ['pied²', 0.09290304], ['acre', 4046.8564224]],
  Pression: [['hPa', 100], ['kPa', 1000], ['bar', 1e5], ['atm', 101325], ['psi', 6894.757293168], ['mmHg', 133.322387415]],
  Monnaie: null,
};
const toK = { '°C': v => v + 273.15, '°F': v => (v - 32) * 5 / 9 + 273.15, K: v => v };
const fromK = { '°C': v => v - 273.15, '°F': v => (v - 273.15) * 9 / 5 + 32, K: v => v };
const CUR_NAMES = { EUR: 'euro', USD: 'dollar US', GBP: 'livre sterling', CHF: 'franc suisse', JPY: 'yen', CAD: 'dollar canadien',
  AUD: 'dollar australien', CNY: 'yuan', SEK: 'couronne suédoise', NOK: 'couronne norvégienne', DKK: 'couronne danoise',
  PLN: 'zloty', CZK: 'couronne tchèque', HUF: 'forint', RON: 'leu', TRY: 'livre turque', MAD: 'dirham' };
let convKind = 'Longueur', ratesBusy = false;
function currencyUnits() {
  const raw = window.Rates ? Rates.load() : '';
  if (!raw) return null;
  const r = JSON.parse(raw);
  return { date: r.date, list: [['EUR', 1], ...Object.entries(r.rates).map(([c, v]) => [c, 1 / v])] };
}
function renderConvert() {
  const prev = store.get('conv', {});
  let units = UNITS[convKind], cur = null;
  if (convKind === 'Monnaie') { cur = currencyUnits(); units = cur ? cur.list : []; }
  const names = units.map(u => u[0]);
  const st = prev[convKind] || { from: names[0], to: names[1] || names[0], v: '1' };
  if (!names.includes(st.from)) st.from = names[0];
  if (!names.includes(st.to)) st.to = names[1] || names[0];
  const label = n => convKind === 'Monnaie' && CUR_NAMES[n] ? `${n} · ${CUR_NAMES[n]}` : n;
  const sel = (id, v) => `<select id="${id}" aria-label="${id === 'cfrom' ? 'Unité de départ' : 'Unité d’arrivée'}">${names.map(n => `<option value="${n}"${n === v ? ' selected' : ''}>${label(n)}</option>`).join('')}</select>`;
  renderPage('Conversion', `<div class="notes">
    <div class="chips note-cats">${Object.keys(UNITS).map(k => `<button class="chip${k === convKind ? ' on' : ''}" data-k="${k}">${k}</button>`).join('')}</div>
    ${units.length ? `<div class="conv">
      <div class="conv-row"><input id="cv" inputmode="decimal" value="${escapeHtml(st.v)}" aria-label="Valeur à convertir">${sel('cfrom', st.from)}</div>
      <button class="mv swap" id="cswap" aria-label="Inverser">${icon('swap')}</button>
      <div class="conv-row"><output id="cres">—</output>${sel('cto', st.to)}</div></div>` : ''}
    ${convKind === 'Monnaie' ? `${cur ? `<p class="attrib">Taux de la Banque centrale européenne du ${fromYmd(cur.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</p>` : ''}
      <div class="actions"><button class="btn${cur ? '' : ' solid'}" id="rget"${ratesBusy ? ' disabled' : ''}>${ratesBusy ? 'Téléchargement…' : cur ? 'Actualiser les taux' : 'Télécharger les taux'}</button></div>
      <p class="wx-err" id="rerr" hidden>Pas de connexion</p>` : ''}
  </div>`);
  document.querySelectorAll('.note-cats .chip').forEach(b => b.onclick = () => { convKind = b.dataset.k; renderConvert(); });
  const rget = $('#rget');
  if (rget) rget.onclick = () => { if (!window.Rates) return; ratesBusy = true; renderConvert(); Rates.refresh(); };
  if (!units.length) return;
  const factor = n => units.find(u => u[0] === n)[1];
  const calc = () => {
    const v = parseFloat($('#cv').value.replace(',', '.').replace(/\s/g, ''));
    const from = $('#cfrom').value, to = $('#cto').value;
    store.set('conv', { ...store.get('conv', {}), [convKind]: { from, to, v: $('#cv').value } });
    if (isNaN(v)) { $('#cres').textContent = '—'; return; }
    const r = convKind === 'Température' ? fromK[to](toK[from](v)) : v * factor(from) / factor(to);
    const digits = convKind === 'Monnaie' ? 2 : Math.abs(r) >= 100 ? 2 : Math.abs(r) >= 1 ? 4 : 6;
    $('#cres').textContent = r.toLocaleString('fr-FR', { maximumFractionDigits: digits });
  };
  ['#cv', '#cfrom', '#cto'].forEach(s => $(s).addEventListener(s === '#cv' ? 'input' : 'change', calc));
  $('#cswap').onclick = () => { const a = $('#cfrom').value; $('#cfrom').value = $('#cto').value; $('#cto').value = a; calc(); };
  calc();
}
window.onRates = r => {
  ratesBusy = false;
  refreshMark('taux', !r.error, r.error ? 'Pas de connexion' : `À jour (taux du ${r.date ? fromYmd(r.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : 'jour'})`);
  if (location.hash.startsWith('#/conversion')) renderConvert();
  if (r.error && $('#rerr')) $('#rerr').hidden = false;
};

// ----- Morse -----
// Code morse international (UIT-R M.1677-1). Durées : point 1, trait 3, entre signes 1, entre lettres 3, entre mots 7.
const MORSE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--',
  N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', 0: '-----',
  'É': '..-..', '.': '.-.-.-', ',': '--..--', '?': '..--..', '/': '-..-.', '@': '.--.-.',
};
const FROM_MORSE = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
const showMorse = c => c.replace(/\./g, '•').replace(/-/g, '—').split('').join(' ');
const textToMorse = t => t.toUpperCase().replace(/[ÀÂÄ]/g, 'A').replace(/[ÈÊË]/g, 'E').replace(/[ÎÏ]/g, 'I').replace(/[ÔÖ]/g, 'O').replace(/[ÙÛÜ]/g, 'U').replace(/Ç/g, 'C')
  .split(/\s+/).filter(Boolean).map(w => [...w].map(ch => MORSE[ch]).filter(Boolean).join(' ')).filter(Boolean).join(' / ');
const morseToText = m => m.trim().split(/\s*\/\s*|\s{3,}/).map(w => w.split(/\s+/).map(c => FROM_MORSE[c.replace(/•/g, '.').replace(/[—–]/g, '-')] || '?').join('')).join(' ');
// Séquence allumé/éteint pour playPattern, à partir d'un texte en morse (« / » sépare les mots).
function morseSeq(code, unit) {
  const seq = [];
  const words = code.split(' / ');
  words.forEach((w, wi) => w.split(' ').forEach((l, li, letters) => [...l].forEach((s, si) => {
    seq.push(s === '.' ? unit : unit * 3);
    const lastSign = si === l.length - 1, lastLetter = li === letters.length - 1;
    seq.push(!lastSign ? unit : !lastLetter ? unit * 3 : unit * 7);
  })));
  return seq;
}
let tone = null;
function toneOn(on) {
  if (on && !tone) {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 700; g.gain.value = 0.6;
    o.connect(g).connect(audio.destination);
    o.start();
    tone = { stop: () => { o.stop(); g.disconnect(); } };
  } else if (!on && tone) { tone.stop(); tone = null; }
}
// Joue une fois (pas en boucle) une séquence, puis appelle done.
function playOnce(seq, set, done) {
  stopPattern();
  let i = 0;
  signalStep = set;
  const step = () => {
    if (i >= seq.length) { set(false); signalStep = null; signalTimer = null; if (done) done(); return; }
    set(i % 2 === 0);
    signalTimer = setTimeout(step, seq[i]);
    i++;
  };
  step();
}
let morseMode = 'table', morseQuiz = null, morseScore = [0, 0];
function renderMorse() {
  const modes = [['table', 'Tableau'], ['translate', 'Traduire'], ['quiz', 'S\'entraîner']];
  let body = '';
  if (morseMode === 'table') {
    body = `<div class="mtable">${Object.entries(MORSE).map(([k, v]) => `<button class="mcell" data-c="${v}"><b>${k}</b><span>${showMorse(v)}</span></button>`).join('')}</div>`;
  } else if (morseMode === 'translate') {
    body = `<textarea id="min" class="field-area" rows="3" placeholder="Texte ou morse (. - /)">${escapeHtml(store.get('morseText', 'SOS'))}</textarea>
      <div class="mout" id="mout"></div>
      <div class="actions"><button class="btn solid" id="msound">Son</button><button class="btn" id="mlight">Lumière</button><button class="btn" id="mstop">Arrêter</button></div>`;
  } else {
    body = `<div class="quiz"><p class="hsub">${morseScore[0]} / ${morseScore[1]}</p>
      <button class="btn solid" id="mplay">Écouter</button>
      <div class="qopts" id="mopts"></div><p class="qres" id="mres"></p>
      <button class="btn" id="mnext">Suivant</button></div>`;
  }
  renderPage('Morse', `<div class="notes"><div class="chips note-cats">${modes.map(([k, l]) =>
    `<button class="chip${k === morseMode ? ' on' : ''}" data-m="${k}">${l}</button>`).join('')}</div>${body}</div>`);
  document.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { stopPattern(); toneOn(false); morseMode = b.dataset.m; renderMorse(); });
  if (morseMode === 'table') {
    document.querySelectorAll('.mcell').forEach(b => b.onclick = () => playOnce(morseSeq(b.dataset.c, 90), toneOn));
  } else if (morseMode === 'translate') {
    const upd = () => {
      const v = $('#min').value;
      store.set('morseText', v);
      const isMorse = /^[\s.\-•—–/]+$/.test(v) && /[.\-•—–]/.test(v);
      $('#mout').textContent = isMorse ? morseToText(v) : textToMorse(v).split(' / ').map(w => w.split(' ').map(showMorse).join('   ')).join('   /   ');
    };
    $('#min').addEventListener('input', upd);
    upd();
    const code = () => { const v = $('#min').value; return /^[\s.\-•—–/]+$/.test(v) ? v.replace(/•/g, '.').replace(/[—–]/g, '-').trim() : textToMorse(v); };
    $('#msound').onclick = () => playOnce(morseSeq(code(), 90), toneOn);
    $('#mlight').onclick = () => {
      if (window.Device) Device.keepAwake(true);
      playOnce(morseSeq(code(), 250), on => window.Device && Device.torch(on), () => window.Device && Device.keepAwake(false));
    };
    $('#mstop').onclick = () => { stopPattern(); toneOn(false); };
  } else {
    const letters = Object.keys(MORSE).filter(k => /[A-Z]/.test(k));
    const pickQ = () => {
      const a = letters[Math.floor(Math.random() * letters.length)];
      const opts = new Set([a]);
      while (opts.size < 4) opts.add(letters[Math.floor(Math.random() * letters.length)]);
      morseQuiz = { a, opts: [...opts].sort(() => Math.random() - 0.5) };
    };
    if (!morseQuiz) pickQ();
    const play = () => playOnce(morseSeq(MORSE[morseQuiz.a], 90), toneOn);
    $('#mopts').innerHTML = morseQuiz.opts.map(o => `<button class="mode" data-o="${o}">${o}</button>`).join('');
    $('#mplay').onclick = play;
    document.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
      if (morseQuiz.done) return;
      morseQuiz.done = true;
      const ok = b.dataset.o === morseQuiz.a;
      morseScore = [morseScore[0] + (ok ? 1 : 0), morseScore[1] + 1];
      b.classList.add(ok ? 'on' : 'bad');
      document.querySelector(`[data-o="${morseQuiz.a}"]`).classList.add('on');
      $('#mres').textContent = `${morseQuiz.a} = ${showMorse(MORSE[morseQuiz.a])}`;
      $('.quiz .hsub').textContent = `${morseScore[0]} / ${morseScore[1]}`;
    });
    $('#mnext').onclick = () => { pickQ(); renderMorse(); play(); };
  }
}

// ----- Langue des signes française : alphabet (dactylologie) -----
// Photos de Clairette, Wikimedia Commons, CC BY-SA (sources/Outils.md).
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
let lsfMode = 'abc', lsfQuiz = null, lsfScore = [0, 0];
function renderLsf() {
  const modes = [['abc', 'Alphabet'], ['spell', 'Épeler'], ['quiz', 'S\'entraîner']];
  const img = l => `<img src="img/lsf/${l}.jpg" alt="${l}">`;
  let body = '';
  if (lsfMode === 'abc') body = `<div class="lsf-grid">${ABC.map(l => `<figure>${img(l)}<figcaption>${l}</figcaption></figure>`).join('')}</div>`;
  else if (lsfMode === 'spell') body = `<input id="lin" class="field-area" placeholder="Mot à épeler" value="${escapeHtml(store.get('lsfText', ''))}"><div class="lsf-grid" id="lout"></div>`;
  else body = `<div class="quiz"><p class="hsub">${lsfScore[0]} / ${lsfScore[1]}</p><div class="lsf-q" id="lq"></div>
    <div class="qopts" id="lopts"></div><button class="btn" id="lnext">Suivant</button></div>`;
  renderPage('Langue des signes', `<div class="notes"><div class="chips note-cats">${modes.map(([k, l]) =>
    `<button class="chip${k === lsfMode ? ' on' : ''}" data-m="${k}">${l}</button>`).join('')}</div>${body}
    <p class="attrib">Photos : Clairette, Wikimedia Commons, CC BY-SA</p></div>`);
  document.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { lsfMode = b.dataset.m; renderLsf(); });
  if (lsfMode === 'spell') {
    const upd = () => {
      const v = $('#lin').value;
      store.set('lsfText', v);
      const ls = [...v.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '')].filter(c => ABC.includes(c));
      $('#lout').innerHTML = ls.map(l => `<figure>${img(l)}<figcaption>${l}</figcaption></figure>`).join('');
    };
    $('#lin').addEventListener('input', upd);
    upd();
  } else if (lsfMode === 'quiz') {
    const pickQ = () => {
      const a = ABC[Math.floor(Math.random() * 26)];
      const opts = new Set([a]);
      while (opts.size < 4) opts.add(ABC[Math.floor(Math.random() * 26)]);
      lsfQuiz = { a, opts: [...opts].sort(() => Math.random() - 0.5) };
    };
    if (!lsfQuiz) pickQ();
    $('#lq').innerHTML = img(lsfQuiz.a);
    $('#lopts').innerHTML = lsfQuiz.opts.map(o => `<button class="mode" data-o="${o}">${o}</button>`).join('');
    document.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
      if (lsfQuiz.done) return;
      lsfQuiz.done = true;
      const ok = b.dataset.o === lsfQuiz.a;
      lsfScore = [lsfScore[0] + (ok ? 1 : 0), lsfScore[1] + 1];
      b.classList.add(ok ? 'on' : 'bad');
      document.querySelector(`[data-o="${lsfQuiz.a}"]`).classList.add('on');
      $('.quiz .hsub').textContent = `${lsfScore[0]} / ${lsfScore[1]}`;
    });
    $('#lnext').onclick = () => { pickQ(); renderLsf(); };
  }
}

// ----- Géométrie -----
const R_EARTH = 6371008.8;
function distM(a, b) {
  const dLat = (b.lat - a.lat) * RAD, dLon = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.sqrt(h));
}
function bearing(a, b) {
  const y = Math.sin((b.lon - a.lon) * RAD) * Math.cos(b.lat * RAD);
  const x = Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos((b.lon - a.lon) * RAD);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}
// Rotation continue : l'aiguille prend le chemin le plus court, sans tour complet à 0° (k < 1 : lissée).
function turnTo(cur, target, k = 0.35) { return cur === null ? target : cur + k * ((((target - cur) % 360) + 540) % 360 - 180); }
const fmtDist = m => m >= 1000 ? `${num(m / 1000, m >= 10000 ? 1 : 2)} km` : `${Math.round(m)} m`;
const fmtClock = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
// Altitude barométrique (atmosphère standard) : seuls ses écarts servent, pour le dénivelé.
const baroAlt = p => 44330 * (1 - Math.pow(p / 1013.25, 0.1903));

// ----- Trace -----
// CSV écrit par TrackService : t,lat,lon,précision,altitude GPS,pression ; « P » sépare les segments.
function parseTrack(csv) {
  const segs = [[]];
  for (const l of (csv || '').split('\n')) {
    if (!l.trim()) continue;
    if (l.trim() === 'P') { if (segs[segs.length - 1].length) segs.push([]); continue; }
    const [t, lat, lon, acc, alt, p, sc] = l.split(',');
    segs[segs.length - 1].push({ t: +t, lat: +lat, lon: +lon, acc: +acc, alt: alt === '' ? null : +alt, p: p === '' || p == null ? null : +p, sc: sc === '' || sc == null ? null : +sc });
  }
  return segs.filter(s => s.length);
}
// Dénivelé : trois sources, de la plus fiable à la moins fiable.
// 1. Relief de l'IGN (dem), téléchargé à la fin de la rando : altitude du terrain, seuil 2 m.
// 2. Baromètre : écarts de pression, seuil 3 m.
// 3. GPS seul : altitude lissée sur 7 points (environ 30 s), seuil 10 m, car elle varie de 10 à 20 m.
function trackStats(segs, dem) {
  const pts = segs.flat();
  const st = { dist: 0, moving: 0, up: 0, down: 0, min: null, max: null, start: pts[0], end: pts[pts.length - 1], profile: [], src: '' };
  st.n = pts.length;
  // Pas : différence du compteur du téléphone entre le début et la fin de chaque segment.
  let steps = null;
  for (const seg of segs) {
    const c = seg.filter(p => p.sc != null);
    if (c.length > 1 && c[c.length - 1].sc >= c[0].sc) steps = (steps || 0) + c[c.length - 1].sc - c[0].sc;
  }
  st.steps = steps;
  if (!pts.length) return st;
  const baro = pts.every(p => p.p != null);
  st.src = dem ? 'ign' : baro ? 'baro' : 'gps';
  // Altitude affichée : GPS (absolue) recalée par le baromètre quand il existe.
  const offset = baro ? (pts.filter(p => p.alt != null).reduce((a, p, _, l) => a + (p.alt - baroAlt(p.p)) / l.length, 0)) : 0;
  let cum = 0;
  const series = [];
  for (const seg of segs) {
    const smooth = seg.map((p, i) => {
      if (baro) return baroAlt(p.p);
      const near = seg.slice(Math.max(0, i - 3), i + 4).map(q => q.alt).filter(a => a != null);
      return near.length ? near.reduce((x, y) => x + y, 0) / near.length : null;
    });
    for (let i = 0; i < seg.length; i++) {
      const p = seg[i];
      if (i) {
        const d = distM(seg[i - 1], p), dt = (p.t - seg[i - 1].t) / 1000;
        st.dist += d; cum += d;
        if (dt > 0 && dt < 120 && d / dt > 0.3) st.moving += dt * 1000;
      }
      if (smooth[i] != null) series.push([cum, smooth[i] + offset]);
    }
  }
  const prof = dem ? dem.cum.map((c, i) => [c, dem.z[i]]) : series;
  const thr = dem ? 2 : baro ? 3 : 10;
  let ref = null;
  for (const [, a] of prof) {
    st.min = st.min == null ? a : Math.min(st.min, a);
    st.max = st.max == null ? a : Math.max(st.max, a);
    if (ref == null) ref = a;
    else if (a - ref >= thr) { st.up += a - ref; ref = a; }
    else if (ref - a >= thr) { st.down += ref - a; ref = a; }
  }
  st.profile = prof;
  st.duration = st.end.t - st.start.t;
  return st;
}
// Points espacés régulièrement (500 au plus) pour demander l'altitude du terrain à l'IGN.
function demSample(segs) {
  const out = [];
  let cum = 0, total = 0;
  segs.forEach(s => s.forEach((p, i) => { if (i) total += distM(s[i - 1], p); }));
  const step = Math.max(10, total / 499);
  let next = 0;
  segs.forEach(s => s.forEach((p, i) => {
    if (i) cum += distM(s[i - 1], p);
    if (cum >= next) { out.push({ lat: p.lat, lon: p.lon, cum }); next = cum + step; }
  }));
  return out;
}
// Échelle d'un graphique : valeurs haute et basse à gauche, début et fin dessous (baromètre, profil, Observatoire).
function axisWrap(svg, top, bottom, left, right) {
  return `<div class="spark-w"><div class="spark-y"><small>${top}</small><small>${bottom}</small></div><div class="spark-c">${svg}
    <div class="spark-x"><small>${left}</small><small>${right}</small></div></div></div>`;
}
function shapeSvg(segs) {
  const pts = segs.flat();
  if (pts.length < 2) return '';
  const lat0 = pts[0].lat * RAD;
  const xy = p => [p.lon * Math.cos(lat0), -p.lat];
  const all = pts.map(xy), xs = all.map(a => a[0]), ys = all.map(a => a[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY) || 1e-6, W = 300, H = 220, pad = 14;
  const k = Math.min((W - 2 * pad) / ((maxX - minX) || span), (H - 2 * pad) / ((maxY - minY) || span));
  const ox = (W - (maxX - minX) * k) / 2, oy = (H - (maxY - minY) * k) / 2;
  const proj = p => { const [x, y] = xy(p); return [(ox + (x - minX) * k).toFixed(1), (oy + (y - minY) * k).toFixed(1)]; };
  const lines = segs.map(s => `<polyline points="${s.map(p => proj(p).join(',')).join(' ')}"/>`).join('');
  const [sx, sy] = proj(pts[0]), [ex, ey] = proj(pts[pts.length - 1]);
  return `<svg class="shape" viewBox="0 0 ${W} ${H}"><g class="trk">${lines}</g>
    <circle class="st" cx="${sx}" cy="${sy}" r="6"/><circle class="en" cx="${ex}" cy="${ey}" r="6"/>
    <path class="north" d="M${W - 16} 10 l6 14 h-12z"/><text x="${W - 16}" y="36" class="nl">N</text></svg>`;
}
function profileSvg(profile) {
  if (profile.length < 2) return '';
  const W = 300, H = 90, maxD = profile[profile.length - 1][0] || 1;
  const alts = profile.map(p => p[1]), lo = Math.min(...alts), hi = Math.max(...alts), r = Math.max(hi - lo, 10);
  const pts = profile.map(([d, a]) => `${(d / maxD * W).toFixed(1)},${(H - (a - lo) / r * (H - 8) - 4).toFixed(1)}`).join(' ');
  const km = maxD >= 1000 ? `${num(maxD / 1000, maxD >= 10000 ? 0 : 1)} km` : `${Math.round(maxD)} m`;
  return axisWrap(`<svg class="prof" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polygon points="0,${H} ${pts} ${W},${H}"/><polyline points="${pts}"/></svg>`,
    `${Math.round(lo + r)} m`, `${Math.round(lo)} m`, '0', km);
}
function statsGrid(st, live, extra = []) {
  const cells = [
    ['Distance', fmtDist(st.dist)], ['Durée', st.duration ? fmtClock(st.duration) : '0:00:00'],
    ['En mouvement', fmtClock(st.moving)], ['Vitesse moyenne', st.moving > 0 ? `${num(st.dist / (st.moving / 1000) * 3.6, 1)} km/h` : '—'],
    ['Dénivelé +', `${Math.round(st.up)} m`], ['Dénivelé −', `${Math.round(st.down)} m`],
    ...(live ? [['Altitude', st.profile.length ? `${Math.round(st.profile[st.profile.length - 1][1])} m` : '—']] : [['Altitude min / max', st.min == null ? '—' : `${Math.round(st.min)} / ${Math.round(st.max)} m`]]),
    ['Pas', st.steps == null ? '—' : st.steps.toLocaleString('fr-FR')],
    ...extra,
  ];
  return `<div class="stats">${cells.map(([l, v]) => `<div><span>${l}</span><b>${v}</b></div>`).join('')}</div>`;
}
function toGpx(name, segs) {
  const esc = s => s.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Offline" xmlns="http://www.topografix.com/GPX/1/1">\n<trk><name>${esc(name)}</name>\n${segs.map(s =>
    `<trkseg>\n${s.map(p => `<trkpt lat="${p.lat}" lon="${p.lon}">${p.alt != null ? `<ele>${p.alt}</ele>` : ''}<time>${new Date(p.t).toISOString()}</time></trkpt>`).join('\n')}\n</trkseg>`).join('\n')}\n</trk>\n</gpx>\n`;
}
let traceTimer = null;
const traceState = () => window.Track ? Track.state() : 'idle';
const traces = () => window.Track ? JSON.parse(Track.list()).sort((a, b) => b.start - a.start) : [];
const traceName = t => t.name || `Trace du ${new Date(t.start).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} à ${fmtTime(new Date(t.start))}`;
// Nom proposé à la fin : date complète du départ, précédée de « Vers <lieu> » si la trace a été lancée depuis la carte.
function defaultTraceName() {
  const base = traceName({ start: (parseTrack(Track.points('')).flat()[0] || {}).t || Date.now(), name: '' });
  const goal = store.get('traceGoal', '');
  return goal ? `Vers ${goal}, le ${base.replace(/^Trace du /, '')}` : base;
}
function renderTrace() {
  const id = new URLSearchParams(location.hash.split('?')[1] || '').get('id');
  if (id) return renderTraceSummary(id);
  const state = window.Track ? Track.state() : 'idle';
  if (state === 'idle') {
    const list = traces();
    renderPage('Trace', `<div class="notes"><button class="btn solid wide" id="tgo">Démarrer</button>
      <p class="wx-err" id="tperm" hidden>Position non autorisée</p>
      ${list.length ? `<h2 class="wx-h">Historique</h2><div class="apps">${list.map(t => `<div class="pt"><a class="pt-name" href="#/trace?id=${t.id}"><b>${escapeHtml(traceName(t))}</b>
        <span>${new Date(t.start).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} à ${fmtTime(new Date(t.start))}</span></a>
        <div class="pt-act"><a class="btn solid" href="#/suivre?t=${t.id}">Suivre</a><a class="btn" href="#/suivre?t=${t.id}&r=1">À l\x27envers</a><a class="btn" href="#/trace?id=${t.id}">Fiche</a></div></div>`).join('')}</div>` : ''}</div>`);
    $('#tgo').onclick = () => {
      if (!window.Track) return;
      store.set('traceGoal', '');
      if (Track.start()) setTimeout(renderTrace, 300);
      else window.onTrackPermission = () => { if (Track.start()) setTimeout(renderTrace, 300); else $('#tperm').hidden = false; };
    };
    return;
  }
  renderPage('Trace en cours', `<div class="notes"><div id="tlive"></div><div id="tshape"></div>
    ${carteAny() ? '<a class="btn wide" href="#/map?trace=live">Voir sur la carte</a>' : ''}
    <div class="actions"><button class="btn" id="tpause">${state === 'pause' ? 'Reprendre' : 'Pause'}</button><button class="btn solid" id="tend">Terminer</button></div>
    <div id="tfinish" hidden><input id="tname" class="field-area" placeholder="Nom de la trace" value="${escapeHtml(defaultTraceName())}">
      <div class="actions"><button class="btn solid" id="tsave">Enregistrer</button><button class="btn" id="tback">Continuer</button></div></div></div>`);
  const draw = () => {
    if (!$('#tlive')) return;
    const segs = parseTrack(Track.points(''));
    const st = trackStats(segs);
    // Vitesse de montée et pente des dernières minutes, d'après les points enregistrés (baromètre ou GPS).
    const cl = climbTracker();
    for (const p of segs.flat().slice(-300)) cl.push({ lat: p.lat, lon: p.lon, pr: p.p, alt: p.alt }, p.t);
    const extra = state === 'pause' ? [] : [['Montée', fmtRate(cl.rate())], ['Pente', fmtSlope(cl.slope())]];
    $('#tlive').innerHTML = `${state === 'pause' ? '<p class="cal">En pause</p>' : ''}${statsGrid(st, true, extra)}${segs.flat().length ? '' : '<p class="empty">Recherche GPS…</p>'}`;
  };
  // Mini-carte (2.0.9) : lancée dès qu'il y a deux points ; tant qu'elle n'est pas là, le dessin.
  let mini = null, miniTry = false;
  const shape = segs => {
    if (mini) return mini.maj();
    if ($('#tshape')) $('#tshape').innerHTML = shapeSvg(segs);
    if (!miniTry && segs.flat().length > 1) { miniTry = true; carteMini($('#tshape'), 'live').then(x => { mini = x; }); }
  };
  const draw0 = draw;
  const drawAll = () => { draw0(); if ($('#tshape')) shape(parseTrack(Track.points(''))); };
  drawAll();
  traceTimer = setInterval(drawAll, 3000);
  $('#tpause').onclick = () => { if (state === 'pause') Track.resume(); else Track.pause(); setTimeout(renderTrace, 200); };
  $('#tend').onclick = () => { $('#tfinish').hidden = false; $('#tend').hidden = true; $('#tname').focus(); };
  $('#tback').onclick = () => { $('#tfinish').hidden = true; $('#tend').hidden = false; };
  $('#tsave').onclick = () => {
    $('#tsave').disabled = true;
    clearInterval(traceTimer);
    const nid = Track.stop($('#tname').value.trim());
    store.set('traceGoal', '');
    toast(nid ? 'Trace enregistrée' : 'Aucun point : trace non enregistrée');
    if (nid) location.hash = `#/trace?id=${nid}`;
    else renderTrace();
  };
}
function renderTraceSummary(id) {
  const t = traces().find(x => x.id === id);
  if (!t) { location.replace('#/trace'); return; }
  const segs = parseTrack(Track.points(id)), dem = store.get('dem_' + id, null), st = trackStats(segs, dem);
  const SRC = { ign: 'Dénivelé : relief de l\'IGN', baro: 'Dénivelé : baromètre', gps: 'Dénivelé : GPS, approximatif' };
  renderPage(traceName(t), `<div class="notes">
    <input id="trename" class="field-area" placeholder="Nom de la trace" value="${escapeHtml(t.name || '')}">
    <p class="hsub">${new Date(t.start).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} à ${fmtTime(new Date(t.start))}</p>
    ${statsGrid(st, false)}
    <p class="hsub" id="tsrc">${SRC[st.src] || ''}</p>
    ${dem ? '' : '<button class="btn" id="tdem">Corriger le dénivelé avec le relief IGN</button>'}
    <div id="tshape">${shapeSvg(segs)}</div>${profileSvg(st.profile)}
    ${carteAny() ? `<a class="btn wide" href="#/map?trace=${id}">Voir sur la carte</a>` : ''}
    <div class="actions"><a class="btn solid" href="#/suivre?t=${id}">Suivre la trace</a><a class="btn" href="#/suivre?t=${id}&r=1">Suivre à l'envers</a></div>
    <div class="actions"><a class="btn" href="#/aller?t=${id}&p=start">Aller au départ</a><a class="btn" href="#/aller?t=${id}&p=end">Aller à l'arrivée</a></div>
    <div class="actions"><button class="btn" id="tgpx">Exporter GPX</button><button class="btn" id="tdel">Supprimer</button></div></div>`);
  carteMini($('#tshape'), id);
  $('#trename').oninput = () => { Track.rename(id, $('#trename').value.trim()); $('#title').textContent = $('#trename').value.trim() || traceName({ ...t, name: '' }); };
  $('#tgpx').onclick = () => Track.share($('#trename').value || 'trace', toGpx($('#trename').value || 'Trace', segs));
  armDelete($('#tdel'), 'Supprimer', () => { Track.remove(id); store.set('dem_' + id, null); if (history.length > 1) history.back(); else location.replace('#/trace'); });
  // Altitude du terrain demandée à l'IGN : automatiquement une fois après la rando, puis à la demande.
  const askDem = () => {
    if (!window.Geo || segs.flat().length < 2) return;
    const sm = demSample(segs);
    window.onElev = r => {
      if (!location.hash.startsWith('#/trace?id=' + id)) return;
      const z = r.elevations;
      if (!z || z.length !== sm.length || z.some(v => v < -1000)) {
        if ($('#tsrc')) $('#tsrc').textContent = r.error ? 'Pas de connexion : dénivelé non corrigé' : 'Relief IGN indisponible ici (France uniquement)';
        if ($('#tdem')) $('#tdem').disabled = false;
        return;
      }
      store.set('dem_' + id, { cum: sm.map(p => p.cum), z });
      renderTraceSummary(id);
    };
    if ($('#tdem')) $('#tdem').disabled = true;
    $('#tsrc').textContent = 'Correction du dénivelé…';
    Geo.elevations(sm.map(p => p.lon.toFixed(6)).join('|'), sm.map(p => p.lat.toFixed(6)).join('|'));
  };
  if ($('#tdem')) $('#tdem').onclick = askDem;
  if (!dem && !store.get('demTried_' + id, false)) { store.set('demTried_' + id, true); askDem(); }
}

// ----- Mes points et Navigation (ex-Aller vers) -----
// Points enregistrés : [{ id, name, lat, lon, addr }].
const points = () => store.get('points', []);
function parseCoords(s) {
  const m = s.replace(/,(?=\d)/g, '.').match(/(-?\d+(?:\.\d+)?)[^\d-]+(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const lat = +m[1], lon = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}
let lastFix = null, geoFor = null;
function renderPoints() {
  const list = points();
  renderPage('Points', `<div class="notes">
    <div class="actions"><button class="btn solid" id="phere">Ma position</button></div>
    <form class="todo-add" id="pcoord"><input id="pc" placeholder="Coordonnées (ex. 47.38989, 0.68817)" inputmode="decimal" autocomplete="off">
      <div class="todo-row"><input id="pcname" placeholder="Nom"><button class="btn solid">Ajouter</button></div></form>
    <form class="todo-add" id="paddr"><div class="todo-row"><input id="pa" placeholder="Adresse en France" autocomplete="off"><button class="btn">Chercher</button></div></form>
    <div id="pres"></div>
    ${list.map(p => `<div class="pt"><div><b>${escapeHtml(p.name)}</b><span>${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}</span>${p.addr ? `<span>${escapeHtml(p.addr)}</span>` : ''}</div>
      <div class="pt-act"><a class="btn solid" href="#/aller?pt=${p.id}">Aller</a><a class="btn" href="#/map?lat=${p.lat}&lon=${p.lon}&n=${encodeURIComponent(p.name)}">Carte</a>
      ${p.addr ? '' : `<button class="btn" data-rev="${p.id}">Adresse</button>`}<button class="mv" data-edit="${p.id}" aria-label="Modifier ${escapeHtml(p.name)}">${icon('edit')}</button><button class="mv del" data-del="${p.id}" aria-label="Supprimer ${escapeHtml(p.name)}">${icon('close')}</button></div></div>`).join('')}
  </div>`);
  const add = (name, lat, lon, addr) => store.set('points', [{ id: Date.now().toString(36), name, lat, lon, addr: addr || '' }, ...points()]);
  $('#phere').onclick = () => {
    if (!lastFix) { $('#pres').innerHTML = '<p class="empty">Recherche GPS…</p>'; return; }
    add(`Position du ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${fmtTime(new Date())}`, lastFix.lat, lastFix.lon);
    renderPoints();
  };
  $('#pcoord').onsubmit = e => {
    e.preventDefault();
    const c = parseCoords($('#pc').value);
    if (!c) { $('#pres').innerHTML = '<p class="wx-err">Coordonnées non reconnues</p>'; return; }
    add($('#pcname').value.trim() || `${c.lat.toFixed(5)}, ${c.lon.toFixed(5)}`, c.lat, c.lon);
    renderPoints();
  };
  $('#paddr').onsubmit = e => {
    e.preventDefault();
    const q = $('#pa').value.trim();
    if (!q || !window.Geo) return;
    geoFor = 'search';
    $('#pres').innerHTML = '<p class="empty">Recherche…</p>';
    Geo.search(q);
  };
  document.querySelectorAll('[data-rev]').forEach(b => b.onclick = () => {
    const p = points().find(x => x.id === b.dataset.rev);
    if (!p || !window.Geo) return;
    geoFor = p.id;
    b.textContent = '…';
    Geo.reverse(p.lat, p.lon);
  });
  document.querySelectorAll('[data-del]').forEach(b => armDelete(b, icon('close'), () => { store.set('points', points().filter(x => x.id !== b.dataset.del)); renderPoints(); }));
  // Modifier un point : nom et coordonnées, à la place de sa carte.
  document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
    const p = points().find(x => x.id === b.dataset.edit), card = b.closest('.pt');
    if (!p) return;
    card.innerHTML = `<form class="todo-add"><input id="pen" placeholder="Nom" value="${escapeHtml(p.name)}"><input id="pec" placeholder="Coordonnées" inputmode="decimal" value="${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}">
      <div class="todo-row"><button class="btn solid">Enregistrer</button><button class="btn" type="button" id="pex">Annuler</button></div><p class="wx-err" id="pee" hidden>Coordonnées non reconnues</p></form>`;
    $('#pex').onclick = renderPoints;
    card.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const c = parseCoords($('#pec').value);
      if (!c) { $('#pee').hidden = false; return; }
      const moved = distM(c, p) > 5;
      store.set('points', points().map(x => x.id === p.id ? { ...x, name: $('#pen').value.trim() || x.name, lat: c.lat, lon: c.lon, addr: moved ? '' : x.addr } : x));
      renderPoints();
    };
    $('#pen').focus();
  });
  onFix = s => { if (s.lat != null) lastFix = { lat: s.lat, lon: s.lon }; };
  if (window.Offline) Offline.start();
}
window.onGeo = r => {
  if (location.hash.startsWith('#/urgence')) return urgGeo(r);
  if (!location.hash.startsWith('#/points')) return;
  if (r.error || !r.features) { if ($('#pres')) $('#pres').innerHTML = '<p class="wx-err">Pas de connexion</p>'; if (geoFor !== 'search') renderPoints(); return; }
  if (geoFor === 'search') {
    $('#pres').innerHTML = r.features.length ? r.features.map((f, i) => `<button class="todo ev" data-g="${i}"><span><b>${escapeHtml(f.properties.label)}</b>
      <small>${f.geometry.coordinates[1].toFixed(5)}, ${f.geometry.coordinates[0].toFixed(5)}</small></span></button>`).join('') : '<p class="empty">Aucune adresse trouvée</p>';
    document.querySelectorAll('[data-g]').forEach(b => b.onclick = () => {
      const f = r.features[+b.dataset.g];
      store.set('points', [{ id: Date.now().toString(36), name: f.properties.label, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], addr: f.properties.label }, ...points()]);
      renderPoints();
    });
  } else {
    const f = r.features[0];
    store.set('points', points().map(p => p.id === geoFor ? { ...p, addr: f ? f.properties.label : 'Adresse introuvable' } : p));
    renderPoints();
  }
};
function targetFromHash() {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  if (q.get('t')) {
    const t = traces().find(x => x.id === q.get('t'));
    if (!t) return null;
    const pts = parseTrack(Track.points(t.id)).flat();
    if (!pts.length) return null;
    const p = q.get('p') === 'end' ? pts[pts.length - 1] : pts[0];
    return { name: `${q.get('p') === 'end' ? 'Arrivée' : 'Départ'} · ${traceName(t)}`, lat: p.lat, lon: p.lon, alt: traceEndAlt(t.id, q.get('p') === 'end') };
  }
  if (q.get('pt')) { const p = points().find(x => x.id === q.get('pt')); return p ? { name: p.name, lat: p.lat, lon: p.lon } : null; }
  if (q.get('lat') && q.get('lon')) return { name: q.get('n') || 'Destination', lat: +q.get('lat'), lon: +q.get('lon') };
  return null;
}
// ----- Navigation : calculs communs (Navigation, Suivre la trace, Trace) -----
// Temps de marche selon la norme DIN 33466 (reprise par les clubs alpins) : 4 km/h à plat, 300 m/h en montée,
// 500 m/h en descente ; au plus long des deux temps (horizontal, vertical) on ajoute la moitié du plus court.
function walkTime(dist, up, down) {
  const th = dist / 4000, tv = up / 300 + down / 500;
  return (Math.max(th, tv) + Math.min(th, tv) / 2) * 3600e3;
}
// Vitesse de montée (m/h, sur 3 minutes) et pente (%, sur les 60 derniers mètres parcourus), d'après le baromètre
// quand il existe (bien plus fin), sinon l'altitude GPS. Les extrémités sont moyennées sur 3 mesures.
function climbTracker() {
  const buf = [];
  // Cumul de montée et de descente depuis le début : altitude lissée, seuil de 3 m (baromètre) ou 10 m (GPS).
  let sm = null, ref = null, up = 0, down = 0;
  const avg = (i, j) => { const l = buf.slice(Math.max(0, i), j + 1); return l.reduce((x, y) => x + y.a, 0) / l.length; };
  return {
    push(s, t = Date.now()) {
      if (s.lat == null) return;
      const a = s.pr ? baroAlt(s.pr) : s.alt;
      if (a == null) return;
      const last = buf[buf.length - 1];
      if (last && t - last.t < 2000) return;
      buf.push({ t, lat: s.lat, lon: s.lon, a });
      sm = sm == null ? a : sm * 0.7 + a * 0.3;
      const thr = s.pr ? 3 : 10;
      if (ref == null) ref = sm;
      else if (sm - ref >= thr) { up += sm - ref; ref = sm; }
      else if (ref - sm >= thr) { down += ref - sm; ref = sm; }
      while (buf.length && t - buf[0].t > 600e3) buf.shift();
    },
    gain: () => [up, down],
    rate() {
      const n = buf.length - 1;
      if (n < 3) return null;
      const o = buf.findIndex(x => buf[n].t - x.t <= 180e3);
      if (o < 0 || buf[n].t - buf[o].t < 60e3) return null;
      return (avg(n - 2, n) - avg(o, o + 2)) / ((buf[n].t - buf[o].t) / 3600e3);
    },
    slope() {
      const n = buf.length - 1;
      let d = 0;
      for (let i = n; i > 0; i--) {
        d += distM(buf[i - 1], buf[i]);
        if (d >= 60) return (avg(n - 2, n) - avg(i - 3, i - 1)) / d * 100;
      }
      return null;
    },
  };
}
const fmtRate = r => r == null ? '—' : `${r >= 0 ? '+' : '−'}${Math.abs(Math.round(r / 10) * 10)} m/h`;
const fmtSlope = p => p == null ? '—' : `${p >= 0 ? '+' : '−'}${Math.abs(Math.round(p))} %`;
// Soleil : coucher du jour, ou lever (avant l'aube, ou le lendemain une fois la nuit tombée).
function sunCell(now, lat, lon) {
  const sun = sunTimes(new Date(now), lat, lon).sun;
  if (!Array.isArray(sun)) return ['Soleil', '—'];
  const [rise, set] = sun;
  if (now < rise.getTime()) return ['Lever', fmtTime(rise)];
  if (now < set.getTime()) return ['Coucher', fmtTime(set)];
  const n = sunTimes(new Date(now + 864e5), lat, lon).sun;
  return Array.isArray(n) ? ['Lever', fmtTime(n[0])] : ['Soleil', '—'];
}
// Dénivelé positif et négatif d'un profil [[distance, altitude]], avec le seuil anti-bruit de la page Trace.
function profileUpDown(prof, thr) {
  let up = 0, down = 0, ref = null;
  for (const [, a] of prof) {
    if (ref == null) ref = a;
    else if (a - ref >= thr) { up += a - ref; ref = a; }
    else if (ref - a >= thr) { down += ref - a; ref = a; }
  }
  return [up, down];
}
// Trace à suivre : points dans le sens choisi, distances cumulées, profil d'altitude dans le même sens.
function routeOf(id, rev) {
  const segs = parseTrack(Track.points(id)), st = trackStats(segs, store.get('dem_' + id, null));
  let pts = segs.flat().map(p => ({ lat: p.lat, lon: p.lon }));
  let prof = st.profile.slice();
  if (rev) { pts.reverse(); prof = prof.reverse().map(([c, a]) => [st.dist - c, a]); }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + distM(pts[i - 1], pts[i]));
  return { pts, cum, total: cum[cum.length - 1] || 0, prof, thr: st.src === 'ign' ? 2 : st.src === 'baro' ? 3 : 10 };
}
// Projection de la position sur la trace : écart (m) et distance déjà parcourue le long de la trace (m).
// Près de la dernière position connue d'abord (traces en aller-retour : on ne saute pas sur le chemin du retour).
function routeProject(R, me, near) {
  const kx = Math.cos(me.lat * RAD) * 111320, ky = 110540;
  let best = null, bestNear = null;
  for (let i = 0; i < R.pts.length - 1; i++) {
    const a = R.pts[i], b = R.pts[i + 1];
    const ax = (a.lon - me.lon) * kx, ay = (a.lat - me.lat) * ky, dx = (b.lon - a.lon) * kx, dy = (b.lat - a.lat) * ky;
    const l2 = dx * dx + dy * dy, t = l2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / l2)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy), along = R.cum[i] + t * (R.cum[i + 1] - R.cum[i]);
    const c = { d, along };
    if (!best || d < best.d) best = c;
    if (near != null && along >= near - 150 && along <= near + 1500 && (!bestNear || d < bestNear.d)) bestNear = c;
  }
  if (!best) return { d: R.pts.length ? distM(me, R.pts[0]) : 0, along: 0 };
  return bestNear && bestNear.d < best.d + 40 ? bestNear : best;
}
// Point de la trace à une distance donnée depuis le début (sens choisi).
function routeAt(R, along) {
  const n = R.pts.length;
  if (!n) return null;
  if (along <= 0) return R.pts[0];
  if (along >= R.total) return R.pts[n - 1];
  let i = 1;
  while (i < n - 1 && R.cum[i] < along) i++;
  const a = R.pts[i - 1], b = R.pts[i], f = (along - R.cum[i - 1]) / ((R.cum[i] - R.cum[i - 1]) || 1);
  return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
}
// Altitude d'un point d'une trace (départ ou arrivée), pour le dénivelé jusqu'à la destination.
function traceEndAlt(id, end) {
  const prof = trackStats(parseTrack(Track.points(id)), store.get('dem_' + id, null)).profile;
  return prof.length ? prof[end ? prof.length - 1 : 0][1] : null;
}
// Cadran commun (rose qui garde le nord au nord, repère et flèche vers la cible) et cases d'informations.
function navDial() {
  return roseSvg('<g id="gtgt"><circle class="tgt" cy="-92" r="6"/></g>', '<g id="garrow"><path class="garrow" d="M0 -52 L27 24 L0 9 L-27 24 Z"/></g>');
}
function navTurn(nav, head, b) {
  if (head != null) {
    // Attributs SVG plutôt que transformations CSS animées : la WebView déformait la flèche (1.66).
    nav.rotG = turnTo(nav.rotG, b - head, 1);
    nav.rotR = turnTo(nav.rotR, -head, 1);
    $('#garrow').setAttribute('transform', `rotate(${nav.rotG})`);
    $('#rose').setAttribute('transform', `rotate(${nav.rotR})`);
  }
  $('#gtgt').setAttribute('transform', `rotate(${b})`);
}
// Temps en mouvement et distance parcourue depuis l'ouverture de la page, pour la vitesse moyenne hors arrêts.
function navSpeed(nav, s) {
  const t = Date.now(), dt = nav.last ? (t - nav.last) / 1000 : 0;
  nav.last = t;
  if (s.v != null && s.v >= 1 && dt > 0 && dt < 10) { nav.mt = (nav.mt || 0) + dt; nav.md = (nav.md || 0) + s.v * dt; }
}
// Mode de déplacement choisi sur l'écran de guidage ou de suivi, gardé d'une fois sur l'autre.
const NAV_MODES = [['pied', 'walk', 'À pied'], ['velo', 'bike', 'À vélo'], ['voiture', 'car', 'En voiture']];
const navMode = () => store.get('navMode', 'pied');
const navModes = () => `<span class="nmodes">${NAV_MODES.map(([m, ic, l]) => `<button class="nmode${m === navMode() ? ' on' : ''}" data-m="${m}" aria-label="${l}">${icon(ic)}</button>`).join('')}</span>`;
function navModeBind(nav) {
  document.querySelectorAll('.nmode').forEach(b => b.onclick = () => {
    store.set('navMode', b.dataset.m);
    document.querySelectorAll('.nmode').forEach(x => x.classList.toggle('on', x === b));
    // La moyenne repart de zéro : celle d'un autre mode ne vaut plus. Les cases se recalculent à la position suivante.
    nav.mt = 0; nav.md = 0; nav.at = 0;
    if (window.Follow) Follow.setMode(b.dataset.m);
  });
}
// Durée restante selon le mode. À pied : temps de marche (DIN 33466). À vélo et en voiture : vitesse moyenne mesurée
// après 2 minutes en mouvement, sinon 15 ou 50 km/h. En voiture à vol d'oiseau, la route est comptée 30 % plus longue.
function navEta(nav, dist, up, down, crow) {
  const m = navMode();
  if (m === 'pied') return walkTime(dist, up, down);
  const avg = nav.mt >= 120 ? nav.md / nav.mt : (m === 'velo' ? 15 : 50) / 3.6;
  return dist * (crow && m === 'voiture' ? 1.3 : 1) / avg * 1000;
}
const navHead = s => s.c != null ? s.c : s.h == null ? null : s.d != null ? s.h + s.d : s.h;
const fmtCap = h => h == null ? '—' : `${deg(h)}° ${DIRS[Math.round(deg(h) / 22.5) % 16]}`;
const navCells = cells => cells.map(([l, v]) => `<div><span>${l}</span><b>${v}</b></div>`).join('');

function renderGoto() {
  const tg = targetFromHash();
  if (!tg) { location.replace('#/points'); return; }
  // Trace déjà en cours : signalée en haut de la page, avec le lieu vers lequel elle a été lancée.
  const st = traceState(), goal = store.get('traceGoal', ''), sameGoal = goal && goal === tg.name;
  const running = st !== 'idle' ? `<div class="notice"><p><b>${st === 'pause' ? 'Trace en pause' : 'Trace en cours'}</b>${goal && !sameGoal ? ' · vers ' + escapeHtml(goal) : ''}</p>
      <div class="actions">${sameGoal ? '' : '<button class="btn solid" id="gnew">Terminer et tracer vers ce lieu</button>'}<a class="btn" href="#/trace">Voir la trace</a></div></div>` : '';
  renderPage('Guidage', `<div class="tool goto">${running}
    <div class="goto-head"><p class="goto-name">${escapeHtml(tg.name)}</p>${navModes()}</div>
    <div class="goto-main"><div class="goto-dial">${navDial()}</div>
    <div class="goto-info"><p class="hdg"><b id="gdist">—</b></p><p class="hsub" id="gdir"></p><p class="hsub" id="gpos"></p>
    <div class="stats gstats" id="gstats"></div>
    <div class="actions"><a class="btn" href="geo:${tg.lat},${tg.lon}?z=16&q=${tg.lat},${tg.lon}(${encodeURIComponent(tg.name)})">Itinéraire CoMaps</a>
    ${st === 'idle' ? '<button class="btn solid" id="gtrace">Démarrer une trace</button>' : ''}</div></div></div></div>`);
  // Démarrer une trace vers cette destination ; si une trace tourne déjà, la terminer (enregistrée) et en démarrer une nouvelle.
  const startToward = () => {
    store.set('traceGoal', tg.name);
    if (Track.start()) setTimeout(renderGoto, 300);
    else window.onTrackPermission = () => { if (Track.start()) setTimeout(renderGoto, 300); };
  };
  if ($('#gtrace')) $('#gtrace').onclick = () => { if (window.Track) startToward(); };
  if ($('#gnew')) $('#gnew').onclick = () => {
    $('#gnew').disabled = true;
    toast(Track.stop(defaultTraceName()) ? 'Trace enregistrée' : 'Aucun point : trace non enregistrée');
    setTimeout(startToward, 400);
  };
  toast('Distance à vol d\x27oiseau');
  const nav = { rotG: null, rotR: null, at: 0 }, climb = climbTracker();
  navModeBind(nav);
  // L'écran reste allumé tant que le guidage est affiché ; stopTools le libère en quittant la page.
  if (window.Device) Device.keepAwake(true);
  onFix = s => {
    if (s.lat == null) { $('#gdist').textContent = s.perm === false ? 'Position non autorisée' : 'Recherche GPS…'; return; }
    const me = { lat: s.lat, lon: s.lon }, d = distM(me, tg), b = bearing(me, tg);
    $('#gdist').textContent = d < 15 ? 'Arrivé' : fmtDist(d);
    // En mouvement : cap de déplacement du GPS (s.c), qui ne dépend ni de la boussole ni de la tenue du téléphone.
    const head = navHead(s);
    $('#gdir').textContent = `Direction ${Math.round(b)}° ${DIRS[Math.round(b / 22.5) % 16]}${head != null ? ` · cap ${fmtCap(head)}${s.c != null ? ' (GPS)' : ''}` : ''}`;
    $('#gpos').textContent = `${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}${s.acc ? ` · ± ${Math.round(s.acc)} m` : ''}`;
    navTurn(nav, head, b);
    navSpeed(nav, s);
    climb.push(s);
    const now = Date.now();
    if (now - nav.at < 1000) return;
    nav.at = now;
    // Dénivelé jusqu'à la destination, quand son altitude est connue (départ ou arrivée d'une trace).
    const dz = tg.alt != null && s.alt != null ? tg.alt - s.alt : null;
    const eta = d < 15 ? null : navEta(nav, d, Math.max(0, dz || 0), Math.max(0, -(dz || 0)), true);
    $('#gstats').innerHTML = navCells([
      ['Vitesse', s.v != null ? `${Math.round(s.v * 3.6)} km/h` : '—'],
      ['Arrivée', eta ? fmtTime(new Date(now + eta)) : '—'],
      ['Durée', eta ? fmtDur(eta) : '—'],
      ['D+', `${Math.round(climb.gain()[0])} m`],
      ['D−', `${Math.round(climb.gain()[1])} m`],
      ['Altitude', s.alt != null ? `${Math.round(s.alt)} m` : '—'],
      ['Montée', fmtRate(climb.rate())],
      ['Pente', fmtSlope(climb.slope())],
      sunCell(now, s.lat, s.lon),
    ]);
  };
  if (window.Offline) Offline.start();
}

// ----- Suivre la trace -----
// Refaire le chemin d'une trace enregistrée, dans un sens ou dans l'autre. La flèche vise un point du chemin
// un peu devant soi (30 m à pied, 50 m à vélo, 80 m en voiture) ; hors de la trace, elle ramène au point le plus proche.
// Les alertes (sortie et retour sur la trace, kilomètres, arrivée) viennent de FollowService.java, écran éteint compris.
// Limite de sortie selon le mode : en voiture, les points de la trace sont plus espacés.
const offLimit = (m, acc) => ({ pied: 40, velo: 60, voiture: 100 }[m]) + Math.max(0, (acc || 0) - 10);
function followShape(R) {
  if (R.pts.length < 2) return { svg: '', proj: () => [0, 0] };
  const lat0 = R.pts[0].lat * RAD, xy = p => [p.lon * Math.cos(lat0), -p.lat];
  const all = R.pts.map(xy), xs = all.map(a => a[0]), ys = all.map(a => a[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const k = 160 / Math.max(maxX - minX, maxY - minY, 1e-6), ox = (200 - (maxX - minX) * k) / 2, oy = (200 - (maxY - minY) * k) / 2;
  const proj = p => { const [x, y] = xy(p); return [ox + (x - minX) * k, oy + (y - minY) * k]; };
  const [sx, sy] = proj(R.pts[0]), [ex, ey] = proj(R.pts[R.pts.length - 1]);
  return { proj, svg: `<svg class="fshape" viewBox="0 0 200 200"><polyline class="ftrk" points="${R.pts.map(p => proj(p).map(v => v.toFixed(1)).join(',')).join(' ')}"/>
    <circle class="st" cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="5"/><circle class="en" cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="5"/>
    <circle id="fme" class="fme" r="6" cx="-20" cy="-20"/><path class="north" d="M188 6 l5 12 h-10z"/></svg>` };
}
function renderFollow() {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  // Ouverture depuis la notification du suivi (#/suivre seul) : la trace suivie est gardée dans « follow ».
  const fol = store.get('follow', null);
  if (!q.get('t') && fol) { location.replace(`#/suivre?t=${fol.t}${fol.r ? '&r=1' : ''}`); return; }
  const t = traces().find(x => x.id === q.get('t')), rev = q.get('r') === '1';
  if (!t || !window.Track) { location.replace('#/trace'); return; }
  const R = routeOf(t.id, rev);
  if (R.pts.length < 2) { location.replace(`#/trace?id=${t.id}`); return; }
  const shape = followShape(R), st = traceState();
  renderPage('Suivre la trace', `<div class="tool goto follow">
    <div class="goto-head"><p class="goto-name">${escapeHtml(traceName(t))}${rev ? ' · sens inverse' : ''}</p>${navModes()}</div>
    <div class="goto-main"><div class="goto-dial" id="fdial">${navDial()}${shape.svg}</div>
    <div class="goto-info"><p class="foff" id="foff" hidden></p><p class="hdg"><b id="gdist">—</b></p><p class="hsub" id="gdir"></p><p class="hsub" id="gpos"></p>
    <div class="stats gstats" id="gstats"></div>
    ${carteAny() ? `<a class="btn wide" href="#/map?trace=${t.id}">Voir sur la carte</a>` : ''}<div class="actions"><button class="btn" id="fstop">Arrêter le suivi</button>${st === 'idle' ? '<button class="btn solid" id="ftrace">Enregistrer le trajet</button>' : '<a class="btn" href="#/trace">Voir la trace</a>'}</div></div></div></div>`);
  // Un appui sur le cadran montre la forme de la trace avec sa position, un autre revient à la rose.
  $('#fdial').onclick = () => $('#fdial').classList.toggle('shape-on');
  store.set('follow', { t: t.id, r: rev ? 1 : 0 });
  if (window.Follow) Follow.setMode(navMode());
  if (window.Follow) Follow.start(JSON.stringify(R.pts.map(p => [+p.lat.toFixed(6), +p.lon.toFixed(6)])), traceName(t) + (rev ? ' (sens inverse)' : ''));
  $('#fstop').onclick = () => {
    if (window.Follow) Follow.stop();
    store.set('follow', null);
    // La fiche remplace la page de suivi dans l'historique : le retour arrière ne relance pas le suivi (1.75).
    location.replace(`#/trace?id=${t.id}`);
  };
  if ($('#ftrace')) $('#ftrace').onclick = () => {
    store.set('traceGoal', traceName(t));
    if (Track.start()) setTimeout(renderFollow, 300);
    else window.onTrackPermission = () => { if (Track.start()) setTimeout(renderFollow, 300); };
  };
  const nav = { rotG: null, rotR: null, at: 0 }, climb = climbTracker();
  navModeBind(nav);
  // L'écran reste allumé tant que le guidage est affiché ; stopTools le libère en quittant la page.
  if (window.Device) Device.keepAwake(true);
  let along = null, off = false;
  onFix = s => {
    if (s.lat == null) { $('#gdist').textContent = s.perm === false ? 'Position non autorisée' : 'Recherche GPS…'; return; }
    const me = { lat: s.lat, lon: s.lon };
    navSpeed(nav, s);
    climb.push(s);
    const pr = routeProject(R, me, along), lim = offLimit(navMode(), s.acc);
    along = pr.along;
    // Hystérésis : on sort au-delà de la limite, on revient en deçà de 60 % de la limite.
    off = off ? pr.d > lim * 0.6 : pr.d > lim;
    const target = off ? routeAt(R, along) : routeAt(R, Math.min(R.total, along + { pied: 30, velo: 50, voiture: 80 }[navMode()]));
    const head = navHead(s), b = bearing(me, target), left = Math.max(0, R.total - along);
    navTurn(nav, head, b);
    $('#foff').hidden = !off;
    if (off) $('#foff').textContent = `Hors de la trace · ${fmtDist(pr.d)}`;
    $('#gdist').textContent = left < 20 ? 'Arrivé' : fmtDist(left);
    $('#gdir').textContent = `Km ${num(along / 1000, 1)} sur ${num(R.total / 1000, 1)}`;
    $('#gpos').textContent = `${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}${s.acc ? ` · ± ${Math.round(s.acc)} m` : ''}`;
    const [x, y] = shape.proj(me), fme = $('#fme');
    if (fme) { fme.setAttribute('cx', x.toFixed(1)); fme.setAttribute('cy', y.toFixed(1)); }
    const now = Date.now();
    if (now - nav.at < 1000) return;
    nav.at = now;
    const [up, down] = profileUpDown(R.prof.filter(([c]) => c >= along), R.thr);
    if (R.prof.length) $('#gdir').textContent += ` · reste +${Math.round(up)} −${Math.round(down)} m`;
    const eta = left < 20 ? null : navEta(nav, left, up, down, false);
    $('#gstats').innerHTML = navCells([
      ['Vitesse', s.v != null ? `${Math.round(s.v * 3.6)} km/h` : '—'],
      ['Arrivée', eta ? fmtTime(new Date(now + eta)) : '—'],
      ['Durée', eta ? fmtDur(eta) : '—'],
      ['D+', `${Math.round(climb.gain()[0])} m`],
      ['D−', `${Math.round(climb.gain()[1])} m`],
      ['Altitude', s.alt != null ? `${Math.round(s.alt)} m` : '—'],
      ['Montée', fmtRate(climb.rate())],
      ['Pente', fmtSlope(climb.slope())],
      sunCell(now, s.lat, s.lon),
    ]);
  };
  if (window.Offline) Offline.start();
}

// ----- Capteurs : sonomètre, luxmètre, veille sonore (Mesures.java) -----
// Niveaux sonores : repères d'usage courant ; durée sans protection d'après le Code du travail (85 dB(A) sur 8 heures)
// et la règle des 3 dB (3 dB de plus : durée divisée par deux). Valeurs indicatives : le micro n'est pas étalonné.
const SOUND_LEVELS = [[30, 'Très calme'], [50, 'Calme'], [65, 'Conversation'], [80, 'Bruyant'], [85, 'Fatigant'], [100, 'Dangereux pour l\x27audition'], [120, 'Très dangereux'], [999, 'Seuil de douleur']];
const soundLabel = db => SOUND_LEVELS.find(([m]) => db < m)[1];
function soundSafe(db) {
  if (db < 80) return 'Sans limite';
  if (db < 85) return 'Plus de 8 h';
  const min = 480 / Math.pow(2, (db - 85) / 3);
  return min >= 60 ? `${num(min / 60, min >= 120 ? 0 : 1)} h` : min >= 1 ? `${Math.round(min)} min` : 'Moins d\x27une minute';
}
// Démarre la mesure du son ; demande l'autorisation du micro s'il le faut, puis relance la page.
function soundStart(again) {
  if (!window.Mesures) { if ($('#sstate')) $('#sstate').textContent = 'Micro indisponible'; return false; }
  const r = Mesures.sound(true);
  if (r === 'ask') window.onMicPermission = ok => { if (ok) again(); else if ($('#sstate')) $('#sstate').textContent = 'Micro non autorisé'; };
  return r === 'ok';
}
// Sonomètre et veille sonore (même page, même micro). Veille : alarme (vibration et bip) quand le bruit dépasse le seuil.
function renderSound() {
  let thr = store.get('watchThr', 60), watchOn = false, log = [];
  renderPage('Sonomètre', `<div class="tool"><p class="hdg"><b id="sdb">—</b> dB</p><p class="hsub" id="sstate">Mesure indicative</p>
    <div class="stats gstats"><div><span>Maximum</span><b id="smax">—</b></div><div><span>Moyenne</span><b id="savg">—</b></div><div><span>Sans protection</span><b id="ssafe">—</b></div></div>
    <div class="actions"><button class="btn" id="sreset">Remettre à zéro</button></div>
    <h2 class="wx-h">Veille sonore</h2>
    <div class="chips">${[50, 60, 70, 80].map(v => `<button class="chip${v === thr ? ' on' : ''}" data-thr="${v}">${v} dB</button>`).join('')}</div>
    <div class="actions"><button class="btn solid wide" id="wgo">Activer</button></div>
    <div class="plist" id="wlog" hidden></div></div>`);
  let max = 0, sum = 0, n = 0, sm = null, over = 0, quiet = 0;
  // Remise à zéro visible tout de suite (avant, l'écran gardait les anciennes valeurs jusqu'à la mesure suivante).
  $('#sreset').onclick = () => {
    max = 0; sum = 0; n = 0;
    ['#smax', '#savg', '#ssafe'].forEach(s => { $(s).textContent = '—'; });
    announce('Remis à zéro');
  };
  document.querySelectorAll('[data-thr]').forEach(b => b.onclick = () => {
    thr = +b.dataset.thr; store.set('watchThr', thr);
    document.querySelectorAll('[data-thr]').forEach(x => x.classList.toggle('on', x === b));
  });
  // L'écran reste allumé pendant la veille : elle s'arrête en quittant la page.
  $('#wgo').onclick = () => {
    watchOn = !watchOn; over = 0;
    $('#wgo').textContent = watchOn ? 'Arrêter' : 'Activer';
    if (window.Device) Device.keepAwake(watchOn);
  };
  window.onSound = db => {
    if (!$('#sdb')) return;
    if (db == null) { $('#sstate').textContent = 'Micro indisponible'; return; }
    sm = sm == null ? db : sm * 0.6 + db * 0.4;
    max = Math.max(max, db); sum += Math.pow(10, db / 10); n++;
    const avg = 10 * Math.log10(sum / n);
    $('#sdb').textContent = Math.round(sm);
    $('#sstate').textContent = soundLabel(sm);
    $('#smax').textContent = `${Math.round(max)} dB`;
    $('#savg').textContent = `${Math.round(avg)} dB`;
    $('#ssafe').textContent = soundSafe(avg);
    if (!watchOn || Date.now() < quiet) return;
    // Deux mesures de suite au-dessus du seuil (0,4 seconde), puis 5 secondes sans nouvelle alarme.
    over = db >= thr ? over + 1 : 0;
    if (over < 2) return;
    over = 0; quiet = Date.now() + 5000;
    log = [[Date.now(), db], ...log].slice(0, 20);
    Mesures.alarm();
    $('#wlog').hidden = false;
    $('#wlog').innerHTML = log.map(([t, d]) => `<div class="prow"><span>${fmtTime(new Date(t))}</span><small>${Math.round(d)} dB</small></div>`).join('');
  };
  soundStart(renderSound);
}
const LUX_LEVELS = [[1, 'Nuit'], [50, 'Pénombre'], [500, 'Intérieur éclairé'], [2000, 'Très éclairé, ou ciel très sombre'], [20000, 'Jour, ciel couvert'], [50000, 'Plein jour'], [1e9, 'Plein soleil']];
const fmtLux = v => v >= 10000 ? `${Math.round(v / 1000)} 000` : `${Math.round(v)}`;
function renderLux() {
  renderPage('Luxmètre', `<div class="tool"><p class="hdg"><b id="lux">—</b> lux</p><p class="hsub" id="lstate"></p>
    <div class="stats gstats"><div><span>Maximum</span><b id="lmax">—</b></div><div><span>Par rapport au maximum</span><b id="lpct">—</b></div></div>
    <div class="actions"><button class="btn" id="lreset">Remettre à zéro</button></div></div>`);
  let max = 0, last = null;
  // Le capteur ne donne une valeur que quand la lumière change : la remise à zéro repart de la dernière valeur lue
  // et met l'écran à jour tout de suite.
  $('#lreset').onclick = () => { max = 0; if (last != null) window.onLux(last); else { $('#lmax').textContent = '—'; $('#lpct').textContent = '—'; } announce('Remis à zéro'); };
  window.onLux = v => {
    if (!$('#lux')) return;
    last = v;
    max = Math.max(max, v);
    $('#lux').textContent = fmtLux(v);
    $('#lstate').textContent = LUX_LEVELS.find(([m]) => v < m)[1];
    $('#lmax').textContent = `${fmtLux(max)} lux`;
    $('#lpct').textContent = max ? `${Math.round(v / max * 100)} %` : '—';
  };
  if (!window.Mesures || !Mesures.light(true)) $('#lstate').textContent = 'Capteur de luminosité indisponible';
}
// ----- Carburants : stations autour de moi, prix du flux du ministère (carbuPrix, donnees.js) -----
// Une ligne : [lat, lon, gazole, E10, SP95, SP98, id, ville, adresse, ruptures, date gazole, date E10, date SP95, date SP98].
const FUELS = [['Gazole', 2, 10], ['E10', 3, 11], ['SP95', 4, 12], ['SP98', 5, 13]];
// Code couleur des carburants (2.0), comme les pistolets à la pompe : gazole jaune, essences en verts (style.css, --fuel-*).
const FUEL_KEYS = { Gazole: 'gz', E10: 'e10', SP95: 'sp95', SP98: 'sp98' };
const fuelDot = l => `<i class="fdot f-${FUEL_KEYS[l] || 'gz'}" aria-hidden="true"></i>`;
const FUEL_MAX_AGE = 15 * 864e5;
const fuelFavs = () => store.get('carbuFav', []);
function fuelDownload() {
  const from = dataPos();
  if (!from || DATA_BUSY.carburants) return false;
  DATA_BUSY.carburants = true;
  dataFetch('carburants', [['o_carbu.csv', CARBU_URL]], r => {
    const ok = dataOk(r, 'o_carbu.csv');
    if (ok) carbuNear(from);
    dataDone('carburants', ok, ok ? 'À jour' : 'Pas de connexion');
  });
  return true;
}
// Stations du dernier téléchargement, avec leur nom (OpenStreetMap si la station y est, sinon la ville) et leur distance.
function fuelStations(from) {
  const data = store.get('carbuPrix', null);
  if (!data || !from) return [];
  const osm = nearby('amenity=fuel', from);
  return data.list.map(r => {
    const o = osm.find(x => distM(x, { lat: r[0], lon: r[1] }) < 150);
    return { r, lat: r[0], lon: r[1], d: distM(from, { lat: r[0], lon: r[1] }), id: String(r[6]), name: (o && (o.brand || o.name)) || r[7] || 'Station-service' };
  });
}
const fuelChosen = () => FUELS[store.get('carbuFuel', 0)];
const fuelOut = (x, fuel) => (x.r[9] || '').includes(fuel[0]);
const fuelOk = (x, fuel) => x.r[fuel[1]] > 0 && !fuelOut(x, fuel) && Date.now() - (x.r[fuel[2]] || 0) <= FUEL_MAX_AGE;
// La plus proche et la moins chère qui ont le carburant choisi, à moins de 15 km (Observatoire).
function fuelBest(from) {
  const fuel = fuelChosen(), ok = fuelStations(from).filter(x => x.d <= 15000 && fuelOk(x, fuel));
  return { fuel, near: ok.slice().sort((a, b) => a.d - b.d)[0], cheap: ok.slice().sort((a, b) => a.r[fuel[1]] - b.r[fuel[1]] || a.d - b.d)[0] };
}
function renderFuel(tab) {
  const data = store.get('carbuPrix', null), from = dataPos();
  const fuel = fuelChosen(), favs = fuelFavs();
  const now = Date.now();
  let list = fuelStations(from);
  const price = x => x.r[fuel[1]] || 0;
  const usable = x => fuelOk(x, fuel);
  // État local : stations à moins de 15 km qui vendent ce carburant, et combien n'en ont plus ; couleur du niveau de l'Observatoire.
  const around = list.filter(x => x.d <= 15000 && (price(x) > 0 || fuelOut(x, fuel))), without = around.filter(x => fuelOut(x, fuel)).length;
  const obs = store.get('obs', null), lv = obs ? (obsLevels(obs).carbu || [null])[0] : null;
  const state = around.length ? `<a class="alert ${lvlClass(lv)}" href="#/observatoire?d=carbu">${icon('fuel')}<span>${lv == null ? '' : `<b>${lvlText(lv)}</b>`}<small>${without} station${without > 1 ? 's' : ''} sur ${around.length} sans ${fuel[0] === 'Gazole' ? 'gazole' : fuel[0]} autour de moi</small></span></a>` : '';
  // Listes courtes : les 10 plus proches ; les 10 moins chères à moins de 15 km (30 km s'il y en a moins de 3).
  if (tab === 'prix') {
    const ok = list.filter(usable), near = ok.filter(x => x.d <= 15000);
    list = (near.length >= 3 ? near : ok).sort((a, b) => price(a) - price(b) || a.d - b.d).slice(0, 10);
  }
  else list = (tab === 'fav' ? list.filter(x => favs.includes(x.id)) : list).sort((a, b) => a.d - b.d).slice(0, tab === 'fav' ? 999 : 10)
    // Parmi celles affichées, les stations en rupture de ce carburant passent à la fin.
    .sort((a, b) => fuelOut(a, fuel) - fuelOut(b, fuel));
  const row = (x, i) => {
    const when = x.r[fuel[2]] ? new Date(x.r[fuel[2]]).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '';
    const out = x.r[9] ? `Rupture : ${x.r[9].replace(/;/g, ', ')}` : '';
    return `<div class="prow2"><button class="prow place" data-i="${i}"><span><b>${escapeHtml(x.name)}</b><small>${escapeHtml([x.r[8], x.r[7]].filter(Boolean).join(', '))}</small>
      ${out || when ? `<small>${escapeHtml([out, when ? `${fuel[0]} : prix du ${when}` : ''].filter(Boolean).join(' · '))}</small>` : ''}</span>
      <span class="pd">${fuelOut(x, fuel) ? '<b class="rupt">Rupture</b>' : `<b>${price(x) ? `${fuelDot(fuel[0])}${num(price(x), 3)} €` : '—'}</b>`}<small>${fmtDist(x.d)} ${dDir(from, x)}</small></span></button>
      <button class="pmap pfav" data-fav="${x.id}" aria-label="${favs.includes(x.id) ? 'Retirer des favorites' : 'Ajouter aux favorites'}">${icon(favs.includes(x.id) ? 'star-on' : 'star')}</button></div>`;
  };
  renderPage('Carburants', `<div class="notes fuel">${state}
    <div class="fuel-h"><h2 class="wx-h">Mon carburant</h2>${dataButton('carburants', data, 'Télécharger les prix')}</div>
    <div class="seg">${FUELS.map(([l], i) => `<button class="${FUELS[i] === fuel ? 'on' : ''}" data-fuel="${i}">${fuelDot(l)}${l}</button>`).join('')}</div>
    ${list.length ? `<div class="plist places pfuel">${list.map(row).join('')}</div>` : empty(!data ? 'Aucun prix téléchargé. Actualisez quand vous avez internet.' : tab === 'fav' ? 'Aucune station favorite. Touchez l’étoile d’une station pour l’ajouter.' : 'Aucune station ne vend ce carburant près de vous. Essayez un autre carburant.')}
    ${data ? `<p class="attrib">${dataWhen(data.at)} · À vol d\x27oiseau · prix-carburants.gouv.fr</p>` : ''}</div>`);
  dataBind(fuelDownload);
  document.querySelectorAll('[data-fuel]').forEach(b => b.onclick = () => { store.set('carbuFuel', +b.dataset.fuel); renderFuel(tab); });
  document.querySelectorAll('.prow2 .place').forEach(b => b.onclick = () => { const x = list[+b.dataset.i]; goToward(x.name, x.lat, x.lon); });
  document.querySelectorAll('[data-fav]').forEach(b => b.onclick = () => {
    const f = fuelFavs(), id = b.dataset.fav;
    store.set('carbuFav', f.includes(id) ? f.filter(x => x !== id) : [...f, id]);
    if (tab === 'fav') renderFuel(tab); else { b.innerHTML = icon(f.includes(id) ? 'star' : 'star-on'); b.setAttribute('aria-label', f.includes(id) ? 'Ajouter aux favorites' : 'Retirer des favorites'); }
  });
  mapFix(() => { if (location.hash.startsWith('#/carburants')) renderFuel(tab); });
}

// Petit message temporaire en bas de l'écran.
function toast(text) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.append(t);
  announce(text);
  setTimeout(() => t.classList.add('out'), 5500);
  setTimeout(() => t.remove(), 6000);
}

// ----- Réseau -----
// Météo (ma position et villes favorites), taux de change, aide GPS et position, lieux, outils d'Autour de moi,
// recherche de mise à jour. Chaque ligne se lance seule ; les téléchargements continuent si l'on change de page,
// et l'état des lignes est gardé : en revenant, on retrouve l'avancement, sans tout relancer.
// Version F-Droid (Distribution.java) : F-Droid livre les mises à jour, Offline ne les cherche pas.
const FDROID = !!(window.Systeme && Systeme.fdroid && Systeme.fdroid());
const REFRESH = [['meteo', 'Météo de ma position'], ['villes', 'Météo des villes favorites'], ['taux', 'Taux de change'], ['gps', 'GPS'], ['lieux', 'Lieux'],
  ['risques', 'Risques'], ['antennes', 'Antennes'], ['observatoire', 'Veille nationale'], ['carburants', 'Prix des carburants'], ['cartes', 'Cartes'], ['langues', 'Langues'], ['maj', 'Version d\'Offline']].filter(([k]) => !FDROID || k !== 'maj');
// Affichage en deux groupes : ce qui attend la position GPS (et Internet), puis ce qui n'a besoin que d'Internet.
const REFRESH_GROUPS = [['GPS', 'gps', ['gps', 'meteo', 'lieux', 'risques', 'antennes']], ['Internet', 'net', ['villes', 'taux', 'observatoire', 'carburants', 'cartes', 'langues', ...(FDROID ? [] : ['maj'])]]];
// { ligne: null (en cours) ou { ok, text } } pour la dernière actualisation de cette ouverture d'Offline.
let refreshing = null;
// Attente d'une position GPS fraîche pour Réseau, quelle que soit la page ouverte.
let refreshFix = null;
const GPS_PAGES = ['/map', '/urgence', '/boussole', '/vitesse', '/soleil', '/ciel', '/eau', '/niveau', '/satellites', '/aller', '/suivre', '/points', '/mesure', '/actualiser'];
// Date de la dernière réussite de chaque ligne ; avant la première, la date des données déjà gardées.
function lastSync(k) {
  const t = store.get('syncOk', {})[k];
  if (t) return t;
  try {
    if (k === 'meteo' && window.Meteo) return (JSON.parse(Meteo.load() || 'null') || {}).at;
    if (k === 'lieux') return (placesMeta() || {}).at;
    if (k === 'carburants') return (store.get('carbuPrix', null) || {}).at;
    if (DATA_STORE[k]) return (store.get(DATA_STORE[k], null) || {}).at;
  } catch {}
  return null;
}
// Ce qu'attend une ligne avant de pouvoir télécharger : 'net' (connexion Internet) ou 'gps' (position).
const refreshWait = {};
const RICON = {
  net: '<svg viewBox="0 0 24 24"><path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.6 16a5 5 0 0 1 6.8 0"/><circle cx="12" cy="19.3" r="1.2" fill="currentColor"/></svg>',
  gps: '<svg viewBox="0 0 24 24"><path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.3"/></svg>',
  run: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/></svg>',
};
const locationOn = () => !window.Offline || !Offline.locationOn || Offline.locationOn();
function refreshRow(k) {
  syncIcon();
  bootUpdate();
  const row = document.querySelector(`[data-r="${k}"]`);
  refreshBtn();
  if (!row) return;
  // Aucune actualisation lancée depuis l'ouverture de l'app : la ligne montre seulement la dernière réussite.
  if (!refreshing) {
    const t = lastSync(k), last = row.querySelector('.rlast');
    row.className = 'rrow idle';
    row.querySelector('.rmark').innerHTML = icon(t ? 'check' : 'minus');
    row.querySelector('.rst').textContent = t ? dataWhen(t) : 'Jamais actualisé';
    if (last) last.textContent = t ? ago(Date.now() - t) : '';
    return;
  }
  const st = refreshing[k], wait = st ? null : refreshWait[k];
  const locOff = wait === 'gps' && !locationOn();
  row.className = 'rrow' + (st ? (st.ok ? ' ok' : ' ko') : wait ? ' wait' : ' run');
  const t0 = lastSync(k);
  // Sans réseau : la date de la dernière réussite (l'icône Wi-Fi dit déjà qu'on attend Internet).
  row.querySelector('.rst').textContent = st ? st.text
    : wait === 'net' ? (t0 ? dataWhen(t0) : 'Jamais actualisé')
    : locOff ? 'Localisation désactivée'
    : wait === 'gps' ? (k === 'gps' ? 'Recherche de la position…' : 'En attente de la position GPS')
    : 'Téléchargement…';
  const mark = row.querySelector('.rmark');
  if (st) mark.innerHTML = icon(st.ok ? 'check' : 'sync');
  else mark.innerHTML = RICON[wait || 'run'];
  const t = lastSync(k), last = row.querySelector('.rlast');
  // Dernière réussite, en court (« il y a 2 min »), la date complète en info-bulle.
  if (last) { last.textContent = t ? ago(Date.now() - t) : ''; last.title = t ? `Dernière réussite : ${dataWhen(t)}` : ''; }
  // Barre : grise et immobile pendant une attente, animée pendant le téléchargement (détaillée pour Autour de moi).
  const prog = row.querySelector('.rprog');
  if (prog) prog.innerHTML = st ? '' : wait ? (locOff && k === 'gps' ? '<button class="btn rloc">Activer la localisation</button>' : '<div class="prog idle"></div>')
    : dataProgHtml(k) || '<div class="prog"></div>';
  const b = row.querySelector('.rloc');
  if (b) b.onclick = e => { e.stopPropagation(); Offline.openLocationSettings(); };
}
// Couleur de ⟳ (1.76) : verte si tout est à jour (moins de 7 jours, dernier essai réussi), rouge si plus rien ne l'est,
// orange entre les deux. Le GPS n'est pas une donnée synchronisée, et une ligne sans objet (aucune ville favorite) ne compte pas.
function syncIcon() {
  const keys = REFRESH.map(([k]) => k).filter(k => k !== 'gps' && !(k === 'villes' && !cities().length) && !(k === 'cartes' && !carteAny()) && !(k === 'langues' && !tradAny())), now = Date.now();
  const fresh = k => { const t = lastSync(k); return !!t && now - t <= 7 * 864e5; };
  const failed = k => refreshing && refreshing[k] && !refreshing[k].ok;
  const good = keys.filter(k => fresh(k) && !failed(k)).length;
  const st = good === keys.length ? 'ok' : keys.some(fresh) ? 'part' : 'bad';
  stSync = st;
  renderState();
}
function refreshMark(k, ok, text) {
  if (ok && !/^(Déjà|Aucune)/.test(text)) store.set('syncOk', { ...store.get('syncOk', {}), [k]: Date.now() });
  syncIcon();
  if (!refreshing || !(k in refreshing)) return;
  delete refreshWait[k];
  refreshing[k] = { ok, text };
  refreshRow(k);
}
function refreshSet(k, wait) {
  if (!refreshing) return;
  refreshing[k] = null;
  if (wait) refreshWait[k] = wait; else delete refreshWait[k];
  refreshRow(k);
}
const refreshNet = () => window.Maint ? Maint.online() : navigator.onLine;
// Lance une ligne, seule. Sans réseau, elle attend la connexion et part d'elle-même à son retour.
function refreshStart(k) {
  const net = refreshNet();
  refreshSet(k, null);
  if (k === 'gps') return refreshGps(true);
  if (k === 'villes' && !cities().length) return refreshMark(k, true, 'Aucune ville favorite');
  // Lieux et risques, lourds à télécharger : en automatique, seulement s'ils datent de plus de 6 h.
  if (refreshAuto && (k === 'lieux' || k === 'risques' || k === 'antennes') && Date.now() - (lastSync(k) || 0) < 6 * 3600e3) return refreshMark(k, true, 'Déjà à jour');
  if (!net) return refreshSet(k, 'net');
  if (k === 'meteo') {
    if (!window.Meteo) return refreshMark(k, false, 'Indisponible');
    // Localisation coupée : la météo de ma position attend la position, comme Lieux, Risques et Ressources.
    if (locationOn()) return Meteo.refresh();
    refreshGps(false);
    if (!refreshFix) return Meteo.refresh();
    refreshFix.wait.add(k);
    return refreshSet(k, 'gps');
  }
  if (k === 'cartes') return carteSync();
  if (k === 'langues') return tradSync();
  if (k === 'villes') { const cs = cities(); return Meteo.many('cities', cs.map(c => c.lat).join(','), cs.map(c => c.lon).join(',')); }
  if (k === 'taux') return window.Rates ? Rates.refresh() : refreshMark(k, false, 'Indisponible');
  if (k === 'maj') return window.Maint ? (refreshAuto && Maint.checkUpdateAuto ? Maint.checkUpdateAuto() : Maint.checkUpdate()) : refreshMark(k, false, 'Indisponible');
  if (k === 'lieux' ? !window.Lieux : !window.Donnees) return refreshMark(k, false, 'Indisponible');
  // Prix des carburants : le fichier vient avec l'Observatoire s'il est en cours (obsProcess marque alors la ligne).
  if (k === 'carburants') { if (!DATA_BUSY.observatoire && !fuelDownload()) refreshMark(k, false, 'Position inconnue'); return; }
  if (k === 'observatoire') { if (!obsDownload()) refreshMark(k, true, 'Déjà en cours'); return; }
  // Lieux, Risques et Ressources : autour d'une position fraîche.
  refreshGps(false);
  if (!refreshFix) return;
  refreshFix.wait.add(k);
  refreshSet(k, 'gps');
}
// GPS : données d'aide (réseau nécessaire), puis une position fraîche (sans réseau), 45 secondes au plus.
// Localisation coupée : l'attente dure jusqu'à son activation (bouton « Activer la localisation »).
function refreshGps(aid) {
  if (aid && refreshNet() && window.Maint && Maint.refreshGps() && refreshFix) refreshFix.aid = true;
  if (refreshFix) { if (refreshing && refreshing.gps === null) refreshSet('gps', 'gps'); return; }
  if (!window.Offline) { refreshMark('gps', false, 'Indisponible'); return; }
  refreshFix = { wait: new Set(), aid: aid && refreshNet() && window.Maint ? Maint.refreshGps() : false };
  if (refreshing && refreshing.gps === null) refreshSet('gps', 'gps');
  refreshGpsGo();
}
function refreshGpsGo() {
  if (!refreshFix || refreshFix.timer || !locationOn()) return gpsIcon();
  refreshFix.timer = setTimeout(() => refreshFixDone(null), 45000);
  Offline.start();
  gpsIcon();
}
function refreshFixDone(s) {
  const f = refreshFix;
  if (!f) return;
  refreshFix = null;
  clearTimeout(f.timer);
  const aid = f.aid ? 'Données d\'aide demandées · ' : '';
  if (s) {
    lastFix = { lat: s.lat, lon: s.lon };
    if (refreshing && refreshing.gps === null) refreshMark('gps', true, `${aid}position à ± ${Math.round(s.acc || 0)} m`);
  } else if (refreshing && refreshing.gps === null) refreshMark('gps', false, `${aid}pas de position (ciel dégagé conseillé)`);
  for (const k of f.wait) {
    refreshSet(k, null);
    if (k === 'meteo') { Meteo.refresh(); continue; }
    if (k === 'lieux') { if (!s) refreshMark(k, false, 'Position inconnue'); else if (!placesDownload()) refreshMark(k, true, 'Déjà en cours'); continue; }
    // Sans position fraîche, Risques et Ressources partent de la dernière position connue.
    const busy = DATA_BUSY[k];
    if (!(k === 'risques' ? risqDownload() : k === 'antennes' ? antDownload() : resDownload())) refreshMark(k, !!busy, busy ? 'Déjà en cours' : 'Position inconnue');
  }
  const path = location.hash.replace(/^#/, '').split('?')[0];
  if (!GPS_PAGES.includes(path) && window.Offline) Offline.stop();
  gpsIcon();
}
// Position reçue (appelé par onSensors avant la page ouverte).
function refreshOnFix(s) {
  if (s.lat != null && !(s.t && Date.now() - s.t > 120000)) {
    const was = gpsFixAt;
    gpsFixAt = Date.now();
    if (Date.now() - was > 60000) gpsIcon();
    if (refreshFix) refreshFixDone(s);
  }
}
// Retour dans Offline (par exemple depuis le réglage de la localisation) : l'attente du GPS reprend.
function refreshResume() {
  gpsIcon();
  if (refreshFix) { refreshGpsGo(); if (refreshing) Object.keys(refreshWait).forEach(refreshRow); }
}
// ----- Icône GPS de la barre du haut -----
// Verte : localisation active (pleine si une position vient d'arriver) ; orange : recherche en cours ;
// grise et barrée : localisation coupée ou non autorisée (un appui ouvre le réglage).
let gpsFixAt = 0;
function gpsIcon() {
  const on = locationOn();
  if (on && locWas === false) setTimeout(autoRefresh, 0);
  locWas = on;
  const path = location.hash.replace(/^#/, '').split('?')[0];
  const searching = (refreshFix && refreshFix.timer) || GPS_PAGES.includes(path) && path !== '/actualiser';
  const st = !on ? 'off' : Date.now() - gpsFixAt < 120000 ? 'ok' : searching ? 'search' : 'idle';
  stGps = st;
  renderState();
}

// Bouton « Tout actualiser » : grisé tant qu'une actualisation est en cours.
let refreshAuto = false;
function refreshBtn() {
  const b = $('#netgo');
  if (!b) return;
  const running = refreshing && REFRESH.some(([k]) => refreshing[k] === null);
  // Fin d'une synchronisation : bilan annoncé une fois.
  if (b.disabled && !running && refreshing) {
    const res = Object.values(refreshing).filter(Boolean), ko = res.filter(r => !r.ok).length;
    announce(ko ? `Synchronisation terminée, ${ko} échec${ko > 1 ? 's' : ''}` : 'Synchronisation terminée');
  }
  b.disabled = !!running;
  b.textContent = running ? 'Synchronisation…' : 'Synchroniser';
}
function refreshAll(auto = false) {
  refreshAuto = auto;
  refreshing = Object.fromEntries(REFRESH.map(([k]) => [k, null]));
  Object.keys(refreshWait).forEach(k => delete refreshWait[k]);
  REFRESH.forEach(([k]) => refreshStart(k));
}
// La page montre l'état ; rien ne part sans un appui sur « Tout actualiser » (ou en tirant la page vers le bas).
function renderRefresh(force) {
  if (/[?&]go=1/.test(location.hash)) history.replaceState(null, '', '#/actualiser');
  const label = Object.fromEntries(REFRESH);
  const row = k => `<div class="rrow" data-r="${k}"><i class="rmark">…</i><div class="rtxt"><div class="rl1"><b>${label[k]}</b><small class="rlast"></small></div><small class="rst">En cours…</small><div class="rprog"></div></div></div>`;
  renderPage('Synchronisation', `<div class="notes"><button class="btn solid wide" id="netgo">Tout actualiser</button>${REFRESH_GROUPS.map(([title, ic, keys]) =>
    `<h2 class="wx-h rgroup">${RICON[ic]}${title}</h2>${keys.filter(k => (k !== 'cartes' || carteAny()) && (k !== 'langues' || tradAny())).map(row).join('')}`).join('')}</div>`);
  // Un appui sur une ligne la resynchronise seule (2.0.29 : toutes les lignes, plus seulement celles en échec), sauf si elle tourne déjà.
  document.querySelectorAll('[data-r]').forEach(row => row.onclick = () => { if (refreshing && refreshing[row.dataset.r] === null) return; refreshAuto = false; refreshing = refreshing || {}; refreshStart(row.dataset.r); refreshRow(row.dataset.r); });
  $('#netgo').onclick = () => { refreshAll(); REFRESH.forEach(([k]) => refreshRow(k)); };
  if (force === true && !(refreshing && REFRESH.some(([k]) => refreshing[k] === null))) refreshAll();
  REFRESH.forEach(([k]) => refreshRow(k));
}
window.onUpdateCheck = r => {
  // Version installée affichée dans tous les cas (demande de Jim, 1.72).
  const v = window.VERSION ? `v${versionTxt()}` : '';
  const text = r === 'found' ? `Nouvelle version proposée${v ? ` · installée : ${v}` : ''}` : r === 'none' ? `Offline est à jour${v ? ` · ${v}` : ''}` : `Pas de connexion${v ? ` · ${v} installée` : ''}`;
  refreshMark('maj', r !== 'error', text);
};
// Icône ⟳ de l'accueil : verte avec du réseau, grise sans.
// Tout actualiser, automatiquement : au lancement d'Offline, au retour d'internet ou de la localisation,
// et quand on quitte l'app (les téléchargements continuent tant qu'Android la garde en mémoire).
// Pas deux fois en 10 minutes, ni pendant une actualisation en cours.
let netWas = null, locWas = null;
// ----- Bouton d'état et panneau d'état (refonte, lot 4) -----
// Un seul bouton résume la position, le réseau et la synchronisation. Sa forme change avec l'état (point plein,
// anneau, barré, contour), pas seulement sa couleur ; un appui ouvre le panneau d'état.
let stGps = 'idle', stSync = 'ok', stNet = true;
const STATES = {
  ok: ['GPS', 'Position et données à jour'],
  search: ['Recherche', 'Recherche de la position'],
  gpsoff: ['GPS coupé', 'Localisation désactivée'],
  offline: ['Hors ligne', 'Hors ligne, tout reste utilisable'],
  stale: ['À jour ?', 'Données à synchroniser'],
};
function stateKey() {
  if (!stNet) return 'offline';
  if (stGps === 'off') return 'gpsoff';
  if (stGps === 'search') return 'search';
  return stSync === 'ok' ? 'ok' : 'stale';
}
function renderState() {
  const k = stateKey(), [word, say] = STATES[k];
  document.querySelectorAll('.state').forEach(b => {
    b.className = 'state ' + k;
    b.setAttribute('aria-label', `${say}. Ouvre le panneau d’état`);
    b.querySelector('.state-t').textContent = word;
  });
}
function openStatePanel() {
  const pos = lastFix ? `${lastFix.lat.toFixed(5)}, ${lastFix.lon.toFixed(5)}` : '';
  const gpsTxt = { off: 'Localisation désactivée', ok: 'Position reçue', search: 'Recherche de la position…', idle: 'Localisation activée' }[stGps];
  const syncTxt = { ok: 'Données à jour', part: 'Synchronisation partielle', bad: 'Données à synchroniser' }[stSync];
  const box = document.createElement('div');
  box.className = 'modal sheet';
  box.innerHTML = `<div class="modal-card"><h2>État</h2>
    <div class="plist">
      ${listRow({ title: 'Position', sub: pos ? `${gpsTxt} · ${pos}` : gpsTxt, data: { st: 'loc' }, cls: stGps === 'off' ? 'off' : '' })}
      ${listRow({ title: 'Réseau', sub: stNet ? 'Connecté' : 'Hors ligne, tout reste utilisable', data: { st: 'net' }, cls: stNet ? '' : 'off' })}
      ${listRow({ title: 'Synchronisation', sub: syncTxt, data: { st: 'sync' } })}
    </div>
    ${themeChips(n => `<h3 class="sheet-h">${n}</h3>`)}
    <div class="actions">${btn('Fermer', { id: 'stclose' })}${btn('Synchroniser', { kind: 'solid', id: 'stsync' })}</div></div>`;
  openDialog(box);
  const close = () => box.remove();
  // Fermer, puis agir une fois la fenêtre sortie de l'historique (uiAfterClose, ui.js).
  const then = fn => { close(); uiAfterClose(fn); };
  box.querySelector('#stclose').onclick = close;
  box.querySelector('#stsync').onclick = () => then(() => { location.hash = '#/actualiser?go=1'; });
  // Position : réglage de localisation du téléphone ; Réseau : réglages réseau ; Synchronisation : sa page.
  const ACT = {
    loc: () => { if (window.Offline && Offline.openLocationSettings) Offline.openLocationSettings(); else location.hash = '#/satellites'; },
    net: () => { if (window.Maint && Maint.openNetwork) Maint.openNetwork(); },
    sync: () => { location.hash = '#/actualiser'; },
  };
  box.querySelectorAll('[data-st]').forEach(b => b.onclick = () => then(ACT[b.dataset.st]));
  themeWire(box);
  box.addEventListener('click', e => { if (e.target === box) close(); });
}
document.querySelectorAll('.state').forEach(b => b.addEventListener('click', openStatePanel));

// ----- Écran de synchronisation au démarrage (2.44, demande de Jim) -----
// Après le splash, sur la couleur du thème : titre, version, pourcentage et journal façon terminal de la synchronisation
// automatique. L'accueil apparaît quand tout est fini, au plus tard après 10 s (le reste continue en arrière-plan),
// ou sur « Passer ». Seulement à l'ouverture sur l'accueil, avec Internet et une synchronisation réellement lancée.
var boot = null, bootWindow = true;
const bootKeys = () => REFRESH.map(([k]) => k).filter(k => !(k === 'cartes' && !carteAny()) && !(k === 'langues' && !tradAny()));
const BOOT_NOMS = { gps: 'Position', meteo: 'Météo', villes: 'Villes', taux: 'Taux de change', lieux: 'Lieux', risques: 'Risques', antennes: 'Antennes',
  observatoire: 'Veille nationale', carburants: 'Carburants', cartes: 'Cartes', langues: 'Langues', maj: 'Version' };
// 2.46 (demande de Jim) : l'animation dure toujours environ 7 secondes, même si la synchronisation est déjà faite
// (moins de 10 min), finit très vite ou ne peut pas partir (hors ligne) : les lignes s'écrivent une à une, puis le O s'éteint.
const BOOT_MIN = 3900, BOOT_MAX = 10000, BOOT_LIGNE = 1800, BOOT_PAS = 250;
function bootShow() {
  if (boot || !/^#?\/?$/.test(location.hash)) return;
  const el = document.createElement('div');
  el.id = 'boot';
  el.innerHTML = `<i class="boot-halo"></i><div class="boot-hd"><b aria-label="Offline"><span class="boot-pw"><svg class="onoff" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5v9M6.2 5.8a8.5 8.5 0 1 0 11.6 0"/></svg></span><span>ffline</span></b>${window.VERSION ? `<small>v${uiEsc(versionTxt())}</small>` : ''}</div>
    <div class="boot-body"><div class="boot-ring" role="progressbar" aria-valuemin="0" aria-valuemax="100"><svg viewBox="0 0 130 130" aria-hidden="true"><circle class="bg" cx="65" cy="65" r="56"/><circle class="fg" cx="65" cy="65" r="56"/></svg><i></i><span>0 %</span></div>
    <div class="boot-log">${bootKeys().map(k => `<div class="boot-l" data-b="${k}"><span>${BOOT_NOMS[k]}</span><div class="boot-tr"><i></i></div><em></em></div>`).join('')}</div>
    <button class="boot-skip">Passer</button></div>`;
  document.body.append(el);
  // Le titre, au centre comme sur le splash, remonte quand celui-ci s'efface ; le O reste allumé pendant la synchronisation.
  setTimeout(() => el.classList.add('up'), 1450);
  boot = { el, at: Date.now(), timer: setTimeout(bootHide, BOOT_MAX), tick: setInterval(bootUpdate, 120) };
  el.querySelector('.boot-skip').onclick = bootHide;
  bootUpdate();
}
// État d'une ligne : celui de la synchronisation en cours, sinon la dernière réussite (déjà synchronisé, ou hors ligne).
function bootEtat(k) {
  if (refreshing && k in refreshing) return refreshing[k];
  const t = lastSync(k);
  return t ? { ok: true, text: ago(Date.now() - t) } : { ok: false, text: refreshNet() ? 'jamais' : 'hors ligne' };
}
// Fin (2.45, demande de Jim) : le bouton du O est appuyé et s'éteint, le logo reste un instant éteint, puis l'accueil.
function bootHide(e) {
  if (!boot) return;
  const { el, timer, tick } = boot, quick = !!e;
  boot = null;
  clearTimeout(timer);
  clearInterval(tick);
  const later = (ms, f) => setTimeout(f, quick ? ms / 2 : ms);
  later(900, () => el.classList.add('press'));
  later(1200, () => el.classList.add('off'));
  later(2600, () => el.classList.add('out'));
  later(3400, () => el.remove());
}
// 2.48 (demande de Jim) : une barre par ligne. Pendant le téléchargement, la barre avance avec son pourcentage
// (estimé : les téléchargements ne donnent pas tous leur progression) ; à la fin, le temps depuis la dernière synchronisation.
// Déjà à jour : barre pleine d'un coup ; échec : barre arrêtée, plus pâle, avec la date de la dernière réussite.
function bootUpdate() {
  if (!boot) return;
  const keys = bootKeys(), now = Date.now();
  let done = 0;
  keys.forEach((k, n) => {
    const l = boot.el.querySelector(`[data-b="${k}"]`);
    if (!l) return;
    const vu = boot.at + BOOT_LIGNE + n * BOOT_PAS;
    if (now < vu) { l.className = 'boot-l'; return; }
    const st = bootEtat(k), bar = l.querySelector('i'), em = l.querySelector('em');
    l.className = 'boot-l in' + (st ? (st.ok ? ' b-ok' : ' b-ko') : '');
    if (st) {
      done++;
      if (st.ok) bar.style.width = '100%';
      const t = lastSync(k);
      em.textContent = t ? ago(now - t) : st.ok ? 'à l’instant' : refreshNet() ? 'jamais' : 'hors ligne';
    } else {
      const pc = Math.round(92 * (1 - Math.exp(-(now - vu) / 1800)));
      bar.style.width = pc + '%';
      em.textContent = pc + ' %';
    }
  });
  const pc = Math.round(100 * done / keys.length);
  boot.el.querySelector('.fg').style.strokeDashoffset = 352 * (1 - done / keys.length);
  boot.el.querySelector('.boot-ring span').textContent = pc + ' %';
  boot.el.querySelector('.boot-ring').setAttribute('aria-valuenow', pc);
  // Tout est affiché et terminé : extinction du O, pas avant BOOT_MIN (au plus tard BOOT_MAX, minuterie de bootShow).
  if (done === keys.length && !boot.fin) { boot.fin = true; clearTimeout(boot.timer); boot.timer = setTimeout(bootHide, Math.max(0, boot.at + BOOT_MIN - now)); }
}
function autoRefresh() {
  if (refreshing && REFRESH.some(([k]) => refreshing[k] === null)) return;
  if (Date.now() - store.get('autoRefreshAt', 0) < 10 * 60e3) return;
  store.set('autoRefreshAt', Date.now());
  refreshAll(true);
  // Synchronisation lancée à l'ouverture même d'Offline : écran de démarrage.
  if (bootWindow && !boot) bootShow();
  REFRESH.forEach(([k]) => refreshRow(k));
}
// Icône réseau : verte avec une connexion, rouge sans ; un appui ouvre le réglage des connexions d'Android (1.75).
window.onNet = on => {
  stNet = on;
  renderState();
  if (on && netWas === false) autoRefresh();
  netWas = on;
  // Les lignes de Réseau qui attendaient la connexion partent d'elles-mêmes.
  if (on && refreshing) Object.keys(refreshWait).filter(k => refreshWait[k] === 'net').forEach(refreshStart);
};

// ----- Mesure A → B -----
// Chaque point est la moyenne des positions GPS reçues pendant 10 secondes, pondérée par leur précision.
let measure = { a: null, b: null };
function renderMeasure() {
  const show = p => p ? `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)} · ± ${Math.round(p.acc)} m` : '—';
  renderPage('Mesure', `<div class="tool measure">
    <div class="mpt"><b>A</b><span id="ma">${show(measure.a)}</span><button class="btn${measure.a ? '' : ' solid'}" id="mA">${measure.a ? 'Refaire A' : 'Valider A'}</button></div>
    <div class="mpt"><b>B</b><span id="mb">${show(measure.b)}</span><button class="btn${measure.a && !measure.b ? ' solid' : ''}" id="mB"${measure.a ? '' : ' disabled'}>${measure.b ? 'Refaire B' : 'Valider B'}</button></div>
    <div class="mprog" id="mprog" hidden><i id="mbar"></i></div>
    <p class="hdg"><b id="mdist">—</b></p><p class="hsub" id="minfo"></p>
    <div class="actions" id="msave" hidden><button class="btn" id="msA">Enregistrer A</button><button class="btn" id="msB">Enregistrer B</button></div>
    <button class="btn" id="mreset">Effacer</button></div>`);
  let sampling = null, lastT = 0, cur = null;
  const result = () => {
    const a = measure.a, b = measure.b || cur;
    if (!a || !b) { $('#mdist').textContent = a ? 'Marchez vers B' : '—'; $('#minfo').textContent = ''; return; }
    const d = distM(a, b), err = Math.sqrt(a.acc ** 2 + (b.acc || 0) ** 2);
    $('#mdist').textContent = `${fmtDist(d)}${measure.b ? ` ± ${Math.round(err)} m` : ''}`;
    const dz = a.pr != null && b.pr != null ? baroAlt(b.pr) - baroAlt(a.pr) : (a.alt != null && b.alt != null ? b.alt - a.alt : null);
    $('#minfo').textContent = `Direction ${Math.round(bearing(a, b))}° ${DIRS[Math.round(bearing(a, b) / 22.5) % 16]}${dz != null ? ` · hauteur ${dz >= 0 ? '+' : '−'}${Math.abs(Math.round(dz))} m` : ''}${measure.b ? '' : ' · en direct'}`;
  };
  const sample = which => {
    sampling = { which, pts: [], until: Date.now() + 10000 };
    $('#mprog').hidden = false;
  };
  onFix = s => {
    if (s.lat == null) { if (!measure.a) $('#mdist').textContent = s.perm === false ? 'Position non autorisée' : 'Recherche GPS…'; return; }
    cur = { lat: s.lat, lon: s.lon, acc: s.acc || 20, alt: s.alt, pr: s.pr };
    if (sampling && s.t !== lastT) {
      lastT = s.t;
      sampling.pts.push(cur);
      const left = sampling.until - Date.now();
      $('#mbar').style.width = `${Math.min(100, 100 - left / 100)}%`;
      if (left <= 0 && sampling.pts.length) {
        const ps = sampling.pts, w = ps.map(p => 1 / p.acc ** 2), W = w.reduce((x, y) => x + y, 0);
        const avg = k => ps.reduce((x, p, i) => x + p[k] * w[i], 0) / W;
        const alts = ps.filter(p => p.alt != null), prs = ps.filter(p => p.pr != null);
        measure[sampling.which] = { lat: avg('lat'), lon: avg('lon'), acc: Math.sqrt(ps.length / W),
          alt: alts.length ? alts.reduce((x, p) => x + p.alt, 0) / alts.length : null, pr: prs.length ? prs.reduce((x, p) => x + p.pr, 0) / prs.length : null };
        sampling = null;
        renderMeasure();
        return;
      }
    }
    result();
  };
  $('#mA').onclick = () => { measure = { a: null, b: null }; $('#ma').textContent = 'Mesure en cours…'; sample('a'); };
  $('#mB').onclick = () => { measure.b = null; $('#mb').textContent = 'Mesure en cours…'; sample('b'); };
  $('#mreset').onclick = () => { measure = { a: null, b: null }; renderMeasure(); };
  if (measure.a && measure.b) {
    $('#msave').hidden = false;
    const save = (p, n) => { store.set('points', [{ id: Date.now().toString(36), name: `${n} · mesure du ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`, lat: p.lat, lon: p.lon, addr: '' }, ...points()]); };
    $('#msA').onclick = () => { save(measure.a, 'Point A'); $('#msA').textContent = 'A enregistré'; $('#msA').disabled = true; };
    $('#msB').onclick = () => { save(measure.b, 'Point B'); $('#msB').textContent = 'B enregistré'; $('#msB').disabled = true; };
  }
  result();
  if (window.Offline) Offline.start();
}

// ----- Partager l'application -----
const SHARE_URL = 'https://github.com/technomade-pro/offline-public/releases/latest/download/offline.apk';
function renderShare() {
  renderPage('Partager l\'application', `<div class="tool share">
    <img class="qr" src="img/qr-offline.svg" alt="QR code du téléchargement d'Offline">
    <p class="share-url">${SHARE_URL}</p>
    <div class="actions"><button class="btn solid" id="slink">Lien par SMS, e-mail ou messagerie</button><button class="btn" id="sapk">Application par Bluetooth ou Quick Share</button></div></div>`);
  $('#slink').onclick = () => { if (window.Device) Device.shareText(`Offline, encyclopédie de survie hors ligne : ${SHARE_URL}`); };
  $('#sapk').onclick = () => { if (window.Device) Device.shareApk(); };
}

// ----- Calculatrice -----
// Analyse de l'expression sans eval : + − × ÷, parenthèses, pourcentage, virgule décimale.
function calcEval(src) {
  const s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.').replace(/\s/g, '');
  let i = 0;
  const peek = () => s[i];
  const expr = () => { let v = term(); while (peek() === '+' || peek() === '-') { const o = s[i++]; const r = term(); v = o === '+' ? v + r : v - r; } return v; };
  const term = () => { let v = factor(); while (peek() === '*' || peek() === '/') { const o = s[i++]; const r = factor(); v = o === '*' ? v * r : v / r; } return v; };
  const factor = () => {
    if (peek() === '-') { i++; return -factor(); }
    if (peek() === '+') { i++; return factor(); }
    let v;
    if (peek() === '(') { i++; v = expr(); if (peek() === ')') i++; }
    else { const m = s.slice(i).match(/^\d*\.?\d+(?:e[+-]?\d+)?|^\d+\./); if (!m) throw new Error('syntaxe'); i += m[0].length; v = parseFloat(m[0]); }
    while (peek() === '%') { i++; v /= 100; }
    return v;
  };
  const v = expr();
  if (i < s.length || !isFinite(v)) throw new Error('syntaxe');
  return v;
}
let calcExpr = '', calcPrev = '';
function renderCalc() {
  const keys = ['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '%', '0', ',', '⌫'];
  renderPage('Calculatrice', `<div class="tool calc">
    <div class="cscreen"><span id="cprev">${escapeHtml(calcPrev)}</span><b id="cexpr">${escapeHtml(calcExpr) || '0'}</b></div>
    <div class="ckeys">${keys.map(k => `<button class="ckey${/[÷×−+]/.test(k) ? ' op' : ''}" data-k="${k}">${k}</button>`).join('')}
      <button class="ckey eq" data-k="=">=</button></div></div>`);
  const show = () => { $('#cexpr').textContent = calcExpr || '0'; $('#cprev').textContent = calcPrev; };
  document.querySelectorAll('.ckey').forEach(b => b.onclick = () => {
    const k = b.dataset.k;
    if (k === 'C') { calcExpr = ''; calcPrev = ''; }
    else if (k === '⌫') calcExpr = calcExpr.slice(0, -1);
    else if (k === '=') {
      try {
        const v = calcEval(calcExpr);
        calcPrev = calcExpr + ' =';
        calcExpr = String(+v.toPrecision(12)).replace('.', ',');
      } catch { calcPrev = 'Erreur'; }
    } else calcExpr += k;
    show();
  });
}

// ----- Radio -----
// Stations « ici » (Radio France) par département, d'après la zone de service indiquée dans la fiche
// Wikipédia de chaque station (sources/Radio.md). « * » : la station n'y est reçue qu'en partie.
const DEPTS = [['01','Ain'],['02','Aisne'],['03','Allier'],['04','Alpes-de-Haute-Provence'],['05','Hautes-Alpes'],['06','Alpes-Maritimes'],['07','Ardèche'],['08','Ardennes'],['09','Ariège'],['10','Aube'],['11','Aude'],['12','Aveyron'],['13','Bouches-du-Rhône'],['14','Calvados'],['15','Cantal'],['16','Charente'],['17','Charente-Maritime'],['18','Cher'],['19','Corrèze'],['2A','Corse-du-Sud'],['2B','Haute-Corse'],['21','Côte-d\'Or'],['22','Côtes-d\'Armor'],['23','Creuse'],['24','Dordogne'],['25','Doubs'],['26','Drôme'],['27','Eure'],['28','Eure-et-Loir'],['29','Finistère'],['30','Gard'],['31','Haute-Garonne'],['32','Gers'],['33','Gironde'],['34','Hérault'],['35','Ille-et-Vilaine'],['36','Indre'],['37','Indre-et-Loire'],['38','Isère'],['39','Jura'],['40','Landes'],['41','Loir-et-Cher'],['42','Loire'],['43','Haute-Loire'],['44','Loire-Atlantique'],['45','Loiret'],['46','Lot'],['47','Lot-et-Garonne'],['48','Lozère'],['49','Maine-et-Loire'],['50','Manche'],['51','Marne'],['52','Haute-Marne'],['53','Mayenne'],['54','Meurthe-et-Moselle'],['55','Meuse'],['56','Morbihan'],['57','Moselle'],['58','Nièvre'],['59','Nord'],['60','Oise'],['61','Orne'],['62','Pas-de-Calais'],['63','Puy-de-Dôme'],['64','Pyrénées-Atlantiques'],['65','Hautes-Pyrénées'],['66','Pyrénées-Orientales'],['67','Bas-Rhin'],['68','Haut-Rhin'],['69','Rhône'],['70','Haute-Saône'],['71','Saône-et-Loire'],['72','Sarthe'],['73','Savoie'],['74','Haute-Savoie'],['75','Paris'],['76','Seine-Maritime'],['77','Seine-et-Marne'],['78','Yvelines'],['79','Deux-Sèvres'],['80','Somme'],['81','Tarn'],['82','Tarn-et-Garonne'],['83','Var'],['84','Vaucluse'],['85','Vendée'],['86','Vienne'],['87','Haute-Vienne'],['88','Vosges'],['89','Yonne'],['90','Territoire de Belfort'],['91','Essonne'],['92','Hauts-de-Seine'],['93','Seine-Saint-Denis'],['94','Val-de-Marne'],['95','Val-d\'Oise']];
const ICI = {
  '01': ['Pays de Savoie'], '02': ['Picardie'], '03': ['Pays d\'Auvergne'], '04': ['Provence*'], '05': ['Provence*'],
  '06': ['Azur'], '07': ['Drôme Ardèche'], '08': ['Champagne-Ardenne'], '09': ['Roussillon*'], '10': ['Champagne-Ardenne*'],
  '11': ['Roussillon*', 'Hérault*'], '12': ['Hérault*'], '13': ['Provence'], '14': ['Normandie (Calvados - Orne)'], '15': ['Pays d\'Auvergne'],
  '16': ['La Rochelle'], '17': ['La Rochelle'], '18': ['Berry'], '19': ['Limousin'], '2A': ['RCFM'], '2B': ['RCFM'],
  '21': ['Bourgogne'], '22': ['Armorique', 'Breizh Izel*'], '23': ['Creuse'], '24': ['Périgord'], '25': ['Besançon', 'Belfort-Montbéliard'],
  '26': ['Drôme Ardèche'], '27': ['Normandie (Seine-Maritime - Eure)'], '28': ['Orléans'], '29': ['Breizh Izel'], '30': ['Gard Lozère'],
  '31': ['Occitanie'], '33': ['Gironde'], '34': ['Hérault'], '35': ['Armorique'], '36': ['Berry'], '37': ['Touraine'], '38': ['Isère'],
  '39': ['Besançon*'], '40': ['Gascogne', 'Pays basque*'], '41': ['Orléans'], '42': ['Saint-Étienne Loire'], '43': ['Pays d\'Auvergne*', 'Gard Lozère*'],
  '44': ['Loire Océan'], '45': ['Orléans'], '47': ['Périgord'], '48': ['Gard Lozère'], '49': ['Loire Océan'], '50': ['Cotentin'],
  '51': ['Champagne-Ardenne'], '52': ['Champagne-Ardenne*'], '53': ['Mayenne'], '54': ['Lorraine (Meurthe-et-Moselle et Vosges)'],
  '56': ['Armorique', 'Breizh Izel*'], '57': ['Lorraine (Moselle et Pays Haut)'], '58': ['Auxerre*'], '59': ['Nord'], '60': ['Picardie*'],
  '61': ['Normandie (Calvados - Orne)'], '62': ['Nord', 'Picardie*'], '63': ['Pays d\'Auvergne'], '64': ['Pays basque', 'Béarn Bigorre'],
  '65': ['Béarn Bigorre'], '66': ['Roussillon'], '67': ['Alsace'], '68': ['Alsace'], '69': ['Isère*', 'Pays de Savoie*'], '70': ['Besançon', 'Belfort-Montbéliard'],
  '71': ['Bourgogne*'], '72': ['Maine'], '73': ['Pays de Savoie'], '74': ['Pays de Savoie'], '75': ['Paris Île-de-France'], '76': ['Normandie (Seine-Maritime - Eure)'],
  '77': ['Paris Île-de-France'], '78': ['Paris Île-de-France'], '79': ['Poitou'], '80': ['Picardie'], '81': ['Hérault*'], '83': ['Provence'], '84': ['Vaucluse'],
  '85': ['Loire Océan', 'Poitou*'], '86': ['Poitou'], '87': ['Limousin'], '88': ['Lorraine (Meurthe-et-Moselle et Vosges)'], '89': ['Auxerre'],
  '90': ['Belfort-Montbéliard'], '91': ['Paris Île-de-France'], '92': ['Paris Île-de-France'], '93': ['Paris Île-de-France'], '94': ['Paris Île-de-France'], '95': ['Paris Île-de-France'],
};
// Fréquences FM des stations ici, reçues à la préfecture de chaque département (ou à une autre ville du département
// quand l'Arcom ne publie pas la préfecture), d'après l'outil officiel « Ma Radio FM et DAB+ » de l'Arcom, relevé du
// 11 novembre 2026 (sources/Radio.md). v : ville ; s : stations de ICI ; a : autres stations ici reçues dans la ville.
// Réception « Bonne » d'abord, puis « Risque de brouillage ». La fréquence change d'une vallée à l'autre : indicatif.
const ICI_FM = {"10":{"v":"Troyes","s":{"Champagne-Ardenne":["100.8"]},"a":{"ici Bourgogne":["87.8"]}},"11":{"v":"Carcassonne","a":{"ici Occitanie":["103.8"]}},"13":{"v":"Marseille","s":{"Provence":["103.6"]}},"14":{"v":"Caen","s":{"Normandie (Calvados - Orne)":["102.6"]}},"15":{"v":"Saint-Flour","s":{"Pays d'Auvergne":["100.1"]}},"16":{"v":"Angoulême","s":{"La Rochelle":["103.9","101.5"]},"a":{"ici Limousin":["103.5"],"ici Périgord":["91.7"]}},"17":{"v":"La Rochelle","s":{"La Rochelle":["98.2"]}},"18":{"v":"Bourges","s":{"Berry":["103.2"]},"a":{"ici Pays d'Auvergne":["102.5"]}},"19":{"v":"Tulle","s":{"Limousin":["103.2","101.1"]}},"21":{"v":"Dijon","s":{"Bourgogne":["103.7","98.3"]},"a":{"ici Besançon":["102.8"]}},"22":{"v":"Saint-Brieuc","s":{"Armorique":["103.1","104.5","105.0"]}},"23":{"v":"Guéret","s":{"Creuse":["94.3"]},"a":{"ici Berry":["93.5"]}},"24":{"v":"Périgueux","s":{"Périgord":["91.7","99.3"]},"a":{"ici Limousin":["103.5"]}},"25":{"v":"Besançon","s":{"Besançon":["102.8"]}},"27":{"v":"Évreux","s":{"Normandie (Seine-Maritime - Eure)":["100.1","89.5"]}},"28":{"v":"Chartres","a":{"ici Paris Île-de-France":["91.9"]}},"29":{"v":"Quimper","s":{"Breizh Izel":["93.0","98.6"]}},"30":{"v":"Nîmes","s":{"Gard Lozère":["90.2"]},"a":{"ici Provence":["103.6"],"ici Vaucluse":["100.4"]}},"31":{"v":"Toulouse","s":{"Occitanie":["91.8"]}},"33":{"v":"Bordeaux","s":{"Gironde":["100.1"]}},"34":{"v":"Montpellier","s":{"Hérault":["101.1","100.6"]}},"35":{"v":"Rennes","s":{"Armorique":["103.1"]}},"36":{"v":"Châteauroux","s":{"Berry":["95.2","93.5"]}},"37":{"v":"Tours","s":{"Touraine":["105.0","98.7"]}},"38":{"v":"Grenoble","s":{"Isère":["102.8","98.2"]}},"39":{"v":"Lons-le-Saunier","s":{"Besançon":["103.0"]}},"40":{"v":"Mont-de-Marsan","s":{"Gascogne":["98.8"]}},"41":{"v":"Blois","s":{"Orléans":["93.9"]},"a":{"ici Touraine":["105.0"]}},"42":{"v":"Saint-Étienne","s":{"Saint-Étienne Loire":["97.1"]}},"43":{"v":"Le Puy-en-Velay","a":{"ici Saint-Étienne Loire":["101.1"]}},"44":{"v":"Nantes","s":{"Loire Océan":["101.8"]}},"45":{"v":"Orléans","s":{"Orléans":["100.9"]},"a":{"ici Touraine":["105.0"]}},"47":{"v":"Agen","a":{"ici Gironde":["99.8"],"ici Occitanie":["99.4"]}},"49":{"v":"Angers","s":{"Loire Océan":["88.5"]}},"50":{"v":"Saint-Lô","s":{"Cotentin":["98.6"]}},"51":{"v":"Châlons-en-Champagne","s":{"Champagne-Ardenne":["94.8"]}},"54":{"v":"Nancy","s":{"Lorraine (Meurthe-et-Moselle et Vosges)":["90.3"]},"a":{"ici Sud Lorraine":["100.5"]}},"56":{"v":"Vannes","s":{"Armorique":["101.3"]}},"57":{"v":"Metz","s":{"Lorraine (Moselle et Pays Haut)":["98.5"]}},"58":{"v":"Nevers","s":{"Auxerre":["104.0"]},"a":{"ici Berry":["103.2"],"ici Bourgogne":["94.1"]}},"59":{"v":"Lille","s":{"Nord":["94.7","87.8"]}},"60":{"v":"Beauvais","s":{"Picardie":["106.8"]}},"61":{"v":"Alençon","s":{"Normandie (Calvados - Orne)":["101.8"]},"a":{"ici Mayenne":["96.6"]}},"62":{"v":"Arras","s":{"Nord":["94.7"]}},"63":{"v":"Clermont-Ferrand","s":{"Pays d'Auvergne":["102.5","102.0"]}},"64":{"v":"Pau","s":{"Béarn Bigorre":["102.5"]}},"65":{"v":"Tarbes","s":{"Béarn Bigorre":["104.8"]}},"66":{"v":"Perpignan","s":{"Roussillon":["101.6","98.0"]}},"67":{"v":"Strasbourg","s":{"Alsace":["101.4"]}},"68":{"v":"Colmar","s":{"Alsace":["102.6"]}},"69":{"v":"Lyon","s":{"Isère":["101.8"]}},"70":{"v":"Vesoul","s":{"Besançon":["101.4","99.4"]}},"72":{"v":"Le Mans","s":{"Maine":["96.0"]}},"73":{"v":"Chambéry","s":{"Pays de Savoie":["103.9"]},"a":{"ici Isère":["99.1"]}},"74":{"v":"Annecy","s":{"Pays de Savoie":["95.2","103.7","106.1","103.9"]}},"75":{"v":"Paris","s":{"Paris Île-de-France":["107.1"]}},"76":{"v":"Rouen","s":{"Normandie (Seine-Maritime - Eure)":["100.1"]}},"77":{"v":"Melun","s":{"Paris Île-de-France":["92.7"]}},"78":{"v":"Versailles","s":{"Paris Île-de-France":["107.1"]}},"79":{"v":"Niort","s":{"Poitou":["101.0","106.4"]}},"80":{"v":"Amiens","s":{"Picardie":["100.2","100.6"]},"a":{"ici Nord":["94.7"]}},"81":{"v":"Albi","a":{"ici Occitanie":["103.7"]}},"83":{"v":"Toulon","s":{"Provence":["102.9","102.5"]}},"84":{"v":"Avignon","s":{"Vaucluse":["100.4","98.8"]},"a":{"ici Provence":["103.6"]}},"85":{"v":"La Roche-sur-Yon","s":{"Loire Océan":["101.8","93.2"]}},"86":{"v":"Poitiers","s":{"Poitou":["87.6","106.4"]}},"87":{"v":"Limoges","s":{"Limousin":["103.5"]},"a":{"ici Creuse":["94.3"],"ici Périgord":["91.7"]}},"88":{"v":"Épinal","a":{"ici Sud Lorraine":["100.0"]}},"89":{"v":"Auxerre","s":{"Auxerre":["101.3","103.5"]}},"90":{"v":"Belfort","s":{"Belfort-Montbéliard":["106.8"]}},"91":{"v":"Athis-Mons","s":{"Paris Île-de-France":["107.1"]}},"92":{"v":"Nanterre","s":{"Paris Île-de-France":["107.1"]}},"93":{"v":"Bobigny","s":{"Paris Île-de-France":["107.1"]}},"94":{"v":"Créteil","s":{"Paris Île-de-France":["107.1"]}},"95":{"v":"Cergy","s":{"Paris Île-de-France":["107.1"]}},"05":{"v":"Gap","s":{"Provence":["101.8"]}},"06":{"v":"Nice","s":{"Azur":["103.8","100.7"]}},"07":{"v":"Tournon-sur-Rhône","s":{"Drôme Ardèche":["87.9"]}},"08":{"v":"Charleville-Mézières","s":{"Champagne-Ardenne":["100.9"]}},"2A":{"v":"Ajaccio","s":{"RCFM":["97.0","100.5"]}},"2B":{"v":"Bastia","s":{"RCFM":["88.2","101.7"]}}};
const pims = () => store.get('pims', {});
const setPims = (k, v) => store.set('pims', { ...pims(), [k]: v });
function stationsFor(dep) {
  const fm = ICI_FM[dep] || {};
  return (ICI[dep] || []).map(s => ({ name: 'ici ' + s.replace('*', ''), part: s.endsWith('*'), fm: (fm.s || {})[s.replace('*', '')] || [] }));
}
const fmtMhz = f => f.replace('.', ',');
// Fréquence principale d'un département (première de la station dédiée à la ville de référence), pour le Plan familial.
const mainFreq = dep => { const s = stationsFor(dep).find(x => x.fm.length); return s ? `${fmtMhz(s.fm[0])} MHz` : ''; };
function renderRadio() {
  const p = pims();
  const dep = p.dep || '';
  const st = stationsFor(dep);
  renderPage('Radio', `<div class="notes">
    <select id="rdep" class="wide-select" aria-label="Département"><option value="">Département</option>${DEPTS.map(([c, n]) =>
      `<option value="${c}"${c === dep ? ' selected' : ''}>${c} · ${n}</option>`).join('')}</select>
    ${dep ? (st.length ? st.map(s => `<div class="app"><div><b>${s.name}</b>${s.fm.length
        ? `<span class="rfm">${s.fm.map(f => `${fmtMhz(f)} MHz`).join(' · ')}</span><span>à ${escapeHtml(ICI_FM[dep].v)}</span>` : ''}${s.part ? '<span>Reçue dans une partie du département</span>' : ''}</div></div>`).join('')
      : '<div class="app"><div><b>Pas de station ici dédiée</b><span>Station d\'un département voisin, France Inter ou franceinfo</span></div></div>') : ''}
    ${dep && ICI_FM[dep] && Object.keys(ICI_FM[dep].a || {}).length ? `<h2 class="wx-h">Aussi reçue à ${escapeHtml(ICI_FM[dep].v)}</h2>${Object.entries(ICI_FM[dep].a).map(([n, fs]) =>
      `<div class="app"><div><b>${escapeHtml(n)}</b><span class="rfm">${fs.map(f => `${fmtMhz(f)} MHz`).join(' · ')}</span></div></div>`).join('')}` : ''}
    <label class="field"><span>Fréquence notée</span><input id="rfreq" inputmode="decimal" placeholder="${escapeHtml(mainFreq(dep) || 'ex. 98,7 MHz')}" value="${escapeHtml(p.freq || '')}"></label>
    <div class="actions"><button class="btn solid" id="rfm">Radio FM du téléphone</button>
      <a class="btn" href="https://www.radiofrance.com/frequences" id="rweb">Fréquences en ligne</a></div>
    <p class="wx-err" id="rnofm" hidden>Pas de radio FM sur ce téléphone</p>
  </div>`);
  $('#rdep').onchange = () => { setPims('dep', $('#rdep').value); renderRadio(); };
  $('#rfreq').oninput = () => setPims('freq', $('#rfreq').value);
  $('#rfm').onclick = () => { const ok = window.Device && Device.openFm(); $('#rnofm').hidden = !!ok; };
  $('#rweb').onclick = e => { e.preventDefault(); if (window.Device) Device.openUrl('https://www.radiofrance.com/frequences'); };
}

// Plan familial de mise en sûreté et kit d'urgence : pfms.js (2.51).

// ----- Sauvegarde -----
// Fichier JSON (Sauvegarde.java) : données de la page sans les données téléchargées (elles se retéléchargent),
// historique des pas et traces. Automatique à l'ouverture et à la fermeture d'Offline, dans le dossier choisi,
// quand les données ont changé.
const BACKUP_SKIP = /^(res|obs|risk|riskR|ant|annoncesTest|histTest|stockEnCours|carbuNear|scroll|autoRefreshAt|placesAuto|syncOk|backupSig|wxc_.*|dem_.*|demTried_.*)$/;
function backupLocal() {
  const o = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!BACKUP_SKIP.test(k)) o[k] = localStorage.getItem(k); }
  return JSON.stringify(o);
}
// Nouveau fichier seulement si les données saisies ont changé, et jamais quand Offline est vide
// (juste après une réinstallation : une sauvegarde vide ne doit pas s'ajouter aux bonnes).
const BACKUP_USER = ['notes', 'todos', 'events', 'points', 'pims', 'pfms', 'kit', 'favs', 'pedoSess', 'tasks', 'stock', 'stockBase'];
function backupAuto() {
  if (!window.Sauvegarde || !Sauvegarde.folder()) return;
  try {
    const traces = window.Track ? Track.list() : '[]';
    const user = BACKUP_USER.map(k => localStorage.getItem(k) || '');
    if (traces === '[]' && user.every(v => !v || v === '[]' || v === '{}')) return;
    const { lastList, ...pedo } = store.get('pedo', {});
    const sig = JSON.stringify([user, traces, pedo, localStorage.getItem('cities'), localStorage.getItem('home')]);
    let h = 0;
    for (let i = 0; i < sig.length; i++) h = (h * 31 + sig.charCodeAt(i)) | 0;
    if (h === store.get('backupSig', null)) return;
    store.set('backupSig', h);
    Sauvegarde.auto(backupLocal());
  } catch (e) { console.error(e); }
}
function renderBackup() {
  const dir = window.Sauvegarde ? Sauvegarde.folder() : '', last = window.Sauvegarde ? Sauvegarde.last() : 0;
  renderPage('Sauvegarde', `<div class="notes">
    <div class="actions"><button class="btn solid" id="bkexp">Exporter mes données</button><button class="btn" id="bkimp">Importer une sauvegarde</button></div>
    <div id="bkload"></div>
    <h2 class="wx-h">Sauvegarde automatique</h2>
    <div class="plist"><button class="prow" id="bkdir"><span>${dir ? escapeHtml(dir) : 'Choisir un dossier'}${dir && last ? `<small>${pedoWhen(last)}</small>` : ''}</span><i class="chev" aria-hidden="true">${CHEV}</i></button></div></div>`);
  $('#bkexp').onclick = () => { if (window.Sauvegarde) Sauvegarde.export(backupLocal()); };
  $('#bkimp').onclick = () => { if (window.Sauvegarde) Sauvegarde.pick(); };
  $('#bkdir').onclick = () => { if (window.Sauvegarde) Sauvegarde.chooseFolder(); };
}
// Parties d'une sauvegarde, cochées à l'import : clés de la page, plus traces et historique des pas (Android).
// « Réglages et le reste » : toutes les autres clés.
const BACKUP_PARTS = [['Notes', ['notes']], ['Tâches', ['todos']], ['Calendrier', ['events']], ['Points', ['points']], ['Traces', [], 'traces'],
  ['Podomètre', ['pedoSess', 'pedo'], 'pas'], ['Favoris', ['favs']], ['Coches des fiches', ['tasks']], ['Plan familial de mise en sûreté', ['pfms', 'pims']],
  ['Kit d\'urgence', ['kit']], ['Stock', ['stock', 'stockBase']]];
const BACKUP_KEYS = new Set(BACKUP_PARTS.flatMap(([, k]) => k));
function backupSummary(text) {
  let o;
  try { o = JSON.parse(text); } catch { return; }
  const L = o.local || {};
  const len = k => { try { const v = JSON.parse(L[k]); return Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : v ? 1 : 0; } catch { return L[k] ? 1 : 0; } };
  const traces = Object.keys((o.traces && o.traces.meta) || {}).length, jours = Object.keys((o.pas && o.pas.d) || {}).length;
  const rows = BACKUP_PARTS.map(([l, keys, java], i) => [i, l, java === 'traces' ? traces : java === 'pas' ? len('pedoSess') + jours : keys.reduce((n, k) => n + len(k), 0)]);
  const autres = Object.keys(L).filter(k => !BACKUP_KEYS.has(k) && !BACKUP_SKIP.test(k)).length;
  if (autres) rows.push(['r', 'Réglages et le reste', autres]);
  const el = $('#bkload');
  if (!el) return;
  el.innerHTML = `<h2 class="wx-h">Sauvegarde du ${pedoWhen(o.date)}</h2>
    <div class="plist">${rows.filter(([, , n]) => n).map(([i, l, n]) => `<label class="prow"><span>${l}<small>${n}</small></span><input type="checkbox" data-bk="${i}" checked></label>`).join('')}</div>
    <div class="actions"><button class="btn solid" id="bkgo">Remplacer mes données</button></div>`;
  const coches = () => [...el.querySelectorAll('[data-bk]:checked')].map(c => c.dataset.bk);
  el.querySelectorAll('[data-bk]').forEach(c => c.onchange = () => { $('#bkgo').disabled = !coches().length; });
  armDelete($('#bkgo'), 'Remplacer mes données', () => {
    const on = coches();
    if (!on.length) return;
    const parts = on.filter(i => i !== 'r').map(i => BACKUP_PARTS[i]);
    const javaOk = Sauvegarde.restoreParts ? Sauvegarde.restoreParts(parts.some(p => p[2] === 'traces'), parts.some(p => p[2] === 'pas')) : Sauvegarde.restore();
    if (!javaOk) return toast('Échec de l\x27import');
    // Les données téléchargées sur ce téléphone sont gardées ; les parties cochées viennent de la sauvegarde.
    const keys = new Set(parts.flatMap(p => p[1]));
    const pris = k => !BACKUP_SKIP.test(k) && (keys.has(k) || on.includes('r') && !BACKUP_KEYS.has(k));
    Object.keys({ ...localStorage }).filter(pris).forEach(k => localStorage.removeItem(k));
    Object.entries(L).forEach(([k, v]) => { if (pris(k)) localStorage.setItem(k, v); });
    try { syncReminders(); } catch {}
    location.replace('#/');
    location.reload();
  });
}
window.onBackup = msg => {
  if (window.Sauvegarde && Sauvegarde.message) Sauvegarde.message();
  // Fichier importé : son résumé s'affiche sur la page Sauvegarde (rouverte si Offline a redémarré entre-temps).
  if (msg === 'import:1' && !$('#bkload')) { location.hash = '#/sauvegarde'; return setTimeout(() => window.onBackup(msg), 300); }
  if (msg === 'export:1') toast('Sauvegarde enregistrée');
  else if (msg === 'export:0') toast('Échec de la sauvegarde');
  else if (msg === 'import:0') toast('Fichier non reconnu');
  else if (msg === 'import:1') backupSummary(Sauvegarde.loaded());
  else if (msg === 'folder:0') toast('Dossier non accessible');
  else if (msg === 'folder:1') { store.set('backupSig', null); backupAuto(); toast('Sauvegarde automatique activée'); if (location.hash === '#/sauvegarde') setTimeout(renderBackup, 1500); }
};

// ----- Urgence -----
// Tout sur un écran : appels (composeur prérempli, rien ne part seul), position à lire ou à envoyer, lieux de
// secours les plus proches (lieux de la Carte), gestes, signaux, fiche médicale du Plan familial.
const URG_CALLS = [['112', 'Urgence, sur tout réseau'], ['15', 'SAMU'], ['18', 'Pompiers'], ['17', 'Police'], ['114', 'SMS']];
const URG_PLACES = [['Défibrillateur', 'emergency=defibrillator'], ['Pompiers', 'amenity=fire_station'], ['Gendarmerie ou police', 'amenity=police'],
  ['Pharmacie', 'amenity=pharmacy'], ['Hôpital', 'amenity=hospital']];
const URG_GESTES = [['Gestes qui sauvent', '#/c/Medicine?s=' + encodeURIComponent('LES GESTES QUI SAUVENT')], ['Urgences médicales', '#/c/Medicine?s=' + encodeURIComponent('LES URGENCES MÉDICALES')],
  ['Hémorragie', '#/c/m-hemorragie'], ['État de choc', '#/c/m-etat-de-choc-circulatoire'], ['AVC', '#/c/m-accident-vasculaire-cerebral'],
  ['Choc anaphylactique', '#/c/m-choc-anaphylactique'], ['Brûlure', '#/c/m-brulure'], ['Noyade', '#/c/m-noyade']];
// Fiche médicale du plan familial (pfms.js), affichée sur SOS.
const URG_MED = [['medic.sang', 'Groupe sanguin'], ['medic.allergies', 'Allergies'], ['medic.traitements', 'Traitements et maladies']];
let urgFix = null, urgAddr = '', urgAsked = false;
const urgCoord = (v, p, n) => `${num(Math.abs(v), 5)}° ${v >= 0 ? p : n}`;
function urgPosText() {
  if (!urgFix) return '';
  const { lat, lon } = urgFix;
  return `Je suis ici : ${lat.toFixed(5)}, ${lon.toFixed(5)}${urgFix.acc ? ` (± ${Math.round(urgFix.acc)} m)` : ''}${urgAddr ? `, près de ${urgAddr}` : ''}. Carte : https://www.openstreetmap.org/?mlat=${lat.toFixed(5)}&mlon=${lon.toFixed(5)}#map=17/${lat.toFixed(5)}/${lon.toFixed(5)}`;
}
let urgSaid = null;
function urgDrawPos() {
  const el = $('#urgpos');
  if (!el) return;
  if (!urgFix) {
    // Pas de fenêtre ici (elle cacherait les appels) : un bouton dans la carte « Ma position ».
    const refused = window.Offline && Offline.allowed && !Offline.allowed(), off = !refused && !locationOn();
    el.innerHTML = `<p class="empty">${refused ? 'Position non autorisée' : off ? 'Localisation désactivée' : 'Recherche GPS…'}</p>`
      + (refused || off ? `<div class="actions">${btn(refused ? 'Autoriser la position' : 'Activer la localisation', { kind: 'solid', id: 'urgallow' })}</div>` : '');
    if (refused || off) $('#urgallow').onclick = () => Offline.openLocationSettings();
    return;
  }
  const palier = !urgFix.acc ? 0 : urgFix.acc <= 20 ? 1 : urgFix.acc <= 100 ? 2 : 3;
  if (palier !== urgSaid) { urgSaid = palier; announce(`Position reçue${urgFix.acc ? `, précision ${Math.round(urgFix.acc)} mètres` : ''}`); }
  el.innerHTML = `<div class="urg-coord">${urgCoord(urgFix.lat, 'N', 'S')} · ${urgCoord(urgFix.lon, 'E', 'O')}</div>
    <small>${urgFix.acc ? `± ${Math.round(urgFix.acc)} m` : ''}${urgAddr ? ` · près de ${escapeHtml(urgAddr)}` : ''}</small>
    <div class="actions"><a class="btn" href="sms:?body=${encodeURIComponent(urgPosText())}">Envoyer par SMS</a><button class="btn" id="urgcopy">Copier</button></div>`;
  $('#urgcopy').onclick = () => { if (window.Offline) Offline.copy(urgPosText()); toast('Position copiée'); };
  // Adresse la plus proche, une fois, s'il y a du réseau (Géoplateforme, comme Mes points).
  if (!urgAsked && !urgAddr && window.Geo && window.Maint && Maint.online() && (!urgFix.acc || urgFix.acc < 200)) { urgAsked = true; Geo.reverse(urgFix.lat, urgFix.lon); }
}
function urgGeo(r) {
  const f = r && !r.error && r.features && r.features[0];
  if (f) { urgAddr = f.properties.label; urgDrawPos(); }
}
function renderUrgence() {
  urgAddr = ''; urgAsked = false; urgSaid = null;
  const p = pf(), from = placesFrom(placesMeta());
  const call = ([n, l], i) => `<a class="urg-call${i ? '' : ' main'}" href="${n === '114' ? 'sms:114' : 'tel:' + n}" aria-label="${n === '114' ? 'Envoyer un SMS au 114' : `Appeler le ${n}`}, ${l}"><b>${n}</b><small>${l}</small></a>`;
  const place = ([l, tag]) => {
    const n = from ? nearby(tag, from)[0] : null;
    return n ? `<button class="prow" data-go="${n.lat},${n.lon}" data-n="${escapeHtml(n.name || l)}"><span>${l}${n.name ? `<small>${escapeHtml(n.name)}</small>` : ''}</span><small>${fmtDist(n.d)} ${dDir(from, n)}</small><i class="chev" aria-hidden="true">${CHEV}</i></button>`
      : `<div class="prow"><span>${l}</span><small>Aucun</small></div>`;
  };
  const relais = [pfGet(p, 'relais.nom'), pfGet(p, 'relais.tel')].filter(pfFilled).join(' · ');
  const med = [...URG_MED.map(([k, l]) => [l, pfGet(p, k)]), ['Proche à prévenir', relais]].filter(([, v]) => pfFilled(v));
  const [kn, kt] = kitStats(), kit = kitData(), rdv = pfGet(p, 'evac.rdv');
  renderPage('Urgence', `<div class="notes urgp">
    <div class="urg-calls">${URG_CALLS.map(call).join('')}</div>
    <h2 class="wx-h">Ma position</h2><div class="urg-pos" id="urgpos"></div>
    <h2 class="wx-h">Le plus proche</h2><div class="plist">${URG_PLACES.map(x => [from ? (nearby(x[1], from)[0] || { d: Infinity }).d : 0, place(x)]).sort((a, b) => a[0] - b[0]).map(x => x[1]).join('')}</div>
    <div class="actions"><a class="btn" href="#/map?f=secours">Voir sur la carte</a></div>
    <h2 class="wx-h">Gestes</h2><div class="chips">${URG_GESTES.map(([l, h]) => `<a class="chip" href="${h}">${l}</a>`).join('')}</div>
    <h2 class="wx-h">Se signaler</h2><div class="actions"><a class="btn" href="#/lampe">SOS lumineux</a><a class="btn" href="#/sifflet">Sifflet</a></div>
    <h2 class="wx-h">Fiche médicale</h2>${med.length ? `<dl class="coords">${med.map(([l, v]) => `<dt>${l}</dt><dd>${escapeHtml(String(v)).replace(/\n/g, '<br>')}</dd>`).join('')}</dl>` : ''}
    <h2 class="wx-h">Se préparer</h2><div class="plist">${listRow({ title: 'Plan familial de mise en sûreté', sub: rdv ? `Rendez-vous : ${rdv}` : '', href: '#/pims' })}${listRow({ title: 'Kit d\'urgence', sub: [kit.ou, `${kn} sur ${kt}`].filter(Boolean).join(' · '), href: '#/kit' })}</div></div>`);
  document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const [la, lo] = b.dataset.go.split(','); goToward(b.dataset.n, +la, +lo); });
  urgFix = lastFix ? { ...lastFix } : null;
  urgDrawPos();
  // SOS (2.0) : la position est relancée ; si les lieux téléchargés sont loin d'elle (« Chercher ici » ailleurs, trajet),
  // ils sont retéléchargés autour d'elle, et « Le plus proche » se redessine à leur arrivée.
  onFix = s => {
    if (s.lat == null) return;
    lastFix = { lat: s.lat, lon: s.lon }; urgFix = { lat: s.lat, lon: s.lon, acc: s.acc }; urgDrawPos();
    const meta = placesMeta();
    // Une relance au plus toutes les 2 minutes : un échec de téléchargement ne boucle pas.
    if (Date.now() - (renderUrgence.relance || 0) > 120e3 && (!meta || distM(lastFix, meta) > 7000) && (window.Maint ? Maint.online() : navigator.onLine)) { renderUrgence.relance = Date.now(); placesDownload(); }
  };
  if (window.Offline) Offline.start();
}

// ----- Livres EPUB -----
// Fichiers www/epub/*.epub (tools/build-epub.mjs), enregistrés où l'on veut par Impression.java.
function exportEpub(name) {
  if (window.Impression && Impression.exportAsset) Impression.exportAsset('epub/' + name + '.epub', name + '.epub');
  else location.href = 'epub/' + name + '.epub';
}
// Menu ⋮ de la barre de lecture (refonte, lot 6) : exports des encyclopédies et du mode d'emploi.
const printGuide = () => { const t = `Offline ${versionTxt()} - Mode d'emploi`; if (window.Impression) Impression.print(t); else window.print(); };
const MORE = {
  '/historique': [['Vider l’historique', () => uiAfterClose(() => openMore([['Vider', () => { if (window.Historique) Historique.vider(); else store.set('histTest', []); route(); }]], 'Vider l’historique ?'))]],
  '/tuiles': [['Rétablir', () => hudReset()]],
  '/manuel': [['Exporter en EPUB', () => exportEpub('offline-encyclopedie-de-survie')]],
  [`/c/${ENCYCLO}`]: [['Exporter en EPUB', () => exportEpub('offline-encyclopedie-medicale')]],
  [`/c/${AUTO}`]: [['Exporter en EPUB', () => exportEpub('offline-encyclopedie-autonomie')]],
  '/c/Guide': [['Exporter en PDF', printGuide], ['Exporter en EPUB', () => exportEpub('offline-mode-d-emploi')]],
  '/stock': [['Exporter en tableau (Excel)', stockExport], ['Imprimer ou exporter en PDF', stockPrint]],
  // Cartes (lot 8) : la réponse arrive dans onCartesVerif (carte.js), qui reprend aussi une carte republiée.
  '/map-dl': [['Vérifier les mises à jour', () => {
    if (!window.Cartes) return;
    if (!(window.Maint ? Maint.online() : navigator.onLine)) return toast('Pas de réseau');
    toast('Vérification…');
    Cartes.verifier();
  }]],
};
function openMore(items, title = $('#title').textContent) {
  const box = document.createElement('div');
  box.className = 'modal sheet';
  box.innerHTML = `<div class="modal-card"><h2>${escapeHtml(title)}</h2>
    <div class="plist">${items.map(([l], i) => listRow({ title: l, data: { more: i } })).join('')}</div>
    <div class="actions">${btn('Fermer', { id: 'moreclose' })}</div></div>`;
  openDialog(box);
  box.querySelector('#moreclose').onclick = () => box.remove();
  box.querySelectorAll('[data-more]').forEach(b => b.onclick = () => { box.remove(); items[+b.dataset.more][1](); });
}
window.onEpub = ok => { if (ok !== 'cancel') toast(ok === 'ok' ? 'Livre enregistré' : 'Échec de l\x27enregistrement'); };

// ----- Page Outils -----
// Tous les outils, onglets compris : recherche et mode d'emploi (bouton ?).
const TOOL_ALL = [
  ['#/boussole', 'compass', COMPASS], ['#/vitesse', 'speed', 'Vitesse'], ['#/meteo', 'meteo', 'Météo'], ['#/trajet', 'trajet', 'Météo du trajet'], ['#/soleil', 'sun', 'Soleil et lune'], ['#/ciel', 'stars', 'Ciel'],
  ['#/lampe', 'torch', 'Lampe'], ['#/sifflet', 'whistle', 'Sifflet'], ['#/foudre', 'bolt', 'Foudre'],
  ['#/eau', 'drop', 'Ébullition'], ['#/niveau', 'level', 'Niveau à bulle'],
  ['#/podometre', 'steps', 'Podomètre'], ['#/antennes', 'signal', 'Antennes-relais'],
  ['#/sonometre', 'gauge', 'Sonomètre'], ['#/luxmetre', 'sun', 'Luxmètre'], ['#/carburants', 'fuel', 'Carburants'],
  ['#/satellites', 'satellite', 'Satellites'], ['#/notes', 'note', 'Notes'],
  ['#/taches', 'check', 'Tâches'], ['#/calendrier', 'calendar', 'Calendrier'], ['#/stock', 'stock', 'Stock'],
  ['#/conversion', 'convert', 'Conversion'], ['#/calculatrice', 'calc', 'Calculatrice'], ['#/trace', 'route', 'Trace'], ['#/aller', 'arrow', 'Guidage'], ['#/points', 'pin', 'Points'],
  ['#/radio', 'radio', 'Radio'], ['#/morse', 'morse', 'Morse'], ['#/lsf', 'hand', 'Langue des signes'], ['#/pims', 'shield', 'PFMS'], ['#/kit', 'bag', 'Kit d\'urgence'],
  ['#/applis', 'apps', 'Applications conseillées'], ['#/risques', 'risk', 'Risques'],
  ['#/observatoire', 'gauge', 'Veille nationale'],
];
// Outils à onglets : la tuile ouvre le premier onglet.
const TOOL_TABS = [
  // Morse (2.0.11) : outil à part, dans Communiquer.
  ['Signaux', ['#/lampe', '#/sifflet']],
  // Navigation (1.74) : points et traces dans un seul outil ; l'écran de guidage (#/aller, #/suivre) s'ouvre depuis l'un ou l'autre.
  ['Mes parcours', ['#/points', '#/trace']],
  // Calendrier (2.0.25) : outil à part, dans S'organiser.
  ['Carnet', ['#/notes', '#/taches']],
  ['Météo', ['#/meteo', '#/trajet', '#/soleil']],
  ['Satellites et antennes', ['#/satellites', '#/antennes']],
  ['Carburants', ['#/carburants', '#/carburants-prix', '#/carburants-fav']],
];
const TAB_SHORT = { '#/carburants': 'Le plus proche', '#/carburants-prix': 'Le moins cher', '#/carburants-fav': 'Favorites', '#/points': 'Mes points', '#/trace': 'Mes traces', '#/meteo': 'Prévisions', '#/trajet': 'Trajet', '#/soleil': 'Soleil et lune', '#/antennes': 'Antennes-relais' };
// Outils en test : montrés seulement en pré-production (Systeme.preprod) et dans le navigateur, cachés dans la version
// publiée. Leurs données sont gardées.
const TOOL_BETA = ['#/stock'];
const preprod = () => { try { return !window.Systeme || !Systeme.preprod || Systeme.preprod(); } catch { return false; } };
// Numéro de version affiché, suivi de « (beta) » en pré-production.
const versionTxt = () => window.VERSION ? `${window.VERSION}${preprod() ? ' (beta)' : ''}` : '';
const toolVu = ([h]) => !TOOL_BETA.includes(h) || preprod();
// Outils de la page Outils et du menu, rangés par rubrique (même ordre que TOOL_CATS).
const TOOL_LIST = [
  ['#/map', 'map', 'Carte'], ['#/carte', 'pin', 'Lieux'], ['#/boussole', 'compass', COMPASS], ['#/vitesse', 'speed', 'Vitesse'], ['#/ciel', 'stars', 'Ciel'], ['#/points', 'route', 'Mes parcours'],
  ['#/satellites', 'satellite', 'Satellites et antennes'], ['#/risques', 'risk', 'Risques'], ['#/carburants', 'fuel', 'Carburants'],
  ['#/meteo', 'meteo', 'Météo'], ['#/foudre', 'bolt', 'Foudre'], ['#/observatoire', 'gauge', 'Veille nationale'],
  ['#/lampe', 'torch', 'Signaux'], ['#/radio', 'radio', 'Radio'], ['#/morse', 'morse', 'Morse'], ['#/lsf', 'hand', 'Langue des signes'], ['#/traduction', 'translate', 'Traduction'],
  ['#/calculatrice', 'calc', 'Calculatrice'], ['#/conversion', 'convert', 'Conversion'], ['#/eau', 'drop', 'Ébullition'], ['#/niveau', 'level', 'Niveau à bulle'], ['#/podometre', 'steps', 'Podomètre'], ['#/sonometre', 'gauge', 'Sonomètre'], ['#/luxmetre', 'sun', 'Luxmètre'],
  ['#/notes', 'note', 'Carnet'], ['#/calendrier', 'calendar', 'Calendrier'], ['#/pims', 'shield', 'PFMS'], ['#/kit', 'bag', 'Kit d\'urgence'], ['#/stock', 'stock', 'Stock'],
  ['#/documents', 'folder', 'Mes documents'],
];
// Rubriques nommées par ce qu'on veut faire.
const TOOL_CATS = [['Autour de moi', 9], ['Prévoir', 3], ['Communiquer', 5], ['Mesurer', 7], ['S\'organiser', 6]];
// [rubrique, outils] dans l'ordre de TOOL_LIST.
function toolCats() {
  let i = 0;
  return TOOL_CATS.map(([name, n]) => [name, TOOL_LIST.slice(i, i += n).filter(toolVu)]);
}
// Anciennes tuiles d'accueil des outils fusionnés : remplacées par l'outil regroupé.
const TOOL_MOVED = { '#/sifflet': '#/lampe', '#/aller': '#/points', '#/mesure': '#/points', '#/trace': '#/points', '#/taches': '#/notes',
  '#/trajet': '#/meteo', '#/soleil': '#/meteo', '#/antennes': '#/satellites', '#/veille': '#/sonometre', '#/ressources': '#/carte' };
// Barre d'onglets en tête de la page, pour un outil regroupé.
function toolTabs(path) {
  const g = TOOL_TABS.find(([, tabs]) => tabs.includes(path));
  if (!g) return null;
  const label = Object.fromEntries(TOOL_ALL.map(([h, , l]) => [h, l]));
  return [g[0], tabs(g[1].map(h => [h, TAB_SHORT[h] || label[h]]), path, g[0]), label[path]];
}

// ----- Réglages (refonte, lot 4) : ce qui n'est pas un outil de terrain -----
function renderSettings() {
  const rows = [['#/notifications', 'Notifications'], ['#/historique', 'Historique des notifications'], ['#/actualiser', 'Synchronisation'], ['#/sauvegarde', 'Sauvegarde'], ['#/accueil', 'Modifier l’accueil'], ['#/tuiles', 'Tableau de bord'],
    ['#/applis', 'Applications conseillées'], ['#/partager', 'Partager l’application']];
  renderPage('Réglages', `<div class="notes settings">
    ${themeChips(n => `<h2 class="set-h">${n}</h2>`)}
    <h2 class="set-h">Police</h2>${chipGroup('Police', [['', 'Très lisible'], ['system', 'Système']].map(([k, l]) => chip(l, { on: (store.get('font', '') || '') === k, data: { fo: k } })))}
    <div class="plist">${rows.map(([h, l]) => listRow({ title: l, href: h })).join('')}</div>
    <p class="attrib set-foot">${window.VERSION ? `Offline ${uiEsc(versionTxt())} · ` : ''}<a href="#/c/Guide">Mode d’emploi</a> · <a href="#/c/Credits">Crédits et licence</a></p></div>`);
  themeWire($('#content'));
  document.querySelectorAll('[data-fo]').forEach(c => c.onclick = () => {
    setFont(c.dataset.fo);
    document.querySelectorAll('[data-fo]').forEach(x => x.classList.toggle('on', x === c));
  });
}
// ----- Annonces d'Offline (2.0.42) : fichier public lu par Annonces.java (toutes les 15 minutes et à l'ouverture) -----
function annoncesListe() { try { return window.Annonces ? JSON.parse(Annonces.liste()) : store.get('annoncesTest', []); } catch { return []; } }
const annoncesNonLues = () => annoncesListe().filter(a => !a.lue);
function renderAnnonces() {
  const l = annoncesListe(), id = new URLSearchParams(location.hash.split('?')[1] || '').get('id');
  renderPage('Annonces', `<div class="notes">${l.length ? l.map(a => `<div class="ann-p${a.id === id ? ' on' : ''}"${a.id === id ? ' id="ann-on"' : ''}>
    <h2>${escapeHtml(a.titre || 'Offline')}</h2><p>${escapeHtml(a.texte || '').replace(/\n/g, '<br>')}</p>
    ${a.lien && /^#\//.test(a.lien) ? `<div class="actions"><a class="btn solid" href="${escapeHtml(a.lien)}">Ouvrir</a></div>` : ''}</div>`).join('') : '<p class="empty">Aucune annonce</p>'}</div>`);
  const on = $('#ann-on');
  if (on) on.scrollIntoView({ block: 'start' }); else scrollTo(0, 0);
  l.filter(a => !a.lue).forEach(a => { if (window.Annonces) Annonces.lue(a.id); });
}
window.onAnnonces = () => {
  const p = location.hash.replace(/^#/, '').split('?')[0];
  if (p === '' || p === '/') renderHome(); else if (p === '/annonces') renderAnnonces();
};

// ----- Historique des notifications (2.0.42) : gardé par Historique.java, 200 au plus, la plus récente en premier -----
const HIST_TYPES = { maj_dispo: 'Nouvelle version', annonces: 'Annonce', veille: 'Veille nationale', meteo: 'Météo', rappels: 'Rappel', suivi: 'Suivi de trace', maj: 'Mise à jour' };
function histListe() { try { return window.Historique ? JSON.parse(Historique.liste()) : store.get('histTest', []); } catch { return []; } }
function renderHistorique() {
  const l = histListe(), jour = t => new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  let html = '', cur = '';
  l.forEach((x, i) => {
    const j = jour(x.at);
    if (j !== cur) { html += `${cur ? '</div>' : ''}<h2 class="wx-h">${j.charAt(0).toUpperCase() + j.slice(1)}</h2><div class="plist">`; cur = j; }
    const titre = x.type === 'annonces' || x.type === 'rappels' ? x.titre : HIST_TYPES[x.type] || x.titre;
    html += `<${x.hash ? `a href="${escapeHtml(x.hash)}"` : 'div'} class="prow"><span><b>${escapeHtml(titre || 'Offline')}</b><small>${escapeHtml(x.texte || '')}</small></span>
      <span class="pd"><small>${fmtTime(new Date(x.at))}</small></span></${x.hash ? 'a' : 'div'}>`;
  });
  renderPage('Historique des notifications', `<div class="notes">${l.length ? html + '</div>' : '<p class="empty">Aucune notification</p>'}</div>`);
}

// ----- Notifications (2.0.6) : un interrupteur par thème, lu par les tâches de fond d'Android (Notifs.java) -----
// Sans le pont (navigateur, essais), les choix restent dans la page.
const NOTIF_GROUPS = [
  ['Offline', [['annonces', 'Annonces']]],
  ['Veille nationale', [['veille', 'Changement de niveau']]],
  ['Météo', [['meteo_pluie', 'Pluie dans les 3 heures'], ['meteo_fin', 'Fin de la pluie'], ['meteo_danger', 'Orage, neige, verglas, rafales']]],
  ['Carnet', [['rappels', 'Rappels du calendrier']]],
  ['Suivi de trace', [['suivi', 'Hors de la trace']]],
  ['Application', [...(FDROID ? [] : [['maj_dispo', 'Nouvelle version disponible']]), ['maj', 'Mise à jour installée']]],
];
function notifState() {
  try { if (window.Notifs) return JSON.parse(Notifs.get()); } catch { }
  return { permis: true, ...store.get('notifs', {}) };
}
function renderNotifs() {
  const st = notifState(), on = k => st[k] !== false;
  renderPage('Notifications', `<div class="notes">${st.permis ? '' : '<p class="wx-err">Notifications bloquées par Android</p>'}
    <div class="plist">${listRow({ title: 'Historique', href: '#/historique' })}</div>
    ${NOTIF_GROUPS.map(([g, items]) => `<h2 class="wx-h">${g}</h2><div class="plist">${items.map(([k, l]) => toggle(l, on(k), 'n_' + k)).join('')}</div>`).join('')}</div>`);
  document.querySelectorAll('.switch').forEach(b => b.onclick = () => {
    const k = b.id.slice(2), v = b.getAttribute('aria-checked') !== 'true';
    b.classList.toggle('on', v); b.setAttribute('aria-checked', String(v));
    if (window.Notifs) Notifs.set(k, v); else store.set('notifs', { ...store.get('notifs', {}), [k]: v });
  });
}
// ----- Bibliothèque (refonte, lot 4 ; enrichie au lot 6) -----
// Recherche limitée aux contenus, avec un filtre par encyclopédie (lot 6) ; ?q= et ?f= gardent la recherche au retour.
const LIB_FILTERS = [['', 'Tout'], ['survie', MANUAL], ['sante', ENCYCLO_TITLE], ['auto', AUTO_TITLE]];
const libKeep = (f, r) => !f || (f === 'survie' ? !r.med : f === 'sante' ? r.med && !encOf(r.id) : r.med && encOf(r.id) === 'auto');
function renderLibrary() {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  let flt = LIB_FILTERS.some(([k]) => k === params.get('f')) ? params.get('f') : '';
  const f = favs().filter(id => TITLE[id]);
  const books = [['#/manuel', MANUAL, 'Abri, eau, feu, orientation, soins'],
    ...(MED_IDS.length ? [[`#/c/${ENCYCLO}`, ENCYCLO_TITLE, 'Urgences, maladies, médicaments']] : []),
    ...(AUTO_IDS.length ? [[`#/c/${AUTO}`, AUTO_TITLE, 'Plantes, champignons, potager, conservation']] : []), ['#/dictionnaire', 'Dictionnaire', 'Médical, français, langues étrangères'], ['#/medicaments', 'Médicaments', 'Base publique des médicaments, par nom ou substance'], ['#/c/Guide', 'Mode d’emploi', 'Tous les outils d’Offline']];
  renderPage('Bibliothèque', `<div class="search"><input id="lq" type="search" placeholder="Rechercher" aria-label="Rechercher dans la Bibliothèque" autocomplete="off" spellcheck="false"></div>
    ${chipGroup('Encyclopédie', LIB_FILTERS.map(([k, l]) => chip(l, { on: k === flt, data: { lf: k } })), 'chips lib-f')}
    <div id="lres" hidden></div>
    <div id="lbody" class="notes"><div class="plist">${books.map(([h, l, sub]) => listRow({ title: l, sub, href: h })).join('')}</div>
    <h2 class="wx-h">Favoris</h2>${f.length ? `<div class="plist">${f.map(id => listRow({ title: TITLE[id], href: `#/c/${id}` })).join('')}</div>`
      : empty('Aucun favori. Menu ⋮ d’une fiche, puis Ajouter aux favoris.')}</div>`);
  const input = $('#lq');
  const draw = () => {
    const q = input.value, on = !!q.trim();
    const results = on ? search(q).filter(r => libKeep(flt, r)) : [];
    $('#lbody').hidden = on;
    $('#lres').hidden = !on;
    // Recherche partout (2.52) : avec « Tout », médicaments, dictionnaires et documents sous les fiches, comme à l'accueil.
    const extra = on && !flt ? rechercheExtraHtml(q, () => { if (input.isConnected && input.value === q) draw(); }) : '';
    $('#lres').innerHTML = on ? (extra && !results.length ? '' : resultsHtml(q, results)) + extra : '';
    rechercheExtraClic($('#lres'));
    sayResults(q, results.length + (extra ? 1 : 0));
    const p = new URLSearchParams();
    if (on) p.set('q', q);
    if (flt) p.set('f', flt);
    history.replaceState(history.state, '', '#/bibliotheque' + (p.toString() ? '?' + p : ''));
  };
  input.value = params.get('q') || '';
  input.addEventListener('input', draw);
  document.querySelectorAll('#content [data-lf]').forEach(c => c.onclick = () => {
    flt = c.dataset.lf;
    document.querySelectorAll('#content [data-lf]').forEach(x => x.classList.toggle('on', x === c));
    draw();
  });
  if (input.value) draw();
}
function renderTools() {
  renderPage('Outils', toolCats().map(([name, list]) => `<h2 class="wx-h">${name}</h2><div class="tiles tools-grid">` + list.map(([h, k, l]) =>
    `<a class="tile" href="${h}">${icon(k)}<span>${l}</span></a>`).join('') + '</div>').join(''));
}
// Titre de la partie du mode d'emploi (content/fr/Guide.md) pour chaque page d'outil.
const HELP = {
  ...Object.fromEntries(TOOL_ALL.map(([h, , l]) => [h.slice(1), l])),
  '/carte': 'Lieux', '/map-dl': 'Carte', '/actualiser': 'Synchronisation', '/notifications': 'Notifications', '/annonces': 'Annonces', '/historique': 'Historique des notifications', '/partager': 'Partager l\x27application', '/sauvegarde': 'Sauvegarde', '/urgence': 'Urgence',
  '/trajet': 'Météo du trajet', '/note': 'Notes', '/suivre': 'Suivre la trace', '/carburants-prix': 'Carburants', '/carburants-fav': 'Carburants', '/aller': 'Guidage', '/tuiles': 'Tableau de bord',
};
const TOOLS = {
  '/outils': renderTools, '/reglages': renderSettings, '/bibliotheque': renderLibrary, '/map': renderFullMap, '/map-dl': renderCarteDl, '/lampe': renderTorch, '/sifflet': renderWhistle,
  '/soleil': renderSun, '/ciel': renderSky, '/foudre': renderLightning, '/eau': renderBoil,
  '/niveau': renderLevel, '/podometre': renderPedometer, '/antennes': renderCells,
  '/accueil': renderHomeEdit, '/satellites': renderSats, '/notes': renderNotes, '/note': renderNote,
  '/notifications': renderNotifs, '/annonces': renderAnnonces, '/historique': renderHistorique, '/taches': renderTodos, '/calendrier': renderCalendar, '/stock': renderStock, '/conversion': renderConvert, '/radio': renderRadio, '/actualiser': renderRefresh, '/maj': () => location.replace('#/actualiser'), '/trajet': renderRoute, '/calculatrice': renderCalc, '/partager': renderShare, '/sauvegarde': renderBackup, '/urgence': renderUrgence, '/sonometre': renderSound, '/luxmetre': renderLux, '/carburants': () => renderFuel('near'), '/carburants-prix': () => renderFuel('prix'), '/carburants-fav': () => renderFuel('fav'), '/trace': renderTrace, '/aller': renderGoto, '/suivre': renderFollow, '/points': renderPoints, '/morse': renderMorse, '/traduction': renderTraduction, '/dictionnaire': renderDictionnaire, '/lsf': renderLsf, '/pims': renderPims, '/kit': renderKit, '/risques': renderRisques, '/ressources': renderResources, '/observatoire': renderObservatoire,
  '/documents': renderDocuments, '/medicaments': renderMedicaments, '/vitesse': renderVitesse, '/tuiles': renderTuiles,
};

// ---------- Routage ----------
let current = null;
let scrollTimer;
window.addEventListener('scroll', () => {
  if (document.getElementById('hint')) homeHint();
  if (!current) return;
  clearTimeout(scrollTimer);
  const id = current;
  scrollTimer = setTimeout(() => {
    const s = store.get('scroll', {});
    s[id] = Math.round(window.scrollY);
    store.set('scroll', s);
  }, 300);
}, { passive: true });


// ----- Navigation du bas (refonte, lot 4) -----
// Onglet actif déduit de la route. Passer d'une destination principale à une autre remplace l'entrée d'historique :
// le retour ramène à l'écran d'avant, pas à chaque onglet visité.
const NAV_MAIN = ['', '/', '/bibliotheque', '/map', '/map-dl', '/outils', '/urgence'];
function navOf(path) {
  if (path === '/bibliotheque' || path === '/manuel' || path.startsWith('/c/')) return 'bibliotheque';
  if (['/map', '/map-dl', '/carte', '/ressources'].includes(path)) return 'carte';
  if (path === '/urgence') return 'urgence';
  if (['', '/', '/reglages', '/accueil'].includes(path) || !TOOLS[path] && !['/boussole', '/meteo', '/applis'].includes(path)) return 'accueil';
  return 'outils';
}
function setNav(path) {
  const k = navOf(path);
  document.querySelectorAll('.bottomnav .nav-i').forEach(a => {
    const on = a.dataset.nav === k;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}
document.querySelectorAll('.bottomnav .nav-i').forEach(a => a.addEventListener('click', e => {
  e.preventDefault();
  const href = a.dataset.nav === 'carte' ? (carteAny() ? '#/map' : '#/map-dl') : a.getAttribute('href');
  const here = location.hash.replace(/^#/, '').split('?')[0];
  if (location.hash === href) return window.scrollTo(0, 0);
  if (NAV_MAIN.includes(here)) location.replace(href); else location.hash = href;
}));
function route() {
  mapsCheck();
  syncIcon();
  const [path, query] = location.hash.replace(/^#/, '').split('?');
  const params = new URLSearchParams(query || '');
  // Anciennes adresses (TOOL_MOVED) qui ne sont plus des pages : remplacées par leur destination, paramètres compris.
  const moved = TOOL_MOVED['#' + path];
  if (moved && (path === '/ressources' ? !params.get('c') : !TOOLS[path] && !['/carte', '/meteo', '/boussole', '/applis', '/manuel'].includes(path))) {
    location.replace(moved + (query ? '?' + query : ''));
    return;
  }
  setNav(path);
  const q = params.get('q') || '';
  const m = path.match(/^\/c\/(.+)$/);
  // Le GPS reste allumé tant que Réseau attend une position, même sur une autre page.
  if (!GPS_PAGES.includes(path) && !refreshFix && window.Offline) Offline.stop();
  onFix = null;
  stopTools();
  current = null;
  // Bouton ? : ouvre la partie du mode d'emploi qui porte le nom de l'outil.
  const help = HELP[path];
  const aide = () => { location.hash = `#/c/Guide?s=${encodeURIComponent(help)}`; };
  // Une page qui a aussi un menu ⋮ y range l'aide (2.0.16) : deux icônes repoussaient ? au milieu de la barre.
  const more = MORE[path] && help ? [...MORE[path], ['Aide', aide]] : MORE[path];
  $('#help').hidden = !help || !!MORE[path];
  $('#help').onclick = aide;
  $('#more').hidden = !more;
  $('#more').onclick = () => openMore(more);
  if (m && TITLE[m[1]]) {
    current = m[1];
    document.body.className = 'reading';
    renderChapter(m[1], q, params.get('s'));
  } else if (path === '/manuel') {
    document.body.className = 'reading';
    renderPage(MANUAL, manualIndex(), params.get('s'));
  } else if (path === '/boussole') {
    document.body.className = 'reading';
    renderCompass();
  } else if (TOOLS[path]) {
    document.body.className = 'reading';
    TOOLS[path]();
  } else if (path === '/carte') {
    document.body.className = 'reading';
    renderMap(params.get('s'));
  } else if (path === '/meteo') {
    document.body.className = 'reading';
    renderWeather();
  } else if (path === '/applis') {
    document.body.className = 'reading';
    renderApps();
  } else {
    document.body.className = 'home';
    renderHome();
    $('#q').value = q;
    renderResults();
    window.scrollTo(0, 0);
  }
}

// Retour : une même page peut figurer deux fois de suite dans l'historique (trace enregistrée, page qui renvoie ailleurs) ;
// on saute ces doublons pour que le retour change toujours de page.
let backFrom = null, backTimer = null;
function markBack() { if (document.querySelector('.modal')) return; backFrom = location.hash; clearTimeout(backTimer); backTimer = setTimeout(() => { backFrom = null; }, 1500); }
$('#back').addEventListener('click', () => {
  if (history.length > 1) { markBack(); history.back(); }
  else location.hash = '#/';
});
// Entre deux entrées de même adresse, seul popstate est émis (pas hashchange).
window.addEventListener('popstate', () => { if (backFrom && location.hash === backFrom) history.back(); });
window.addEventListener('hashchange', () => {
  if (backFrom && location.hash === backFrom) return;
  backFrom = null;
  route();
});
window.addEventListener('hashchange', () => gpsIcon());
// Tirer la page vers le bas, depuis son haut : relance son actualisation (même effet que son bouton Actualiser).
const PULL_BTN = ['#dget', '#plget', '#wxget', '#rget'];
function pullAction() {
  if (location.hash.startsWith('#/actualiser')) return () => renderRefresh(true);
  const b = PULL_BTN.map(s => $(s)).find(x => x && !x.disabled);
  return b ? () => b.click() : null;
}
const pullEl = document.createElement('div');
pullEl.className = 'pull';
pullEl.innerHTML = icon('sync');
document.body.append(pullEl);
let pullY = null, pullD = 0;
document.addEventListener('touchstart', e => {
  pullY = window.scrollY <= 0 && !document.body.classList.contains('home') && pullAction() ? e.touches[0].clientY : null;
  pullD = 0;
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (pullY === null) return;
  pullD = Math.max(0, e.touches[0].clientY - pullY);
  pullEl.style.transform = `translate(-50%, ${Math.min(pullD / 2, 80)}px) rotate(${pullD * 2}deg)`;
  pullEl.classList.toggle('on', pullD > 0);
  pullEl.classList.toggle('ready', pullD > 140);
}, { passive: true });
document.addEventListener('touchend', () => {
  if (pullY === null) return;
  const go = pullD > 140 && pullAction();
  pullY = null; pullD = 0;
  pullEl.classList.remove('on', 'ready');
  pullEl.style.transform = '';
  if (go) go();
});
// Démarrage, une fois tout le code chargé : l'horloge utilise des constantes définies dans tout le fichier
// (un appel plus haut bloquait toute la page au démarrage, en 1.22 et 1.25).
tick();
setInterval(tick, 10000);
document.addEventListener('visibilitychange', tick);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshResume(); else autoRefresh(); });
setInterval(gpsIcon, 5000);
gpsIcon();
route();
syncReminders();
if (window.Maint) onNet(Maint.online());
try { autoRefresh(); } catch (e) { console.error(e); }
try { bootShow(); } catch (e) { console.error(e); }
setTimeout(() => { bootWindow = false; }, 3000);
// Sauvegarde automatique à l'ouverture (après le premier affichage) et à la fermeture.
setTimeout(backupAuto, 5000);
document.addEventListener('visibilitychange', () => { if (document.hidden) backupAuto(); });
// Résultat d'un export ou d'un import arrivé pendant qu'Offline redémarrait (Android l'a fermé derrière le sélecteur).
setTimeout(() => { const m = window.Sauvegarde && Sauvegarde.message ? Sauvegarde.message() : ''; if (m) window.onBackup(m); }, 800);

// Rappel des applications conseillées qui manquent : une fois, puis une fois après chaque nouvelle version.
function appsReminder() {
  if (!window.Apps) return;
  const miss = missingApps();
  if (!miss.length) return;
  const version = ((CONTENT.Credits || '').match(/Version ([\d.]+)/) || [])[1] || '';
  if (store.get('appsReminder', '') === version) return;
  store.set('appsReminder', version);
  const box = document.createElement('div');
  box.className = 'modal';
  box.innerHTML = `<div class="modal-card"><h2>Applications conseillées</h2><p>${APPS_NOTE}</p>
    <ul>${miss.map(([, n]) => `<li>${n}</li>`).join('')}</ul>
    <div class="actions"><button class="btn" id="mlater">Plus tard</button><button class="btn solid" id="mget">Choisir</button></div></div>`;
  openDialog(box);
  const close = () => box.remove();
  box.querySelector('#mlater').onclick = close;
  box.querySelector('#mget').onclick = () => { close(); uiAfterClose(() => { location.hash = '#/applis'; }); };
}

// Fenêtre de bienvenue, une seule fois (premier démarrage, ou première ouverture après la mise à jour qui l'a ajoutée) :
// présentation d'Offline et accès au mode d'emploi. Viennent ensuite la localisation, la carte du département, puis les applications.
// Localisation, une fois : autorisation d'Android, puis, si l'interrupteur « Localisation » est coupé, proposition
// de l'activer. Attend qu'aucune autre fenêtre (bienvenue, applications) ne soit ouverte.
// ----- Autonomie : localisation et réseau à chaque ouverture (décision de Jim du 11/11) -----
// Tout doit être téléchargé dès l'ouverture pour que l'app reste autonome juste après, en cas de coupure.
// Une fenêtre par manque, une seule fois par ouverture ; jamais par-dessus la page Urgence.
const AUTO_WHY = 'Pour télécharger la météo, les lieux et les risques autour de vous, et rester autonome en cas de coupure.';
let autoChecked = false;
function locationReady() { return !window.Offline || !Offline.allowed || (Offline.allowed() && locationOn()); }
function autoAsk(title, go, onGo, next) {
  const box = document.createElement('div');
  box.className = 'modal';
  box.innerHTML = `<div class="modal-card"><h2>${title}</h2><p>${AUTO_WHY}</p>
    <div class="actions">${btn('Plus tard', { id: 'alater' })}${btn(go, { kind: 'solid', id: 'ago' })}</div></div>`;
  openDialog(box);
  box.querySelector('#alater').onclick = () => { box.remove(); setTimeout(next, 300); };
  box.querySelector('#ago').onclick = () => { box.remove(); onGo(); setTimeout(next, 300); };
}
function checkAutonomie() {
  if (autoChecked) return;
  if (location.hash.startsWith('#/urgence')) return window.addEventListener('hashchange', checkAutonomie, { once: true });
  if (document.querySelector('.modal')) return setTimeout(checkAutonomie, 800);
  autoChecked = true;
  const net = () => {
    if (!window.Maint || Maint.online()) return autoRefresh();
    autoAsk('Activer le réseau', 'Ouvrir les réglages', () => { if (Maint.openNetwork) Maint.openNetwork(); }, autoRefresh);
  };
  if (locationReady()) return net();
  autoAsk('Activer la localisation', 'Activer', () => Offline.openLocationSettings(), net);
}
if (window.Annonces) Annonces.verifier();
(function welcome() {
  setTimeout(() => carteOffre(appsReminder), 2500);
  if (store.get('welcomed', false)) return setTimeout(checkAutonomie, 1200);
  store.set('welcomed', true);
  // Première ouverture : trois écrans, chacun peut être passé ; à la fin, localisation, réseau et téléchargement.
  const steps = [
    ['Bienvenue dans Offline', 'Trois encyclopédies, Survie, Santé et Autonomie, une carte et des outils pratiques, qui fonctionnent sans internet.',
      `<div class="onb-pics">${[['book', 'Bibliothèque'], ['map', 'Carte'], ['tools', 'Outils']].map(([k, l]) => `<span>${icon(k)}${l}</span>`).join('')}</div>`],
    ['Préparer l’autonomie', 'Offline télécharge la météo, les lieux, les risques et la carte de votre département. Activez la localisation et le réseau : ensuite, tout reste utilisable sans réseau.', ''],
    ['C’est prêt', 'En bas : Accueil, Bibliothèque, Carte, Outils et SOS. En haut à droite, le bouton d’état résume la position, le réseau et les données.', ''],
  ];
  const box = document.createElement('div');
  box.className = 'modal';
  let i = 0;
  const show = () => {
    const [t, p, extra] = steps[i], last = i === steps.length - 1;
    box.innerHTML = `<div class="modal-card welcome"><p class="onb-step">${i + 1} / ${steps.length}</p><h2>${t}</h2><p>${p}</p>${extra}
      <div class="actions">${last ? btn('Mode d’emploi', { id: 'wguide' }) : btn('Passer', { id: 'wskip' })}${btn(last ? 'Activer et télécharger' : 'Suivant', { kind: 'solid', id: 'wnext' })}</div></div>`;
    const done = () => { box.remove(); setTimeout(checkAutonomie, 300); };
    box.querySelector('#wnext').onclick = () => { if (last) done(); else { i++; show(); box.querySelector('#wnext').focus(); } };
    const skip = box.querySelector('#wskip');
    if (skip) skip.onclick = done;
    const guide = box.querySelector('#wguide');
    if (guide) guide.onclick = () => { done(); uiAfterClose(() => { location.hash = '#/c/Guide'; }); };
  };
  show();
  openDialog(box);
})();
