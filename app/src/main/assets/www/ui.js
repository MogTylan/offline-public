// ----- Composants d'interface et accessibilité (refonte, lot 2) -----
// Chargé avant donnees.js, carte.js et app.js. Les composants renvoient du HTML avec les mêmes classes et attributs data-*
// que le code existant (btn, chip, prow, tabs…) : le CSS et les gestionnaires d'événements restent valables.
// Ce fichier ne dépend d'aucune fonction d'app.js.

const uiEsc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Attributs data-* : { go: '1,2' } → ' data-go="1,2"'.
const uiData = (data = {}) => Object.entries(data).map(([k, v]) => ` data-${k}="${uiEsc(v)}"`).join('');
let uiIds = 0;
const uiId = p => `${p}-${++uiIds}`;

// Bouton. kind : '' (contour), 'solid' (plein), 'tonal'. label est du texte ; icon, du HTML d'icône (déjà sûr).
function btn(label, { kind = '', id, data, icon = '', wide = false, aria, disabled = false, cls = '' } = {}) {
  const c = ['btn', kind, wide ? 'wide' : '', cls].filter(Boolean).join(' ');
  return `<button class="${c}"${id ? ` id="${id}"` : ''}${uiData(data)}${aria ? ` aria-label="${uiEsc(aria)}"` : ''}${disabled ? ' disabled' : ''}>${icon}${uiEsc(label)}</button>`;
}
// Puce de choix (sélection marquée par la classe on, aria-pressed posé ici puis tenu à jour par uiSyncStates).
const chip = (label, { on = false, data, cls = '' } = {}) =>
  `<button class="chip${on ? ' on' : ''}${cls ? ' ' + cls : ''}"${uiData(data)} aria-pressed="${on}">${uiEsc(label)}</button>`;
const chipGroup = (label, chips, cls = 'chips') => `<div class="${cls}" role="group" aria-label="${uiEsc(label)}">${chips.join('')}</div>`;
// Onglets : liens [href, libellé] ; l'onglet actif porte la classe on.
const tabs = (items, active, label = 'Onglets') => `<nav class="tabs" role="tablist" aria-label="${uiEsc(label)}">${items.map(([h, l]) =>
  `<a class="tab${h === active ? ' on' : ''}" href="${h}" role="tab" aria-selected="${h === active}">${uiEsc(l)}</a>`).join('')}</nav>`;
// Ligne de liste : bouton si data, lien si href, sinon simple ligne.
function listRow({ title, sub = '', trail = '', data, href, aria, cls = '' } = {}) {
  const inner = `<span>${uiEsc(title)}${sub ? `<small>${uiEsc(sub)}</small>` : ''}</span>${trail ? `<small>${uiEsc(trail)}</small>` : ''}${data || href ? `<i class="chev" aria-hidden="true">${CHEV}</i>` : ''}`;
  const a = aria ? ` aria-label="${uiEsc(aria)}"` : '';
  const c = cls ? `prow ${cls}` : 'prow';
  return href ? `<a class="${c}" href="${href}"${a}>${inner}</a>` : data ? `<button class="${c}"${uiData(data)}${a}>${inner}</button>` : `<div class="${c}">${inner}</div>`;
}
// Champ avec étiquette visible reliée.
function field({ label, id, type = 'text', value = '', hint = '', attrs = '' }) {
  const h = hint ? uiId('aide') : '';
  return `<label class="field" for="${id}"><span>${uiEsc(label)}</span><input id="${id}" type="${type}" value="${uiEsc(value)}"${h ? ` aria-describedby="${h}"` : ''} ${attrs}></label>${hint ? `<small class="field-hint" id="${h}">${uiEsc(hint)}</small>` : ''}`;
}
const toggle = (label, on, id) => `<button class="switch${on ? ' on' : ''}" id="${id}" role="switch" aria-checked="${!!on}"><span>${uiEsc(label)}</span><i aria-hidden="true"></i></button>`;
// Bandeau d'alerte : le niveau est dit par un mot, pas seulement par la couleur.
const banner = (level, title, detail = '', href = '') => {
  const tag = href ? 'a' : 'div';
  return `<${tag} class="alert ${level}"${href ? ` href="${href}"` : ''} role="status"><span><b>${uiEsc(title)}</b>${detail ? `<small>${uiEsc(detail)}</small>` : ''}</span></${tag}>`;
};
// État vide qui dit quoi faire ; action = HTML d'un bouton (btn(...)).
const empty = (message, action = '') => `<div class="empty"><p>${uiEsc(message)}</p>${action ? `<div class="actions">${action}</div>` : ''}</div>`;
const errorState = (message, retryId) => `<div class="empty error" role="alert"><p>${uiEsc(message)}</p>${retryId ? `<div class="actions">${btn('Réessayer', { id: retryId })}</div>` : ''}</div>`;
const skeleton = (lines = 3) => `<div class="skeleton" aria-busy="true" aria-label="Chargement">${'<i></i>'.repeat(lines)}</div>`;

// ----- Annonces pour les lecteurs d'écran (TalkBack) -----
// Une région permanente : vider puis remplir fait annoncer même un texte identique au précédent.
function announce(text) {
  const r = document.getElementById('annonce');
  if (!r || !text) return;
  r.textContent = '';
  setTimeout(() => { r.textContent = text; }, 60);
}

// ----- Fenêtres -----
// À appeler à la place de document.body.append(box) pour une div.modal contenant .modal-card :
// rôle de dialogue, titre relié, focus sur le premier bouton, Échap ferme (premier bouton non plein, sinon retrait),
// focus rendu à l'élément d'origine à la fermeture.
let uiBackPending = false;
window.addEventListener('popstate', () => { uiBackPending = false; });
// Action à lancer après la fermeture d'une fenêtre (changer de page, ouvrir un réglage) : on attend que la fenêtre ait
// retiré son entrée d'historique, sinon ce retour en arrière annulerait la page qu'on vient d'ouvrir (2.0).
function uiAfterClose(fn) {
  setTimeout(() => {
    if (uiBackPending) window.addEventListener('popstate', () => setTimeout(fn, 0), { once: true });
    else fn();
  }, 0);
}
function openDialog(box) {
  const card = box.querySelector('.modal-card') || box;
  const h = card.querySelector('h2');
  if (h && !h.id) h.id = uiId('fenetre');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  if (h) box.setAttribute('aria-labelledby', h.id);
  const before = document.activeElement;
  document.body.append(box);
  const first = card.querySelector('button, a[href], input, select, textarea');
  if (first) setTimeout(() => first.focus(), 0);
  const dismiss = () => {
    const later = card.querySelector('.actions .btn:not(.solid)');
    if (later) later.click(); else box.remove();
  };
  box.addEventListener('keydown', e => { if (e.key === 'Escape') dismiss(); });
  // Retour d'Android (ou du navigateur) : une entrée d'historique sans changer l'adresse ; revenir dessus ferme la fenêtre.
  // Si la fenêtre précédente vient d'être fermée, son retour d'historique est encore en cours : on attend qu'il soit
  // passé avant d'ajouter l'entrée, sinon il refermerait aussitôt la nouvelle fenêtre.
  // Chaque entrée porte l'identifiant de sa fenêtre : une fenêtre ne retire que la sienne.
  const token = uiId('dlg');
  let byPop = false, armed = false;
  const onPop = () => { if (armed && box.isConnected && !(history.state && history.state.dlg === token)) { byPop = true; dismiss(); } };
  const arm = () => { if (!box.isConnected) return; history.pushState({ dlg: token }, ''); armed = true; window.addEventListener('popstate', onPop); };
  if (uiBackPending) window.addEventListener('popstate', () => setTimeout(arm, 0), { once: true }); else arm();
  const watch = new MutationObserver(() => {
    if (box.isConnected) return;
    watch.disconnect();
    window.removeEventListener('popstate', onPop);
    // Fermée par un bouton : on retire l'entrée ajoutée, sauf si la fenêtre a déjà mené ailleurs.
    if (armed && !byPop && history.state && history.state.dlg === token) { uiBackPending = true; history.back(); }
    if (before && before.isConnected && before.focus) before.focus();
  });
  watch.observe(document.body, { childList: true });
  return box;
}

// ----- États de sélection tenus à jour -----
// Le code existant marque le choix par la classe on : on en déduit aria-pressed (boutons de choix) et aria-selected (onglets).
const UI_PRESS = 'button.chip, button.mode, button.nmode, .seg > button, .modes > button';
function uiSyncStates(root) {
  if (!root.querySelectorAll) return;
  const all = sel => [...(root.matches && root.matches(sel) ? [root] : []), ...root.querySelectorAll(sel)];
  all(UI_PRESS).forEach(b => { const v = String(b.classList.contains('on')); if (b.getAttribute('aria-pressed') !== v) b.setAttribute('aria-pressed', v); });
  all('.tabs').forEach(n => n.setAttribute('role', 'tablist'));
  all('.tabs .tab').forEach(t => { t.setAttribute('role', 'tab'); const v = String(t.classList.contains('on')); if (t.getAttribute('aria-selected') !== v) t.setAttribute('aria-selected', v); });
}
new MutationObserver(list => {
  for (const m of list) {
    if (m.type === 'attributes') uiSyncStates(m.target);
    else m.addedNodes.forEach(n => n.nodeType === 1 && uiSyncStates(n));
  }
}).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });

// ----- Icônes (refonte, lot 3) -----
// Jeu maison : grille de 24, trait de 1,7, couleur du texte. Remplace les caractères (☰ ‹ ☆ ⟳ ✕…) et les emojis,
// dont le rendu dépendait de la police du téléphone.
const ICON = {
  book: '<path d="M4 5.5C4 4.7 4.7 4 5.5 4H11v16H5.5c-.8 0-1.5-.7-1.5-1.5zM13 4h5.5c.8 0 1.5.7 1.5 1.5v13c0 .8-.7 1.5-1.5 1.5H13z"/>',
  folder: '<path d="M3.5 7.5c0-1.1.9-2 2-2h4l2 2h7c1.1 0 2 .9 2 2v8c0 1.1-.9 2-2 2h-13c-1.1 0-2-.9-2-2z"/>',
  pill: '<rect x="2.8" y="8.2" width="18.4" height="7.6" rx="3.8" transform="rotate(-45 12 12)"/><path d="M8.8 8.8l6.4 6.4"/>',
  med: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/>',
  compass: '<circle cx="12" cy="12" r="8.5"/><path d="M14.8 9.2l-1.6 4-4 1.6 1.6-4z"/>',
  map: '<path d="M3.5 6.5l5-2 7 2.5 5-2v13l-5 2-7-2.5-5 2zM8.5 4.5v13M15.5 7v13"/>',
  meteo: '<path d="M7.5 18.5h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.3A2.9 2.9 0 0 0 7.5 18.5z"/><path d="M5 9.5a3 3 0 0 1 4-3.8M4 3.5l.8 1.2M1.8 7.6l1.4.4"/>',
  tools: '<path d="M14.5 6.5a4 4 0 0 0-5.2 5.2L4 17l3 3 5.3-5.3a4 4 0 0 0 5.2-5.2l-2.4 2.4-2.6-.4-.4-2.6z"/>',
  stars: '<path d="M10 3.5l1.6 4.4 4.4 1.6-4.4 1.6-1.6 4.4-1.6-4.4-4.4-1.6 4.4-1.6z"/><path d="M17.5 13.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>',
  torch: '<path d="M8 3h8v4l-2 3v11h-4V10L8 7z"/><path d="M12 13v2"/>',
  voix: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  speed: '<path d="M4.5 17a8.5 8.5 0 1 1 15 0"/><path d="M12 14l4-5"/><circle cx="12" cy="14" r="1.4"/>',
  alt: '<path d="M2.5 19.5l6-10 3.5 5.5 2.5-3.5 7 8z"/><path d="M7 12l1.5 1.5L10 12"/>',
  // Plan familial et kit d'urgence (2.51)
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1-4 3.8-6 7-6s6 2 7 6"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.3 11l7.4-3.8M8.3 13l7.4 3.8"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4"/>',
  power: '<path d="M12 2.5v9M6.2 5.8a8.5 8.5 0 1 0 11.6 0"/>',
  phone: '<path d="M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A16 16 0 0 1 3 6a3 3 0 0 1 3-3z"/>',
  bag: '<path d="M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4M12 8v4l3 2"/>',
  grip: '<path d="M9 6v.1M15 6v.1M9 12v.1M15 12v.1M9 18v.1M15 18v.1" stroke-width="3"/>',
  layers: '<path d="M12 3.5l8.5 4.5-8.5 4.5L3.5 8z"/><path d="M3.5 12l8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5"/>',
  whistle: '<circle cx="9" cy="14" r="5"/><path d="M12.5 10.5L21 6v4.5h-7M7.5 12.5l3 3"/>',
  bolt: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>',
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/><path d="M9 15a3 3 0 0 0 3 3"/>',
  satellite: '<rect x="9" y="9" width="6" height="6" rx="1" transform="rotate(45 12 12)"/><path d="M8.5 8.5L4 4M15.5 15.5L20 20M5.5 2.5l-3 3 3 3 3-3zM18.5 15.5l-3 3 3 3 3-3zM16 3a5 5 0 0 1 5 5M16 6a2 2 0 0 1 2 2"/>',
  ruler: '<path d="M3 15.5L15.5 3 21 8.5 8.5 21z"/><path d="M7 11.5l2 2M10 8.5l1.5 1.5M12.5 6l2 2M8.5 15l1.5 1.5"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8.5 12h1M11.5 12h1M14.5 12h1M8.5 15.5h1M11.5 15.5h1M14.5 15.5h1M8.5 18.5h1M11.5 18.5h4"/>',
  route: '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8 18h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16"/>',
  arrow: '<circle cx="12" cy="12" r="9"/><path d="M12 6l4 10-4-2.2L8 16z"/>',
  pin: '<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
  morse: '<circle cx="5" cy="12" r="1.6"/><path d="M9.5 12h5"/><circle cx="18.5" cy="12" r="1.6"/><path d="M3 7h18M3 17h18"/>',
  hand: '<path d="M8 12V5.5a1.5 1.5 0 0 1 3 0V11M11 10.5V4a1.5 1.5 0 0 1 3 0v6.5M14 10.5V5.5a1.5 1.5 0 0 1 3 0V13c0 4.5-2.5 8-6.5 8-2.5 0-4-1.3-5.3-3.5L3.5 14c-.7-1.2.9-2.5 2-1.5L8 15"/>',
  radio: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M7 8l10-4.5"/><circle cx="15.5" cy="14" r="2.5"/><path d="M6 12h4M6 15h4M6 18h4"/>',
  shield: '<path d="M12 3l7.5 3v5.5c0 4.5-3.2 8.2-7.5 9.5-4.3-1.3-7.5-5-7.5-9.5V6z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
  convert: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/>',
  check: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12.5l2.8 2.8L16.5 9"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="12" cy="15" r="1.2"/>',
  note: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 11h7M9 14.5h7M9 18h4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  translate: '<path d="M4 5h8M8 3v2M10 5c-.6 3-2.6 5.6-6 7.2M6 8.2c1 1.6 2.5 2.9 4.4 3.6"/><path d="M12.5 20l3.5-9 3.5 9M13.8 17h4.4"/>',
  camera: '<path d="M3.5 8.5h4l1.6-2.5h5.8l1.6 2.5h4v11h-17z"/><circle cx="12" cy="13.5" r="3.5"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.7"/><path d="M4 17.5l5-4.5 4 3.5 3-2.5 4 3.5"/>',
  'pin-add': '<path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z"/><path d="M12 7v5.6M9.2 9.8h5.6"/>',
  level: '<rect x="2.5" y="8" width="19" height="8" rx="4"/><circle cx="12" cy="12" r="2"/><path d="M8.5 8v8M15.5 8v8"/>',
  steps: '<path d="M7 3c2 0 3 2.5 3 5s-1 4-3 4-3-1.5-3-4S5 3 7 3zM5 14.5h4.5v2a2.2 2.2 0 0 1-4.5 0zM17 7c2 0 3 2.5 3 5s-1 4-3 4-3-1.5-3-4 1-5 3-5zM14.5 18.5H19v1.2a2.2 2.2 0 0 1-4.5 0z"/>',
  signal: '<path d="M12 10v11M9 21h6M8.5 6.5a5 5 0 0 0 0 7M15.5 6.5a5 5 0 0 1 0 7M5.5 3.5a9.5 9.5 0 0 0 0 13M18.5 3.5a9.5 9.5 0 0 1 0 13"/><circle cx="12" cy="10" r="1.5"/>',
  risk: '<path d="M12 3.5l9 16H3z"/><path d="M12 10v4.5M12 17.2v.1"/>',
  leaf: '<path d="M12 21v-7M12 14l-3.5-3.5M12 16.5l3.5-3.5"/><path d="M12 3c4 2.5 6.5 5.5 6.5 9a6.5 6.5 0 0 1-13 0C5.5 8.5 8 5.5 12 3z"/>',
  gauge: '<path d="M3.5 16.5a8.5 8.5 0 1 1 17 0"/><path d="M12 16.5l4-5.5M6.5 16.5h0M17.5 16.5h0"/>',
  fuel: '<path d="M5 20V5.5C5 4.7 5.7 4 6.5 4h6c.8 0 1.5.7 1.5 1.5V20M3.5 20h12M5 10h9M14 9l3 2.5v6a1.5 1.5 0 0 0 3 0V8l-2.5-2.5"/>',
  basket: '<path d="M3.5 10h17l-2 9.5h-13zM8 10l3-5.5M16 10l-3-5.5M9 13.5v3M12 13.5v3M15 13.5v3"/>',
  apps: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><path d="M16.75 13.5v6.5M13.5 16.75H20"/>',
  // ----- Ajouts de la refonte (lot 3) : remplacent les caractères et emojis utilisés comme icônes -----
  back: '<path d="M15 5l-7 7 7 7"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  'chev-down': '<path d="M5 9l7 7 7-7"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  sync: '<path d="M19.5 12a7.5 7.5 0 0 1-13.2 4.9M4.5 12a7.5 7.5 0 0 1 13.2-4.9"/><path d="M18 3.5v4h-4M6 20.5v-4h4"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  'star-on': '<path class="ic-fill" d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  swap: '<path d="M8 20V4M4 8l4-4 4 4M16 4v16M12 16l4 4 4-4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  minus: '<path d="M6 12h12"/>',
  ext: '<path d="M7 17L17 7M9 7h8v8"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  rec: '<circle class="ic-fill" cx="12" cy="12" r="5"/>',
  battery: '<rect x="3" y="7.5" width="16" height="9" rx="2"/><path d="M21 10.5v3M6.5 10.5v3M9.5 10.5v3"/>',
  charging: '<rect x="3" y="7.5" width="16" height="9" rx="2"/><path d="M21 10.5v3M12 9.5l-2.5 3h3L10 15"/>',
  sunrise: '<path d="M3 18.5h18M7 18.5a5 5 0 0 1 10 0M12 3.5v5M9.5 6L12 3.5 14.5 6M4.5 13l1.5 1M19.5 13l-1.5 1"/>',
  sunset: '<path d="M3 18.5h18M7 18.5a5 5 0 0 1 10 0M12 3.5v5M9.5 6L12 8.5 14.5 6M4.5 13l1.5 1M19.5 13l-1.5 1"/>',
  'trend-down': '<path d="M5 7l12 12M17 10v9H8"/>',
  // Météo : contour dans la couleur du texte (contraste), soleil rempli de jaune, gouttes en bleu (classes wx-*).
  'wx-sun': '<circle class="wx-s" cx="12" cy="12" r="4.2"/><path class="wx-r" d="M12 2.8v2.2M12 19v2.2M2.8 12h2.2M19 12h2.2M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M5.5 18.5l1.6-1.6M16.9 7.1l1.6-1.6"/>',
  'wx-moon': '<path class="wx-m" d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',
  'wx-sun-cloud': '<circle class="wx-s" cx="8.5" cy="8.5" r="3.2"/><path class="wx-r" d="M8.5 2.5V4M2.5 8.5H4M4.3 4.3l1 1M12.7 4.3l-1 1"/><path class="wx-c" d="M9 20h8.5a3.5 3.5 0 0 0 .3-7 4.8 4.8 0 0 0-9.2 1.2A2.9 2.9 0 0 0 9 20z"/>',
  'wx-moon-cloud': '<path class="wx-m" d="M11.5 8A4.5 4.5 0 0 1 6.5 3a4.5 4.5 0 1 0 5 5z"/><path class="wx-c" d="M9 20h8.5a3.5 3.5 0 0 0 .3-7 4.8 4.8 0 0 0-9.2 1.2A2.9 2.9 0 0 0 9 20z"/>',
  'wx-cloud': '<path class="wx-c" d="M7 18.5h10a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.6 1.5A3.3 3.3 0 0 0 7 18.5z"/>',
  'wx-fog': '<path class="wx-c" d="M7 13.5h10a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.3A2.9 2.9 0 0 0 7 13.5z"/><path class="wx-f" d="M4 17h16M6 20.5h12"/>',
  'wx-drizzle': '<path class="wx-c" d="M7 14.5h10a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.3A2.9 2.9 0 0 0 7 14.5z"/><path class="wx-d" d="M9 17.5v1M13 17.5v1M17 17.5v1M11 20.5v1M15 20.5v1"/>',
  'wx-wind': '<path d="M3 8.5h10.5a2.75 2.75 0 1 0-2.75-2.75M3 12h15a3 3 0 1 1-3 3M3 15.5h6"/>',
  'wx-rain': '<path class="wx-c" d="M7 14.5h10a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.3A2.9 2.9 0 0 0 7 14.5z"/><path class="wx-d" d="M9 17l-1 3.5M13 17l-1 3.5M17 17l-1 3.5"/>',
  'wx-ice': '<path class="wx-c" d="M7 14.5h10a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.3A2.9 2.9 0 0 0 7 14.5z"/><path class="wx-d" d="M8.5 17l-1 3.5M16.5 17l-1 3.5"/><path class="wx-n" d="M12 17.5v4M10.3 18.5l3.4 2M13.7 18.5l-3.4 2"/>',
  'wx-snow': '<path class="wx-c" d="M7 14.5h10a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.3A2.9 2.9 0 0 0 7 14.5z"/><path class="wx-n" d="M9 17.5v4M7.3 18.5l3.4 2M10.7 18.5l-3.4 2M16 17.5v4M14.3 18.5l3.4 2M17.7 18.5l-3.4 2"/>',
  'wx-showers': '<circle class="wx-s" cx="7.5" cy="6.5" r="2.8"/><path class="wx-r" d="M7.5 1.8V3M2.8 6.5H4"/><path class="wx-c" d="M8 15h9a3.3 3.3 0 0 0 .3-6.6 4.6 4.6 0 0 0-8.8 1.2A2.7 2.7 0 0 0 8 15z"/><path class="wx-d" d="M10 17.5l-1 3M14 17.5l-1 3"/>',
  'wx-storm': '<path class="wx-c" d="M7 14.5h10a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.3A2.9 2.9 0 0 0 7 14.5z"/><path class="wx-b" d="M12.5 15.5l-2.5 3.5h3l-2 3.5"/>',
  // Modes de déplacement
  walk: '<circle cx="13.5" cy="4.5" r="1.8"/><path d="M11 8.5l-2 4 2.5 1.5M11 8.5l3 1 2 3M12.5 13.5L11 21M12.5 13.5l3 3 .5 4.5"/>',
  bike: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M10 9l4 7H6M13 6h3"/>',
  car: '<path d="M4 16.5v-4l2-5h12l2 5v4z"/><path d="M4 12.5h16"/><circle cx="7.5" cy="16.5" r="1.8"/><circle cx="16.5" cy="16.5" r="1.8"/>',
};
const icon = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICON[k] || ''}</svg>`;
// Chevron de fin de ligne.
const CHEV = icon('chev');
