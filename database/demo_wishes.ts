export type DemoWish = {
  list: number
  title: string
  price?: number
  note?: string
  url?: string
  image?: string
  favorite?: boolean
  received?: true
  variants?: Array<{ name: string; price?: number; image?: string; preferred?: boolean }>
}

/**
 * Free pictures shared with the mockups, whose README gives their licences. `list` is the rank of a
 * demo List. One List keeps no Wish: the empty state shows too.
 */
export const demoWishes: DemoWish[] = [
  {
    list: 0,
    title: 'Casque audio sans fil',
    note: 'Pour écouter de la musique dans le train. Noir de préférence, et confortable avec des lunettes.',
    url: 'https://exemple.test/casque',
    image: 'casque',
    favorite: true,
    variants: [
      { name: 'Avec réduction de bruit', price: 14900, image: 'casque', preferred: true },
      { name: 'Modèle simple', price: 7900 },
    ],
  },
  { list: 0, title: 'Écharpe en laine', price: 3500, image: 'echarpe' },
  { list: 0, title: 'Jeu de société pour les soirées à plusieurs', price: 2990, image: 'jeu' },
  { list: 0, title: 'Un abonnement à la médiathèque', note: 'Un an suffit.' },
  { list: 1, title: 'Appareil photo d’occasion', price: 12000, image: 'appareil' },
  {
    list: 3,
    title: 'Théière en céramique',
    note: 'Assez grande pour quatre tasses.',
    url: 'https://exemple.test/theiere',
    image: 'theiere',
    favorite: true,
    variants: [
      { name: 'Émaillée bleue', price: 4200, image: 'theiere', preferred: true },
      { name: 'Ancienne, chinée', price: 6000, image: 'theiere-ancienne' },
    ],
  },
  { list: 3, title: 'Assiettes dépareillées', price: 2400, image: 'assiettes' },
  { list: 3, title: 'Lampes de chevet', price: 5500, image: 'lampes' },
  { list: 3, title: 'Un atelier de poterie', price: 6500 },
  { list: 4, title: 'Un roman policier qui se passe en montagne', price: 990 },
  { list: 5, title: 'Lampe de lecture', price: 2500, image: 'lampes' },
  { list: 6, title: 'Écharpe bien chaude', price: 3000, image: 'echarpe', favorite: true },
  { list: 6, title: 'Service à thé', image: 'theiere-ancienne' },
  { list: 7, title: 'Assiettes pour le jardin', price: 1800, image: 'assiettes' },
  { list: 7, title: 'Un tablier à grandes poches', price: 2200 },
  {
    list: 8,
    title: 'Lampe d’établi',
    image: 'lampes',
    variants: [
      { name: 'À pince', price: 1900, preferred: true },
      { name: 'Sur pied', price: 3400 },
    ],
  },
  { list: 8, title: 'Un carnet de croquis', price: 1200 },
  // Free, where the first Account chooses between itself and the Person it manages.
  {
    list: 5,
    title: 'Un plaid en laine',
    variants: [{ name: 'Vert mousse', price: 4500, preferred: true }, { name: 'Écru' }],
  },
  // After the occasion: a List with its reminder, then one put away.
  { list: 9, title: 'Un arrosoir en zinc', price: 2800, received: true },
  { list: 9, title: 'Des lampes pour la terrasse', price: 3600, image: 'lampes', favorite: true },
  {
    list: 9,
    title: 'Un service pour les goûters dehors',
    image: 'assiettes',
    variants: [
      { name: 'Quatre assiettes', price: 2000 },
      { name: 'Six assiettes', price: 2900, image: 'assiettes', preferred: true },
    ],
  },
  { list: 10, title: 'Une écharpe rayée', price: 3000, image: 'echarpe', received: true },
  { list: 10, title: 'Une théière de voyage', price: 4500, image: 'theiere' },
]

/**
 * Who offers what. `wish` is a rank above; `giver`, a rank among the demo People. `managed`: they
 * reserve in the name of the Person they manage.
 */
export const demoReservations: Array<{
  wish: number
  giver: number
  managed?: boolean
  variant?: number
  bought?: boolean
}> = [
  { wish: 1, giver: 1 },
  { wish: 2, giver: 2, bought: true },
  { wish: 5, giver: 0, variant: 0 },
  { wish: 6, giver: 0, bought: true },
  { wish: 10, giver: 1 },
  { wish: 11, giver: 0 },
  { wish: 12, giver: 3, bought: true },
  { wish: 13, giver: 0, managed: true },
  { wish: 15, giver: 0, variant: 0 },
]

/**
 * What the first Account gives and what became of it since: one state of « Mes cadeaux » each. The
 * Wish is reserved as first described, then `now` applies. Without access: the List that left a
 * shared Group, above.
 */
export const demoFollowed: Array<
  DemoWish & {
    variant?: number
    bought?: boolean
    now: {
      title?: string
      price?: number
      withoutVariant?: number
      received?: true
      removed?: true
    }
  }
> = [
  {
    list: 3,
    title: 'Un carnet d’aquarelle',
    price: 1800,
    now: { title: 'Un grand carnet d’aquarelle', price: 2600 },
  },
  {
    list: 3,
    title: 'Un foulard en coton',
    image: 'echarpe',
    variants: [
      { name: 'Ocre', price: 2200, image: 'echarpe' },
      { name: 'Bleu nuit', price: 2400 },
      { name: 'Vert sauge', price: 2400 },
    ],
    variant: 0,
    now: { withoutVariant: 0 },
  },
  {
    list: 3,
    title: 'Un moulin à poivre',
    note: 'En bois clair, pas trop grand.',
    price: 2900,
    now: { removed: true },
  },
  {
    list: 4,
    title: 'Un recueil de nouvelles',
    price: 1450,
    bought: true,
    now: { received: true },
  },
  // In a List put away since.
  { list: 11, title: 'Une lampe de bureau', price: 3900, bought: true, now: { received: true } },
  { list: 11, title: 'Un jeu de cartes illustré', price: 1200, now: {} },
]

/**
 * Who proposes what. `list` and `author` are ranks as above. `reserved`: the rank of the Person who
 * offers it, with `bought` once they have it.
 */
export const demoSurprises: Array<{
  list: number
  author: number
  managed?: boolean
  title: string
  price?: number
  note?: string
  url?: string
  image?: string
  reserved?: number
  bought?: boolean
}> = [
  {
    list: 0,
    author: 1,
    title: 'Un week-end à la mer',
    note: 'Une idée à partager à plusieurs, au printemps.',
    price: 24000,
    reserved: 2,
  },
  { list: 0, author: 2, title: 'Un cours de céramique', price: 6000 },
  {
    list: 3,
    author: 0,
    title: 'Un jeu coopératif',
    note: 'Pour les dimanches de pluie.',
    url: 'https://exemple.test/jeu',
    price: 3200,
    image: 'jeu',
  },
  {
    list: 5,
    author: 1,
    title: 'Un appareil photo pour les voyages',
    price: 11000,
    image: 'appareil',
    reserved: 0,
    bought: true,
  },
  { list: 5, author: 0, managed: true, title: 'Une boîte de thés à découvrir', price: 1900 },
  { list: 6, author: 2, title: 'Une paire de gants', image: 'echarpe', reserved: 2 },
  { list: 6, author: 0, title: 'Un livre d’images à lire à deux', price: 1500 },
]
