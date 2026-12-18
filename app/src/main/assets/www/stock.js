// ----- Stock alimentaire (2.0.32) -----
// Lots : store 'stock' = [{ id, code, nom, cat, dlc (AAAA-MM-JJ ou ''), qte, at }], la date limite la plus proche en tête.
// Base personnelle : store 'stockBase' = { code: { nom, cat } }, complétée à chaque enregistrement. Un code absent de la base
// est demandé à Open Food Facts (Produits.chercher, Produits.java) s'il y a du réseau.
// Ajout guidé en trois étapes : photo du code-barres (OCR.barcode, ZXing), photo de la date limite (Tesseract, ocrImage de
// trad.js), vérification. Chaque photo est aussi lue comme code 2D GS1 (DataMatrix, QR) : la date limite y est parfois.
// Rappels : une notification à 9 h, STOCK_AVANT jours avant chaque date limite (syncReminders, app.js).
// Android ferme souvent l'app pendant la prise de vue : l'ajout en cours est gardé (store 'stockEnCours') et repris à la
// réouverture du Stock, avec la photo restée prête (OCR.prete).
// Chargé avant app.js : n'utilise ses fonctions qu'à l'appel.
const STOCK_CATS = ['Eau et boissons', 'Lait et laitages', 'Conserves', 'Féculents et légumineuses', 'Sucré et petit-déjeuner',
  'Condiments et huiles', 'Surgelés', 'Frais', 'Bébé', 'Animaux', 'Hygiène et santé', 'Autre'];
// Catégories Open Food Facts (categories_tags) → catégorie du stock ; la première qui correspond l'emporte.
const STOCK_TAGS = [
  ['Surgelés', /^en:frozen/],
  ['Bébé', /^en:baby/],
  ['Animaux', /^en:(pet|dog|cat)-food/],
  ['Conserves', /^en:canned/],
  ['Lait et laitages', /^en:(plant-based-milks|milks|dairies|dairy-substitutes|cheeses|yogurts|creams)$/],
  ['Sucré et petit-déjeuner', /^en:(breakfast-cereals|biscuits|sweet-snacks|chocolates|sugars|jams|honeys|sweet-spreads|confectioneries|desserts|compotes)$/],
  ['Féculents et légumineuses', /^en:(pastas|rices|cereal-grains|legumes|pulses|flours|semolinas|breads|potatoes|cereals-and-potatoes)$/],
  ['Condiments et huiles', /^en:(condiments|sauces|fats|vegetable-oils|oils|salts|spices|vinegars|mustards|broths|herbs)$/],
  ['Eau et boissons', /^en:(waters|beverages|coffees|teas|juices)$/],
  ['Frais', /^en:(meats|fishes|seafood|fruits|vegetables|eggs)$/],
];
const STOCK_AVANT = 7;
const stockLots = () => store.get('stock', []);
const stockBase = () => store.get('stockBase', {});
// stockStep : null (liste), 'code', 'date', 'form'. stockF : produit en cours d'ajout ou de modification.
// stockLookup : '' | 'run' (recherche en ligne) | 'absent' | 'reseau' (échec) | 'hors' (pas de réseau).
let stockStep = null, stockF = null, stockCat = '', stockBusy = false, stockLookup = '', stockQ = '';
// Photo demandée depuis le formulaire : 'code' (relire le code-barres) ou 'date'.
let stockCible = 'date', stockReprise = false, stockFocusDate = false;
const stockGarde = () => store.set('stockEnCours', stockStep && stockF ? { step: stockStep, F: stockF, cible: stockCible } : null);

const stockCatOf = tags => (STOCK_TAGS.find(([, re]) => (tags || []).some(t => re.test(t))) || [''])[0];
const stockFmt = d => fromYmd(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const stockOnline = () => window.Maint ? Maint.online() : navigator.onLine;
const pad2 = n => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(y, m, 0).getDate();
// AAMMJJ des codes GS1 ; un jour 00 veut dire la fin du mois.
function gs1Date(s) {
  const y = 2000 + +s.slice(0, 2), m = +s.slice(2, 4), d = +s.slice(4, 6);
  if (m < 1 || m > 12) return '';
  return `${y}-${pad2(m)}-${pad2(d || lastDay(y, m))}`;
}
// Texte lu par ZXing → { code (EAN), dlc }. EAN ou UPC : chiffres seuls ; GS1 DataMatrix : 01 (GTIN) et 17 ou 15 (dates) ;
// GS1 Digital Link (QR) : adresse avec /01/GTIN et 17=AAMMJJ.
function stockParseCode(raw) {
  const t = String(raw || '').replace(/^\]\w\d/, '');
  if (/^\d{8,14}$/.test(t)) return { code: t.length === 14 ? t.replace(/^0/, '') : t, dlc: '' };
  const link = t.match(/\/01\/(\d{14})/);
  if (link) {
    const d = t.match(/[?&/]1[57][=/](\d{6})/);
    return { code: link[1].replace(/^0/, ''), dlc: d ? gs1Date(d[1]) : '' };
  }
  const FIXE = { '00': 18, '01': 14, '02': 14, '11': 6, '12': 6, '13': 6, '15': 6, '16': 6, '17': 6 };
  const r = { code: '', dlc: '' };
  let s = t;
  while (s.length > 2) {
    const ai = s.slice(0, 2);
    if (FIXE[ai]) {
      const v = s.slice(2, 2 + FIXE[ai]);
      if (ai === '01') r.code = v.replace(/^0/, '');
      if (ai === '17' || (ai === '15' && !r.dlc)) r.dlc = gs1Date(v);
      s = s.slice(2 + FIXE[ai]).replace(/^\x1d/, '');
    } else {
      // Champ de longueur variable (lot, série…) : jusqu'au séparateur GS ; la suite est ignorée sans lui.
      const i = s.indexOf('\x1d');
      if (i < 0) break;
      s = s.slice(i + 1);
    }
  }
  return r;
}
// Date limite dans le texte lu sur la photo. Formats : 12/03/2027, 12.03.27, 12 03 2027, 03/2027 (fin du mois), 12 MARS 2027,
// MAR 2027, 12/03 (année à venir). Les confusions fréquentes de l'OCR (O→0, l→1, S→5…) sont corrigées entre deux chiffres.
// Parmi les dates plausibles (d'il y a dix ans à dans quinze ans : un produit oublié peut être périmé depuis longtemps),
// la plus tardive : une date de fabrication est plus ancienne.
const STOCK_MOIS = { jan: 1, fev: 2, mar: 3, avr: 4, mai: 5, juin: 6, jun: 6, juil: 7, jul: 7, aou: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function stockParseDate(text) {
  // Numéro de lot (« L 26 44 2 27 58 16:46 », « Lot : 2 27 58 ») retiré : ses chiffres séparés par des espaces imitent une date.
  const brut = fold(String(text || '')).replace(/\b(?:lot|l)\s*[:.n°]*\s*\d+(?![\d/.\-])(?:[ :]+\d+(?![\d/.\-]))+/g, ' ');
  const t = brut.replace(/(?<=\d[/.\- ]?)[oqilsb]|[oqilsb](?=[/.\- ]?\d)/g, c => ({ o: '0', q: '0', i: '1', l: '1', s: '5', b: '8' })[c]);
  const now = new Date(), min = ymd(new Date(now.getFullYear() - 10, now.getMonth(), now.getDate())),
    max = ymd(new Date(now.getFullYear() + 15, now.getMonth(), now.getDate()));
  const found = [];
  const add = (y, m, d) => {
    y = y < 100 ? 2000 + y : y;
    if (m < 1 || m > 12 || d < 1 || d > lastDay(y, m)) return;
    const s = `${y}-${pad2(m)}-${pad2(d)}`;
    if (s >= min && s <= max) found.push(s);
  };
  let m;
  // Par ordre de confiance : une date à barres, points ou tirets (et les mois en lettres), puis mois et année
  // (« 01/2028 »), puis seulement une date à espaces, que les numéros de lot imitent (« L 26 44 2 27 58 » : 4 2 27).
  // Sans garde avant le jour : les barres d'un code-barres voisin se lisent parfois comme des 1 collés à la date (112/03/2027).
  // Recherche à chaque position (lastIndex + 1) : un chiffre parasite devant la date (« 8 20-07-24 ») ne doit pas la masquer.
  const complete = sep => {
    const re = new RegExp(`(\\d{1,2})${sep}(\\d{1,2})${sep}(\\d{4}|\\d{2})(?!\\d)`, 'g');
    while ((m = re.exec(t))) { add(+m[3], +m[2], +m[1]); re.lastIndex = m.index + 1; }
  };
  complete('[/.\\-]');
  const mois = new RegExp(`(?<!\\d)(?:(\\d{1,2})\\s*)?(${Object.keys(STOCK_MOIS).join('|')})[a-z]*\\.?\\s*(\\d{4}|\\d{2})(?!\\d)`, 'g');
  while ((m = mois.exec(brut))) { const y = +m[3], mo = STOCK_MOIS[m[2]]; add(y, mo, m[1] ? +m[1] : lastDay(y < 100 ? 2000 + y : y, mo)); }
  if (!found.length) {
    const my = /(?<![\d/.\-])(\d{1,2})[/.\-](\d{4})(?![\d/.\-\p{L}])/gu;
    while ((m = my.exec(t))) add(+m[2], +m[1], lastDay(+m[2], +m[1]));
  }
  if (!found.length) complete(' ');
  if (!found.length) {
    const my = /(?<![\d/.\-])(\d{1,2}) (\d{4})(?![\d/.\-\p{L}])/gu;
    while ((m = my.exec(t))) add(+m[2], +m[1], lastDay(+m[2], +m[1]));
  }
  if (!found.length) {
    // Formats courts sur le texte non corrigé, sans lettre accolée : « 1/2L » n'est pas janvier 2021.
    const court = /(?<![\d/.\-\p{L}])(\d{1,2})[/.-](\d{2})(?![\d/.\-\p{L}])/gu;
    while ((m = court.exec(brut))) {
      const a = +m[1], b = +m[2];
      if (b > 12) add(b, a, lastDay(2000 + b, a));
      else {
        const y = now.getFullYear(), cette = `${y}-${pad2(b)}-${pad2(a)}`;
        add(cette >= ymd(now) ? y : y + 1, b, a);
      }
    }
  }
  return found.sort().pop() || '';
}

function stockReminders() {
  if (!toolVu(['#/stock'])) return [];
  const jours = {};
  stockLots().filter(l => l.dlc).forEach(l => (jours[l.dlc] = jours[l.dlc] || []).push(l.nom));
  return Object.entries(jours).map(([d, noms]) => ({
    id: 'stock-' + d, at: fromYmd(d).getTime() - STOCK_AVANT * DAY + 9 * 3600e3,
    title: 'Stock', text: `Avant le ${stockFmt(d)} : ${noms.join(', ')}`,
  }));
}

// Code tapé : les 2 ou 5 chiffres du petit code ajouté à droite de certains codes-barres (numéro d'édition, « 02 »)
// sont retirés quand le reste est un code EAN-13 (ou EAN-8) valide.
const eanOk = c => {
  const d = [...c].map(Number), k = d.pop();
  return (10 - d.reverse().reduce((t, x, i) => t + x * (i % 2 ? 1 : 3), 0) % 10) % 10 === k;
};
function stockNormCode(c) {
  c = String(c || '').replace(/\D/g, '');
  for (const base of [13, 8]) if ([base + 2, base + 5].includes(c.length) && eanOk(c.slice(0, base)) && !(c.length <= 14 && eanOk(c))) return c.slice(0, base);
  return c;
}
// Réponse d'Open Food Facts attendue 25 s au plus : au-delà, « Recherche impossible » (le nom se tape).
let stockAttente = 0;
function stockSetCode(code) {
  code = stockNormCode(code);
  stockF.code = code;
  const b = stockBase()[code];
  if (b) {
    if (!stockF.nom) stockF.nom = b.nom;
    if (!stockF.cat) stockF.cat = b.cat || '';
    stockLookup = '';
  } else if (window.Produits && stockOnline()) {
    stockLookup = 'run';
    Produits.chercher(code);
    clearTimeout(stockAttente);
    stockAttente = setTimeout(() => { if (stockF && stockF.code === code && stockLookup === 'run') onProduit({ code, error: 'reseau' }); }, 25000);
  } else stockLookup = 'hors';
}
window.onProduit = r => {
  if (!stockF || r.code !== stockF.code) return;
  clearTimeout(stockAttente);
  stockLookup = r.error ? 'reseau' : r.absent ? 'absent' : '';
  if (!stockLookup) {
    const marque = r.marque && !fold(r.nom).includes(fold(r.marque)) ? r.marque : '';
    const qte = r.qte && !fold(r.nom).includes(fold(r.qte)) ? r.qte : '';
    if (!stockF.nom) stockF.nom = [r.nom, marque, qte].filter(Boolean).join(' ');
    if (!stockF.cat) stockF.cat = stockCatOf(r.cats);
  }
  if (!location.hash.startsWith('#/stock')) return;
  // Formulaire ouvert : on remplit les champs restés vides sans redessiner (la saisie en cours est gardée).
  const n = $('#skn');
  if (stockStep === 'form' && n) {
    if (!n.value) n.value = stockF.nom;
    document.querySelectorAll('[data-fc]').forEach(c => c.classList.toggle('on', c.dataset.fc === stockF.cat));
    const s = $('#skst');
    if (s) s.textContent = stockStatus();
  } else renderStock();
};
const stockStatus = () => ({ run: 'Recherche…', absent: 'Produit inconnu', reseau: 'Recherche impossible', hors: 'Pas de réseau' })[stockLookup] || '';

function stockStart(lot) {
  stockF = lot ? { ...lot } : { code: '', nom: '', cat: '', dlc: '', qte: 1 };
  stockStep = lot ? 'form' : 'code';
  stockLookup = '';
  stockBusy = false;
  renderStock();
  if (!lot) stockPhoto();
}
function stockStop() {
  stockStep = null;
  stockF = null;
  stockGarde();
  renderStock();
}
// Date limite lue sur la photo : texte brut de Tesseract, sans le tri des mots peu sûrs de la Traduction (ocrTrie), qui écarte
// les dates imprimées en points dès que des chiffres plus nets (ceux du code-barres) sont sur la même photo.
async function stockDate(b64) {
  try {
    const w = await ocrCharge('fr');
    const { data } = await w.recognize(tradOctets(b64));
    return stockParseDate(data.text);
  } catch (e) { console.error(e); return ''; }
}
// Zone du cadre (viseur) : petite image, donc plusieurs essais rapides. Gris et contraste, puis un léger flou qui soude
// les points des dates imprimées en points ; découpage du texte « épars » (11) puis « en bloc » (6).
const STOCK_ESSAIS = [['grayscale(1) contrast(1.8)', '11'], ['grayscale(1) blur(1.5px) contrast(2)', '6'], ['none', '11']];
// Lectures du stock à la file (viseur en continu, déclencheur) : chacune règle son découpage et remet le réglage
// par défaut (3) à la fin, sans se mêler à une autre.
let stockOcrFile = Promise.resolve();
const stockOcr = fn => (stockOcrFile = stockOcrFile.then(fn, fn));
// Un essai : filtre de canvas et découpage du texte ; renvoie la date trouvée ou ''.
async function stockEssai(w, img, filtre, psm) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const x = c.getContext('2d');
  x.filter = filtre;
  x.drawImage(img, 0, 0);
  await w.setParameters({ tessedit_pageseg_mode: psm });
  const { data } = await w.recognize(tradOctets(c.toDataURL('image/jpeg', 0.92).split(',')[1]));
  return stockParseDate(data.text);
}
const stockImg = async b64 => { const img = new Image(); img.src = `data:image/jpeg;base64,${b64}`; await img.decode(); return img; };
// Code-barres écrit en chiffres (étiquette sans barres, barres abîmées) : 13 chiffres, éventuellement séparés par des
// espaces (« 3 256228 975041 »), dont la clé de contrôle EAN-13 est juste.
function stockEanTexte(text) {
  const t = String(text || '').replace(/[oO]/g, '0').replace(/[il|]/g, '1');
  for (const m of t.match(/\d[\d ]{11,20}\d/g) || []) {
    const d = m.replace(/ /g, '');
    for (let i = 0; i + 13 <= d.length; i++) if (eanOk(d.slice(i, i + 13))) return d.slice(i, i + 13);
  }
  return '';
}
// Lecture d'une zone, tournée de `deg` degrés (le téléphone n'est jamais tout à fait droit ; la boucle du viseur
// alterne 0, +3 et −3).
function stockCodeZone(b64, deg = 0) {
  return stockOcr(async () => {
    try {
      const img = await stockImg(b64), w = await ocrCharge('fr');
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const x = c.getContext('2d');
        x.fillStyle = '#fff';
        x.fillRect(0, 0, c.width, c.height);
        x.filter = 'grayscale(1) contrast(1.8)';
        x.translate(c.width / 2, c.height / 2);
        x.rotate(deg * Math.PI / 180);
        x.translate(-c.width / 2, -c.height / 2);
        x.drawImage(img, 0, 0);
        await w.setParameters({ tessedit_pageseg_mode: '11' });
        const { data } = await w.recognize(tradOctets(c.toDataURL('image/jpeg', 0.92).split(',')[1]));
        return stockEanTexte(data.text);
      } finally { await w.setParameters({ tessedit_pageseg_mode: '3' }); }
    } catch (e) { console.error(e); }
    return '';
  });
}
function stockDateZone(b64, essais = STOCK_ESSAIS) {
  return stockOcr(async () => {
    // Date imprimée en points (jet d'encre) : lue par Matrice.java, que Tesseract lit mal.
    try { const d = window.OCR && OCR.matrice ? stockParseDate(OCR.matrice(b64)) : ''; if (d) return d; } catch (e) { console.error(e); }
    try {
      const img = await stockImg(b64), w = await ocrCharge('fr');
      try {
        for (const [filtre, psm] of essais) {
          const d = await stockEssai(w, img, filtre, psm);
          if (d) return d;
        }
      } finally { await w.setParameters({ tessedit_pageseg_mode: '3' }); }
    } catch (e) { console.error(e); }
    return '';
  });
}
// Photo revenue de l'appareil ou de la galerie (window.onOCRImage, trad.js).
async function stockImage(ok, direct, zoneDate, codeLu) {
  const b64 = direct || (ok && window.OCR ? OCR.image() : null);
  if (!b64 || !stockF) return renderStock();
  const step = stockStep, lu = stockParseCode(codeLu || OCR.barcode());
  if (step === 'form' && stockCible === 'code') {
    if (!lu.code) { renderStock(); return toast('Code-barres non lu'); }
    if (lu.code !== stockF.code) { stockF.nom = ''; stockF.cat = ''; stockSetCode(lu.code); }
    if (lu.dlc) stockF.dlc = lu.dlc;
    return renderStock();
  }
  if (lu.code && (step === 'code' || !stockF.code)) stockSetCode(lu.code);
  if (lu.dlc) stockF.dlc = lu.dlc;
  if (step === 'code') {
    if (!lu.code) { renderStock(); return toast('Code-barres non lu'); }
    if (!stockF.dlc) {
      // La date est souvent imprimée près du code-barres : une seule photo suffit alors.
      stockStep = 'date';
      stockBusy = true;
      renderStock();
      const d = await stockDate(b64);
      stockBusy = false;
      if (!stockF || !location.hash.startsWith('#/stock')) return;
      if (d) stockF.dlc = d;
    }
    stockStep = stockF.dlc ? 'form' : 'date';
    renderStock();
    if (stockStep === 'date') stockPhoto();
    return;
  }
  if (lu.dlc) { stockStep = 'form'; return renderStock(); }
  stockBusy = true;
  renderStock();
  // Viseur : d'abord la zone du cadre, agrandie (moins de texte parasite), puis la photo entière.
  const d = (zoneDate && await stockDateZone(zoneDate)) || await stockDate(b64);
  stockBusy = false;
  if (!stockF || !location.hash.startsWith('#/stock')) return;
  // Date non lue : l'écran Vérifier s'ouvre sur la date, à saisir (ou reprendre en photo avec l'icône voisine).
  if (d) stockF.dlc = d; else stockFocusDate = true;
  stockStep = 'form';
  renderStock();
  if (!d) toast('Date non lue');
}

// Viseur dans la page (getUserMedia, comme le Ciel) : Offline ne passe plus par l'appareil photo du téléphone, qui le
// faisait souvent redémarrer. Code-barres : image analysée plusieurs fois par seconde (OCR.lireCode, ZXing), photo prise
// dès qu'un code est lu. Date limite : déclencheur. L'étape du parcours est affichée en haut. Sans caméra : appareil photo.
let stockCam = null;
const stockViseurMode = () => stockStep === 'code' || (stockStep === 'form' && stockCible === 'code') ? 'code' : 'date';
function stockPhoto() {
  if (!window.OCR) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !OCR.lireCode) return OCR.photo();
  stockViseur(stockViseurMode());
}
function stockViseurFin() {
  if (!stockCam) return;
  clearInterval(stockCam.boucle);
  clearInterval(stockCam.rebours);
  if (stockCam.natif) { Viseur.fermer(); document.documentElement.classList.remove('viseur-natif'); }
  stockCam.flux && stockCam.flux.getTracks().forEach(t => t.stop());
  stockCam.el.remove();
  stockCam = null;
}
// Zone du cadre dans l'image de la vidéo (0 à 1), la vidéo remplissant l'écran (object-fit: cover), agrandie de `marge`.
function stockZone(v, cadre, marge = 0) {
  const e = v.getBoundingClientRect(), c = cadre.getBoundingClientRect();
  const k = Math.max(e.width / v.videoWidth, e.height / v.videoHeight), dx = (e.width - v.videoWidth * k) / 2, dy = (e.height - v.videoHeight * k) / 2;
  const x = (c.left - e.left - dx) / k / v.videoWidth, y = (c.top - e.top - dy) / k / v.videoHeight;
  const w = c.width / k / v.videoWidth, h = c.height / k / v.videoHeight, mx = w * marge / 2, my = h * marge / 2;
  const x0 = Math.max(0, x - mx), y0 = Math.max(0, y - my);
  return { x: x0, y: y0, w: Math.min(1, x + w + mx) - x0, h: Math.min(1, y + h + my) - y0 };
}
// Image (vidéo, photo) → JPEG base64 : toute l'image ou une zone, ramenée à `large` pixels de large (agrandie au besoin).
function stockJpeg(src, sw, sh, large, z = { x: 0, y: 0, w: 1, h: 1 }, agrandir = false) {
  const cw = sw * z.w, ch = sh * z.h, k = agrandir ? large / cw : Math.min(1, large / cw), c = document.createElement('canvas');
  c.width = Math.round(cw * k); c.height = Math.round(ch * k);
  c.getContext('2d').drawImage(src, sw * z.x, sh * z.y, cw, ch, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.92).split(',')[1];
}
// Photo en pleine résolution (ImageCapture : mise au point et capteur entier) ; à défaut, image de la vidéo.
// Sans flash (il blanchissait l'image) ; photo écartée si son orientation diffère de la vidéo (zone du cadre fausse).
async function stockPhotoHd(piste, v) {
  try {
    if (!window.ImageCapture) throw 0;
    const ic = new ImageCapture(piste), delai = () => new Promise((_, ko) => setTimeout(ko, 5000));
    const blob = await Promise.race([ic.takePhoto({ fillLightMode: 'off' }).catch(() => ic.takePhoto()), delai()]);
    const img = await createImageBitmap(blob);
    if ((img.width > img.height) !== (v.videoWidth > v.videoHeight)) throw 0;
    return [img, img.width, img.height];
  } catch { return [v, v.videoWidth, v.videoHeight]; }
}
// Caméra du viseur. Sur les téléphones à plusieurs objectifs, « la caméra arrière » donnée par défaut est parfois le
// grand-angle, sans mise au point automatique (image floue de près) : on garde la première caméra arrière qui fait
// la mise au point en continu, retenue pour les fois suivantes.
const STOCK_VIDEO = { width: { ideal: 1920 }, height: { ideal: 1080 } };
const camAuto = piste => ((piste.getCapabilities && piste.getCapabilities().focusMode) || []).includes('continuous');
async function stockCamera() {
  const ouvrir = video => navigator.mediaDevices.getUserMedia({ video: { ...STOCK_VIDEO, ...video }, audio: false });
  const retenue = store.get('stockCamId', '');
  if (retenue) {
    try { return await ouvrir({ deviceId: { exact: retenue } }); } catch { store.set('stockCamId', ''); }
  }
  const flux = await ouvrir({ facingMode: 'environment' });
  const piste = flux.getVideoTracks()[0];
  if (camAuto(piste) || !navigator.mediaDevices.enumerateDevices) return flux;
  const ids = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.deviceId && d.deviceId !== piste.getSettings().deviceId).map(d => d.deviceId);
  for (const id of ids) {
    let autre = null;
    try { autre = await (flux.getTracks().forEach(t => t.stop()), ouvrir({ deviceId: { exact: id } })); } catch { continue; }
    const p = autre.getVideoTracks()[0], arriere = (p.getSettings().facingMode || 'environment') === 'environment';
    if (arriere && camAuto(p)) { store.set('stockCamId', id); return autre; }
    autre.getTracks().forEach(t => t.stop());
  }
  return ouvrir({ facingMode: 'environment' });
}
function stockViseur(mode) {
  stockViseurFin();
  const parcours = stockStep !== 'form';
  const titre = mode === 'code' ? (parcours ? '1/2 · Code-barres' : 'Code-barres') : (parcours ? '2/2 · Date limite' : 'Date limite');
  // Caméra d'Android sous la page (Viseur.java) quand elle est là ; sinon la vidéo de la page.
  const natif = !!(window.Viseur && Viseur.ouvrir);
  const el = document.createElement('div');
  el.className = `viseur viseur-${mode}${natif ? ' natif' : ''}`;
  el.innerHTML = `${natif ? '' : '<video playsinline muted></video>'}<div class="viseur-cadre"></div>
    <div class="viseur-haut"><b>${titre}</b>${mode === 'date' && stockF && (stockF.nom || stockF.code) ? `<small>${uiEsc(stockF.nom || stockF.code)}</small>` : ''}</div>
    <div class="viseur-bas"><button class="btn" id="vsno">Annuler</button>
      <button class="viseur-declic" id="vsgo" aria-label="Prendre la photo"></button>
      <button class="mv" id="vslamp" aria-label="Lampe" hidden>${icon('torch')}</button></div>`;
  document.body.appendChild(el);
  if (natif) document.documentElement.classList.add('viseur-natif');
  stockCam = { el, flux: null, boucle: 0, rebours: 0, fini: false, natif, pret: false, photo: null, prendre: null, lampe: null };
  const cam = stockCam, v = el.querySelector('video'), cadre = el.querySelector('.viseur-cadre');
  let piste = null;
  const pret = () => natif ? cam.pret : !!v.videoWidth;
  // Zone du cadre agrandie de `marge` (toute l'image si marge < 0), en JPEG base64 de `large` pixels de large.
  const cap = (marge, large, agrandir = false) => natif ? Viseur.image(marge, large, agrandir)
    : stockJpeg(v, v.videoWidth, v.videoHeight, large, marge < 0 ? undefined : stockZone(v, cadre, marge), agrandir);
  // Photo du capteur entier par la caméra d'Android : { b64, zone } ou null.
  const photoNatif = (marge, large) => new Promise(ok => { cam.photo = ok; Viseur.photo(marge, large); setTimeout(() => ok(null), 6000); });
  // Code-barres : le code déjà lu est gardé, la photo est l'image en cours, entière (la date est souvent à côté).
  // Date : photo en pleine résolution, zone du cadre agrandie pour la lecture.
  const prendre = cam.prendre = async codeLu => {
    if (cam.fini || !pret()) return;
    cam.fini = true;
    // Déclencheur sans code lu : les chiffres du code sont cherchés dans le cadre.
    if (mode === 'code' && !codeLu) codeLu = OCR.lireCode(cap(0.3, 1400)) || await stockCodeZone(cap(0.15, 1600, true));
    let b64, zoneDate = null;
    const hd = mode === 'date' ? (natif ? await photoNatif(0.6, 1600) : null) : null;
    if (hd && hd.b64) { b64 = hd.b64; zoneDate = hd.zone || null; }
    else if (natif) { b64 = cap(-1, 2000); if (mode === 'date') zoneDate = cap(0.6, 1600, true); }
    else {
      const zone = stockZone(v, cadre, mode === 'date' ? 0.6 : 0);
      const [src, w, h] = piste && mode === 'date' ? await stockPhotoHd(piste, v) : [v, v.videoWidth, v.videoHeight];
      b64 = stockJpeg(src, w, h, 2000);
      if (mode === 'date') zoneDate = stockJpeg(src, w, h, 1600, zone, true);
    }
    stockViseurFin();
    if (!b64) { renderStock(); return toast('Photo non prise'); }
    OCR.charger(b64);
    stockImage(true, b64, zoneDate, codeLu);
  };
  el.querySelector('#vsno').onclick = () => { stockViseurFin(); renderStock(); };
  el.querySelector('#vsgo').onclick = () => prendre();
  const anneau = e => {
    el.style.setProperty('--fx', `${e.clientX}px`);
    el.style.setProperty('--fy', `${e.clientY}px`);
    el.classList.remove('focus');
    void el.offsetWidth;
    el.classList.add('focus');
  };
  const lampe = cam.lampe = regler => {
    const b = el.querySelector('#vslamp');
    let on = false;
    b.hidden = false;
    b.onclick = () => { on = !on; b.classList.toggle('on', on); regler(on); };
  };
  // Lectures en continu, une fois l'image là.
  // Compte à rebours dans le déclencheur : à zéro, photo automatique, lue sur place ; rien de lu, il repart.
  const DUREE = mode === 'code' ? 3 : 4, declic = el.querySelector('#vsgo');
  let reste = DUREE, enLecture = false;
  const auto = async () => {
    enLecture = true;
    declic.textContent = '';
    declic.classList.add('lit');
    let fait = false;
    try {
      if (mode === 'code') {
        const c = OCR.lireCode(cap(0.3, 1400)) || await stockCodeZone(cap(0.15, 1600, true));
        if (!cam.fini && stockCam === cam && stockParseCode(c).code) { if (navigator.vibrate) navigator.vibrate(60); fait = true; prendre(c); }
      } else {
        const hd = natif ? await photoNatif(0.6, 1600) : null;
        if (cam.fini || stockCam !== cam) return;
        const d = await stockDateZone(hd && hd.zone ? hd.zone : cap(0.6, 1600, true));
        if (d && !cam.fini && stockCam === cam && stockF) {
          fait = cam.fini = true;
          if (navigator.vibrate) navigator.vibrate(60);
          stockViseurFin();
          stockF.dlc = d;
          stockStep = 'form';
          renderStock();
        }
      }
    } catch (e) { console.error(e); }
    if (fait || cam.fini || stockCam !== cam) return;
    declic.classList.remove('lit');
    reste = DUREE;
    declic.textContent = reste;
    enLecture = false;
  };
  cam.rebours = setInterval(() => {
    if (cam.fini || enLecture || !pret()) return;
    reste--;
    if (reste <= 0) auto();
    else declic.textContent = reste;
  }, 1000);
  declic.textContent = DUREE;
  const boucles = () => {
    // Code écrit en chiffres sans barres : lu dans le cadre en continu, retenu quand il est lu deux fois.
    if (mode === 'code') (async () => {
      const vus = {}, angles = [0, 3, -3];
      for (let n = 0; !cam.fini && stockCam === cam; n++) {
        if (!pret()) { await new Promise(r => setTimeout(r, 300)); continue; }
        const c = await stockCodeZone(cap(0.15, 1600, true), angles[n % 3]);
        if (cam.fini || stockCam !== cam) return;
        if (!c || (vus[c] = (vus[c] || 0) + 1) < 2) continue;
        if (navigator.vibrate) navigator.vibrate(60);
        return prendre(c);
      }
    })();
    // Date : zone du cadre lue en continu (un essai rapide à la fois) ; la même date lue deux fois est retenue
    // sans appuyer sur le déclencheur (une lecture isolée peut être un parasite).
    if (mode === 'date') (async () => {
      const vues = {};
      while (!cam.fini && stockCam === cam) {
        if (!pret()) { await new Promise(r => setTimeout(r, 300)); continue; }
        const d = await stockDateZone(cap(0.6, 1600, true), STOCK_ESSAIS.slice(0, 1));
        if (cam.fini || stockCam !== cam || !stockF) return;
        if (!d || (vues[d] = (vues[d] || 0) + 1) < 2) continue;
        cam.fini = true;
        if (navigator.vibrate) navigator.vibrate(60);
        stockViseurFin();
        stockF.dlc = d;
        stockStep = 'form';
        return renderStock();
      }
    })();
  };
  if (natif) {
    // Code-barres lu par Android dans chaque image (onViseur code) ; appui : mise au point à cet endroit.
    const r = cadre.getBoundingClientRect();
    Viseur.cadre(r.left / innerWidth, r.top / innerHeight, r.width / innerWidth, r.height / innerHeight);
    el.onclick = e => {
      if (e.target.closest('button')) return;
      anneau(e);
      Viseur.focus(e.clientX / innerWidth, e.clientY / innerHeight);
    };
    if (!Viseur.ouvrir(mode)) { stockViseurFin(); return OCR.photo(); }
    return boucles();
  }
  stockCamera()
    .then(flux => {
      if (stockCam !== cam) return flux.getTracks().forEach(t => t.stop());
      cam.flux = flux;
      v.srcObject = flux;
      v.play().catch(() => {});
      piste = flux.getVideoTracks()[0];
      const caps = piste.getCapabilities ? piste.getCapabilities() : {}, modes = caps.focusMode || [];
      // Mise au point continue, sur le centre du cadre. Zoom ×2 quand l'objectif le permet : le téléphone se tient
      // plus loin, à une distance où il fait la mise au point, et le texte reste grand.
      const r0 = cadre.getBoundingClientRect(), centre = { x: (r0.left + r0.width / 2) / innerWidth, y: (r0.top + r0.height / 2) / innerHeight };
      // Un réglage refusé annule tout son groupe : chacun est donc demandé à part.
      const regle = c => piste.applyConstraints({ advanced: [c] }).catch(() => {});
      const pointer = p => regle({ pointsOfInterest: [p] });
      if (caps.zoom && caps.zoom.max >= 1.5) regle({ zoom: Math.min(2, caps.zoom.max) });
      if (modes.includes('continuous')) regle({ focusMode: 'continuous' }).then(() => pointer(centre));
      // Appui sur l'image : mise au point à cet endroit (une fois, puis de nouveau en continu).
      v.onclick = async e => {
        const r = v.getBoundingClientRect(), point = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
        anneau(e);
        await pointer(point);
        if (modes.includes('single-shot')) {
          await regle({ focusMode: 'single-shot' });
          if (modes.includes('continuous')) setTimeout(() => regle({ focusMode: 'continuous' }), 2500);
        } else if (modes.includes('continuous')) {
          if (modes.includes('manual')) await regle({ focusMode: 'manual' });
          regle({ focusMode: 'continuous' });
        }
      };
      if (caps.torch) lampe(on => piste.applyConstraints({ advanced: [{ torch: on }] }).catch(() => {}));
      // Code-barres : zone du cadre, carrée (code horizontal ou vertical), en pleine résolution, analysée en continu.
      if (mode === 'code') cam.boucle = setInterval(() => {
        if (cam.fini || !v.videoWidth) return;
        const lu = OCR.lireCode(cap(0.15, 1100));
        if (!stockParseCode(lu).code) return;
        if (navigator.vibrate) navigator.vibrate(60);
        prendre(lu);
      }, 350);
      boucles();
    })
    .catch(() => { if (stockCam === cam) { stockViseurFin(); OCR.photo(); } });
}
// Caméra d'Android (Viseur.java) : prête, code-barres lu, photo prise, ou indisponible.
window.onViseur = e => {
  const cam = stockCam;
  if (!cam || !cam.natif) return;
  if (e.type === 'pret') {
    cam.pret = true;
    if (e.torche) cam.lampe(on => Viseur.torche(on));
  } else if (e.type === 'code') {
    if (cam.fini || !stockParseCode(e.code).code) return;
    if (navigator.vibrate) navigator.vibrate(60);
    cam.prendre(e.code);
  } else if (e.type === 'photo') {
    const fin = cam.photo;
    cam.photo = null;
    if (!fin) return;
    let r = null;
    try { if (e.ok) r = JSON.parse(Viseur.resultat()); } catch { r = null; }
    fin(r);
  } else if (e.type === 'erreur') { stockViseurFin(); OCR.photo(); }
};
window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/stock')) stockViseurFin(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && stockCam) { stockViseurFin(); renderStock(); } });

// Champs du formulaire → stockF.
function stockRead() {
  if (!$('#skform')) return;
  stockF.nom = $('#skn').value.trim();
  stockF.code = stockNormCode($('#skc').value);
  stockF.dlc = stockSaisie($('#skd').value);
  stockF.qte = Math.max(1, parseInt($('#skq').value, 10) || 1);
}
function stockSave() {
  stockRead();
  const F = stockF;
  if (!F.nom) { $('#skn').focus(); return false; }
  if (!F.dlc && $('#skd').value.replace(/\D/g, '')) { toast('Date incomplète'); $('#skd').focus(); return false; }
  if (F.code) store.set('stockBase', { ...stockBase(), [F.code]: { nom: F.nom, cat: F.cat } });
  const champs = { code: F.code, nom: F.nom, cat: F.cat, dlc: F.dlc, qte: F.qte };
  let lots = stockLots();
  const meme = !F.id && lots.find(l => l.dlc === F.dlc && (F.code ? l.code === F.code : !l.code && l.nom === F.nom));
  if (F.id) lots = lots.map(l => l.id === F.id ? { ...l, ...champs } : l);
  else if (meme) lots = lots.map(l => l === meme ? { ...l, qte: l.qte + F.qte } : l);
  else lots = [...lots, { id: Date.now().toString(36), ...champs, at: Date.now() }];
  store.set('stock', lots);
  syncReminders();
  return true;
}

// Date tapée au pavé numérique, à une main : 4 chiffres MMAA (fin du mois, DDM) ou JJMM si l'année serait trop ancienne
// (prochain JJ/MM à venir), 6 chiffres JJMMAA (ou MMAAAA si ce n'est pas une date), 8 chiffres JJMMAAAA.
// Les « / » sont ajoutés à la frappe ; '' tant que la date n'est pas complète.
function stockSaisie(v) {
  const d = String(v || '').replace(/\D/g, '');
  let j = 0, m, a;
  if (d.length === 4) {
    m = +d.slice(0, 2); a = 2000 + +d.slice(2);
    if (a < new Date().getFullYear() - 10) {
      j = +d.slice(0, 2); m = +d.slice(2); a = new Date().getFullYear();
      if (m >= 1 && m <= 12 && `${a}-${pad2(m)}-${pad2(j)}` < ymd(new Date())) a++;
      if (!j) return '';
    }
  }
  else if (d.length === 6) {
    j = +d.slice(0, 2); m = +d.slice(2, 4); a = 2000 + +d.slice(4);
    if (!(m >= 1 && m <= 12 && j >= 1 && j <= lastDay(a, m))) { j = 0; m = +d.slice(0, 2); a = +d.slice(2); }
  } else if (d.length === 8) { j = +d.slice(0, 2); m = +d.slice(2, 4); a = +d.slice(4); }
  else return '';
  if (!(m >= 1 && m <= 12 && a >= 2000 && a <= 2100)) return '';
  if (!j) j = lastDay(a, m);
  return j <= lastDay(a, m) ? `${a}-${pad2(m)}-${pad2(j)}` : '';
}
function stockTape(v) {
  const d = String(v).replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  // Six chiffres lus comme mois et année (052029) : affichés 05/2029.
  if (d.length === 6) { const v6 = stockSaisie(d), j = +d.slice(0, 2), m = +d.slice(2, 4); if (v6 && !(m >= 1 && m <= 12 && v6.endsWith(pad2(j)) && v6.slice(5, 7) === pad2(m))) return `${d.slice(0, 2)}/${d.slice(2)}`; }
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}
const stockAffiche = dlc => dlc ? dlc.split('-').reverse().join('/') : '';
function stockFlow() {
  stockGarde();
  const F = stockF, n = ['code', 'date', 'form'].indexOf(stockStep);
  const etapes = `<ol class="stock-steps">${['Code-barres', 'Date limite', 'Vérifier'].map((l, i) =>
    `<li class="${i === n ? 'on' : i < n ? 'done' : ''}"${i === n ? ' aria-current="step"' : ''}>${l}</li>`).join('')}</ol>`;
  const produit = F.code ? `<div class="plist">${listRow({ title: F.nom || stockStatus() || 'Produit inconnu', sub: F.code })}</div>` : '';
  const annuler = btn('Annuler', { id: 'skcancel' });
  let html;
  if (stockStep === 'code') {
    html = `${btn('Photo du code-barres', { kind: 'solid', id: 'skphoto', icon: icon('camera'), wide: true })}
      <div class="actions">${btn('Galerie', { id: 'skgal', icon: icon('image') })}${btn('Sans code-barres', { id: 'sknext' })}</div>
      <form class="todo-add" id="skcode"><div class="todo-row"><input id="skc" inputmode="numeric" autocomplete="off" placeholder="Code-barres" aria-label="Code-barres">
        <button class="btn">OK</button></div></form>
      <div class="actions">${annuler}</div>`;
  } else if (stockStep === 'date') {
    html = `${produit}${stockBusy ? skeleton(2) : `${btn('Photo de la date', { kind: 'solid', id: 'skphoto', icon: icon('camera'), wide: true })}
      <div class="actions">${btn('Galerie', { id: 'skgal', icon: icon('image') })}${btn('Saisir à la main', { id: 'sknext' })}</div>`}
      <div class="actions">${annuler}</div>`;
  } else {
    html = `<form class="todo-add stock-form" id="skform">
      ${field({ label: 'Nom', id: 'skn', value: F.nom, attrs: 'autocomplete="off"' })}
      <small class="field-hint" id="skst" aria-live="polite">${stockStatus()}</small>
      <label class="field" for="skd"><span>Date limite</span><span class="todo-row"><input id="skd" inputmode="numeric" enterkeyhint="done" autocomplete="off" placeholder="JJ/MM/AA" value="${stockAffiche(F.dlc)}">
        <button type="button" class="mv" id="skphoto" aria-label="Photo de la date">${stockBusy ? '…' : icon('camera')}</button></span></label>
      <small class="field-hint" id="skdh" aria-live="polite">${F.dlc ? stockFmt(F.dlc) : ''}</small>
      <label class="field" for="skq"><span>Quantité</span><span class="todo-row stock-qte"><button type="button" class="mv" id="skm" aria-label="Un de moins">${icon('minus')}</button>
        <input id="skq" type="number" min="1" inputmode="numeric" value="${F.qte}"><button type="button" class="mv" id="skp" aria-label="Un de plus">${icon('plus')}</button></span></label>
      <div class="field"><span>Catégorie</span>${chipGroup('Catégorie', STOCK_CATS.map(c => chip(c, { on: c === F.cat, data: { fc: c } })))}</div>
      <div class="field"><span>Code-barres</span><span class="todo-row"><input id="skc" inputmode="numeric" autocomplete="off" value="${F.code}">
        <button type="button" class="mv" id="skcam" aria-label="Lire le code-barres">${icon('camera')}</button></span></div>
      <div class="actions">${btn('Enregistrer', { kind: 'solid' })}${F.id ? '' : btn('Enregistrer et suivant', { id: 'sknext' })}</div>
      <div class="actions">${annuler}${F.id ? `<button type="button" class="btn" id="skdel">Supprimer</button>` : ''}</div></form>`;
  }
  renderPage(F.id ? 'Modifier' : 'Ajouter au stock', `<div class="notes stock-flow">${F.id ? '' : etapes}${html}</div>`);
  $('#skcancel').onclick = e => { e.preventDefault(); stockStop(); };
  const photo = $('#skphoto'), gal = $('#skgal');
  if (photo) photo.onclick = e => { e.preventDefault(); if (stockStep === 'form') stockRead(); stockCible = 'date'; if (!stockBusy) stockPhoto(); };
  const cam = $('#skcam');
  if (cam) cam.onclick = e => { e.preventDefault(); stockRead(); stockCible = 'code'; if (!stockBusy) stockPhoto(); };
  if (gal) gal.onclick = () => { stockCible = 'date'; if (window.OCR) OCR.gallery(); };
  if (stockStep === 'code') {
    $('#sknext').onclick = () => { stockStep = 'date'; renderStock(); };
    $('#skcode').onsubmit = e => {
      e.preventDefault();
      const c = $('#skc').value.replace(/\D/g, '');
      if (c.length < 8) return $('#skc').focus();
      stockSetCode(c);
      stockStep = 'date';
      renderStock();
    };
  } else if (stockStep === 'date') {
    const next = $('#sknext');
    if (next) next.onclick = () => { stockStep = 'form'; stockFocusDate = true; renderStock(); };
  } else {
    const dd = $('#skd'), dh = $('#skdh');
    dd.oninput = () => {
      dd.value = stockTape(dd.value);
      const v = stockSaisie(dd.value);
      dh.textContent = v ? stockFmt(v) : '';
    };
    if (stockFocusDate) { stockFocusDate = false; dd.focus(); }
    const q = $('#skq');
    $('#skm').onclick = () => { q.value = Math.max(1, (parseInt(q.value, 10) || 1) - 1); };
    $('#skp').onclick = () => { q.value = (parseInt(q.value, 10) || 0) + 1; };
    document.querySelectorAll('[data-fc]').forEach(c => c.onclick = e => {
      e.preventDefault();
      F.cat = F.cat === c.dataset.fc ? '' : c.dataset.fc;
      document.querySelectorAll('[data-fc]').forEach(x => x.classList.toggle('on', x.dataset.fc === F.cat));
    });
    $('#skform').onsubmit = e => { e.preventDefault(); if (stockSave()) { toast('Enregistré'); stockStop(); } };
    const next = $('#sknext');
    if (next) next.onclick = e => { e.preventDefault(); if (stockSave()) { toast('Enregistré'); stockStart(); } };
    const del = $('#skdel');
    if (del) armDelete(del, 'Supprimer', () => { store.set('stock', stockLots().filter(l => l.id !== F.id)); syncReminders(); stockStop(); });
  }
}

// Tableau (export et impression) : par catégorie, dans l'ordre de STOCK_CATS (autres catégories ensuite, sans catégorie à la fin),
// puis par date limite, la plus proche d'abord (sans date à la fin).
const stockRang = c => !c ? 1e3 : STOCK_CATS.includes(c) ? STOCK_CATS.indexOf(c) : 500;
const stockTri = () => [...stockLots()].sort((a, b) => stockRang(a.cat) - stockRang(b.cat) || (a.cat || '').localeCompare(b.cat || '', 'fr')
  || (a.dlc || '9999').localeCompare(b.dlc || '9999') || a.at - b.at);
const stockJours = d => d ? Math.round((fromYmd(d).getTime() - fromYmd(ymd(new Date())).getTime()) / DAY) : '';

// Export en classeur Excel (.xlsx) : un CSV est mal décodé par Google Sheets sur Android (accents), un .xlsx s'ouvre partout
// (Excel, LibreOffice, Google Sheets). Fichier ZIP sans compression, écrit ici sans bibliothèque.
const CRC_T = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = u => { let c = 0xFFFFFFFF; for (const x of u) c = CRC_T[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipStocke(fichiers) {
  const enc = new TextEncoder(), locaux = [], centraux = [];
  let off = 0;
  for (const [nom, texte] of fichiers) {
    const n = enc.encode(nom), d = enc.encode(texte), crc = crc32(d);
    const tete = (sig, taille) => { const b = new DataView(new ArrayBuffer(taille)); b.setUint32(0, sig, true); return b; };
    const l = tete(0x04034b50, 30);
    [[4, 20], [6, 0x800], [8, 0], [10, 0], [12, 0x21]].forEach(([o, v]) => l.setUint16(o, v, true));
    l.setUint32(14, crc, true); l.setUint32(18, d.length, true); l.setUint32(22, d.length, true); l.setUint16(26, n.length, true);
    const c = tete(0x02014b50, 46);
    [[4, 20], [6, 20], [8, 0x800], [10, 0], [12, 0], [14, 0x21]].forEach(([o, v]) => c.setUint16(o, v, true));
    c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    locaux.push(new Uint8Array(l.buffer), n, d);
    centraux.push(new Uint8Array(c.buffer), n);
    off += 30 + n.length + d.length;
  }
  const taille = centraux.reduce((t, x) => t + x.length, 0), fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, fichiers.length, true); fin.setUint16(10, fichiers.length, true);
  fin.setUint32(12, taille, true); fin.setUint32(16, off, true);
  const parts = [...locaux, ...centraux, new Uint8Array(fin.buffer)], out = new Uint8Array(parts.reduce((t, x) => t + x.length, 0));
  parts.reduce((o, x) => { out.set(x, o); return o + x.length; }, 0);
  return out;
}
const xmlEsc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
// Cellules : texte (code-barres compris, sinon notation scientifique), nombre, ou date (numéro de jour Excel, format JJ/MM/AAAA).
const xlsCol = i => String.fromCharCode(65 + i);
function xlsCell(v, ref, style = 0) {
  if (v === '' || v == null) return '';
  const s = style ? ` s="${style}"` : '';
  if (v instanceof Date) return `<c r="${ref}" s="1"><v>${Math.round((v.getTime() - Date.UTC(1899, 11, 30)) / DAY)}</v></c>`;
  if (typeof v === 'number') return `<c r="${ref}"${s}><v>${v}</v></c>`;
  return `<c r="${ref}" t="inlineStr"${s}><is><t>${xmlEsc(v)}</t></is></c>`;
}
function stockXlsx() {
  const tete = ['Nom', 'Catégorie', 'Quantité', 'Date limite', 'Jours restants', 'Code-barres'];
  const lignes = stockTri().map(l => [l.nom, l.cat || '', +l.qte || 1,
    l.dlc ? new Date(Date.UTC(...l.dlc.split('-').map((x, i) => i === 1 ? x - 1 : +x))) : '', l.dlc ? stockJours(l.dlc) : '', l.code || '']);
  const row = (vals, r, style) => `<row r="${r}">${vals.map((v, i) => xlsCell(v, `${xlsCol(i)}${r}`, style)).join('')}</row>`;
  const larg = [40, 26, 10, 13, 15, 16].map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const feuille = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${larg}</cols><sheetData>${row(tete, 1, 2)}${lignes.map((l, i) => row(l, i + 2)).join('')}</sheetData><autoFilter ref="A1:F${lignes.length + 1}"/></worksheet>`;
  const ns = 'http://schemas.openxmlformats.org';
  return zipStocke([
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="Stock" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">Stock!$A$1:$F$${lignes.length + 1}</definedName></definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="${ns}/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf numFmtId="164" applyNumberFormat="1"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', feuille],
  ]);
}
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
function stockExport() {
  if (!stockLots().length) return toast('Stock vide');
  const octets = stockXlsx(), name = `offline-stock-${ymd(new Date())}.xlsx`;
  if (window.Impression && Impression.exportFichier) {
    let b = '';
    for (let i = 0; i < octets.length; i += 0x8000) b += String.fromCharCode.apply(null, octets.subarray(i, i + 0x8000));
    return Impression.exportFichier(btoa(b), name, XLSX_MIME);
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([octets], { type: XLSX_MIME }));
  a.download = name;
  a.click();
}
// Impression ou PDF (service d'impression d'Android) : un tableau ajouté à la page, visible seulement à l'impression.
function stockPrint() {
  if (!stockLots().length) return toast('Stock vide');
  document.querySelectorAll('.stock-print').forEach(n => n.remove());
  const date = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const box = document.createElement('div');
  box.className = 'print-only stock-print';
  let cat = null, rows = '';
  for (const l of stockTri()) {
    if ((l.cat || '') !== cat) { cat = l.cat || ''; rows += `<tr class="stock-pcat"><th colspan="5">${uiEsc(cat || 'Sans catégorie')}</th></tr>`; }
    rows += `<tr><td>${uiEsc(l.nom)}</td><td>${l.qte}</td><td>${l.dlc ? l.dlc.split('-').reverse().join('/') : ''}</td><td>${stockJours(l.dlc)}</td><td>${l.code || ''}</td></tr>`;
  }
  box.innerHTML = `<h1>Stock · ${date}</h1><table><thead><tr><th>Nom</th><th>Qté</th><th>Date limite</th><th>Jours</th><th>Code-barres</th></tr></thead><tbody>${rows}</tbody></table>`;
  $('#content').append(box);
  const t = `Offline - Stock ${ymd(new Date())}`;
  if (window.Impression) Impression.print(t); else window.print();
}
window.onExport = r => { if (r !== 'cancel') toast(r === 'ok' ? 'Tableau enregistré' : 'Échec de l\x27enregistrement'); };

// Recherche dans le stock : nom, marque, catégorie, code-barres ; mots repliés, tous présents (comme la recherche générale).
function stockTrouve(l, q) {
  const mots = queryWords(q || '');
  if (!mots.length) return true;
  const t = fold([l.nom, l.marque, l.cat, l.code].filter(Boolean).join(' '));
  return mots.every(w => new RegExp(searchPat(w)).test(t));
}
// Recherche générale : produits du stock trouvés (un par ligne, comme dans la liste), le plus proche de sa date d'abord.
function stockRechercheHtml(q) {
  q = q.trim();
  if (q.length < 2 || !toolVu(['#/stock'])) return '';
  const vus = stockLots().filter(l => stockTrouve(l, q)).sort((a, b) => (a.dlc || '9999').localeCompare(b.dlc || '9999'));
  const produits = Object.values(vus.reduce((g, l) => { const k = l.code || `n:${fold(l.nom)}`; return { ...g, [k]: [...(g[k] || []), l] }; }, {})).slice(0, 5);
  if (!produits.length) return '';
  const lien = escapeHtml(q);
  return `<h2 class="res-h"><a href="#/stock" data-stockq="${lien}">Stock</a></h2>` + produits.map(lots => {
    const l = lots[0], n = lots.reduce((t, x) => t + x.qte, 0);
    return `<a class="result" href="#/stock" data-stockq="${lien}"><span class="rt">${uiEsc(l.nom)}<small>${n}</small></span><span class="rs">${l.dlc ? 'Avant le ' + stockFmt(l.dlc) : 'Sans date'}${l.cat ? ' · ' + uiEsc(l.cat) : ''}</span></a>`;
  }).join('');
}
function stockRechercheClic(root) {
  root.querySelectorAll('[data-stockq]').forEach(a => a.addEventListener('click', () => { stockQ = a.dataset.stockq; stockCat = ''; }));
}
function renderStock() {
  if (!stockStep) {
    const g = store.get('stockEnCours', null);
    if (g && g.step && g.F) { stockStep = g.step; stockF = g.F; stockCible = g.cible || 'date'; }
  }
  // Photo prise avant une fermeture d'Offline : traitée une fois la page redessinée.
  if (stockStep && !stockReprise && window.OCR && OCR.prete && OCR.prete()) {
    stockReprise = true;
    setTimeout(() => { stockReprise = false; stockImage(true); });
  }
  if (stockStep && stockF) return stockFlow();
  const all = stockLots();
  const cats = [...STOCK_CATS, ...new Set(all.map(l => l.cat).filter(c => c && !STOCK_CATS.includes(c)))].filter(c => all.some(l => l.cat === c));
  if (stockCat && !cats.includes(stockCat)) stockCat = '';
  const today = ymd(new Date()), bientot = ymd(new Date(Date.now() + 30 * DAY));
  const parDate = (a, b) => (a.dlc || '9999').localeCompare(b.dlc || '9999') || a.at - b.at;
  // Un même produit (même code-barres, sinon même nom) sur une seule ligne, quelles que soient ses dates limites :
  // quantité totale, date la plus proche en premier ; « − » et l'appui visent ce lot-là (on consomme le plus ancien).
  const cle = l => l.code || `n:${fold(l.nom)}`;
  const produits = lots => Object.values([...lots].sort(parDate).reduce((g, l) => ({ ...g, [cle(l)]: [...(g[cle(l)] || []), l] }), {}))
    .sort((a, b) => parDate(a[0], b[0]));
  // Rangement : jour d'ajout (le plus récent d'abord, repliable, état gardé ; aujourd'hui ouvert), puis catégorie.
  const jourDe = l => ymd(new Date(l.at || 0)), hier = ymd(new Date(Date.now() - DAY));
  const vus = all.filter(l => (!stockCat || l.cat === stockCat) && stockTrouve(l, stockQ));
  const jours = [...new Set(vus.map(jourDe))].sort().reverse();
  const nomJour = j => j === today ? 'Aujourd’hui' : j === hier ? 'Hier' : fromYmd(j).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const catsDe = lots => [...STOCK_CATS, ...new Set(lots.map(l => l.cat).filter(c => c && !STOCK_CATS.includes(c))), ''].filter(c => lots.some(l => (l.cat || '') === c));
  const jour = j => {
    const lots = vus.filter(l => jourDe(l) === j), n = lots.reduce((t, l) => t + l.qte, 0);
    const corps = stockCat ? produits(lots).map(ligne).join('')
      : catsDe(lots).map(c => `<h3 class="stock-cat">${c ? uiEsc(c) : 'Sans catégorie'}</h3>${produits(lots.filter(l => (l.cat || '') === c)).map(ligne).join('')}`).join('');
    return groupFold(`stock:${j}`, `${nomJour(j)}<small>${n}</small>`, corps, j === jours[0] || !!stockQ.trim());
  };
  const ligne = lots => {
    const l = lots[0], qte = lots.reduce((t, x) => t + x.qte, 0);
    const etat = !l.dlc ? '' : l.dlc < today ? 'late' : l.dlc <= bientot ? 'soon' : '';
    const date = !l.dlc ? 'Sans date' : `${l.dlc < today ? 'Périmé le' : 'Avant le'} ${stockFmt(l.dlc)}`;
    const autres = lots.length > 1 ? `${l.qte > 1 ? ` (${l.qte})` : ''} · puis ${lots.slice(1).map(x => `${x.dlc ? stockFmt(x.dlc) : 'sans date'}${x.qte > 1 ? ` (${x.qte})` : ''}`).join(', ')}` : '';
    return `<div class="todo stock-l${etat ? ' ' + etat : ''}">
      <button class="tbody" data-sedit="${l.id}"><b>${uiEsc(l.nom)}</b><small>${date}${autres}</small></button>
      <b class="stock-q" aria-label="Quantité">${qte}</b>
      <button class="mv" data-smoins="${l.id}" aria-label="Retirer un ${uiEsc(l.nom)}">${icon('minus')}</button></div>`;
  };
  renderPage('Stock', `<div class="notes stock noprint">
    ${btn('Ajouter', { kind: 'solid', id: 'skadd', icon: icon('camera'), wide: true })}
    ${all.length ? `<div class="stock-f"><div class="search"><input id="sq" type="search" placeholder="Rechercher" aria-label="Rechercher dans le stock" autocomplete="off" spellcheck="false" value="${uiEsc(stockQ)}"></div>
    ${cats.length > 1 ? `<select id="scat" class="wide-select" aria-label="Catégorie"><option value="">Toutes les catégories</option>${cats.map(c => `<option value="${uiEsc(c)}"${c === stockCat ? ' selected' : ''}>${uiEsc(c)}</option>`).join('')}</select>` : ''}</div>` : ''}
    ${all.length ? (jours.length ? jours.map(jour).join('') : empty('Aucun résultat')) : empty('Stock vide')}
  </div>`);
  const sq = $('#sq');
  if (sq) sq.oninput = () => { stockQ = sq.value; renderStock(); const n = $('#sq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
  if ($('#scat')) $('#scat').onchange = e => { stockCat = e.target.value; renderStock(); };
  $('#skadd').onclick = () => stockStart();
  document.querySelectorAll('[data-sedit]').forEach(b => b.onclick = () => {
    const l = stockLots().find(x => x.id === b.dataset.sedit);
    if (l) stockStart(l);
  });
  // Consommer : un de moins ; le lot disparaît à zéro.
  document.querySelectorAll('[data-smoins]').forEach(b => b.onclick = () => {
    const id = b.dataset.smoins, l = stockLots().find(x => x.id === id);
    if (!l) return;
    store.set('stock', l.qte > 1 ? stockLots().map(x => x.id === id ? { ...x, qte: x.qte - 1 } : x) : stockLots().filter(x => x.id !== id));
    if (l.qte <= 1) { syncReminders(); toast(`${l.nom} : fini`); }
    renderStock();
  });
}
