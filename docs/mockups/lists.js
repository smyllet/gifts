// Listes, souhaits, cadeaux, notifications et pages sans session de la maquette.
const ME = 'marie'
const TODAY = Date.UTC(2026, 11, 20)
let seq = 0
const W = (t, p, img, more = {}) => ({ id: `w${++seq}`, t, p, img, ...more })
const lists = {
  'lea-noel': { o: 'lea', n: 'Noël', d: '2026-12-25', g: ['Famille', 'Amis'], w: [
    W('Casque audio sans fil', null, 'casque', { fav: 1, note: 'Pour écouter de la musique dans le train. Noir de préférence, et confortable avec des lunettes.', url: 'exemple.fr', v: [{ n: 'Avec réduction de bruit', p: 149, pref: 1 }, { n: 'Modèle simple', p: 89 }] }),
    W('Théière peinte à la main', 38, 'theiere', { fav: 1, r: { by: 'paul' } }),
    W('Écharpe rouge à pompons', 24.9, 'echarpe', { note: 'Plutôt rouge', r: { by: ME, diff: [['Prix', 'environ 19,90 €', 'environ 24,90 €'], ['Note', 'Rouge ou bleue', 'Plutôt rouge']] } }),
    W('Appareil photo argentique', 120, 'appareil', { r: { by: 'sophie', bought: 1 } }),
    W('Jeu de société coopératif', 42, 'jeu', { url: 'exemple.fr' }),
    W('Un cours de poterie', 45),
  ], s: [W('Deux lampes de chevet', 60, 'lampes', { by: 'sophie', note: 'Les siennes sont cassées depuis le déménagement.' })] },
  'leo-noel': { o: 'leo', n: 'Noël', d: '2026-12-25', g: ['Famille'], w: [
    W('Jeu de construction', 35, 'jeu', { fav: 1, r: { by: 'mamie' } }), W('Appareil photo pour enfant', 49.9, 'appareil'), W('Des livres sur les dinosaures', 15), W('Une trottinette', 80, null, { r: { by: 'paul', bought: 1 } }),
  ], s: [] },
  'papy-noel': { o: 'papy', n: 'Noël', d: '2026-12-25', g: ['Famille', 'Club de pétanque'], w: [
    W('Lampe de lecture', 32, 'lampes'), W('Théière ancienne', 55, 'theiere-ancienne', { r: { by: 'lea' } }), W('Un livre sur les trains', 25, null, { fav: 1 }),
  ], s: [] },
  'mamie-80': { o: 'mamie', n: 'Mes 80 ans', d: '2027-02-14', g: ['Famille'], w: [
    W('Théière ancienne', 55, 'theiere-ancienne', { fav: 1, r: { by: ME } }), W('Théière fleurie', 38, 'theiere'), W('Écharpe bien chaude', 30, 'echarpe', { r: { by: 'leo' } }), W('Un week-end à la mer', 180),
  ], s: [W('Un album photo de la famille', 40, 'appareil', { by: ME, note: 'Chacun apporte cinq photos.' })] },
  'mamie-cuisine': { o: 'mamie', n: 'Pour la cuisine', g: ['Famille'], w: [W('Service de six assiettes', 64, 'assiettes'), W('Petite théière', 22, 'theiere')], s: [] },
  'zoe-maison': { o: 'zoe', n: 'Pendaison de crémaillère', d: '2027-01-17', g: ['Amis'], w: [W('Jeu de cartes', 18, 'jeu'), W('Assiettes noires', 48, 'assiettes'), W('Lampes d’ambiance', 60, 'lampes')], s: [] },
  'gerard-70': { o: 'gerard', n: 'Mes 70 ans', d: '2027-03-03', g: ['Club de pétanque'], w: [W('Boules de pétanque', 75, null, { r: { by: 'papy', bought: 1 } }), W('Une casquette', 20), W('Un bon restaurant', 50)], s: [] },
  'marie-noel': { o: ME, n: 'Noël', d: '2026-12-25', g: ['Famille', 'Amis'], w: [
    W('Service de six assiettes', 64, 'assiettes', { fav: 1, note: 'En grès, si possible.' }), W('Lampes de salon', 60, 'lampes'), W('Un bon roman', 22), W('Jeu de plateau', 42, 'jeu', { v: [{ n: 'Édition collector', p: 59, pref: 1 }, { n: 'Édition standard', p: 42 }], p: null }),
  ], s: [] },
  'marie-40': { o: ME, n: 'Mes 40 ans', d: '2027-05-09', g: [], w: [W('Appareil photo', 320, 'appareil')], s: [] },
  'marie-2025': { o: ME, n: 'Noël 2025', d: '2025-12-25', g: ['Famille'], archived: 1, w: [W('Écharpe', 30, 'echarpe', { received: 1 }), W('Théière', 45, 'theiere')], s: [] },
  'lea-2025': { o: 'lea', n: 'Noël 2025', d: '2025-12-25', g: ['Famille'], archived: 1, w: [W('Lampe de bureau', 39, 'lampes', { received: 1, r: { by: ME, bought: 1 } })], s: [] },
}
// Copie gardée d'un souhait retiré par sa destinataire
const kept = [{ l: 'lea-noel', w: W('Service de six assiettes', 64, 'assiettes', { withdrawn: 1, r: { by: ME, bought: 1 } }) }]
const notifs = [
  { t: 'Léa a modifié', s: 'Écharpe rouge à pompons', d: 'Il y a 2 heures', ic: 'pencil', to: 'cadeaux', un: 1 },
  { t: 'Léa a retiré', s: 'Service de six assiettes', d: 'Hier', ic: 'triangle-alert', to: 'cadeaux', un: 1 },
  { t: 'Tu es maintenant Manager de', s: 'Papy', d: '12 décembre', ic: 'users-round', to: 'listes' },
]
const ui = { giver: ME, past: 0, neutral: null, guest: {} }

// Aides
const managed = () => Object.keys(people).filter((k) => people[k].m.includes(ME))
const manages = (l) => l.o === ME || managed().includes(l.o)
const clean = (v) => v.trim().replace(/[<>"&]/g, '')
const eur = (n) => n.toLocaleString('fr-FR', { minimumFractionDigits: n % 1 ? 2 : 0 }) + ' €'
const price = (w) => {
  const ps = (w.v ?? []).map((v) => v.p).filter(Number.isFinite)
  if (ps.length) return Math.min(...ps) === Math.max(...ps) ? `environ ${eur(ps[0])}` : `de ${Math.min(...ps)} à ${eur(Math.max(...ps))}`
  return Number.isFinite(w.p) ? `environ ${eur(w.p)}` : ''
}
const cost = (w) => (w.v ? (w.v.find((v) => v.n === w.r?.variant)?.p ?? 0) : (w.p ?? 0))
const day = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC', ...(d < '2026' ? { year: 'numeric' } : {}) })
const left = (d) => Math.round((Date.parse(d) - TODAY) / 864e5)
const countdown = (d, cls) => (d && left(d) >= 0 ? `<span class="${cls}">${left(d) > 1 ? `dans ${left(d)} jours` : left(d) ? 'demain' : 'aujourd’hui'}</span>` : '')
const soon = (a, b) => (a.d ?? '9').localeCompare(b.d ?? '9') || a.n.localeCompare(b.n)
const plus = (n, one) => `${n} ${one}${n > 1 ? 's' : ''}`
const de = (n) => (/^[AEIOUYÉÈH]/i.test(n) ? 'd’' : 'de ') + n
const findWish = (id) => {
  for (const [lid, l] of Object.entries(lists)) {
    const w = [...l.w, ...l.s].find((x) => x.id === id)
    if (w) return { lid, l, w, surprise: l.s.includes(w) }
  }
  const k = kept.find((x) => x.w.id === id)
  return k && { lid: k.l, l: lists[k.l], w: k.w }
}
const drop = (id) => {
  for (const l of Object.values(lists)) for (const k of ['w', 's']) l[k] = l[k].filter((w) => w.id !== id)
}
const seesList = (k, l) => !l.archived && people[k].g.some((g) => l.g.includes(g))
const givers = (l) => (l.o === ME ? [] : [ME, ...managed()].filter((k) => k !== l.o && seesList(k, l)))
const bell = () => `<a class="icon-btn phone ${notifs.some((n) => n.un) ? 'has-dot' : ''}" href="#notifications" aria-label="Notifications, ${notifs.filter((n) => n.un).length} nouvelles">${ic('bell')}</a>`
const isSecretless = (lid, l) => l.o === ME || ui.neutral === lid

// Listes
const pill = (lid, l, owner = true) => `<a class="list-pill" href="#liste/${lid}"><h4 class="list-pill-title">${l.n}${owner ? `<span class="vh"> ${de(people[l.o].n)}</span>` : ''}</h4>
  <span class="list-pill-date"><span>${l.d ? day(l.d) : 'Sans date'}</span>${countdown(l.d, 'countdown')}${manages(l) && !l.g.length ? '<span class="badge warn">Brouillon</span>' : ''}</span>
  <span class="list-pill-foot">${l.w.some((w) => w.img) ? `<span class="photo-stack" aria-hidden="true">${l.w.filter((w) => w.img).slice(0, 3).map((w) => `<img class="photo-dot" src="${src(w)}" alt="">`).join('')}</span>` : `<span class="photo-dot-empty" aria-hidden="true">${ic('gift')}</span>`}<span class="list-pill-count">${plus(l.w.length, 'souhait')}</span>${chev}</span></a>`
const src = (w) => (w.img.includes(':') ? w.img : `img/${w.img}.jpg`)
const tile = (k, entries, foot = '') => {
  const p = people[k]
  return entries.length || foot
    ? `<li class="person-tile p-${p.c}"><div class="person-head">${av(p)}<h3 class="person-name">${p.n}</h3></div>${entries.map(([id, l]) => pill(id, l)).join('')}${foot}</li>`
    : `<li class="person-tile is-empty p-${p.c}"><div class="person-head">${av(p)}<div class="person-head-text"><h3 class="person-name">${p.n}</h3><p class="person-empty-note">Pas encore de liste</p></div></div></li>`
}
const status = (w) => {
  if (w.received) return `<p class="status-note is-neutral">${ic('package-check', 'ic status-ic')}<span class="status-text">Reçu</span></p>`
  if (!w.r) return ''
  const label = w.r.by === ME ? `Tu l’offres · ${w.r.bought ? 'Acheté' : 'Réservé'}` : `${w.r.bought ? 'Acheté' : 'Réservé'} par ${people[w.r.by].n}`
  return `<p class="status-note">${av(people[w.r.by], 'av-sm')}<span class="status-text">${label}${w.r.variant ? `<span class="status-sub">${w.r.variant}</span>` : ''}</span>${ic(w.r.bought ? 'circle-check' : 'bookmark', 'ic status-ic')}</p>`
}
const canRelease = (w) => w.r && (w.r.by === ME || managed().includes(w.r.by))
const giveLabel = (l) => { const g = givers(l); return g.length === 1 && g[0] !== ME ? `${people[g[0]].n} l’offre` : 'Je l’offre' }
function mainAction(lid, l, w, kind = 'soft') {
  if (isSecretless(lid, l) || l.archived || w.received) return ''
  if (!w.r) return givers(l).length ? btn(kind, giveLabel(l), `give:${w.id}`, kind === 'primary' ? 'gift' : '', w.t) : ''
  return canRelease(w) && !w.r.bought ? btn('primary', w.r.by === ME ? 'Je l’ai acheté' : `${people[w.r.by].n} l’a acheté`, `bought:${w.id}`, '', w.t) : ''
}
function wishMenu(lid, l, w, surprise) {
  const items = []
  if (!isSecretless(lid, l) && canRelease(w)) {
    if (w.r.bought) items.push(['undo-2', 'Revenir à « Réservé »', `unbuy:${w.id}`])
    if (w.v && !w.withdrawn) items.push(['list', 'Changer de version', `variant:${w.id}`])
    items.push(['circle-x', w.r.by === ME ? 'Je ne l’offre plus' : `${people[w.r.by].n} ne l’offre plus`, `release:${w.id}`])
  }
  const edit = surprise ? w.by === ME || managed().includes(w.by) : manages(l)
  if (edit && !l.archived && ui.neutral !== lid) {
    if (items.length) items.push('-')
    items.push(['pencil', 'Modifier', `editWish:${w.id}`])
    if (!surprise) items.push(['heart', w.fav ? 'Retirer le coup de cœur' : 'Mettre en coup de cœur', `fav:${w.id}`], ['package-check', w.received ? 'Pas encore reçu' : 'Noter comme reçu', `received:${w.id}`])
    items.push('-', ['trash-2', 'Retirer', `removeWish:${w.id}`, 'is-danger'])
  }
  return items.length ? menu(`Actions pour ${w.t}`, items) : ''
}
const fav = (w) => (w.fav ? `<span class="fav-pill">${ic('heart')}<span>Coup de cœur</span></span>` : '')
const media = (w) => (w.img ? `<div class="wish-media"><img src="${src(w)}" alt=""></div>` : `<div class="wish-media is-blank" aria-hidden="true">${ic('gift')}</div>`)
function wishCard(lid, l, w, surprise) {
  const hide = isSecretless(lid, l)
  const r = hide ? null : w.r
  return `<li class="wish-card ${r ? (r.by === ME ? 'is-mine' : 'is-taken') : ''} ${w.img ? '' : 'no-photo'}">${media(w)}<div class="wish-body">${fav(w)}
    <div class="wish-card-head"><div class="wish-heading"><h3 class="wish-title"><a class="wish-link" href="#souhait/${w.id}">${w.t}</a></h3>${price(w) && `<p class="wish-price">${price(w)}</p>`}</div>${wishMenu(lid, l, w, surprise)}</div>
    ${surprise ? `<p class="proposer-note">${av(people[w.by], 'av-sm')}<span>${w.by === ME ? 'Proposée par toi' : `Proposée par ${people[w.by].n}`}</span></p>` : ''}<div class="wish-foot">${hide ? (w.received ? status(w) : '') : status(w)}${mainAction(lid, l, w)}</div></div></li>`
}

Object.assign(pages, {
  accueil() {
    const mine = people[ME].g
    const group = (g, skip, kicker = '') => {
      const row = Object.keys(people).filter((k) => k !== ME && k !== skip && people[k].g.includes(g))
        .map((k) => [k, Object.entries(lists).filter(([, l]) => l.o === k && !l.archived && l.g.includes(g)).sort((a, b) => soon(a[1], b[1]))])
        .sort((a, b) => !a[1].length - !b[1].length || (a[1].length ? soon(a[1][0][1], b[1][0][1]) : 0))
      return `<section class="group"><div class="group-head">${kicker && `<p class="group-kicker">${kicker}</p>`}<h2 class="group-title">${g}</h2></div>${[row.filter(([, e]) => e.length), row.filter(([, e]) => !e.length)].map((part) => (part.length ? `<ul class="people-list">${part.map(([k, e]) => tile(k, e)).join('')}</ul>` : '')).join('')}</section>`
    }
    return { title: `Bonjour ${people[ME].n}`, tab: 'accueil', wide: 1, action: bell(), html: mine.map((g) => group(g)).join('') + managed().flatMap((k) => people[k].g.filter((g) => !mine.includes(g)).map((g) => group(g, k, `Groupes ${de(people[k].n)}`))).join('') }
  },
  listes() {
    const of = (k, archived) => Object.entries(lists).filter(([, l]) => l.o === k && !!l.archived === archived).sort((a, b) => soon(a[1], b[1]))
    const old = [ME, ...managed()].flatMap((k) => of(k, true))
    return { title: 'Mes listes', tab: 'listes', wide: 1, action: btn('primary', 'Créer<span class="long"> une liste</span>', `editList:+${ME}`, 'plus') + bell(), html: `
      <ul class="people-list own-lists p-${people[ME].c}">${of(ME, false).map(([id, l]) => `<li>${pill(id, l, false)}</li>`).join('') || `<li class="card card-empty">Tu n’as pas encore de liste. Crée la première pour dire ce qui te ferait plaisir.</li>`}</ul>
      <section class="group"><div class="group-head"><h2 class="group-title">Les listes que je gère</h2></div><ul class="people-list">${managed().map((k) => tile(k, of(k, false), `${!people[k].account && people[k].m.length === 1 ? notice(people[k].n) : ''}<div class="tile-foot">${btn('quiet', 'Créer une liste', `editList:+${k}`, 'plus', `pour ${people[k].n}`)}</div>`)).join('')}</ul></section>
      ${old.length ? section('Archivées', `<ul class="card">${old.map(([id, l]) => `<li><a class="row" href="#liste/${id}"><span class="row-ic">${ic('archive')}</span><span class="row-text"><span class="row-title">${l.n}</span><span class="row-sub">${l.o === ME ? '' : `${people[l.o].n} · `}${plus(l.w.length, 'souhait')}</span></span>${chev}</a></li>`).join('')}</ul>`) : ''}` }
  },
  liste(lid) {
    const l = lists[lid]
    if (!l) return pages.listes()
    const p = people[l.o], own = l.o === ME, neutral = ui.neutral === lid, edit = manages(l) && !neutral
    const items = []
    if (edit && !l.archived) items.push(['pencil', 'Modifier la liste', `editList:${lid}`], ['arrow-up-down', 'Changer l’ordre', `order:${lid}`], ['share-2', 'Lien de partage', `share:${lid}`])
    if (!neutral && !l.archived && !own) items.push(['eye', 'Vue neutre', `neutral:${lid}`])
    if (edit) items.push(['copy-plus', 'Reprendre des souhaits', `copyWishes:${lid}`], l.archived ? ['archive-restore', 'Rouvrir la liste', `archive:${lid}`] : ['archive', 'Archiver', `archive:${lid}`], '-', ['trash-2', 'Supprimer la liste', `deleteList:${lid}`, 'is-danger'])
    const shared = l.archived ? 'Archivée, en lecture seule' : l.g.length ? `Partagée avec ${l.g.join(' et ')}` : own ? `Brouillon : seuls toi et tes Managers la voyez` : `Brouillon : seuls ${p.n} et ses Managers la voient`
    const banner = neutral
      ? `<div class="secrecy-banner is-neutral">${ic('eye')}<span>Vue neutre</span>${btn('second', 'Quitter', `leaveNeutral:${lid}`, '', 'la vue neutre')}</div>`
      : own ? '' : `<div class="secrecy-banner">${ic('eye-off')}<span>${p.account ? `${p.n} ne voit pas ces informations` : `${p.n} ne doit pas voir cet écran`}</span>${p.account || l.archived ? '' : btn('second', 'Vue neutre', `neutral:${lid}`)}</div>`
    const add = edit && !l.archived ? btn('primary', 'Ajouter un souhait', `editWish:+${lid}`, 'plus') : ''
    const empty = `<li class="card card-empty wide-cell">Aucun souhait pour l’instant.${add ? ' Ajoute une première idée : un titre suffit.' : ''}</li>`
    return { tab: manages(l) ? 'listes' : 'accueil', back: manages(l) ? '#listes' : '#accueil', backLabel: manages(l) ? 'Mes listes' : 'Accueil', wide: 1, name: `${l.n} ${own ? '' : de(p.n)}`, color: p.c,
      action: bell() + (items.length ? menu('Actions de la liste', items, 'is-framed') : ''),
      hero: `<div class="list-hero"><div class="list-hero-top">${av(p, 'av-lg')}<div class="list-hero-text">${own ? '' : `<p class="list-eyebrow">Liste ${de(p.n)}</p>`}<h1 class="page-title">${l.n}</h1><p class="list-date-row"><span>${l.d ? day(l.d) : 'Sans date'}</span>${countdown(l.d, 'countdown-hero')}</p>${manages(l) && !neutral ? `<p class="list-eyebrow">${shared}</p>` : ''}</div>${add}</div>${banner}</div>`,
      html: `<section class="group"><h2 class="${own ? 'vh' : 'group-title'}">Souhaits</h2><ul class="wish-stack">${l.w.map((w) => wishCard(lid, l, w)).join('') || empty}</ul></section>
      ${own || neutral || l.archived ? '' : `<section class="surprises-section"><div class="surprises-head"><div><h2 class="group-title">Surprises</h2><p class="surprises-sub">${ic('eye-off')}<span>${p.n} ne les voit pas</span></p></div>${btn('second', 'Proposer une surprise', `editWish:*${lid}`, 'sparkles')}</div>${l.s.length ? `<ul class="wish-stack">${l.s.map((w) => wishCard(lid, l, w, true)).join('')}</ul>` : ''}</section>`}` }
  },
  souhait(id) {
    const f = findWish(id)
    if (!f) return pages.accueil()
    const { lid, l, w, surprise } = f, p = people[l.o], hide = isSecretless(lid, l)
    const action = mainAction(lid, l, w, 'primary')
    return { tab: manages(l) ? 'listes' : 'accueil', back: `#liste/${lid}`, backLabel: l.o === ME ? l.n : `${l.n} ${de(p.n)}`, name: w.t, color: p.c, wide: 1, bar: action && 1, action: bell() + wishMenu(lid, l, w, surprise), html: `<div class="detail">
      ${w.img ? `<div class="detail-media"><img src="${src(w)}" alt=""></div>` : `<div class="detail-media is-blank" aria-hidden="true">${ic('gift')}</div>`}
      <div class="detail-body"><div class="detail-header"><p class="detail-context">${av(p, 'av-sm')}<span>${surprise ? `Surprise pour ${p.n}` : l.o === ME ? l.n : `${l.n} ${de(p.n)}`}</span></p>${fav(w)}<h1 class="page-title">${w.t}</h1>${price(w) && `<p class="detail-price">${price(w)}</p>`}</div>
      ${surprise ? `<p class="proposer-note">${av(people[w.by], 'av-sm')}<span>Proposée par ${w.by === ME ? 'toi' : people[w.by].n}. ${p.n} ne la voit pas.</span></p>` : ''}
      ${hide && !w.received ? '' : status(w)}${w.note ? `<p class="detail-note">${w.note}</p>` : ''}
      ${w.v ? `<section class="group"><h2 class="group-title">Au choix</h2><ul class="variant-list">${w.v.map((v) => `<li class="variant-card"><div class="variant-info"><h3 class="variant-name">${v.n}</h3>${Number.isFinite(v.p) ? `<p class="wish-price">environ ${eur(v.p)}</p>` : ''}</div>${v.pref ? '<span class="pref-pill">Préférée</span>' : ''}</li>`).join('')}</ul></section>` : ''}
      <div class="detail-links">${w.url ? btn('second', `Voir sur ${w.url}`, 'external', 'external-link', '(nouvel onglet)') : ''}${manages(l) && !l.archived && ui.neutral !== lid && !surprise ? btn('second', 'Modifier', `editWish:${w.id}`, 'pencil') : ''}</div>
      ${action && `<div class="detail-action">${action}</div>`}</div></div>` }
  },
  cadeaux() {
    const all = [...Object.entries(lists).flatMap(([lid, l]) => [...l.w, ...l.s].map((w) => ({ lid, l, w }))), ...kept.map((k) => ({ lid: k.l, l: lists[k.l], w: k.w }))]
      .filter(({ l, w }) => w.r?.by === ui.giver && l.o !== ME)
    const shown = all.filter(({ l, w }) => !!(w.received || l.archived) === !!ui.past)
    const by = new Map()
    shown.sort((a, b) => soon(a.l, b.l)).forEach((x) => by.set(x.lid, [...(by.get(x.lid) ?? []), x]))
    const who = people[ui.giver]
    const gift = ({ lid, l, w }) => {
      const o = people[l.o].n, r = w.r
      const items = []
      if (!w.withdrawn) items.push(['eye', 'Voir le souhait', `open:${w.id}`])
      if (r.bought) items.push(['undo-2', 'Revenir à « Réservé »', `unbuy:${w.id}`])
      if (!w.withdrawn || w.ack) items.push(['circle-x', ui.giver === ME ? 'Je ne l’offre plus' : `${who.n} ne l’offre plus`, `release:${w.id}`])
      const alert = w.withdrawn && !w.ack
        ? `<div class="gift-alert"><p class="gift-alert-title">${ic('triangle-alert')}<span>${o} a retiré ce souhait</span></p><p>${o} ne sait pas que tu l’avais réservé.</p><div class="btn-pair">${btn('second', 'Je l’offre quand même', `ack:${w.id}`)}${btn('second', 'Je ne l’offre plus', `release:${w.id}`)}</div></div>`
        : r.diff ? `<div class="gift-alert"><p class="gift-alert-title">${ic('pencil')}<span>${o} a modifié ce souhait</span></p><dl class="diff-list">${r.diff.map(([k, a, b]) => `<div class="diff-row"><dt>${k}</dt><dd><del><span class="vh">Avant : </span>${a}</del> <span aria-hidden="true">→</span> <ins><span class="vh">Maintenant : </span>${b}</ins></dd></div>`).join('')}</dl><div class="btn-pair">${btn('second', 'J’ai vu', `seen:${w.id}`)}</div></div>` : ''
      return `<li class="wish-card gift-card ${w.img ? '' : 'no-photo'}">${alert}<div class="gift-row">${media(w)}<div class="wish-body"><div class="wish-card-head"><div class="wish-heading"><h3 class="wish-title">${w.t}</h3>${price(w) && `<p class="wish-price">${price(w)}</p>`}</div>${items.length ? menu(`Actions pour ${w.t}`, items) : ''}</div>
        <div class="wish-foot"><p class="status-note is-neutral">${ic(w.received ? 'package-check' : r.bought ? 'circle-check' : 'bookmark', 'ic status-ic')}<span class="status-text">${w.received ? `${o} a noté l’avoir reçu` : r.bought ? 'Acheté' : 'Réservé'}${r.variant ? `<span class="status-sub">${r.variant}</span>` : ''}</span></p>${r.bought || ui.past ? '' : btn('primary', ui.giver === ME ? 'Je l’ai acheté' : `${who.n} l’a acheté`, `bought:${w.id}`, '', w.t)}</div></div></div></li>`
    }
    return { title: 'Mes cadeaux', tab: 'cadeaux', wide: 1, action: bell(), html: `<div class="filters"><div class="giver-bar" role="group" aria-label="Qui offre">${[ME, ...managed()].map((k) => `<button class="giver-pill" type="button" data-act="giver:${k}" aria-pressed="${k === ui.giver}">${av(people[k], 'av-xs')}<span>${k === ME ? 'Moi' : people[k].n}</span></button>`).join('')}</div>
      <div class="tabs" role="group" aria-label="État des cadeaux">${['À offrir', 'Passés'].map((t, i) => `<button type="button" data-act="past:${i}" aria-pressed="${ui.past === i}">${t}</button>`).join('')}</div></div>
      ${[...by].map(([lid, xs]) => { const l = lists[lid], o = people[l.o], sum = xs.reduce((s, x) => s + cost(x.w), 0); return `<section class="person-tile p-${o.c}"><div class="person-head">${av(o)}<div class="person-head-text"><h2 class="person-name">${o.n}</h2><p class="gift-meta"><span>${l.n}${l.d ? ` · ${day(l.d)}` : ''}</span>${countdown(l.d, 'countdown-hero')}</p></div>${sum ? `<p class="gift-total">Total : environ ${eur(sum)}</p>` : ''}</div><ul class="wish-stack">${xs.map(gift).join('')}</ul></section>` }).join('')
        || `<div class="card empty-state">${ic('gift')}<p>${ui.past ? 'Aucun cadeau passé.' : ui.giver === ME ? 'Tu n’as rien réservé pour l’instant.' : `${who.n} n’a rien réservé pour l’instant.`}</p>${ui.past ? '' : '<a class="btn btn-second" href="#accueil">Voir les listes</a>'}</div>`}` }
  },
  notifications() {
    return { title: 'Notifications', tab: 'notifications', back: '#accueil', backName: 'Retour à l’accueil', html: `${notifs.some((n) => n.un) ? `<div class="read-all">${btn('quiet', 'Tout marquer comme lu', 'readAll', 'check')}</div>` : ''}<ul class="card">${notifs.map((n, i) => `<li><button class="row ${n.un ? 'is-new' : ''}" type="button" data-act="notif:${i}"><span class="row-ic">${ic(n.ic)}</span><span class="row-text"><span class="row-title">${n.t} « ${n.s} »</span><span class="row-sub">${n.d}</span></span>${n.un ? '<span class="badge new">Nouveau</span>' : ''}${chev}</button></li>`).join('')}</ul>
      <section class="card push-card"><p>Être prévenu sur cet appareil ? Le message dira seulement « Gifts : tu as du nouveau ».</p>${btn('second', 'Activer', 'push', 'bell')}</section>` }
  },
  connexion: () => ({ solo: 1, name: 'Connexion', html: `${brand}<div class="invite-copy"><h1 class="page-title">Content de te revoir</h1><p>Tu te connectes avec ton visage, ton empreinte ou le code de ton téléphone.</p></div><div class="invite-cta"><a class="btn btn-primary btn-block" href="#accueil">Se connecter</a><p class="invite-footnote">Tu as perdu ton appareil ? Demande un nouveau lien à la personne qui t’a invité.</p></div>` }),
  invitation(k = 'mamie') {
    const p = people[k] ?? people.mamie
    return { solo: 1, name: 'Invitation', html: `${brand}<div class="invite-art" style="background:var(--${p.c}-bg);border-color:var(--${p.c}-av)">${GIFT_ART}</div><div class="invite-copy"><div class="invite-hello">${av(p)}<h1 class="page-title">Bonjour ${p.n}</h1></div><p>Ici, la famille et les amis partagent leurs idées de cadeaux. Tu verras leurs listes, et tu pourras faire la tienne.</p></div><div class="invite-note">${ic('scan-face')}<p><strong>Pas de mot de passe.</strong> Tu te connectes avec ton visage, ton empreinte ou le code de ton téléphone.</p></div><div class="invite-cta">${btn('primary btn-block', 'Entrer', 'enter')}<p class="invite-footnote">Ton téléphone va te demander de confirmer que c’est bien toi.</p></div>` }
  },
  partage(lid = 'lea-noel') {
    const l = lists[lid], p = people[l.o], a = ui.guest[lid]
    return { solo: 2, name: `${l.n} ${de(p.n)}`, color: p.c, html: `${brand}<div class="list-hero is-card"><div class="list-hero-top">${av(p, 'av-lg')}<div class="list-hero-text"><p class="list-eyebrow">Liste ${de(p.n)}</p><h1 class="page-title">${l.n}</h1><p class="list-date-row"><span>${l.d ? day(l.d) : 'Sans date'}</span>${countdown(l.d, 'countdown-hero')}</p></div></div></div>
      ${a ? (a === 'no' ? `<div class="card guest-ask"><p>Les cadeaux déjà réservés sont indiqués. Pour offrir quelque chose, préviens la personne qui t’a envoyé ce lien.</p>${btn('second', 'Cacher les réservations', `guest:${lid}=`, 'eye-off')}</div>` : '') : `<div class="card guest-ask"><p><strong>Cette liste est pour ${p.n}. C’est toi ?</strong></p><div class="btn-pair">${btn('second', 'Oui, c’est moi', `guest:${lid}=yes`)}${btn('second', 'Non', `guest:${lid}=no`)}</div></div>`}
      <ul class="wish-stack">${l.w.map((w) => `<li class="wish-card ${a === 'no' && w.r ? 'is-taken' : ''} ${w.img ? '' : 'no-photo'}">${media(w)}<div class="wish-body">${fav(w)}<div class="wish-heading"><h3 class="wish-title"><button class="wish-link" type="button" data-act="guestWish:${w.id}">${w.t}</button></h3>${price(w) && `<p class="wish-price">${price(w)}</p>`}</div>${a === 'no' && w.r ? '<p class="status-note"><span class="status-text">Déjà réservé</span></p>' : ''}</div></li>`).join('')}</ul>` }
  },
})
const brand = '<div class="brandmark solo-brand"><span>G</span>Gifts</div>'
const GIFT_ART = `<svg viewBox="0 0 350 220" role="img" aria-label="Un paquet cadeau"><rect width="350" height="220" fill="#D6F5EA"/><path d="M0 170h350v50H0z" fill="#9AE5CC"/><ellipse cx="175" cy="188" rx="92" ry="12" fill="#77CDB1"/><!-- Confettis doux --><circle cx="58" cy="56" r="7" fill="#FDE07A"/><circle cx="294" cy="48" r="8" fill="#F7B5CE"/><rect x="282" y="106" width="12" height="12" rx="4" transform="rotate(24 288 112)" fill="#A7D8FF"/><rect x="46" y="116" width="12" height="12" rx="4" transform="rotate(-18 52 122)" fill="#C7BCFF"/><!-- Boîte --><rect x="100" y="92" width="150" height="94" rx="14" fill="#1D4ED8"/><path d="M216 92h20a14 14 0 0 1 14 14v66a14 14 0 0 1-14 14h-20z" fill="#1E3A8A"/><!-- Couvercle --><rect x="90" y="68" width="170" height="32" rx="10" fill="#3B6BE8"/><path d="M222 68h28a10 10 0 0 1 10 10v12a10 10 0 0 1-10 10h-28z" fill="#1D4ED8"/><!-- Ruban --><rect x="162" y="68" width="26" height="118" fill="#FDE07A"/><path d="M175 68c-15-34-54-44-60-24-5 18 30 24 60 24Z" fill="#F7B5CE"/><path d="M175 68c15-34 54-44 60-24 5 18-30 24-60 24Z" fill="#F7B5CE"/><path d="M175 68c-16-16-38-22-43-15-3 7 18 14 43 15Zm0 0c16-16 38-22 43-15 3 7-18 14-43 15Z" fill="#E08AAB"/><circle cx="175" cy="68" r="11" fill="#FDE07A"/></svg>`

// Panneaux : le 6e élément donne l'effet de la validation et la préparation du formulaire
const radio = (field, value, label, sub = '', pic = '', end = '', on = false) => `<label class="check">${pic}<span class="check-name">${label}${sub && `<span class="row-sub">${sub}</span>`}</span>${end}<input type="radio" name="${field}" value="${value}" required ${on ? 'checked' : ''}></label>`
const variantChoice = (w) => `<fieldset><legend>Quelle version ?</legend>${w.v.map((v, i) => radio('variant', i, v.n, Number.isFinite(v.p) ? `environ ${eur(v.p)}` : '', '', v.pref ? '<span class="pref-pill">Préférée</span>' : '', w.r?.variant === v.n)).join('')}</fieldset>`
const text = (label, field, v = '', more = '') => `<label class="field">${label}<input name="${field}" value="${v ?? ''}" autocomplete="off" ${more}></label>`
Object.assign(panels, {
  give(id) {
    const { l, w } = findWish(id), g = givers(l), o = people[l.o].n
    return [`Offrir à ${o}`, `<p class="panel-sub">${w.t}</p>${w.v ? variantChoice(w) : ''}${g.length > 1 ? `<fieldset><legend>Qui l’offre ?</legend>${g.map((k) => radio('giver', k, k === ME ? 'Moi' : people[k].n, '', av(people[k]))).join('')}</fieldset>` : ''}<p class="muted" data-hint></p>`, 'Je l’offre', `Réservé. ${o} ne le voit pas.`, 'primary', {
      setup(form) {
        const sync = () => {
          const k = g.length > 1 ? form.elements.giver.value : g[0]
          const n = people[k]?.n
          form.querySelector('[type=submit]').disabled = !form.checkValidity()
          form.querySelector('[type=submit]').textContent = k && k !== ME ? `${n} l’offre` : 'Je l’offre'
          form.querySelector('[data-hint]').textContent = k ? `Les autres verront « Réservé par ${n} ». ${o} ne verra rien.` : `${o} ne verra rien.`
        }
        form.oninput = sync
        sync()
      },
      apply(form) { w.r = { by: g.length > 1 ? form.elements.giver.value : g[0], variant: w.v?.[form.elements.variant?.value]?.n } },
    }]
  },
  variant(id) {
    const { w } = findWish(id)
    return ['Changer de version', variantChoice(w), 'Enregistrer', 'Version changée.', 'primary', { apply: (f) => (w.r.variant = w.v[f.elements.variant.value].n) }]
  },
  release(id) {
    const { w } = findWish(id), n = people[w.r.by].n
    return [w.r.by === ME ? 'Ne plus offrir ce cadeau ?' : `${n} ne l’offre plus ?`, `<p>« ${w.t} » redeviendra libre. Personne n’est prévenu.</p>`.replace(w.withdrawn ? 'redeviendra libre. Personne n’est prévenu' : '\0', 'quittera tes cadeaux. Personne n’est prévenu'), 'Ne plus l’offrir', 'Réservation libérée.', 'danger', { apply: () => (delete w.r, kept.splice(0, kept.length, ...kept.filter((k) => k.w.r))) }]
  },
  removeWish(id) {
    const { w, l, lid } = findWish(id), surprise = l.s.includes(w)
    return [`Retirer « ${w.t} » ?`, '<p>Si quelqu’un l’avait réservé, il sera prévenu.</p>', 'Retirer', surprise ? 'Surprise retirée.' : 'Souhait retiré.', 'danger', { apply: () => { drop(id); if (location.hash.includes('souhait')) location.hash = `liste/${lid}` } }]
  },
  editWish(arg) {
    const kind = arg[0], isNew = '+*'.includes(kind)
    const f = isNew ? null : findWish(arg)
    const l = isNew ? lists[arg.slice(1)] : f.l, w = f?.w ?? {}, surprise = isNew ? kind === '*' : f.surprise, o = people[l.o]
    const line = (v = {}) => `<div class="variant-line">${text('Nom', 'vn', v.n, 'required maxlength="80"')}${text('Prix (€)', 'vp', v.p, 'inputmode="decimal"')}<label class="pref-check"><input type="radio" name="vpref" ${v.pref ? 'checked' : ''}>Préférée</label><button class="btn btn-quiet" type="button" data-line>Retirer</button></div>`
    const who = givers(l)
    return [isNew ? (surprise ? 'Proposer une surprise' : 'Ajouter un souhait') : 'Modifier', `
      ${surprise ? `<p class="muted">${o.n} ne la verra pas.</p>` : l.o !== ME && o.account ? `<p class="notice">${ic('eye')}<span>${o.n} verra ce souhait. Pour une surprise, utilise « Proposer une surprise ».</span></p>` : ''}
      ${text('Titre', 'name', w.t, 'required maxlength="140"')}
      <div class="photo-field"><div class="photo-preview">${w.img ? `<img src="${src(w)}" alt="">` : ic('image')}</div><label class="btn btn-second">${ic('camera')}${w.img ? 'Changer la photo' : 'Ajouter une photo'}<input class="vh" type="file" accept="image/*" name="photo"></label></div>
      <div class="field-pair">${text('Prix (€)', 'price', w.p?.toString().replace('.', ','), 'inputmode="decimal" placeholder="49,90"')}${text('Lien', 'url', w.url, 'placeholder="exemple.fr/…"')}</div>
      <label class="field">Note<textarea name="note" rows="3" maxlength="1000">${w.note ?? ''}</textarea></label>
      ${surprise ? (isNew && who.length > 1 ? `<fieldset><legend>Qui la propose ?</legend>${who.map((k) => radio('giver', k, k === ME ? 'Moi' : people[k].n, '', av(people[k]), '', k === ME)).join('')}</fieldset>` : '') + (isNew ? check('', 'Je l’offre moi-même').replace('name="pick"', 'name="mine"') : '')
        : `${check(ic('heart'), 'Coup de cœur').replace('name="pick"', `name="fav" ${w.fav ? 'checked' : ''}`)}<fieldset><legend>Plusieurs versions possibles ?</legend><p class="muted">Par exemple une édition standard et une collector. Deux au minimum.</p><div data-lines>${(w.v ?? []).map(line).join('')}</div>${btn('quiet', 'Ajouter une version', 'noop', 'plus').replace('data-act="noop"', 'data-addline')}</fieldset>`}`,
    isNew ? (surprise ? 'Proposer' : 'Ajouter') : 'Enregistrer', isNew ? (surprise ? 'Surprise proposée.' : 'Souhait ajouté.') : 'Modifications enregistrées.', 'primary', {
      setup(form) {
        const lines = form.querySelector('[data-lines]')
        form.onclick = (e) => {
          if (e.target.closest('[data-addline]')) {
            for (let i = lines.children.length ? 1 : 2; i; i--) lines.insertAdjacentHTML('beforeend', line())
            lines.children[lines.children.length - (lines.children.length === 2 ? 2 : 1)].querySelector('input').focus()
          }
          if (e.target.closest('[data-line]')) { e.target.closest('.variant-line').remove(); if (lines.children.length === 1) lines.innerHTML = '' }
        }
        form.elements.photo.onchange = (e) => { const file = e.target.files[0]; if (file) { form.img = URL.createObjectURL(file); form.querySelector('.photo-preview').innerHTML = `<img src="${form.img}" alt="">` } }
      },
      apply(form) {
        const e = form.elements, num = (v) => { const n = parseFloat(v.replace(',', '.')); return Number.isFinite(n) ? n : null }
        const t = isNew ? W('', null) : w
        Object.assign(t, { t: clean(e.name.value), p: num(e.price.value), url: clean(e.url.value).replace(/^https:\/\//, '').split('/')[0], note: clean(e.note.value), img: form.img ?? t.img })
        if (surprise) { if (isNew) { t.by = e.giver?.value ?? who[0]; if (e.mine.checked) t.r = { by: t.by }; l.s.push(t) } } else {
          t.fav = e.fav.checked
          const v = [...form.querySelectorAll('.variant-line')].map((x) => ({ n: clean(x.querySelector('[name=vn]').value), p: num(x.querySelector('[name=vp]').value), pref: x.querySelector('[name=vpref]').checked }))
          if (v.length > 1) t.v = v
          else delete t.v
          if (isNew) l.w.push(t)
        }
      },
    }]
  },
  editList(arg) {
    const isNew = arg[0] === '+', l = isNew ? { o: arg.slice(1), n: '', g: people[arg.slice(1)].g } : lists[arg], o = people[l.o]
    return [isNew ? (l.o === ME ? 'Créer une liste' : `Créer une liste pour ${o.n}`) : 'Modifier la liste', `${text('Nom', 'name', l.n, 'required maxlength="80" placeholder="Noël, Mes 30 ans…"')}${text('Date de l’occasion (facultative)', 'date', l.d, 'type="date"')}<fieldset><legend>Qui peut la voir ?</legend>${o.g.map((g) => check(`<span class="row-ic">${ic('users-round')}</span>`, g).replace('name="pick"', `name="group" value="${g}" ${l.g.includes(g) ? 'checked' : ''}`)).join('')}</fieldset><p class="muted">Sans aucun Groupe, la liste reste un brouillon.</p>`, isNew ? 'Créer' : 'Enregistrer', isNew ? 'Liste créée.' : 'Liste enregistrée.', 'primary', {
      apply(form) {
        const v = { n: clean(form.elements.name.value), d: form.elements.date.value || undefined, g: [...form.querySelectorAll('[name=group]:checked')].map((x) => x.value) }
        if (!isNew) return Object.assign(l, v)
        const id = `liste-${++seq}`
        lists[id] = { o: l.o, w: [], s: [], ...v }
        location.hash = `liste/${id}`
      },
    }]
  },
  deleteList(lid) {
    return [`Supprimer « ${lists[lid].n} » ?`, '<p>La liste et ses souhaits seront supprimés. Si quelqu’un avait réservé un souhait, il sera prévenu.</p>', 'Supprimer', 'Liste supprimée.', 'danger', { apply: () => { delete lists[lid]; location.hash = 'listes' } }]
  },
  archive(lid) {
    const l = lists[lid]
    return l.archived ? ['Rouvrir la liste ?', '<p>Les partages et le lien reviennent tels quels.</p>', 'Rouvrir', 'Liste rouverte.', 'primary', { apply: () => delete l.archived }]
      : ['Archiver la liste ?', '<p>Elle passe en lecture seule et quitte l’accueil des autres. Tu pourras la rouvrir.</p>', 'Archiver', 'Liste archivée.', 'primary', { apply: () => (l.archived = 1) }]
  },
  order(lid) {
    const l = lists[lid]
    const item = (w) => `<li draggable="true" data-id="${w.id}">${ic('grip-vertical')}<span class="row-title">${w.t}</span><button class="icon-btn" type="button" data-move="-1" aria-label="Monter ${w.t}">${ic('arrow-up')}</button><button class="icon-btn" type="button" data-move="1" aria-label="Descendre ${w.t}">${ic('arrow-down')}</button></li>`
    return ['Changer l’ordre', `<p class="muted">Tout le monde voit le même ordre.</p><ol class="order">${l.w.map(item).join('')}</ol>`, 'Enregistrer', 'Ordre enregistré.', 'primary', {
      setup(form) {
        const ol = form.querySelector('.order')
        const sync = () => [...ol.children].forEach((li, i, a) => { li.querySelector('[data-move="-1"]').disabled = !i; li.querySelector('[data-move="1"]').disabled = i === a.length - 1 })
        let held
        ol.onclick = (e) => {
          const b = e.target.closest('[data-move]'), li = b?.closest('li')
          if (!b) return
          b.dataset.move === '1' ? li.nextElementSibling.after(li) : li.previousElementSibling.before(li)
          sync();
          (b.disabled ? li.querySelector('button:not(:disabled)') : b)?.focus()
        }
        ol.ondragstart = (e) => { held = e.target.closest('li'); held.classList.add('is-held') }
        ol.ondragover = (e) => { e.preventDefault(); const li = e.target.closest('li'); if (li && li !== held) { const r = li.getBoundingClientRect(); e.clientY > r.top + r.height / 2 ? li.after(held) : li.before(held) } }
        ol.ondragend = () => { held.classList.remove('is-held'); sync() }
        sync()
      },
      apply: (form) => (l.w = [...form.querySelectorAll('.order li')].map((li) => l.w.find((w) => w.id === li.dataset.id))),
    }]
  },
  share(lid) {
    const l = lists[lid], url = `https://cadeaux.example/p/exemple-de-lien`
    return l.link ? ['Lien de partage', `<p>Toute personne qui a ce lien peut voir la liste, sans Compte.</p><a class="linkbox" href="#partage/${lid}" data-close>${url}</a><button class="btn btn-primary btn-block" type="button" data-act="copied">${ic('copy')}Copier le lien</button><button class="btn btn-second btn-block" type="button" data-act="unshare:${lid}">Désactiver le lien</button>`]
      : ['Lien de partage', '<p>Pour montrer cette liste à quelqu’un qui n’a pas l’application. Le lien reste valable jusqu’à ce que tu le désactives.</p>', 'Créer le lien', 'Lien créé.', 'primary', { apply: () => { l.link = 1; setTimeout(() => openPanel('share', lid)) } }]
  },
  neutral(lid) {
    return ['Passer en vue neutre ?', `<p>La liste s’affiche sans aucune réservation ni surprise, pour la parcourir avec ${people[lists[lid].o].n}.</p>`, 'Vue neutre', 'Vue neutre activée.', 'primary', { apply: () => (ui.neutral = lid) }]
  },
  leaveNeutral: () => ['Quitter la vue neutre ?', '<p>Les réservations et les surprises seront de nouveau visibles à l’écran.</p>', 'Quitter', 'Vue normale.', 'primary', { apply: () => (ui.neutral = null) }],
  copyWishes(lid) {
    const l = lists[lid], targets = Object.entries(lists).filter(([id, x]) => x.o === l.o && id !== lid && !x.archived)
    return ['Reprendre dans une autre liste', `<fieldset data-pick><legend>Souhaits</legend>${l.w.map((w) => check(w.img ? `<img class="photo-dot" src="${src(w)}" alt="">` : `<span class="row-ic">${ic('gift')}</span>`, w.t).replace('name="pick"', `name="pick" value="${w.id}" ${w.received ? '' : 'checked'}`)).join('')}</fieldset><fieldset><legend>Vers</legend>${targets.map(([id, x], i) => radio('to', id, x.n, '', '', '', !i)).join('')}${radio('to', '+', 'Une nouvelle liste', '', '', '', !targets.length)}</fieldset>`, 'Reprendre', plural('Souhait repris.', 'souhaits repris.'), 'primary', {
      apply(form) {
        let to = form.elements.to.value
        if (to === '+') { to = `liste-${++seq}`; lists[to] = { o: l.o, n: `${l.n} (suite)`, g: [], w: [], s: [] } }
        for (const x of form.querySelectorAll('[name=pick]:checked')) { const { t, p, img, note, url, v, fav: f } = l.w.find((w) => w.id === x.value); lists[to].w.push(W(t, p, img, { note, url, v, fav: f })) }
        location.hash = `liste/${to}`
      },
    }]
  },
  guestWish(id) {
    const { w } = findWish(id)
    return [w.t, `${w.img ? `<div class="wish-media"><img src="${src(w)}" alt=""></div>` : ''}${price(w) && `<p class="detail-price">${price(w)}</p>`}${w.note ? `<p>${w.note}</p>` : ''}${w.v ? `<ul class="variant-list">${w.v.map((v) => `<li class="variant-card"><div class="variant-info"><span class="variant-name">${v.n}</span></div>${v.pref ? '<span class="pref-pill">Préférée</span>' : ''}</li>`).join('')}</ul>` : ''}`]
  },
  logout: () => ['Se déconnecter ?', '<p>Tu pourras te reconnecter avec ton visage, ton empreinte ou le code de ton téléphone.</p>', 'Se déconnecter', 'Tu es déconnecté.', 'primary', { apply: () => (location.hash = 'connexion') }],
})

// Actions immédiates : elles rendent le message à afficher
const acts = {
  give(id) {
    const { l, w } = findWish(id), g = givers(l)
    if (w.v || g.length > 1) return openPanel('give', id)
    w.r = { by: g[0] }
    return `Réservé. ${people[l.o].n} ne le voit pas.`
  },
  bought: (id) => { findWish(id).w.r.bought = 1; return 'Noté comme acheté.' },
  unbuy: (id) => { delete findWish(id).w.r.bought; return 'De nouveau réservé.' },
  seen: (id) => { delete findWish(id).w.r.diff; return 'C’est noté.' },
  ack: (id) => { findWish(id).w.ack = 1; return 'C’est noté : tu l’offres quand même.' },
  open: (id) => { location.hash = `souhait/${id}` },
  fav: (id) => { const { w } = findWish(id); w.fav = !w.fav; return w.fav ? 'Coup de cœur ajouté.' : 'Coup de cœur retiré.' },
  received: (id) => { const { w } = findWish(id); w.received = !w.received; return w.received ? 'Noté comme reçu.' : 'Le souhait n’est plus noté comme reçu.' },
  giver: (k) => { ui.giver = k; return '' },
  past: (i) => { ui.past = +i; return '' },
  unshare: (lid) => { delete lists[lid].link; $('#panel').close(); return 'Lien désactivé.' },
  guest: (v) => { const [lid, a] = v.split('='); ui.guest[lid] = a; return '' },
  notif: (i) => { delete notifs[i].un; location.hash = notifs[i].to },
  readAll: () => { notifs.forEach((n) => delete n.un); return 'Tout est marqué comme lu.' },
  external: () => 'Ouvre le site dans un nouvel onglet.',
  enter: () => { location.hash = 'accueil'; return 'Bienvenue !' },
  push: () => 'Ton navigateur te demandera l’autorisation.',
}
render()
