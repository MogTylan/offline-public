// ----- Traduction sans réseau (test, 2.0.28) : moteur de traduction de Firefox (Mozilla, Bergamot) -----
// Le moteur (carte/trad/) tourne dans un Worker sur le téléphone. Les modèles de langue (environ 25 Mo par sens) se
// téléchargent comme une carte (Cartes.telecharger('trad-fren'), release cartes-2, fabriqués par tools/build-trad.mjs)
// et se lisent par morceaux avec Cartes.tuile('fren', 0, 0, i) : 0 vocabulaire, 1 liste lexicale, 2… modèle.
// Langues proposées (2.0.29) ; sans l'anglais d'un côté, la traduction passe par l'anglais (deux modèles).
// OCR (2.0.31) : texte lu sur une photo, voir ocrCharge.
const TRAD_LANGUES = [['fr', 'Français'], ['en', 'Anglais'], ['es', 'Espagnol'], ['de', 'Allemand'], ['it', 'Italien']];
let tradDe = 'fr', tradVers = 'en', tradTexte = '', tradMoteur = null, tradImage = null;
const tradEtapes = (a, b) => a === 'en' || b === 'en' ? [[a, b]] : [[a, 'en'], ['en', b]];
const tradNom = (a, b) => `trad-${a}${b}`;
// Une langue s'installe d'un coup : son dictionnaire et la traduction dans les deux sens avec le français
// (par l'anglais au besoin), qu'on la télécharge depuis le Dictionnaire ou la Traduction.
const langueFichiers = lg => [...(typeof DICO_TAILLES !== 'undefined' && DICO_TAILLES[lg] ? [`dico-${lg}`] : []),
  ...(lg !== 'fr' && TRAD_LANGUES.some(([c]) => c === lg) ? ['moteur-trad', ...[...tradEtapes('fr', lg), ...tradEtapes(lg, 'fr')].map(([x, y]) => tradNom(x, y))] : [])];
// Fichiers absents (ni installés ni en cours) parmi ceux de ces langues, plus ceux donnés.
function langueManque(langues, plus = []) {
  const e = carteEtat();
  return [...new Set([...plus, ...langues.flatMap(langueFichiers)])].filter(n => !(n in e.fichiers) && !(n in e.encours));
}
// Moteurs WASM (2.56) : téléchargés à part, comme une langue (tools/build-moteurs.mjs), pas dans l'APK (F-Droid).
// Sans le fichier, l'ancien emplacement dans l'APK sert encore (versions qui l'avaient).
const moteurPresent = n => { try { return n in carteEtat().fichiers; } catch { return false; } };
function moteurOctets(n, asset) {
  const b = moteurPresent(n) && window.Cartes && Cartes.entree ? Cartes.entree(n, 0) : '';
  return tradOctets(b || Cartes.asset(asset));
}
// Lecture sur photo sans son moteur : on le télécharge (réseau nécessaire) et on le dit.
function moteurOcrPret() {
  if (moteurPresent('moteur-ocr')) return true;
  const e = carteEtat();
  if (!window.Cartes) return false;
  if ('moteur-ocr' in e.encours) { toast('Moteur de lecture en cours de téléchargement'); return false; }
  if (!(window.Maint ? Maint.online() : navigator.onLine)) { toast('Moteur de lecture à télécharger (réseau nécessaire)'); return false; }
  Cartes.telecharger('moteur-ocr');
  toast('Téléchargement du moteur de lecture (2 Mo)');
  return false;
}
const tradOctets = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

// OCR (2.0.31) : Tesseract.js 5.1.1 (Apache 2.0), tout dans ocr/. tesseract.min.js tourne dans la page ; worker.min.js et
// tesseract-core.wasm.js sont réunis en un seul script blob: pour le Worker (importScripts refusé en file://, comme pour
// la traduction), et la langue est passée en mémoire ({ code, data }) : ni réseau, ni cache.
const OCR_LANGUES = { fr: 'fra', en: 'eng', es: 'spa', de: 'deu', it: 'ita' };
let ocrMoteur = null, ocrLangue = null;
function ocrCharge(lang) {
  const code = OCR_LANGUES[lang] || 'fra';
  if (ocrMoteur && ocrLangue === code) return ocrMoteur;
  if (!moteurPresent('moteur-ocr') && !moteurOcrPret()) return Promise.reject(new Error('Moteur de lecture à télécharger'));
  if (ocrMoteur) ocrMoteur.then(w => w.terminate()).catch(() => {});
  ocrLangue = code;
  ocrMoteur = (async () => {
    if (!window.Tesseract) await new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = 'ocr/tesseract.min.js'; s.onload = ok; s.onerror = ko;
      document.head.appendChild(s);
    });
    const texte = p => new TextDecoder().decode(tradOctets(Cartes.asset(`ocr/${p}`)));
    // Tesseract.js 5.1.1 initialise avec l'objet data au lieu du code de la langue : corrigé à la volée.
    const bug = 'return"string"==typeof t?t:t.data}', worker = texte('worker.min.js');
    if (!worker.includes(bug)) throw new Error('worker.min.js inattendu');
    const url = URL.createObjectURL(new Blob([new TextDecoder().decode(moteurOctets('moteur-ocr', 'ocr/tesseract-core.wasm.js')), '\n',
      worker.replace(bug, 'return"string"==typeof t?t:t.code}')], { type: 'text/javascript' }));
    return Tesseract.createWorker([{ code, data: tradOctets(Cartes.asset(`ocr/${code}.traineddata`)) }], 1,
      { workerPath: url, workerBlobURL: false, cacheMethod: 'none' });
  })();
  ocrMoteur.catch(() => { ocrMoteur = null; });
  return ocrMoteur;
}
// Tri des mots selon la confiance de Tesseract : le fond, les plis ou un objet devant le texte donnent des caractères
// au hasard, peu sûrs. Gardés : mots sûrs (60 %) avec une lettre ou un chiffre, ponctuation très sûre (85 %), mots
// moyens (40 %) d'au moins 4 lettres ou chiffres ; puis les lignes d'au moins 3 lettres ou chiffres.
const ocrAlnum = s => (s.match(/[\p{L}\p{N}]/gu) || []).length;
function ocrTrie(d) {
  const lignes = (d.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines)).map(l => l.words.filter(w => {
    const n = ocrAlnum(w.text), c = w.confidence;
    return n ? c >= 60 || (c >= 40 && n >= 4 && n / w.text.length >= 0.7) : c >= 85;
  }).map(w => w.text).join(' ')).filter(l => ocrAlnum(l) >= 3);
  return lignes.length ? lignes.join('\n') : d.text.trim();
}
async function ocrImage(octets, lang) {
  const w = await ocrCharge(lang);
  const { data } = await w.recognize(octets);
  return ocrTrie(data);
}
// Réponse de l'appareil photo ou de la galerie : l'image (JPEG en base64) se lit avec OCR.image().
window.onOCRImage = async ok => {
  // Stock : photos du code-barres et de la date limite (stock.js).
  if (location.hash.startsWith('#/stock')) return stockImage(ok);
  if (!ok || !window.OCR || !location.hash.startsWith('#/traduction')) return;
  const b64 = OCR.image();
  if (!b64) return;
  const octets = tradOctets(b64);
  if (tradImage) URL.revokeObjectURL(tradImage);
  tradImage = URL.createObjectURL(new Blob([octets], { type: 'image/jpeg' }));
  tradTexte = '';
  renderTraduction();
  const q = $('#trq'), out = $('#trout');
  if (!q) return;
  q.disabled = true;
  out.textContent = 'Lecture du texte…';
  try {
    tradTexte = q.value = await ocrImage(octets, tradDe);
    out.textContent = tradTexte ? '' : 'Aucun texte trouvé';
  } catch (err) {
    out.textContent = 'Échec de la lecture : ' + (err && err.message || err);
  }
  q.disabled = false;
};

// Moteur : un Worker créé depuis du texte (blob:), le WASM passé en mémoire.
function tradCharge() {
  if (tradMoteur) return tradMoteur;
  tradMoteur = (async () => {
    const texte = p => new TextDecoder().decode(tradOctets(Cartes.asset(`carte/trad/${p}`)));
    // Un seul script pour le Worker : le code d'Emscripten dans une fonction (son Module devient celui du Worker), puis le
    // Worker lui-même ; en file://, un Worker ne peut pas charger un second script blob: (importScripts refusé).
    const glue = texte('glue.js').replace('var Module = typeof Module != "undefined" ? Module : {};', 'var Module = self.Module;');
    const w = new Worker(URL.createObjectURL(new Blob([`self.__glue = function () {
${glue}
};
`, texte('trad-worker.js')], { type: 'text/javascript' })));
    let n = 0;
    const attente = new Map();
    w.onmessage = ({ data: { id, result, error } }) => {
      const p = attente.get(id); attente.delete(id);
      if (p) error ? p.ko(new Error(error.message)) : p.ok(result);
    };
    const appel = (name, ...args) => new Promise((ok, ko) => { const id = ++n; attente.set(id, { ok, ko }); w.postMessage({ id, name, args }); });
    await appel('initialize', { wasm: moteurOctets('moteur-trad', 'carte/trad/moteur.wasm').buffer, cacheSize: 0 });
    return { appel, charges: new Set() };
  })();
  tradMoteur.catch(() => { tradMoteur = null; });
  return tradMoteur;
}
// Modèles gardés en mémoire : les 5 derniers servis (la recherche traduit vers toutes les langues).
function tradModele(m, a, b) {
  const k = `${a}${b}`;
  if (!m.prets) m.prets = new Map();
  if (!m.prets.has(k)) {
    m.prets.set(k, tradModeleCharge(m, a, b));
    m.prets.get(k).catch(() => m.prets.delete(k));
  } else { const p = m.prets.get(k); m.prets.delete(k); m.prets.set(k, p); }
  return m.prets.get(k);
}
async function tradModeleCharge(m, a, b) {
  const k = `${a}${b}`;
  for (const [x] of m.prets) {
    if (m.prets.size < 5) break;
    if (!m.charges.has(x)) continue;
    m.prets.delete(x); m.charges.delete(x);
    await m.appel('freeTranslationModel', { from: x.slice(0, 2), to: x.slice(2) }).catch(() => {});
  }
  const lire = i => { const t = Cartes.tuile(k, 0, 0, i); return t ? tradOctets(t) : null; };
  const vocab = lire(0), lex = lire(1), morceaux = [];
  for (let i = 2, x; (x = lire(i)); i++) morceaux.push(x);
  const model = new Uint8Array(morceaux.reduce((t, x) => t + x.length, 0));
  morceaux.reduce((o, x) => { model.set(x, o); return o + x.length; }, 0);
  await m.appel('loadTranslationModel', { from: a, to: b }, { model: model.buffer, shortlist: lex.buffer, vocabs: [vocab.buffer], config: {} });
  m.charges.add(k);
}

function renderTraduction() {
  const etapes = tradEtapes(tradDe, tradVers);
  const e = typeof carteEtat === 'function' ? carteEtat() : { fichiers: {}, encours: {} };
  const tailles = store.get('carteVerif', {}).tailles || {};
  const manque = ['moteur-trad', ...etapes.map(([x, y]) => tradNom(x, y))].filter(n => !(n in e.fichiers));
  const nomL = c => TRAD_LANGUES.find(l => l[0] === c)[1];
  const choix = (id, v, autre) => `<select id="${id}" aria-label="${id === 'trde' ? 'Langue du texte' : 'Traduire en'}">${TRAD_LANGUES.filter(([c]) => c !== autre).map(([c, l]) => `<option value="${c}"${c === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
  const ligne = n => {
    const [x, y] = [n.slice(5, 7), n.slice(7, 9)], run = e.encours[n];
    return `<div class="crow"><span>${n === 'moteur-trad' ? 'Moteur de traduction' : `${nomL(x)} → ${nomL(y)}`}</span>${run ? `<small class="run" id="trp-${n}">${run[1] ? Math.floor(run[0] / run[1] * 100) : 0} %</small>` : `<small>${carteOctets(tailles[n] || (n === 'moteur-trad' ? 1.9e6 : 25e6))}</small>${btn('Télécharger', { kind: 'solid', data: { trdl: n } })}`}</div>`;
  };
  renderPage('Traduction', `<div class="notes trad">
    <div class="trad-l">${choix('trde', tradDe, tradVers)}<button class="icon" id="trsw" aria-label="Inverser les langues">${icon('swap')}</button>${choix('trvers', tradVers, tradDe)}</div>
    ${tradImage ? `<img class="trad-img" src="${tradImage}" alt="">` : ''}
    <textarea id="trq" rows="5" placeholder="Texte à traduire" aria-label="Texte à traduire">${escapeHtml(tradTexte)}</textarea>
    <div class="trad-ocr"><button class="btn" id="trcam">${icon('camera')} Photo</button><button class="btn" id="trgal">${icon('image')} Galerie</button><button class="btn" id="trmot" hidden>${icon('book')}<span></span></button></div>
    ${manque.length ? `<div class="cacc trad-dl">${manque.map(ligne).join('')}</div>` : `<button class="btn solid wide" id="trgo">Traduire</button>`}
    <div id="trout" class="trad-out" aria-live="polite"></div>
    <p class="attrib">Moteur de traduction de Firefox · Mozilla</p></div>`);
  const maj = () => { tradTexte = $('#trq') ? $('#trq').value : tradTexte; renderTraduction(); };
  $('#trde').onchange = () => { tradDe = $('#trde').value; maj(); };
  $('#trvers').onchange = () => { tradVers = $('#trvers').value; maj(); };
  $('#trsw').onclick = () => { [tradDe, tradVers] = [tradVers, tradDe]; maj(); };
  window.onTrad = (n, recu, total, etat) => {
    if (!location.hash.startsWith('#/traduction')) return;
    if (etat !== 'run') return setTimeout(renderTraduction, 200);
    const p = document.getElementById(`trp-${n}`);
    if (p && total) p.textContent = `${Math.floor(recu / total * 100)} %`; else if (!p) renderTraduction();
  };
  document.querySelectorAll('[data-trdl]').forEach(b => b.onclick = () => {
    if (!window.Cartes) return;
    if (!(window.Maint ? Maint.online() : navigator.onLine)) return toast('Pas de réseau');
    tradTexte = $('#trq').value;
    langueManque([tradDe, tradVers].filter(c => c !== 'fr'), [b.dataset.trdl]).forEach(n => Cartes.telecharger(n));
    setTimeout(renderTraduction, 300);
  });
  if ($('#trcam')) $('#trcam').onclick = () => { if (window.OCR && moteurOcrPret()) OCR.photo(); };
  if ($('#trgal')) $('#trgal').onclick = () => { if (window.OCR && moteurOcrPret()) OCR.gallery(); };
  // Photo prise pendant que la page était rechargée (Android a fermé l'app derrière l'appareil photo).
  if (window.OCR && OCR.prete && OCR.prete()) setTimeout(() => onOCRImage(true));
  // Dictionnaire (2.0.36) : mot sélectionné dans le texte, ou mot touché dans la traduction.
  const q = $('#trq'), mot = $('#trmot');
  if (q && mot) {
    const sel = () => {
      const m = q.value.slice(q.selectionStart, q.selectionEnd).trim();
      const ok = m.length >= 2 && m.length <= 40 && /^\p{L}[\p{L}'’ -]*$/u.test(m);
      mot.hidden = !ok;
      if (ok) mot.querySelector('span').textContent = m;
    };
    ['select', 'selectionchange', 'keyup', 'pointerup'].forEach(ev => q.addEventListener(ev, sel));
    mot.onclick = () => dicoFenetre(mot.querySelector('span').textContent, tradDe);
    $('#trout').onclick = e => { if (e.target.classList.contains('dico-m')) dicoFenetre(e.target.textContent, tradVers); };
  }
  if ($('#trgo')) $('#trgo').onclick = async () => {
    tradTexte = $('#trq').value.trim();
    if (!tradTexte) return;
    const out = $('#trout'), go = $('#trgo');
    go.disabled = true; out.textContent = 'Préparation…';
    const t0 = Date.now();
    try {
      const m = await tradCharge();
      for (const [x, y] of etapes) await tradModele(m, x, y);
      out.textContent = 'Traduction…';
      const [r] = await m.appel('translate', { models: etapes.map(([x, y]) => ({ from: x, to: y })), texts: [{ text: tradTexte, html: false }] });
      out.innerHTML = dicoMotsHtml(r.target.text);
      out.dataset.temps = `${((Date.now() - t0) / 1000).toFixed(1)} s`;
    } catch (err) {
      out.textContent = 'Échec de la traduction : ' + err.message;
    }
    go.disabled = false;
  };
}

// Synchronisation, ligne « Langues » : la vérification est commune avec les cartes (Cartes.verifier → onCartesVerif).
const tradAny = () => { try { return Object.keys(carteEtat().fichiers).some(carteLangue); } catch { return false; } };
function tradSync() {
  if (!window.Cartes) return refreshMark('langues', false, 'Indisponible');
  if (!tradAny()) return refreshMark('langues', true, 'Aucune langue');
  if (!carteAny()) Cartes.verifier(); // sinon la ligne Cartes vient de lancer la vérification
}
