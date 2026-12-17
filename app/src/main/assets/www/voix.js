// Lecture à voix haute des fiches (pont Java Voix, synthèse vocale d'Android hors ligne).
// Un haut-parleur au bout de chaque titre lit sa partie seule ; « Écouter » dans le menu ⋮ lit toute la fiche.
const VOIX_EXCLU = '.ch-toc, .crumbs, .med-foot, .print-only, details, figure, figcaption, nav, .voix-b, .noprint';
const VOIX_BLOCS = 'h1, h2, h3, h4, p, li, tr, dt, dd';
let voixGen = 0, voixEls = {}, voixDernier = '', voixBouton = null;

// Blocs lisibles de la fiche, dans l'ordre : titres, paragraphes, éléments de liste, lignes de tableau.
function voixBlocs() {
  return [...document.querySelectorAll('#content :is(' + VOIX_BLOCS + ')')].filter(el => {
    if (el.closest(VOIX_EXCLU)) return false;
    if (el.tagName === 'LI' && el.querySelector(':scope > p')) return false;
    // Légendes « Figure 7-3. … » : sans l'image, elles n'apportent rien à l'oreille.
    if (/^(Figure|Fig\.|Tableau|Table) [\d-]+[.:]/.test(el.textContent.trim()) && el.textContent.length < 160) return false;
    return !!voixTexte(el);
  });
}
function voixTexte(el) {
  if (el.tagName === 'TR') return [...el.cells].map(c => c.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).join(', ');
  const c = el.cloneNode(true);
  c.querySelectorAll('ul, ol, img, svg, button, sup, .voix-b').forEach(x => x.remove());
  return c.textContent.replace(/\s+/g, ' ').trim();
}
const voixNiveau = el => /^H[1-4]$/.test(el.tagName) ? +el.tagName[1] : 0;

// Morceaux d'au plus 3 900 caractères, coupés entre deux phrases (limite de la synthèse vocale d'Android).
function voixMorceaux(t) {
  if (t.length <= 3900) return [t];
  const out = [];
  let cur = '';
  for (const p of t.match(/[^.!?;]+[.!?;]*\s*/g) || [t]) {
    if (cur && (cur + p).length > 3900) { out.push(cur); cur = ''; }
    cur += p;
    while (cur.length > 3900) { out.push(cur.slice(0, 3900)); cur = cur.slice(3900); }
  }
  if (cur.trim()) out.push(cur);
  return out;
}

function voixLire(blocs, bouton) {
  voixStop();
  if (!window.Voix || !blocs.length) return;
  const g = ++voixGen, items = [];
  voixEls = {};
  blocs.forEach((el, i) => voixMorceaux(voixTexte(el)).forEach((t, j) => {
    const id = `v${g}-${i}-${j}`;
    voixEls[id] = el;
    items.push({ id, t: voixNiveau(el) ? t + '.' : t });
  }));
  voixDernier = items[items.length - 1].id;
  voixBouton = bouton || null;
  if (voixBouton) voixBouton.classList.add('on');
  Voix.lire(JSON.stringify(items));
}
// Partie d'un titre : le titre et tout ce qui suit jusqu'au prochain titre de même niveau ou plus haut.
function voixPartie(h) {
  const blocs = voixBlocs(), i = blocs.indexOf(h), n = voixNiveau(h);
  if (i < 0) return [];
  let fin = blocs.findIndex((el, k) => k > i && voixNiveau(el) && voixNiveau(el) <= n);
  if (fin < 0) fin = blocs.length;
  return blocs.slice(i, fin);
}
function voixFin() {
  document.querySelectorAll('#content .voix-on').forEach(el => el.classList.remove('voix-on'));
  if (voixBouton) voixBouton.classList.remove('on');
  voixBouton = null;
  voixEls = {};
  voixDernier = '';
}
function voixStop() {
  const actif = voixEnCours();
  voixGen++;
  voixFin();
  if (actif && window.Voix) Voix.stop();
}
const voixEnCours = () => !!voixDernier;

window.onVoix = (id, etat) => {
  if (etat === 'nolang') { voixFin(); toast('Voix française à installer'); return; }
  if (id && !id.startsWith(`v${voixGen}-`)) return;
  const el = voixEls[id];
  if (etat === 'start' && el) {
    document.querySelectorAll('#content .voix-on').forEach(x => { if (x !== el) x.classList.remove('voix-on'); });
    el.classList.add('voix-on');
    const r = el.getBoundingClientRect();
    if (r.top < 64 || r.bottom > innerHeight) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } else if ((etat === 'done' && id === voixDernier) || etat === 'stop' || etat === 'error') voixFin();
};

// Boutons des titres, posés après le rendu de la fiche (renderChapter).
function voixInit() {
  if (!window.Voix) return;
  voixBlocs().filter(el => voixNiveau(el) && voixNiveau(el) <= 3).forEach(h => {
    const b = document.createElement('button');
    b.className = 'voix-b noprint';
    b.setAttribute('aria-label', 'Écouter cette partie');
    b.innerHTML = icon('voix');
    b.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      if (b.classList.contains('on')) voixStop(); else voixLire(voixPartie(h), b);
    });
    h.append(b);
  });
}
function voixMenu() {
  if (!window.Voix) return [];
  return voixEnCours() ? [['Arrêter la lecture', voixStop]] : [['Écouter', () => voixLire(voixBlocs())]];
}
window.addEventListener('hashchange', voixStop);
