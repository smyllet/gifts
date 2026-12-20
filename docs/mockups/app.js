// Maquette cliquable : les actions sont simulées, rien n'est enregistré.
const $ = (s) => document.querySelector(s)
const ic = (n, c = 'ic') => `<svg class="${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`
const ci = 'cx="32" cy="32"'
const shapes = {
  trefle: '<path d="M32 6c9 0 13 6 13 13 7 0 13 4 13 13s-6 13-13 13c0 7-4 13-13 13s-13-6-13-13C12 45 6 41 6 32s6-13 13-13C19 12 23 6 32 6Z"/>',
  carre: '<rect x="6" y="6" width="52" height="52" rx="18"/>',
  arche: '<path d="M32 6C17.6 6 8 15.6 8 30v14c0 7.7 6.3 14 14 14h20c7.7 0 14-6.3 14-14V30C56 15.6 46.4 6 32 6Z"/>',
  medaillon: '<path d="M32 4c4.3 0 6.8 3.2 10.6 4.7 3.8 1.6 7.8.5 10.8 3.5s1.9 7 3.5 10.8C58.4 26.8 60 28.7 60 32s-1.6 5.2-3.1 9c-1.6 3.8-.5 7.8-3.5 10.8s-7 1.9-10.8 3.5C38.8 56.8 36.3 60 32 60s-6.8-3.2-10.6-4.7c-3.8-1.6-7.8-.5-10.8-3.5s-1.9-7-3.5-10.8C5.6 37.2 4 35.3 4 32s1.6-5.2 3.1-9c1.6-3.8.5-7.8 3.5-10.8s7-1.9 10.8-3.5C25.2 7.2 27.7 4 32 4Z"/>',
  fleur: '<circle cx="32" cy="18" r="13"/><circle cx="44.1" cy="25" r="13"/><circle cx="44.1" cy="39" r="13"/><circle cx="32" cy="46" r="13"/><circle cx="19.9" cy="39" r="13"/><circle cx="19.9" cy="25" r="13"/><circle cx="32" cy="32" r="18"/>',
  cercle: `<circle ${ci} r="27"/>`,
  losange: '<rect x="12" y="12" width="40" height="40" rx="13" transform="rotate(45 32 32)"/>',
  gelule: '<rect x="10" y="5" width="44" height="54" rx="22"/>',
  hexagone: '<path stroke="currentColor" stroke-width="12" stroke-linejoin="round" d="M32 11 50 21.5v21L32 53 14 42.5v-21Z"/>',
  pentagone: '<path stroke="currentColor" stroke-width="12" stroke-linejoin="round" d="M32 11 53 26 45 51H19L11 26Z"/>',
  couchee: '<rect x="4" y="11" width="56" height="42" rx="21"/>',
  ecusson: '<path d="M14 7h36c4 0 7 3 7 7v17c0 13-10 22-25 28C17 53 7 44 7 31V14c0-4 3-7 7-7Z"/>',
}
const shapeNames = { trefle: 'Trèfle', carre: 'Carré', arche: 'Arche', medaillon: 'Médaillon', fleur: 'Fleur', cercle: 'Cercle', losange: 'Losange', hexagone: 'Hexagone', gelule: 'Gélule verticale', pentagone: 'Pentagone', couchee: 'Gélule horizontale', ecusson: 'Écusson' }
const colorNames = { rose: 'Rose', abricot: 'Abricot', jaune: 'Jaune', tilleul: 'Tilleul', sauge: 'Sauge', menthe: 'Vert d’eau', turquoise: 'Turquoise', ciel: 'Bleu ciel', pervenche: 'Pervenche', lavande: 'Lavande', lilas: 'Lilas', brume: 'Brume' }
const people = {
  marie: { n: 'Marie', c: 'lavande', s: 'fleur', g: ['Famille', 'Amis'], account: 1, admin: 1, m: [] },
  lea: { n: 'Léa', c: 'rose', s: 'arche', g: ['Famille', 'Amis'], account: 1, m: [] },
  leo: { n: 'Léo', c: 'ciel', s: 'carre', g: ['Famille'], m: ['marie', 'paul'] },
  mamie: { n: 'Mamie', c: 'menthe', s: 'trefle', g: ['Famille'], pending: '19 janvier à 15 h 29', m: ['lea', 'marie'] },
  papy: { n: 'Papy', c: 'jaune', s: 'hexagone', g: ['Famille', 'Club de pétanque'], m: ['marie'] },
  paul: { n: 'Paul', c: 'turquoise', s: 'ecusson', g: ['Famille'], account: 1, admin: 1, m: [] },
  sophie: { n: 'Sophie', c: 'lilas', s: 'medaillon', g: ['Famille'], account: 1, m: [] },
  zoe: { n: 'Zoé', c: 'tilleul', s: 'hexagone', g: ['Amis'], account: 1, m: [] },
  hugo: { n: 'Hugo', c: 'sauge', s: 'couchee', g: ['Famille'], m: [] },
  gerard: { n: 'Gérard', c: 'pervenche', s: 'pentagone', g: ['Club de pétanque'], account: 1, m: [] },
}
const groups = { famille: 'Famille', amis: 'Amis', petanque: 'Club de pétanque' }
const av = (p, cls = '') => `<span class="av ${cls}" aria-hidden="true"><svg viewBox="0 0 64 64"><g fill="currentColor" color="var(--${p.c}-av)">${shapes[p.s]}</g><text x="32" y="34" text-anchor="middle" dominant-baseline="central" fill="#14213D" font-family="'Bricolage Grotesque',sans-serif" font-weight="800" font-size="25">${p.n[0]}</text></svg></span>`
const btn = (kind, label, act, icon = '', vh = '') => `<button class="btn btn-${kind}" type="button" data-act="${act}">${icon && ic(icon)}<span>${label}${vh && `<span class="vh"> ${vh}</span>`}</span></button>`
const menu = (label, items, framed = '') => `<div class="menu-wrap"><button class="icon-btn ${framed}" type="button" aria-label="${label}" aria-haspopup="menu" aria-expanded="false" data-menu>${ic('ellipsis')}</button><div class="menu" role="menu" hidden>${items.map((i) => i === '-' ? '<hr>' : `<button role="menuitem" type="button" class="${i[3] ?? ''}" data-act="${i[2]}">${ic(i[0])}${i[1]}</button>`).join('')}</div></div>`
const section = (title, body, action = '', help = '') => `<section class="section"><div class="section-head"><h2 class="group-title">${title}</h2>${action}</div>${help && `<p class="section-help">${help}</p>`}${body}</section>`
const row = (p, act, label, href) => `<li class="row">${av(p)}<span class="row-text"><span class="row-title">${p.n}</span></span>${btn('quiet', label, act, '', p.n)}</li>`
const chev = ic('chevron-right', 'ic chev')
const notice = (n) => `<p class="notice">${ic('triangle-alert')}<span>Tu gères ${n} sans personne d’autre. Si ${n} veut t’offrir quelque chose, personne ne pourra l’enregistrer. Demande à un admin d’ajouter quelqu’un.</span></p>`
const badges = (p) => [
  p.admin && `<span class="badge">${ic('shield-check')}Admin</span>`,
  p.pending && '<span class="badge">Invitation en attente</span>',
  !p.account && !p.pending && p.m.length > 0 && '<span class="badge">Sans Compte</span>',
  !p.account && !p.m.length && `<span class="badge warn">${ic('triangle-alert')}Sans Compte ni Manager</span>`,
].filter(Boolean).join('')

const pages = {
  moi() {
    const me = people.marie
    const device = (n, s) => `<li class="row"><span class="row-ic">${ic('monitor-smartphone')}</span><span class="row-text"><span class="row-title">${n}</span><span class="row-sub">${s}</span></span>${menu(`Actions pour ${n}`, [['pencil', 'Renommer', `renameDevice:${n}`], '-', ['trash-2', 'Retirer', `removeDevice:${n}`, 'is-danger']])}</li>`
    return { title: 'Moi', tab: 'moi', action: bell(), html: `
      <div class="identity p-${me.c}">${av(me)}<div class="identity-text"><p class="identity-name">${me.n}</p></div><button class="icon-btn" type="button" aria-label="Modifier mon nom et mon avatar" data-act="profile:marie">${ic('pencil')}</button></div>
      <a class="card row phone" href="#personnes"><span class="row-ic">${ic('user-round-cog')}</span><span class="row-text"><span class="row-title">Administration</span><span class="row-sub">Personnes, Groupes et invitations</span></span>${chev}</a>
      ${section('Mes appareils', `<ul class="card">${device('Téléphone de Marie', 'Utilisé aujourd’hui<br>Ajouté le 12 déc.')}${device('Ordinateur du salon', 'Utilisé le 18 déc.<br>Ajouté le 14 déc.')}<li><button class="row" type="button" data-act="disconnect"><span class="row-ic">${ic('monitor-off')}</span><span class="row-text"><span class="row-title">Déconnecter mes autres appareils</span></span>${chev}</button></li></ul>`, btn('quiet', 'Ajouter', 'addDevice', 'plus', 'un appareil'))}
      ${section('Mes Managers', `<ul class="card">${row(people.paul, 'removeManager:Paul', 'Retirer')}</ul>`, btn('quiet', 'Ajouter', 'addManager', 'plus', 'des Managers'), 'Ils peuvent modifier tes listes, voir les listes que tu vois et ce que tu offres, et réserver en ton nom.')}
      ${section('Les Personnes que je gère', `<ul class="card">${['leo', 'mamie', 'papy'].map((k) => row(people[k], `resign:${people[k].n}`, 'Ne plus gérer')).join('')}</ul>`)}
      <div>${btn('second', 'Se déconnecter', 'logout', 'log-out')}</div>` }
  },
  personnes() {
    return { title: 'Personnes', tab: 'personnes', back: '#moi', action: btn('primary', 'Créer<span class="long"> une Personne</span>', 'createPerson', 'plus'), html: `${tabs('personnes')}
      <ul class="card">${Object.entries(people).sort((a, b) => a[1].n.localeCompare(b[1].n)).map(([k, p]) => `<li><a class="row" href="#personne/${k}">${av(p)}<span class="row-text"><span class="row-title">${p.n}</span><span class="row-sub">${p.g.join(', ')}</span>${badges(p) && `<span class="badges phone">${badges(p)}</span>`}</span><span class="badges desk">${badges(p)}</span>${chev}</a></li>`).join('')}</ul>` }
  },
  groupes() {
    return { title: 'Groupes', tab: 'groupes', back: '#moi', action: btn('primary', 'Créer<span class="long"> un Groupe</span>', 'createGroup', 'plus'), html: `${tabs('groupes')}
      <ul class="card">${Object.entries(groups).map(([k, n]) => `<li><a class="row" href="#groupe/${k}"><span class="row-ic">${ic('users-round')}</span><span class="row-text"><span class="row-title">${n}</span><span class="row-sub">${Object.values(people).filter((p) => p.g.includes(n)).map((p) => p.n).join(', ')}</span></span>${chev}</a></li>`).join('')}</ul>` }
  },
  personne(k) {
    const p = people[k]
    const items = [['pencil', 'Modifier', `profile:${k}`]]
    if (p.account && k !== 'marie') items.push(p.admin ? ['shield-off', 'Retirer les droits Admin', `unadmin:${p.n}`] : ['shield-check', 'Donner les droits Admin', `admin:${p.n}`])
    if (k !== 'marie') items.push('-', ['trash-2', 'Supprimer la Personne', `deletePerson:${p.n}`, 'is-danger'])
    const access = p.account
      ? `<p class="card-text">${p.n} a un Compte.</p><div class="card-foot">${btn('second', 'Redonner l’accès', `recover:${p.n}`, 'link')}</div>`
      : p.pending
        ? `<p class="card-text"><strong>Invitation en attente</strong><br>Le lien est valable jusqu’au ${p.pending}.</p><div class="card-foot">${btn('second', 'Créer un nouveau lien', `invite:${p.n}`, 'link')}${btn('quiet', 'Annuler le lien', `cancelLink:${p.n}`)}</div>`
        : `<p class="card-text">${p.n} n’a pas de Compte.</p><div class="card-foot">${btn('primary', 'Inviter', `invite:${p.n}`, 'link')}</div>`
    return { title: '', tab: 'personnes', back: '#personnes', backLabel: 'Personnes', html: `
      <div class="identity p-${p.c}">${av(p)}<div class="identity-text"><h1 class="identity-name">${p.n}</h1><div class="badges">${badges(p)}</div></div>${menu(`Actions pour ${p.n}`, items)}</div>
      ${!p.account && p.m.length === 1 ? notice(p.n) : ''}
      ${section('Accès', `<div class="card">${access}</div>`)}
      ${section('Managers', p.m.length ? `<ul class="card">${p.m.map((m) => row(people[m], `removeManager:${people[m].n}`, 'Retirer')).join('')}</ul>` : '<p class="card card-empty">Aucun Manager.</p>', btn('quiet', 'Ajouter', 'addManager', 'plus', 'des Managers'))}
      ${section('Groupes', `<ul class="card">${p.g.map((g) => `<li><a class="row" href="#groupe/${Object.keys(groups).find((x) => groups[x] === g)}"><span class="row-ic">${ic('users-round')}</span><span class="row-text"><span class="row-title">${g}</span></span>${chev}</a></li>`).join('')}</ul>`, p.g.length < Object.keys(groups).length ? btn('quiet', 'Ajouter', 'addGroups', 'plus', 'à des Groupes') : '')}` }
  },
  groupe(k) {
    const n = groups[k]
    return { title: n, tab: 'groupes', back: '#groupes', backLabel: 'Groupes', action: menu(`Actions pour ${n}`, [['pencil', 'Renommer', `rename:${n}`], '-', ['trash-2', 'Supprimer le Groupe', `deleteGroup:${n}`, 'is-danger']], 'is-framed'), html:
      section('Personnes', `<ul class="card">${Object.entries(people).filter(([, p]) => p.g.includes(n)).map(([id, p]) => `<li class="row">${av(p)}<span class="row-text"><a class="row-title name-link" href="#personne/${id}">${p.n}</a></span>${btn('quiet', 'Retirer', `removeFromGroup:${p.n}`, '', `${p.n} du Groupe`)}</li>`).join('')}</ul>`, btn('primary', 'Ajouter', 'addToGroup', 'plus', 'des Personnes')) }
  },
}
const tabs = (cur) => `<nav class="tabs phone" aria-label="Administration"><a href="#personnes" ${cur === 'personnes' ? 'aria-current="page"' : ''}>Personnes</a><a href="#groupes" ${cur === 'groupes' ? 'aria-current="page"' : ''}>Groupes</a></nav>`

// Panneaux : titre, contenu, bouton de validation, message de réussite, variante
const check = (pic, label) => `<label class="check">${pic}<span class="check-name">${label}</span><input type="checkbox" name="pick"></label>`
const choose = (legend, items) => `<fieldset data-pick><legend class="vh">${legend}</legend>${items.length ? items.join('') : '<p class="muted">Tout le monde y est déjà.</p>'}</fieldset>`
const choosePeople = (keep) => choose('Personnes', Object.entries(people).filter(([k, p]) => keep(k, p)).map(([, p]) => check(av(p), p.n)))
const here = () => location.hash.slice(1).split('/')[1] ?? 'marie'
const plural = (one, many) => (n) => (n > 1 ? `${n} ${many}` : one)
const name = (v = '', label = 'Nom') => `<label class="field">${label}<input name="name" required value="${v}" autocomplete="off"></label>`
const linkPanel = (n) => `<p>Envoie ce lien à ${n}. Il n’est affiché qu’une seule fois.</p><a class="linkbox" href="#invitation/${Object.keys(people).find((k) => people[k].n === n)}" data-close>https://cadeaux.example/invitation/exemple-de-lien</a><button class="btn btn-primary btn-block" type="button" data-act="copied">${ic('copy')}Copier le lien</button><button class="btn btn-second btn-block" type="button">${ic('share-2')}Partager</button>`
const panels = {
  profile: (k) => {
    const p = people[k]
    const swatches = (field, legend, names, cur, pic) => `<fieldset><legend>${legend}</legend><div class="swatches">${Object.entries(names).map(([id, label]) => `<label class="swatch" title="${label}"><input class="vh" type="radio" name="${field}" value="${id}" ${id === cur ? 'checked' : ''}>${pic(id)}<span class="vh">${label}</span></label>`).join('')}</div></fieldset>`
    return [k === 'marie' ? 'Modifier mon nom et mon avatar' : `Modifier ${p.n}`, `<div class="preview" data-profile="${k}">${av(p)}</div>${name(p.n)}${swatches('color', 'Couleur', colorNames, p.c, (c) => `<span class="dot" style="background: var(--${c}-av)"></span>`)}${swatches('shape', 'Forme', shapeNames, p.s, (f) => `<svg class="shape" viewBox="0 0 64 64" aria-hidden="true"><g fill="currentColor">${shapes[f]}</g></svg>`)}`, 'Enregistrer', 'Nom et avatar enregistrés.']
  },
  renameDevice: (n) => ['Renommer l’appareil', name(n, 'Nom de l’appareil'), 'Enregistrer', 'Nom de l’appareil enregistré.'],
  rename: (n) => [`Renommer ${n}`, name(n), 'Enregistrer', 'Nom enregistré.'],
  removeDevice: (n) => [`Retirer « ${n} » ?`, '<p>Tu ne pourras plus utiliser cet appareil pour te connecter. Tes autres sessions seront fermées.</p>', 'Retirer', 'Appareil retiré.', 'danger'],
  disconnect: () => ['Déconnecter tes autres appareils ?', '<p>Tes autres sessions seront fermées. Tu pourras te reconnecter avec tes appareils enregistrés.</p>', 'Déconnecter', 'Tes autres sessions sont fermées.'],
  addDevice: () => ['Ajouter un appareil', `<p>Scanne ce QR code avec l’autre appareil.</p><div class="qr">${ic('qr', '')}</div><p class="center muted">Ou ouvre <strong>cadeaux.example/device</strong> et saisis ce code :</p><p class="code">K7MPX R4TQH</p><p class="center muted">Le code est valable 10 minutes.</p>`],
  addManager: () => ['Ajouter des Managers', choosePeople((k, p) => p.account && k !== here() && !(here() === 'marie' ? ['paul'] : people[here()].m).includes(k)) + `<p class="muted">${here() === 'marie' ? 'Un Manager peut modifier tes listes, voir les listes que tu vois et ce que tu offres, et réserver en ton nom.' : 'Un Manager peut modifier les listes, voir les listes et les cadeaux à offrir, et réserver au nom de la Personne.'}</p>`, 'Ajouter', plural('Manager ajouté.', 'Managers ajoutés.')],
  removeManager: (n) => [`Retirer ${n} ?`, `<p>${n} ne sera plus Manager.</p>`, 'Retirer', 'Rôle de Manager retiré.', 'danger'],
  resign: (n) => [`Ne plus gérer ${n} ?`, `<p>Tu ne pourras plus modifier ses listes ni réserver en son nom.</p>`, 'Ne plus gérer', 'Rôle de Manager retiré.', 'danger'],
  createPerson: () => ['Créer une Personne', name() + `<fieldset><legend>Groupes</legend>${Object.values(groups).map((g) => check(`<span class="row-ic">${ic('users-round')}</span>`, g)).join('')}</fieldset>`, 'Créer', 'Personne créée.'],
  createGroup: () => ['Créer un Groupe', name(), 'Créer', 'Groupe créé.'],
  addToGroup: () => ['Ajouter des Personnes', choosePeople((k, p) => !p.g.includes(groups[here()])), 'Ajouter', plural('Personne ajoutée au Groupe.', 'Personnes ajoutées au Groupe.')],
  addGroups: () => ['Ajouter à des Groupes', choose('Groupes', Object.values(groups).filter((g) => !people[here()].g.includes(g)).map((g) => check(`<span class="row-ic">${ic('users-round')}</span>`, g))), 'Ajouter', plural('Ajout au Groupe enregistré.', 'Groupes ajoutés.')],
  removeFromGroup: (n) => [`Retirer ${n} du Groupe ?`, '<p>Ses listes ne seront plus partagées avec ce Groupe.</p>', 'Retirer', 'Personne retirée du Groupe.', 'danger'],
  invite: (n) => [`Inviter ${n}`, linkPanel(n)],
  recover: (n) => [`Redonner l’accès à ${n} ?`, '<p>Ses appareils actuels seront déconnectés quand elle utilisera ce lien.</p>', 'Créer le lien', 'Lien créé.'],
  cancelLink: () => ['Annuler le lien ?', '<p>Ce lien cessera de fonctionner.</p>', 'Annuler le lien', 'Lien annulé.', 'danger'],
  admin: (n) => [`Donner les droits Admin à ${n} ?`, `<p>${n} pourra gérer les Personnes et les Groupes.</p>`, 'Donner les droits', 'Droits Admin donnés.'],
  unadmin: (n) => [`Retirer les droits Admin à ${n} ?`, `<p>${n} ne pourra plus gérer les Personnes et les Groupes.</p>`, 'Retirer les droits', 'Droits Admin retirés.', 'danger'],
  deletePerson: (n) => [`Supprimer ${n} ?`, `<p>Ses listes, son accès et ce que cette personne s’était engagée à offrir seront supprimés.</p><label class="field">Saisis « ${n} » pour confirmer<input name="exact" data-exact="${n}" autocomplete="off"></label>`, 'Supprimer', 'Personne supprimée.', 'danger'],
  deleteGroup: (n) => [`Supprimer ${n} ?`, '<p>Les Personnes et leurs listes seront conservées.</p>', 'Supprimer', 'Groupe supprimé.', 'danger'],
}

function toast(m) {
  $('#toast').textContent = m
  $('#toast').classList.add('on')
  clearTimeout(toast.t)
  toast.t = setTimeout(() => $('#toast').classList.remove('on'), 2600)
}
function openPanel(id, arg) {
  const [title, body, submit, done, kind = 'primary', hooks = {}] = panels[id](arg)
  const d = $('#panel')
  d.innerHTML = `<form class="panel" method="dialog"><div class="panel-head"><h2 id="panel-title">${title}</h2><button class="icon-btn" type="button" aria-label="Fermer" data-close>${ic('x')}</button></div>${body}${submit ? `<div class="panel-actions"><button class="btn btn-second" type="button" data-close>${id === 'cancelLink' ? 'Garder le lien' : 'Annuler'}</button><button class="btn btn-${kind}" type="submit">${submit}</button></div>` : ''}</form>`
  const exact = d.querySelector('[data-exact]')
  if (exact) {
    const ok = d.querySelector('[type=submit]')
    ok.disabled = true
    exact.oninput = () => (ok.disabled = exact.value !== exact.dataset.exact)
  }
  const pick = d.querySelector('[data-pick]')
  const picked = () => d.querySelectorAll('[name=pick]:checked').length
  if (pick) {
    const ok = d.querySelector('[type=submit]')
    ok.disabled = true
    pick.onchange = () => {
      ok.disabled = !picked()
      ok.textContent = picked() ? `${submit} (${picked()})` : submit
    }
    pick.onchange()
  }
  const profile = d.querySelector('[data-profile]')
  const form = d.querySelector('form')
  const draft = () => ({ n: form.elements.name.value.trim() || '?', c: form.elements.color.value, s: form.elements.shape.value })
  if (profile) form.oninput = () => (profile.innerHTML = av(draft()))
  form.onsubmit = () => {
    if (profile) {
      Object.assign(people[profile.dataset.profile], draft())
      render()
    }
    const message = typeof done === 'function' ? done(picked()) : done
    hooks.apply?.(form)
    render(true)
    toast(message)
  }
  hooks.setup?.(form)
  if (!d.open) d.showModal()
  d.scrollTop = 0
  ;(d.querySelector('input:not([type=radio],[type=checkbox])') ?? d.querySelector('.panel-actions [data-close]'))?.focus()
}
function closeMenus() {
  document.querySelectorAll('.menu:not([hidden])').forEach((m) => {
    m.hidden = true
    m.previousElementSibling.setAttribute('aria-expanded', 'false')
  })
}
let backTo = ''
const scrolls = {}
function render(keep) {
  const hash = location.hash || '#accueil'
  const [page, arg] = hash.slice(1).split('/')
  const v = (pages[page] ?? pages.accueil)(arg)
  const inAdmin = ['personnes', 'groupes'].includes(v.tab)
  const news = notifs.filter((n) => n.un).length
  const link = (id, icon, label, cls = '', end = '') => `<a class="${cls}" href="#${id}" ${v.tab === id ? 'aria-current="page"' : ''} ${id === 'moi' && inAdmin ? 'data-phone-current' : ''}>${ic(icon)}<span>${label}</span>${end}</a>`
  const back = !v.back ? '' : v.backLabel
    ? `<a class="btn btn-quiet back" href="${v.back}">${ic('arrow-left')}<span>${v.backLabel}</span></a>`
    : `<a class="icon-btn phone" href="${v.back}" aria-label="${v.backName ?? 'Retour à Moi'}">${ic('arrow-left')}</a>`
  const color = v.color ? `p-${v.color} is-tinted` : ''
  $('#app').innerHTML = v.solo
    ? `<main class="solo ${v.solo === 2 ? 'solo-wide' : ''} ${color}">${v.html}</main>`
    : `<div class="shell ${v.bar ? 'has-action' : ''}"><div class="content ${v.wide ? 'is-wide' : ''} ${color}"><div class="${v.hero ? 'list-header' : ''}"><header class="bar">${back}${v.title ? `<h1 class="page-title">${v.title}</h1>` : ''}<div class="bar-actions">${v.action ?? ''}</div></header>${v.hero ?? ''}</div><main>${v.html}</main></div>
    <nav class="nav" aria-label="Navigation"><div class="brandmark"><span>G</span>Gifts</div>${link('accueil', 'house', 'Accueil')}${link('listes', 'list', 'Mes listes')}${link('cadeaux', 'gift', 'Mes cadeaux')}${link('moi', 'user-round', 'Moi')}${link('notifications', 'bell', 'Notifications', 'wide', news ? `<span class="count">${news}<span class="vh"> nouvelles</span></span>` : '')}<p class="nav-title">Administration</p>${link('personnes', 'user-round-cog', 'Personnes', 'wide')}${link('groupes', 'users-round', 'Groupes', 'wide')}</nav></div>`
  document.title = `${v.title || v.name || people[arg]?.n} · Gifts`
  if (keep !== true) scrollTo(0, hash === backTo ? scrolls[hash] ?? 0 : 0)
  backTo = v.back
}
addEventListener('scroll', () => (scrolls[location.hash || '#accueil'] = scrollY), { passive: true })
addEventListener('hashchange', render)
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return
  const open = $('.menu:not([hidden])')
  closeMenus()
  open?.previousElementSibling.focus()
})
addEventListener('click', (e) => {
  const trigger = e.target.closest('[data-menu]')
  const wasOpen = trigger?.getAttribute('aria-expanded') === 'true'
  closeMenus()
  if (trigger && !wasOpen) {
    trigger.setAttribute('aria-expanded', 'true')
    trigger.nextElementSibling.hidden = false
    trigger.nextElementSibling.querySelector('button').focus()
  }
  if (e.target === $('#panel') || e.target.closest('[data-close]')) $('#panel').close()
  const act = e.target.closest('[data-act]')?.dataset.act
  if (!act) return
  const [id, arg] = act.split(':')
  if (id === 'copied') toast('Lien copié.')
  else if (acts[id]) {
    const message = acts[id](arg)
    if (message === undefined) return
    render(true)
    document.querySelector(`[data-act="${act}"]`)?.focus()
    if (message) toast(message)
  }
  else if (panels[id]) openPanel(id, arg)
  else toast('Action simulée.')
})
