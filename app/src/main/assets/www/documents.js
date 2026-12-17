// ----- Médicaments et Mes documents (2.0.35) -----
// Chargé avant app.js : les fonctions d'app.js (renderPage, icon, fold, escapeHtml…) ne servent qu'à l'appel.

// Médicaments : base publique de l'ANSM (medicaments.js, fabriqué par tools/build-medicaments.mjs), chargée à la
// première recherche. Entrée : [nom, forme, voies, substances, conditions de prescription, 0/1 princeps/2 générique].
let MEDS = null, medsChargement = null;
function chargerMedicaments() {
  if (MEDS) return Promise.resolve(MEDS);
  if (!medsChargement) medsChargement = new Promise(ok => {
    const s = document.createElement('script');
    s.src = 'medicaments.js';
    s.onload = () => { MEDS = (window.MEDICAMENTS || []).map(m => ({ m, f: fold(m[0] + ' ' + m[3]) })); ok(MEDS); };
    s.onerror = () => { MEDS = []; ok(MEDS); };
    document.head.appendChild(s);
  });
  return medsChargement;
}
// Tous les mots cherchés doivent apparaître ; le nom qui commence par le premier mot passe devant.
function chercherMedicaments(q, max = 60) {
  if (!MEDS) return [];
  const mots = fold(q).split(/[\s,;]+/).filter(w => w.length >= 2);
  if (!mots.length || mots.join('').length < 3) return [];
  const res = [];
  for (const e of MEDS) {
    if (!mots.every(w => e.f.includes(w))) continue;
    res.push([e.f.startsWith(mots[0]) ? 0 : fold(e.m[0]).includes(mots[0]) ? 1 : 2, e.m]);
  }
  return res.sort((a, b) => a[0] - b[0]).slice(0, max).map(r => r[1]);
}
// Fiche de l'encyclopédie qui porte le nom de la substance (« Paracétamol »), s'il y en a une.
let medFiches = null;
function ficheSubstance(nom) {
  if (!medFiches) {
    medFiches = {};
    for (const id of Object.keys(TITLE)) if (MED.art[id]) medFiches[fold(TITLE[id])] = id;
  }
  return medFiches[fold(nom)] || null;
}
function substancesHtml(s) {
  return s.split(' ; ').map(x => {
    const nom = x.replace(/\s+\d.*$/, '').trim(), id = ficheSubstance(nom);
    return id ? `<a href="#/c/${id}">${escapeHtml(nom)}</a>${escapeHtml(x.slice(nom.length))}` : escapeHtml(x);
  }).join(' · ');
}
function medHtml(m) {
  const tag = m[5] === 1 ? '<i class="wtag">Princeps</i>' : m[5] === 2 ? '<i class="wtag">Générique</i>' : '';
  return `<div class="medoc"><b>${escapeHtml(m[0])}</b>${tag}
    ${m[3] ? `<span class="medoc-s">${substancesHtml(m[3])}</span>` : ''}
    <small>${escapeHtml(m[2])}${m[4] ? ' · ' + escapeHtml(m[4]) : ''}</small></div>`;
}
let medQuery = '';
function renderMedicaments() {
  renderPage('Médicaments', `<div class="notes"><input id="medq" class="field-area" type="search" placeholder="Nom ou substance" value="${escapeHtml(medQuery)}" autocomplete="off">
    <div id="medr"></div><p class="attrib" id="meda"></p></div>`);
  const input = $('#medq');
  const draw = () => {
    medQuery = input.value;
    const r = chercherMedicaments(medQuery);
    $('#medr').innerHTML = r.map(medHtml).join('') +
      (medQuery.trim().length >= 3 && MEDS && !r.length ? '<p class="empty">Aucun médicament trouvé</p>' : '');
    if (window.MEDICAMENTS_DATE) $('#meda').textContent = `Source : base publique des médicaments, ANSM, ${MEDICAMENTS_DATE}`;
  };
  input.addEventListener('input', draw);
  chargerMedicaments().then(() => { if (input.isConnected) draw(); });
  if (!medQuery) input.focus();
}

// ----- Mes documents : pont Java Documents (Documents.java) -----
const DOCS = () => window.Documents && Documents.dossier ? Documents : null;
function tailleTxt(o) {
  return o < 1024 ? `${o} o` : o < 1048576 ? `${Math.round(o / 1024)} Ko` : `${(o / 1048576).toFixed(1).replace('.', ',')} Mo`;
}
function docIcone(n) {
  const e = (n.split('.').pop() || '').toLowerCase();
  return icon(['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic'].includes(e) ? 'image' : 'note');
}
function docHtml(d) {
  const info = [d.p, d.x ? '' : d.s ? tailleTxt(d.s) : '', d.m ? new Date(d.m).toLocaleDateString('fr-FR') : ''].filter(Boolean).join(' · ');
  return `<button class="doc" data-u="${escapeHtml(d.u)}">${docIcone(d.n)}<span><b>${escapeHtml(d.n)}</b>
    ${d.x ? `<span class="doc-x">${escapeHtml(d.x)}</span>` : ''}${info ? `<small>${escapeHtml(info)}</small>` : ''}</span></button>`;
}
function docsClic(root) {
  root.querySelectorAll('.doc[data-u]').forEach(b => b.onclick = () => DOCS() && Documents.ouvrir(b.dataset.u));
}
let docFiltre = '';
function renderDocuments() {
  const D = DOCS();
  const nom = D ? D.dossier() : '';
  if (!nom) {
    renderPage('Mes documents', `<div class="notes"><button class="btn" id="docpick">${icon('plus')} Choisir un dossier</button></div>`);
    $('#docpick').onclick = () => D ? D.choisir() : toast('Disponible dans l’application');
    window.onDocuments = () => { if (location.hash.startsWith('#/documents')) renderDocuments(); };
    return;
  }
  renderPage('Mes documents', `<div class="notes"><div class="doc-h"><b>${escapeHtml(nom)}</b>
      <button class="chip" id="docchg">Changer</button></div>
    <input id="docq" class="field-area" type="search" placeholder="Chercher dans les documents" value="${escapeHtml(docFiltre)}" autocomplete="off">
    <div id="docl"></div></div>`);
  $('#docchg').onclick = () => D.choisir();
  const input = $('#docq');
  const draw = () => {
    docFiltre = input.value;
    const q = docFiltre.trim();
    const l = JSON.parse(q.length >= 2 ? D.chercher(q) : D.liste());
    $('#docl').innerHTML = l.map(docHtml).join('') ||
      (q.length >= 2 ? '<p class="empty">Aucun document trouvé</p>' : D.occupe() ? '<p class="empty">Lecture du dossier…</p>' : '<p class="empty">Dossier vide</p>');
    docsClic($('#docl'));
  };
  input.addEventListener('input', draw);
  window.onDocuments = () => { if (input.isConnected) draw(); };
  window.onDocumentsErreur = () => toast('Aucune application pour ouvrir ce fichier');
  draw();
  D.relire();
}

// Résultats de la recherche de l'accueil : documents et médicaments, sous les résultats de la bibliothèque.
function rechercheExtraHtml(q, redraw) {
  q = q.trim();
  if (q.length < 3) return '';
  let h = '';
  const D = DOCS();
  if (D && D.dossier()) {
    const l = JSON.parse(D.chercher(q)).slice(0, 5);
    if (l.length) h += `<h2 class="res-h"><a href="#/documents">Mes documents</a></h2>` + l.map(docHtml).join('');
  }
  redraw = redraw || (() => { if ($('#q') && $('#q').value.trim() === q) renderResults(); });
  if (!MEDS) chargerMedicaments().then(redraw);
  const m = chercherMedicaments(q, 4);
  if (m.length) h += `<h2 class="res-h"><a href="#/medicaments" data-medq="${escapeHtml(q)}">Médicaments</a></h2>` + m.map(medHtml).join('');
  return h + dicoExtraHtml(q, redraw) + stockRechercheHtml(q);
}
function rechercheExtraClic(root) {
  docsClic(root);
  root.querySelectorAll('[data-medq]').forEach(a => a.addEventListener('click', () => { medQuery = a.dataset.medq; }));
  dicoExtraClic(root);
  stockRechercheClic(root);
}

// Texte des PDF : lu ici avec pdf.js (Mozilla, licence Apache 2.0, www/pdf/), un fichier après l'autre, puis rendu à
// Documents.java qui le garde en cache. pdf.js tourne sans Worker (pdf.worker.min.js chargé comme simple script).
let pdfjsPret = null, pdfEnCours = false;
function chargerPdfjs() {
  const script = src => new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
  if (!pdfjsPret) pdfjsPret = script('pdf/pdf.min.js').then(() => script('pdf/pdf.worker.min.js')).then(() => window.pdfjsLib);
  return pdfjsPret;
}
async function textePdf(b64) {
  const lib = await chargerPdfjs();
  const bin = atob(b64), data = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
  const doc = await lib.getDocument({ data, isEvalSupported: false, disableFontFace: true, useSystemFonts: false }).promise;
  let txt = '';
  for (let p = 1; p <= Math.min(doc.numPages, 80) && txt.length < 120000; p++) {
    const c = await (await doc.getPage(p)).getTextContent();
    txt += c.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('') + '\n';
  }
  doc.destroy();
  return txt.replace(/[ \t]+/g, ' ');
}
async function lirePdfs() {
  const D = DOCS();
  if (!D || !D.pdfAFaire || pdfEnCours) return;
  pdfEnCours = true;
  try {
    for (const f of JSON.parse(D.pdfAFaire())) {
      let txt = '';
      if (f.s <= 20 * 1048576) {
        const b64 = D.octets(f.u);
        if (b64) try { txt = await textePdf(b64); } catch (e) { txt = ''; }
      }
      D.pdfTexte(f.u, String(f.m), txt);
      await new Promise(r => setTimeout(r, 50));
    }
  } finally {
    pdfEnCours = false;
  }
  if (window.onDocuments) onDocuments();
}
window.onDocumentsLus = lirePdfs;
// Au démarrage : relecture du dossier (fichiers ajoutés ou modifiés depuis), après le reste.
setTimeout(() => { const D = DOCS(); if (D && D.dossier()) D.relire(); }, 6000);
