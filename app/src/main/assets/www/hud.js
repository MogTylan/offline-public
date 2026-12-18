// Tableau de bord (2.0.38) : valeurs en direct à gauche de l'accueil, glisser d'un écran à l'autre.
// Le GPS et la boussole ne tournent que lorsque le tableau de bord est à l'écran.
// Tuiles : [clé, icône, libellé, page ouverte par un appui, pleine largeur].
const HUD_TILES = [
  ['cap', 'compass', 'Cap', '#/boussole'],
  ['alt', 'alt', 'Altitude', '#/boussole'],
  ['pos', 'pin', 'Position', '#/boussole', 1],
  ['pres', 'gauge', 'Pression', '#/meteo'],
  ['soleil', 'soleil', 'Soleil', '#/soleil'],
  ['vit', 'speed', 'Vitesse', '#/vitesse'],
  ['bat', 'battery', 'Batterie', '#/'],
  ['sat', 'satellite', 'Satellites', '#/satellites'],
  ['pas', 'steps', 'Pas du jour', '#/podometre'],
];
const HUD_DEFAULT = ['cap', 'alt', 'pos', 'pres', 'soleil', 'vit'];
// Ordre et choix : [[clé, affichée], …] ; les tuiles ajoutées plus tard arrivent éteintes à la fin.
function hudConf() {
  const saved = store.get('hud', null);
  const base = saved || HUD_TILES.map(([k]) => [k, HUD_DEFAULT.includes(k)]);
  const keys = HUD_TILES.map(([k]) => k);
  const list = base.filter(([k]) => keys.includes(k));
  keys.forEach(k => { if (!list.some(([x]) => x === k)) list.push([k, false]); });
  if (!saved) list.sort((a, b) => (HUD_DEFAULT.indexOf(a[0]) + 99) % 99 - (HUD_DEFAULT.indexOf(b[0]) + 99) % 99);
  return list;
}
const hudTile = k => HUD_TILES.find(t => t[0] === k);
let hudS = {}, hudTimer = null, hudDraw = 0;

// Valeurs d'une tuile : [valeur, ligne du dessous] ; null quand le téléphone ne peut pas la donner.
function hudValue(k) {
  const s = hudS, fix = s.lat != null, now = Date.now();
  const gps = s.perm === false ? 'Position non autorisée' : 'Recherche GPS…';
  switch (k) {
    case 'cap': {
      if (s.h == null) return ['—', ''];
      const h = s.d != null ? s.h + s.d : s.h;
      return [`${deg(h)}° ${DIRS[Math.round(deg(h) / 22.5) % 16]}`, s.d != null ? 'géographique' : 'magnétique'];
    }
    case 'alt': return fix && s.alt != null ? [`${Math.round(s.alt)} m`, s.acc != null ? `GPS ± ${Math.round(s.acc)} m` : 'GPS'] : ['—', fix ? '' : gps];
    case 'pos': {
      if (!fix) return ['—', gps];
      const age = Math.round((now - s.t) / 1000);
      return [`${num(Math.abs(s.lat), 5)} ${s.lat >= 0 ? 'N' : 'S'} · ${num(Math.abs(s.lon), 5)} ${s.lon >= 0 ? 'E' : 'O'}`,
        [s.acc != null ? `± ${Math.round(s.acc)} m` : '', age >= 10 ? `il y a ${age >= 120 ? Math.round(age / 60) + ' min' : age + ' s'}` : ''].filter(Boolean).join(' · ')];
    }
    case 'pres': {
      let b;
      try { b = window.Baro ? JSON.parse(Baro.data()) : null; } catch { b = null; }
      if (!b || !b.has) return null;
      if (!b.s.length) return ['—', 'Premier relevé'];
      const [tl, pl] = b.s[b.s.length - 1], target = tl - 3 * 3600e3;
      const past = b.s.filter(([t]) => Math.abs(t - target) <= 30 * 60e3).sort((a, c) => Math.abs(a[0] - target) - Math.abs(c[0] - target))[0];
      if (!past) return [`${Math.round(pl)} hPa`, ''];
      const dp = pl - past[1];
      return [`${Math.round(pl)} hPa`, `${dp >= 0 ? '↗ +' : '↘ −'}${num(Math.abs(dp), 1)} en 3 h`, dp <= -3 ? 'warn' : ''];
    }
    case 'soleil': {
      const p = fix ? s : lastFix;
      if (!p) return ['—', gps];
      const today = sunTimes(new Date(), p.lat, p.lon).sun;
      if (!Array.isArray(today)) return [today === 'up' ? 'Jour polaire' : 'Nuit polaire', ''];
      const [lever, coucher] = today;
      if (now < lever) return [fmtTime(lever), `lever dans ${fmtDur(lever - now)}`];
      if (now < coucher) return [fmtTime(coucher), `coucher dans ${fmtDur(coucher - now)}`];
      const demain = sunTimes(new Date(now + 864e5), p.lat, p.lon).sun;
      return Array.isArray(demain) ? [fmtTime(demain[0]), 'lever demain'] : ['—', ''];
    }
    case 'vit': return s.v != null ? [`${Math.round(s.v * 3.6)} km/h`, s.c != null ? `vers ${DIRS[Math.round(deg(s.c) / 22.5) % 16]}` : ''] : ['—', fix ? 'à l\x27arrêt' : gps];
    case 'bat': {
      const b = window.Device && Device.battery ? Device.battery() : 0;
      return b ? [`${Math.abs(b)} %`, b < 0 ? 'en charge' : '', b > 0 && b <= 20 ? 'warn' : ''] : null;
    }
    case 'sat': {
      const l = satList(s);
      if (!l.length) return ['—', gps];
      return [`${l.reduce((n, x) => n + x.used, 0)} / ${l.reduce((n, x) => n + x.seen, 0)}`, 'utilisés / captés'];
    }
    case 'pas': {
      let d = {};
      try { d = JSON.parse(window.Steps && Steps.days ? Steps.days() : '{}'); } catch { }
      const n = d[ymd(new Date())] || 0;
      return [n.toLocaleString('fr-FR'), 'pas'];
    }
  }
  return null;
}

function hudHtml() {
  const on = hudConf().filter(([, v]) => v).map(([k]) => hudTile(k)).filter(t => hudValue(t[0]));
  // Une tuile seule sur sa ligne prend toute la largeur.
  let col = 0;
  const cells = on.map((t, i) => {
    let wide = !!t[4];
    if (!wide && col === 0 && (!on[i + 1] || on[i + 1][4])) wide = true;
    col = wide ? 0 : (col + 1) % 2;
    return `<a class="hud-t${wide ? ' w' : ''}" href="${t[3]}" data-k="${t[0]}"><span class="hud-l">${icon(t[1])}${t[2]}</span><b class="hud-v"></b><small class="hud-s"></small></a>`;
  });
  return cells.length ? `<div class="hud-g">${cells.join('')}</div>` : `<a class="tile edit hud-vide" href="#/tuiles" aria-label="Choisir les tuiles">${icon('plus')}</a>`;
}
function hudUpdate() {
  hudDraw = Date.now();
  document.querySelectorAll('#hud .hud-t').forEach(a => {
    const v = hudValue(a.dataset.k) || ['—', ''];
    a.querySelector('.hud-v').textContent = v[0];
    a.querySelector('.hud-s').textContent = v[1] || '';
    a.classList.toggle('warn', v[2] === 'warn');
  });
}
// Appelé par window.onSensors (app.js) à chaque mesure.
function hudSensors(s) {
  hudS = s;
  vitFix(s);
  vitDraw(s);
  if (hudVisible() && Date.now() - hudDraw > 400) hudUpdate();
}

// ----- Trois écrans : tableau de bord ↔ accueil ↔ favoris (2.0.43) -----
const hudVisible = () => document.body.classList.contains('home') && !$('#panes').hidden && hudPane() === 0;
const hudPane = () => { const p = $('#panes'); return p && p.clientWidth ? Math.max(0, Math.min(2, Math.round(p.scrollLeft / p.clientWidth))) : 1; };
function hudRender() {
  $('#hud').innerHTML = hudHtml();
  document.querySelectorAll('#hud .hud-t').forEach(a => a.addEventListener('contextmenu', e => { e.preventDefault(); location.hash = '#/tuiles'; }));
  hudUpdate();
  const p = $('#panes');
  p.scrollLeft = store.get('homePane', 1) * p.clientWidth;
  hudPaneChanged();
}
// Hauteur de l'accueil = celle de l'écran affiché (2.0.43) : sinon l'écran le plus long fait défiler les autres
// dans le vide, et la flèche « la suite est plus bas » reste affichée.
function paneFit() {
  const p = $('#panes'), c = p && p.children[hudPane()];
  if (!c) return;
  p.style.height = c.offsetHeight + 'px';
  if (typeof homeHint === 'function') homeHint();
}
function hudPaneChanged() {
  const i = hudPane();
  paneFit();
  document.querySelectorAll('#paneDots i').forEach((d, k) => d.classList.toggle('on', k === i));
  store.set('homePane', i);
  clearInterval(hudTimer);
  if (i === 0 && document.body.classList.contains('home')) {
    if (window.Offline) Offline.start();
    hudUpdate();
    hudTimer = setInterval(hudUpdate, 15000);
  } else if (!refreshFix && window.Offline) Offline.stop();
}
document.addEventListener('DOMContentLoaded', () => {
  const p = $('#panes');
  let t = null;
  p.addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(() => { if (store.get('homePane', 1) !== hudPane()) hudPaneChanged(); }, 120); }, { passive: true });
  const ro = new ResizeObserver(() => paneFit());
  [...p.children].forEach(c => ro.observe(c));
  document.querySelectorAll('#paneDots i').forEach((d, k) => d.addEventListener('click', () => p.scrollTo({ left: k * p.clientWidth, behavior: 'smooth' })));
  // Glissement hors des écrans eux-mêmes (recherche, points, vide sous un écran court) : change aussi d'écran (2.50).
  let sw = null;
  document.addEventListener('touchstart', e => {
    const t = e.touches[0];
    sw = e.touches.length === 1 && document.body.classList.contains('home') && !p.hidden
      && !e.target.closest('#panes, input, textarea, select, .bottomnav, .bar, .modal') ? { x: t.clientX, y: t.clientY, t: Date.now() } : null;
  }, { passive: true });
  document.addEventListener('touchend', e => {
    if (!sw) return;
    const t = e.changedTouches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y, dt = Date.now() - sw.t;
    sw = null;
    if (Math.abs(dx) < 50 || Math.abs(dx) < 1.5 * Math.abs(dy) || dt > 800) return;
    const i = Math.max(0, Math.min(2, hudPane() + (dx < 0 ? 1 : -1)));
    p.scrollTo({ left: i * p.clientWidth, behavior: 'smooth' });
  }, { passive: true });
  addEventListener('resize', () => { if (document.body.classList.contains('home')) p.scrollLeft = store.get('homePane', 1) * p.clientWidth; });
});
window.addEventListener('hashchange', () => clearInterval(hudTimer));

// ----- Choix et ordre des tuiles -----
function renderTuiles() {
  const conf = hudConf();
  renderPage('Tableau de bord', `<div class="hud-ed">${conf.map(([k, on]) => {
    const t = hudTile(k);
    return `<div class="hud-r" data-k="${k}"><span class="hud-grip" aria-label="Déplacer ${t[2]}">${icon('grip')}</span>${icon(t[1])}
      <button class="switch${on ? ' on' : ''}" role="switch" aria-checked="${on}"><span>${t[2]}</span><i aria-hidden="true"></i></button></div>`;
  }).join('')}</div>`);
  const box = $('#content .hud-ed');
  const save = () => store.set('hud', [...box.querySelectorAll('.hud-r')].map(r => [r.dataset.k, r.querySelector('.switch').classList.contains('on')]));
  box.querySelectorAll('.switch').forEach(b => b.onclick = () => {
    const on = !b.classList.contains('on');
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on);
    save();
  });
  // Glisser la poignée pour déplacer une ligne. Le suivi se fait sur toute la page (2.50) : déplacer la ligne dans le DOM
  // faisait perdre la capture du doigt à la poignée, et le glissement s'arrêtait après un seul cran.
  box.querySelectorAll('.hud-grip').forEach(g => g.addEventListener('pointerdown', e => {
    e.preventDefault();
    const row = g.closest('.hud-r'), id = e.pointerId;
    row.classList.add('drag');
    const move = ev => {
      if (ev.pointerId !== id) return;
      ev.preventDefault();
      const rows = [...box.querySelectorAll('.hud-r')].filter(r => r !== row);
      const after = rows.find(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
      if (after) { if (row.nextElementSibling !== after) box.insertBefore(row, after); } else if (box.lastElementChild !== row) box.append(row);
      // Près du haut ou du bas de l'écran, la page défile pour atteindre les lignes cachées.
      if (ev.clientY < 90) scrollBy(0, -12); else if (ev.clientY > innerHeight - 110) scrollBy(0, 12);
    };
    const up = ev => {
      if (ev.pointerId !== id) return;
      row.classList.remove('drag');
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      save();
    };
    document.addEventListener('pointermove', move, { passive: false });
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  }));
}
function hudReset() {
  store.set('hud', null);
  renderTuiles();
}

// ----- Vitesse -----
// Compteur de la session : remis à zéro à la demande, gardé tant qu'Offline reste ouvert.
let vitStats = { max: 0, dist: 0, moving: 0, last: null, start: 0 };
const haversine = (a, b) => {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742e3 * Math.asin(Math.sqrt(x));
};
function vitFix(s) {
  if (s.lat == null || s.t == null) return;
  const st = vitStats, v = s.v != null ? s.v : 0;
  if (st.last && s.t <= st.last.t) return;
  if (!st.start) st.start = s.t;
  if (s.v != null && v > st.max && (s.acc == null || s.acc <= 50)) st.max = v;
  if (s.acc != null && s.acc > 30) return;
  if (st.last) {
    const d = haversine(st.last, s), dt = s.t - st.last.t;
    if (v >= 0.5 && dt < 30e3) { st.dist += d; st.moving += dt; }
  }
  st.last = { lat: s.lat, lon: s.lon, t: s.t };
}
function renderVitesse() {
  renderPage('Vitesse', `<div class="vit">
    <p class="vit-big"><b id="vv">—</b><span>km/h</span></p>
    <p class="hsub" id="vsub"></p>
    <dl class="coords">
      <dt>Maximum</dt><dd id="vmax">—</dd>
      <dt>Moyenne en mouvement</dt><dd id="vmoy">—</dd>
      <dt>Distance</dt><dd id="vdist">—</dd>
      <dt>Temps en mouvement</dt><dd id="vtemps">—</dd>
      <dt>Altitude</dt><dd id="valt">—</dd>
    </dl>
    <div class="actions"><button id="vz" class="btn">Remettre à zéro</button></div>
  </div>`);
  $('#vz').onclick = () => { vitStats = { max: 0, dist: 0, moving: 0, last: null, start: 0 }; vitDraw(hudS); };
  if (window.Device) Device.keepAwake(true);
  if (window.Offline) Offline.start();
  vitDraw(hudS);
}
function vitDraw(s) {
  if (!$('#vv')) return;
  const st = vitStats, fix = s.lat != null;
  $('#vv').textContent = s.v != null ? (s.v * 3.6 < 10 ? num(s.v * 3.6, 1) : Math.round(s.v * 3.6)) : fix ? '0' : '—';
  $('#vsub').textContent = !fix ? (s.perm === false ? 'Position non autorisée' : 'Recherche GPS…')
    : [s.c != null ? `Vers ${DIRS[Math.round(deg(s.c) / 22.5) % 16]} · ${deg(s.c)}°` : '', s.acc != null ? `± ${Math.round(s.acc)} m` : ''].filter(Boolean).join(' · ');
  $('#vmax').textContent = st.max ? `${num(st.max * 3.6, 1)} km/h` : '—';
  $('#vmoy').textContent = st.moving > 5000 ? `${num(st.dist / (st.moving / 1000) * 3.6, 1)} km/h` : '—';
  $('#vdist').textContent = st.dist >= 1000 ? `${num(st.dist / 1000, 2)} km` : `${Math.round(st.dist)} m`;
  $('#vtemps').textContent = st.moving >= 60e3 ? fmtDur(st.moving) : `${Math.round(st.moving / 1000)} s`;
  $('#valt').textContent = fix && s.alt != null ? `${Math.round(s.alt)} m` : '—';
}
