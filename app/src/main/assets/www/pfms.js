// ----- Plan familial de mise en sûreté et kit d'urgence (2.51) -----
// Rubriques d'après les PFMS officiels (Livry-Gargan 2024, Mouans-Sartoux, IRMa) et le guide « Tous responsables » (2025).
// Le plan est rangé dans « pfms », le kit dans « kit » ; les saisies de l'ancien formulaire (« pims », champs f_*)
// sont reprises une fois. « pims » garde le département et la fréquence notés dans Radio.
// Chargé avant app.js : rien ici ne s'exécute avant que app.js soit chargé (fonctions appelées par les routes).

const PF_RISQUES = [['Inondation', /inond|crue|submersion|ruissel/i], ['Séisme', /s[ée]isme|sismi/i], ['Mouvement de terrain', /mouvement|cavit|effondr|retrait|glissement/i],
  ['Feu de forêt', /feu|incendie de for/i], ['Tempête', /temp[êe]te|atmosph|vent|cyclon|orage/i], ['Avalanche', /avalanche/i], ['Canicule', /canicule|chaleur/i],
  ['Grand froid', /froid|neige|verglas/i], ['Rupture de barrage', /barrage/i], ['Industriel', /industri/i], ['Nucléaire', /nucl/i],
  ['Transport de matières dangereuses', /transport/i]];
// Exemples affichés dans les champs vides de la mise à l'abri, d'après les consignes officielles.
const PF_ABRI = {
  'Inondation': ['Étage, pièce accessible de l\'extérieur', 'Couper gaz et électricité, monter le kit'],
  'Transport de matières dangereuses': ['Pièce peu ouverte, près des sanitaires', 'Fermer, boucher les aérations, couper la ventilation'],
  'Industriel': ['Pièce peu ouverte, près des sanitaires', 'Fermer, boucher les aérations, couper la ventilation'],
  'Nucléaire': ['Pièce peu ouverte, près des sanitaires', 'Fermer, boucher les aérations, couper la ventilation'],
  'Séisme': ['Sous un meuble solide, puis dehors à découvert', 'Après la secousse : couper gaz et électricité'],
  'Tempête': ['Pièce sans grande vitre', 'Rentrer les objets qui peuvent s\'envoler'],
  'Feu de forêt': ['Bâtiment en dur, portes fermées', 'Ouvrir le portail, fermer volets et aérations'],
  'Rupture de barrage': ['Point haut', 'Partir dès la corne de brume'],
  'Canicule': ['Pièce la plus fraîche', 'Fermer volets le jour, ouvrir la nuit'],
  'Grand froid': ['Pièce la mieux chauffée', 'Prévoir couvertures et chauffage d\'appoint sûr'],
};
const PF_NUMS = [['medecin', 'Médecin'], ['hopital', 'Hôpital, clinique'], ['ecole', 'École des enfants'], ['mairie', 'Mairie'], ['prefecture', 'Préfecture'],
  ['gaz', 'Urgence gaz'], ['elec', 'Urgence électricité'], ['eaux', 'Service des eaux'], ['assur', 'Assurance']];
// Numéros nationaux connus : GRDF (gratuit, 24 h sur 24) et Enedis (09 726 750 suivi du numéro du département).
const pfNumDefaut = k => k === 'gaz' ? '0 800 47 33 33' : k === 'elec' && /^\d\d$/.test(pims().dep || '') ? `09 726 750 ${pims().dep}` : '';

// Reprise de l'ancien formulaire, une fois.
function pfMigre(o) {
  const f = k => (o['f_' + k] || '').trim();
  const abri = {};
  if (f('abri_air')) abri['Transport de matières dangereuses'] = [f('abri_air'), ''];
  if (f('abri_eau')) abri['Inondation'] = [f('abri_eau'), ''];
  return {
    personnes: [{ nom: f('foyer'), tel: '', besoin: f('membres') }], animaux: f('animaux'), relais: { nom: f('med_contact'), tel: '' },
    risquesNote: f('risques'), docs: f('docs'),
    alerte: { radio: f('radio') || undefined, appel: /\boui\b/i.test(f('sms')) ? 'oui' : /\bnon\b/i.test(f('sms')) ? 'non' : '' },
    coup: { gaz: [f('gaz'), ''], elec: [f('elec'), ''], eau: [f('eau'), ''] }, abri,
    evac: { rdv: f('rdv'), heb: f('hebergement') },
    medic: { sang: f('med_sang'), allergies: f('med_allergies'), traitements: f('med_traitements') },
    nums: { medecin: f('medecin'), hopital: f('hopital'), ecole: f('ecole'), mairie: f('mairie'), prefecture: f('prefecture'), assur: f('assurance'), proches: f('proches') },
    kitAncien: [f('kit_ou'), f('kit_date')],
  };
}
function pf() {
  let p = store.get('pfms', null);
  if (!p) {
    const old = pims(), any = Object.keys(old).some(k => k.startsWith('f_') && String(old[k]).trim());
    p = any ? pfMigre(old) : {};
    if (p.kitAncien && pfFilled(p.kitAncien)) {
      const k = kitData();
      if (p.kitAncien[0] && !k.ou) k.ou = p.kitAncien[0];
      const d = p.kitAncien[1].match(/(\d{1,2})[\/.\- ](\d{1,2})[\/.\- ](\d{4})/);
      if (d && !k.verif) k.verif = `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`;
      store.set('kit', k);
    }
    delete p.kitAncien;
    store.set('pfms', p);
  }
  return p;
}
const pfSave = p => { p.maj = Date.now(); store.set('pfms', p); };
const pfGet = (p, path) => path.split('.').reduce((o, k) => o == null ? o : o[k], p);
function pfSet(p, path, v) {
  const ks = path.split('.');
  let o = p;
  ks.slice(0, -1).forEach((k, i) => { if (o[k] == null) o[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[k]; });
  o[ks[ks.length - 1]] = v;
}
const pfFilled = v => Array.isArray(v) ? v.some(pfFilled) : v && typeof v === 'object' ? Object.values(v).some(pfFilled) : !!String(v ?? '').trim();
// Risques : choix de l'utilisateur, sinon ceux que Géorisques recense pour la commune (Risques, téléchargés).
function pfRisquesAuto() {
  const s = store.get('risk', null);
  if (!s || !s.risques) return null;
  const labels = s.risques.map(r => r[1]).join(' | ');
  const out = PF_RISQUES.filter(([, re]) => re.test(labels)).map(([n]) => n);
  if (/^[2-5]/.test(s.sismique || '') && !out.includes('Séisme')) out.push('Séisme');
  return { list: out, commune: s.commune ? s.commune.charAt(0) + s.commune.slice(1).toLowerCase() : '' };
}
const pfRisques = p => p.risques || (pfRisquesAuto() || { list: [] }).list;
const pfRadio = () => { const d = pims().dep || '', s = stationsFor(d)[0]; return [s ? s.name : '', pims().freq || mainFreq(d)].filter(Boolean).join(' · '); };

const PF_SECS = [
  ['foyer', 'user', 'Mon foyer', p => { const ps = p.personnes || []; return [ps.some(x => pfFilled(x.nom)), ps.length > 0 && ps.every(x => !pfFilled(x.nom) || pfFilled(x.tel))]; }],
  ['relais', 'share', 'Proche hors de la zone', p => [pfFilled(pfGet(p, 'relais.nom')), pfFilled(pfGet(p, 'relais.tel'))]],
  ['risques', 'risk', 'Risques près de chez moi', p => [pfRisques(p).length > 0]],
  ['alerte', 'bell', 'Alerte', p => [!!pfGet(p, 'alerte.sirene'), !!pfGet(p, 'alerte.barrage'), !!pfGet(p, 'alerte.appel'), pfFilled(pfGet(p, 'alerte.radio') ?? pfRadio())]],
  ['coup', 'power', 'Couper gaz, électricité, eau', p => ['gaz', 'elec', 'eau'].map(c => pfFilled(pfGet(p, `coup.${c}.0`)) && pfFilled(pfGet(p, `coup.${c}.1`)))],
  ['abri', 'shield', 'Mise à l\'abri', p => pfRisques(p).map(r => pfFilled(pfGet(p, 'abri.' + r)))],
  ['evac', 'walk', 'Évacuation', p => ['rdv', 'regroup', 'itin', 'heb'].map(k => pfFilled(pfGet(p, 'evac.' + k)))],
  ['medic', 'med', 'Fiche médicale', p => [pfFilled(pfGet(p, 'medic.sang')), pfFilled(pfGet(p, 'medic.allergies')), pfFilled(pfGet(p, 'medic.traitements'))]],
  ['nums', 'phone', 'Numéros utiles', p => PF_NUMS.map(([k]) => pfFilled(pfGet(p, 'nums.' + k) ?? pfNumDefaut(k)))],
  ['kit', 'bag', 'Kit d\'urgence', () => { const [n, t] = kitStats(); return [n === t]; }],
  ['apres', 'history', 'Après la crise', () => []],
];
let pfOpen = null;
const pfIn = (path, label, v, o = {}) => `<label class="field"><span>${label}</span>${o.area
  ? `<textarea data-p="${escapeHtml(path)}" rows="1"${o.ph ? ` placeholder="${escapeHtml(o.ph)}"` : ''}>${escapeHtml(v ?? '')}</textarea>`
  : `<input data-p="${escapeHtml(path)}" value="${escapeHtml(v ?? '')}"${o.tel ? ' type="tel" inputmode="tel"' : ''}${o.ph ? ` placeholder="${escapeHtml(o.ph)}"` : ''}></label>`}${o.area ? '</label>' : ''}`;
const pfTel = (path, label, v) => `<div class="pf-tel">${pfIn(path, label, v, { tel: 1 })}<a class="pf-call" data-call="${escapeHtml(path)}" aria-label="Appeler : ${escapeHtml(label)}">${icon('phone')}</a></div>`;
const pfYn = (path, label, v) => `<div class="pf-yn"><span>${label}</span><span class="seg" role="group" aria-label="${escapeHtml(label)}" data-yn="${path}">${[['oui', 'Oui'], ['non', 'Non']].map(([k, l]) =>
  `<button class="${v === k ? 'on' : ''}" data-v="${k}" aria-pressed="${v === k}">${l}</button>`).join('')}</span></div>`;
function pfBody(k, p) {
  switch (k) {
    case 'foyer': {
      const ps = p.personnes && p.personnes.length ? p.personnes : [{}];
      return ps.map((x, i) => `<div class="pf-card"><b class="pf-who">Personne ${i + 1}</b>${ps.length > 1 ? `<button class="pf-del" data-del="${i}" aria-label="Retirer la personne ${i + 1}">×</button>` : ''}
        <div class="pf-2">${pfIn(`personnes.${i}.nom`, 'Prénom', x.nom)}${pfIn(`personnes.${i}.tel`, 'Téléphone', x.tel, { tel: 1 })}</div>
        ${pfIn(`personnes.${i}.besoin`, 'Besoins particuliers', x.besoin, { area: 1, ph: 'santé, mobilité, bébé…' })}</div>`).join('')
        + `<button class="pf-add" id="pfaddp">+ Personne</button>${pfIn('animaux', 'Animaux et solution prévue', p.animaux, { area: 1 })}${pfIn('docs', 'Documents importants : où', p.docs, { area: 1 })}`;
    }
    case 'relais': return `${pfIn('relais.nom', 'Nom', pfGet(p, 'relais.nom'))}${pfTel('relais.tel', 'Téléphone', pfGet(p, 'relais.tel'))}`;
    case 'risques': {
      const cur = pfRisques(p), auto = pfRisquesAuto();
      return `${chipGroup('Risques', PF_RISQUES.map(([n]) => chip(n, { on: cur.includes(n), data: { pr: n } })))}
        ${auto && !p.risques ? `<p class="attrib">Géorisques${auto.commune ? ' · ' + escapeHtml(auto.commune) : ''}</p>` : !auto ? '<a class="btn" href="#/risques">Risques autour de moi</a>' : ''}
        ${pfIn('risquesNote', 'Précisions', p.risquesNote, { area: 1 })}`;
    }
    case 'alerte': return `${pfYn('alerte.sirene', 'Sirène dans la commune', pfGet(p, 'alerte.sirene'))}${pfYn('alerte.barrage', 'Sirène « barrage »', pfGet(p, 'alerte.barrage'))}
      ${pfYn('alerte.appel', 'Inscrit aux alertes de la mairie', pfGet(p, 'alerte.appel'))}${pfIn('alerte.radio', 'Radio', pfGet(p, 'alerte.radio') ?? pfRadio())}<a class="btn" href="#/radio">Radio</a>`;
    case 'coup': return [['gaz', 'Gaz', 'quart de tour'], ['elec', 'Électricité', 'disjoncteur général'], ['eau', 'Eau', 'vanne, sens des aiguilles']].map(([c, l, ph]) =>
      `<div class="pf-card"><b class="pf-who">${l}</b><div class="pf-2">${pfIn(`coup.${c}.0`, 'Où', pfGet(p, `coup.${c}.0`))}${pfIn(`coup.${c}.1`, 'Comment', pfGet(p, `coup.${c}.1`), { ph })}</div></div>`).join('');
    case 'abri': {
      const rs = pfRisques(p);
      return rs.length ? rs.map(r => { const d = PF_ABRI[r] || ['', '']; return `<div class="pf-risk"><b>${escapeHtml(r)}</b><div class="pf-2">${pfIn(`abri.${r}.0`, 'Lieu', pfGet(p, `abri.${r}.0`), { ph: d[0] })}${pfIn(`abri.${r}.1`, 'Avant', pfGet(p, `abri.${r}.1`), { ph: d[1] })}</div></div>`; }).join('')
        : '<p class="empty">Aucun risque coché</p>';
    }
    case 'evac': return `${pfIn('evac.rdv', 'Point de rendez-vous de la famille', pfGet(p, 'evac.rdv'))}${pfIn('evac.regroup', 'Lieu de regroupement de la mairie', pfGet(p, 'evac.regroup'), { ph: 'gymnase, point haut…' })}
      ${pfIn('evac.itin', 'Itinéraire', pfGet(p, 'evac.itin'), { area: 1 })}${pfIn('evac.heb', 'Hébergement hors zone : chez qui, adresse', pfGet(p, 'evac.heb'), { area: 1 })}`;
    case 'medic': {
      const g = pfGet(p, 'medic.sang') || '', GS = ['', 'A+', 'A−', 'B+', 'B−', 'AB+', 'AB−', 'O+', 'O−', 'Inconnu'];
      return `<label class="field"><span>Groupe sanguin</span><select class="wide-select" data-p="medic.sang">${(GS.includes(g) ? GS : [...GS, g]).map(x => `<option${x === g ? ' selected' : ''}>${escapeHtml(x)}</option>`).join('')}</select></label>
        ${pfIn('medic.allergies', 'Allergies', pfGet(p, 'medic.allergies'), { area: 1 })}${pfIn('medic.traitements', 'Traitements et maladies', pfGet(p, 'medic.traitements'), { area: 1 })}`;
    }
    case 'nums': return `<div class="pf-urg">${URG_CALLS.map(([n, l]) => `<a href="${n === '114' ? 'sms:114' : 'tel:' + n}"><b>${n}</b><small>${l}</small></a>`).join('')}</div>
      ${PF_NUMS.map(([k, l]) => pfTel('nums.' + k, l, pfGet(p, 'nums.' + k) ?? pfNumDefaut(k))).join('')}
      ${pfIn('nums.contrat', 'N° de contrat d\'assurance', pfGet(p, 'nums.contrat'))}${pfIn('nums.proches', 'Autres proches', pfGet(p, 'nums.proches'), { area: 1 })}`;
    case 'kit': { const [n, t] = kitStats(), k = kitData(); return `<a class="pf-kit" href="#/kit">${kitRing(n, t, 46)}<span><b>${n} sur ${t}</b><small>${escapeHtml([k.ou, k.verif ? 'vérifié le ' + kitDate(k.verif) : ''].filter(Boolean).join(' · '))}</small></span><i class="chev" aria-hidden="true">${CHEV}</i></a>`; }
    case 'apres': return `<ul class="pf-apres"><li>Rentrer seulement avec l'accord des autorités ; odeur de gaz : sortir et appeler l'urgence gaz</li>
      <li>Photographier les dégâts avant de nettoyer, ne rien jeter</li><li>Déclarer le sinistre à l'assureur ; catastrophe naturelle : dans les 10 jours après l'arrêté</li>
      <li>Signaler son retour et ses besoins à la mairie</li><li>Ne pas toucher animaux morts ni produits chimiques : prévenir la mairie</li></ul>`;
  }
}
function pfStats(p) { return PF_SECS.map(([, , , f]) => { const a = f(p); return [a.filter(Boolean).length, a.length]; }); }
function renderPims() {
  const p = pf();
  if (!pfOpen) pfOpen = new Set([pfStats(p).findIndex(([n, t]) => n < t)].filter(i => i >= 0).map(i => PF_SECS[i][0]));
  const st = pfStats(p), tot = st.reduce((s, [n, t]) => [s[0] + n, s[1] + t], [0, 0]);
  renderPage('Plan familial de mise en sûreté', `<div class="notes pims">
    <div class="pf-prog" role="progressbar" aria-valuemin="0" aria-valuemax="${tot[1]}" aria-valuenow="${tot[0]}"><i style="width:${(100 * tot[0] / tot[1]).toFixed(1)}%"></i></div>
    ${PF_SECS.map(([k, ic, t], j) => { const [n, tt] = st[j]; return `<details class="pf-sec" data-s="${k}"${pfOpen.has(k) ? ' open' : ''}><summary>${icon(ic)}<b>${t}</b>${tt ? `<span class="pf-st${n === tt ? ' ok' : ''}">${n === tt ? '✓' : `${n}/${tt}`}</span>` : ''}<i class="chev" aria-hidden="true">${CHEV}</i></summary><div class="pf-body">${pfBody(k, p)}</div></details>`; }).join('')}
    <div class="actions"><button class="btn" id="pfprint">Imprimer</button><button class="btn solid" id="pfshare">Partager</button></div>
    ${p.maj ? `<p class="attrib pf-maj">Mis à jour le ${new Date(p.maj).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</p>` : ''}</div>`);
  pfWire();
}
function pfBadges() {
  const p = pf(), st = pfStats(p);
  PF_SECS.forEach(([k], j) => { const el = document.querySelector(`.pf-sec[data-s="${k}"] .pf-st`), [n, t] = st[j]; if (el) { el.textContent = n === t ? '✓' : `${n}/${t}`; el.classList.toggle('ok', n === t); } });
  const tot = st.reduce((s, [n, t]) => [s[0] + n, s[1] + t], [0, 0]), bar = $('.pf-prog i');
  if (bar) bar.style.width = (100 * tot[0] / tot[1]).toFixed(1) + '%';
}
function pfWire() {
  const root = $('#content');
  root.querySelectorAll('.pf-sec').forEach(d => d.addEventListener('toggle', () => { if (d.open) pfOpen.add(d.dataset.s); else pfOpen.delete(d.dataset.s); }));
  root.querySelectorAll('[data-p]').forEach(f => {
    const grow = () => { if (f.tagName === 'TEXTAREA') { f.style.height = 'auto'; f.style.height = f.scrollHeight + 'px'; } };
    f.addEventListener(f.tagName === 'SELECT' ? 'change' : 'input', () => { const p = pf(); pfSet(p, f.dataset.p, f.value); pfSave(p); grow(); pfBadges(); });
    grow();
  });
  root.querySelectorAll('[data-yn]').forEach(s => s.querySelectorAll('button').forEach(b => b.onclick = () => {
    const p = pf(), on = pfGet(p, s.dataset.yn) === b.dataset.v ? '' : b.dataset.v;
    pfSet(p, s.dataset.yn, on); pfSave(p);
    s.querySelectorAll('button').forEach(x => { x.classList.toggle('on', x.dataset.v === on); x.setAttribute('aria-pressed', x.dataset.v === on); });
    pfBadges();
  }));
  root.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => {
    const p = pf(), cur = pfRisques(p), r = b.dataset.pr;
    p.risques = cur.includes(r) ? cur.filter(x => x !== r) : [...cur, r];
    pfSave(p); renderPims();
  });
  root.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { const p = pf(); p.personnes.splice(+b.dataset.del, 1); pfSave(p); renderPims(); });
  const add = $('#pfaddp');
  if (add) add.onclick = () => { const p = pf(); p.personnes = [...(p.personnes && p.personnes.length ? p.personnes : [{}]), {}]; pfSave(p); renderPims(); };
  root.querySelectorAll('[data-call]').forEach(a => a.onclick = () => {
    const v = (root.querySelector(`[data-p="${a.dataset.call}"]`).value || '').replace(/[^\d+]/g, '');
    if (v) location.href = 'tel:' + v; else toast('Numéro à noter');
  });
  $('#pfshare').onclick = () => { if (window.Device) Device.shareText(pfTexte()); else toast('Partage indisponible'); };
  $('#pfprint').onclick = () => {
    root.querySelectorAll('.pf-sec').forEach(d => { d.open = true; });
    const t = 'Plan familial de mise en sûreté';
    if (window.Impression) Impression.print(t); else window.print();
  };
}
// Texte partagé (message, courriel) : seulement ce qui est rempli, rubrique par rubrique.
function pfTexte() {
  const p = pf(), out = ['PLAN FAMILIAL DE MISE EN SÛRETÉ'];
  const sec = (t, lines) => { lines = lines.filter(Boolean); if (lines.length) out.push('', t.toUpperCase(), ...lines); };
  const l = (lab, v) => pfFilled(v) ? `${lab} : ${String(v).trim()}` : '';
  const k = kitData();
  sec('Foyer', [...(p.personnes || []).filter(x => pfFilled(x.nom) || pfFilled(x.tel)).map(x => '- ' + [x.nom, x.tel, x.besoin].filter(pfFilled).join(' · ')),
    l('Animaux', p.animaux), l('Documents importants', p.docs)]);
  sec('Proche hors de la zone', [l('Nom', pfGet(p, 'relais.nom')), l('Téléphone', pfGet(p, 'relais.tel'))]);
  sec('Risques', [pfRisques(p).join(', '), l('Précisions', p.risquesNote)]);
  sec('Alerte', [...[['sirene', 'Sirène'], ['barrage', 'Sirène barrage'], ['appel', 'Inscrit aux alertes de la mairie']].map(([c, lab]) => l(lab, pfGet(p, 'alerte.' + c))), l('Radio', pfGet(p, 'alerte.radio') ?? pfRadio())]);
  sec('Couper', [['gaz', 'Gaz'], ['elec', 'Électricité'], ['eau', 'Eau']].map(([c, lab]) => l(lab, [pfGet(p, `coup.${c}.0`), pfGet(p, `coup.${c}.1`)].filter(pfFilled).join(', '))));
  sec('Mise à l\'abri', pfRisques(p).map(r => l(r, [pfGet(p, `abri.${r}.0`), pfGet(p, `abri.${r}.1`)].filter(pfFilled).join(' ; avant : '))));
  sec('Évacuation', [['rdv', 'Rendez-vous de la famille'], ['regroup', 'Regroupement de la mairie'], ['itin', 'Itinéraire'], ['heb', 'Hébergement']].map(([c, lab]) => l(lab, pfGet(p, 'evac.' + c))));
  sec('Fiche médicale', [l('Groupe sanguin', pfGet(p, 'medic.sang')), l('Allergies', pfGet(p, 'medic.allergies')), l('Traitements', pfGet(p, 'medic.traitements'))]);
  sec('Numéros', ['SAMU 15 · Police 17 · Pompiers 18 · Urgence 112 · SMS 114', ...PF_NUMS.map(([c, lab]) => l(lab, pfGet(p, 'nums.' + c) ?? pfNumDefaut(c))),
    l('Contrat d\'assurance', pfGet(p, 'nums.contrat')), l('Autres proches', pfGet(p, 'nums.proches'))]);
  sec('Kit d\'urgence', [l('Rangé dans', k.ou)]);
  return out.join('\n');
}

// ----- Kit d'urgence : liste des PFMS officiels, à cocher, avec dates de péremption -----
// [id, libellé, péremption possible]. Les id restent stables : la liste peut évoluer sans perdre les coches.
const KIT_LISTE = [
  ['Se signaler', [['sifflet', 'Sifflet'], ['lampe', 'Lampe torche et piles', 1], ['gilet', 'Gilet jaune'], ['sos', 'Tissu de couleur vive']]],
  ['Boire et manger', [['eau', 'Eau : 2 L par personne et par jour, pour 3 jours', 1], ['nourr', 'Conserves, fruits secs, barres', 1], ['couverts', 'Couverts, ouvre-boîte, couteau'], ['bebe', 'Aliments spécifiques (bébé, régime)', 1]]],
  ['Soigner', [['trousse', 'Trousse de premiers secours', 1], ['ordo', 'Copie des ordonnances'], ['masques', 'Masques, gel hydroalcoolique']]],
  ['S\'informer', [['radio', 'Radio à piles ou à dynamo'], ['piles', 'Piles de rechange', 1], ['batterie', 'Batterie externe chargée']]],
  ['Papiers et argent', [['papiers', 'Copies des papiers (identité, carte vitale, livret de famille)'], ['assur', 'Copies des contrats d\'assurance'], ['cles', 'Doubles des clés (maison, voiture)'], ['liquide', 'Un peu d\'argent liquide'], ['photos', 'Photos des biens de valeur']]],
  ['Hygiène et froid', [['hygiene', 'Brosse à dents, savon, serviette'], ['couches', 'Couches, protections'], ['vetements', 'Vêtements chauds'], ['couverture', 'Couverture de survie']]],
  ['Animaux', [['animaux', 'Nourriture, laisse, carnet de santé', 1]]],
  ['Occuper le temps', [['jeux', 'Jeux, livres']]],
];
const KIT_DERNIER = [['tel', 'Téléphone et chargeur'], ['medocs', 'Médicaments du traitement'], ['identite', 'Papiers d\'identité, carte bancaire']];
const kitData = () => store.get('kit', null) || { on: {}, per: {}, extra: [] };
function kitStats() {
  const k = kitData(), ids = KIT_LISTE.flatMap(([, l]) => l.map(x => x[0]));
  return [ids.filter(id => k.on[id]).length + (k.extra || []).filter(x => x[1]).length, ids.length + (k.extra || []).length];
}
const kitDate = d => new Date(d).toLocaleDateString('fr-FR');
const kitMois = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' }); };
const kitBientot = m => { const [y, mo] = m.split('-').map(Number), n = new Date(); return (y - n.getFullYear()) * 12 + (mo - 1 - n.getMonth()) <= 1; };
function kitRing(n, t, sz = 84) {
  const r = sz / 2 - 6, c = 2 * Math.PI * r, h = sz / 2;
  return `<svg class="kit-ring" viewBox="0 0 ${sz} ${sz}" aria-hidden="true"><circle cx="${h}" cy="${h}" r="${r}" class="bg"/><circle cx="${h}" cy="${h}" r="${r}" class="fg" stroke-dasharray="${(c * n / (t || 1)).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${h} ${h})"/><text x="50%" y="54%" text-anchor="middle" font-size="${(sz / 4.2).toFixed(1)}">${Math.round(100 * n / (t || 1))}%</text></svg>`;
}
function renderKit() {
  const k = kitData(), [n, t] = kitStats();
  const bientot = Object.entries(k.per || {}).filter(([id, m]) => m && k.on[id] && kitBientot(m)).length;
  const item = (id, l, per, on) => `<div class="kit-it${on ? ' on' : ''}" data-id="${escapeHtml(id)}" role="checkbox" aria-checked="${!!on}" tabindex="0"><i class="kit-box" aria-hidden="true"></i><span>${escapeHtml(l)}</span>${per ? `<label class="kit-per${k.per[id] && kitBientot(k.per[id]) ? ' soon' : ''}">${k.per[id] ? kitMois(k.per[id]) : '+ péremption'}<input type="month" value="${k.per[id] || ''}" aria-label="Péremption : ${escapeHtml(l)}"></label>` : ''}</div>`;
  const extra = k.extra || [];
  renderPage('Kit d\'urgence', `<div class="notes kit">
    <div class="kit-head">${kitRing(n, t)}<span><b>${n} sur ${t}</b><small>${bientot ? `${bientot} à renouveler bientôt` : ''}</small></span></div>
    <div class="pf-2"><label class="field"><span>Rangé dans</span><input id="kitou" value="${escapeHtml(k.ou || '')}"></label><label class="field"><span>Vérifié le</span><input id="kitver" type="date" value="${escapeHtml(k.verif || '')}"></label></div>
    ${KIT_LISTE.map(([c, l], ci) => {
      const its = l.map(([id, lab, per]) => item(id, lab, per, k.on[id])).join('') + (ci === KIT_LISTE.length - 1 ? extra.map((x, i) => item('x' + i, x[0], 0, x[1])).join('') : '');
      const done = l.filter(([id]) => k.on[id]).length + (ci === KIT_LISTE.length - 1 ? extra.filter(x => x[1]).length : 0), tot = l.length + (ci === KIT_LISTE.length - 1 ? extra.length : 0);
      return `<h2 class="wx-h kit-cat">${c}<small>${done}/${tot}</small></h2><div class="kit-l">${its}</div>`;
    }).join('')}
    <div class="kit-add"><input id="kitnew" placeholder="Autre chose" aria-label="Ajouter au kit"><button class="btn solid" id="kitaddb">Ajouter</button></div>
    <h2 class="wx-h kit-cat">Au dernier moment</h2><div class="kit-l">${KIT_DERNIER.map(([id, l]) => item('d_' + id, l, 0, k.on['d_' + id])).join('')}</div>
    <div class="actions"><button class="btn" id="kitreset">Tout décocher</button><button class="btn solid" id="kitshare">Partager la liste</button></div></div>`);
  const save = () => store.set('kit', k);
  document.querySelectorAll('.kit-it').forEach(el => {
    const flip = e => {
      if (e.target.closest('.kit-per')) return;
      const id = el.dataset.id;
      if (/^x\d+$/.test(id)) { const x = k.extra[+id.slice(1)]; x[1] = x[1] ? 0 : 1; } else k.on[id] = k.on[id] ? 0 : 1;
      save(); renderKit();
    };
    el.addEventListener('click', flip);
    el.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(e); } });
    // Appui long sur un ajout : le retirer.
    if (/^x\d+$/.test(el.dataset.id)) el.addEventListener('contextmenu', e => { e.preventDefault(); k.extra.splice(+el.dataset.id.slice(1), 1); save(); renderKit(); });
  });
  document.querySelectorAll('.kit-per input').forEach(inp => inp.addEventListener('change', () => { k.per = k.per || {}; k.per[inp.closest('.kit-it').dataset.id] = inp.value; save(); syncReminders(); renderKit(); }));
  $('#kitou').oninput = e => { k.ou = e.target.value; save(); };
  $('#kitver').onchange = e => { k.verif = e.target.value; save(); };
  const add = () => { const v = $('#kitnew').value.trim(); if (!v) return; k.extra = [...(k.extra || []), [v, 0]]; save(); renderKit(); };
  $('#kitaddb').onclick = add;
  $('#kitnew').onkeydown = e => { if (e.key === 'Enter') add(); };
  armDelete($('#kitreset'), 'Tout décocher', () => { k.on = {}; (k.extra || []).forEach(x => { x[1] = 0; }); save(); renderKit(); });
  $('#kitshare').onclick = () => {
    const L = ['KIT D\'URGENCE' + (k.ou ? ` (${k.ou})` : '')];
    KIT_LISTE.forEach(([c, l]) => { L.push('', c); l.forEach(([id, lab]) => L.push(`${k.on[id] ? '☑' : '☐'} ${lab}${k.per[id] ? ` (${kitMois(k.per[id])})` : ''}`)); });
    if ((k.extra || []).length) { L.push('', 'Autres'); k.extra.forEach(x => L.push(`${x[1] ? '☑' : '☐'} ${x[0]}`)); }
    L.push('', 'Au dernier moment'); KIT_DERNIER.forEach(([, lab]) => L.push(`☐ ${lab}`));
    if (window.Device) Device.shareText(L.join('\n')); else toast('Partage indisponible');
  };
}
// Rappels : relire le plan un an après sa dernière modification ; renouveler un élément du kit un mois avant sa péremption.
function pfRappels(now) {
  const out = [], p = store.get('pfms', null), k = store.get('kit', null);
  if (p && p.maj) out.push({ id: 'pfms-an', at: p.maj + 365 * 864e5, title: 'Plan familial de mise en sûreté', text: 'Un an déjà : numéros, risques et rendez-vous à relire' });
  if (k && k.per) Object.entries(k.per).forEach(([id, m]) => {
    if (!m || !k.on[id]) return;
    const [y, mo] = m.split('-').map(Number), lab = (KIT_LISTE.flatMap(([, l]) => l).find(x => x[0] === id) || [, 'Élément du kit'])[1];
    out.push({ id: 'kit-' + id, at: new Date(y, mo - 2, 1, 10).getTime(), title: 'Kit d\'urgence', text: `${lab} : péremption en ${kitMois(m)}` });
  });
  return out.filter(r => r.at > now);
}
