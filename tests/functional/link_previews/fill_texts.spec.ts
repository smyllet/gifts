import { test } from '@japa/runner'
import { fillReport } from '../../../inertia/composables/fill_report.js'
import { titleOfLink } from '../../../inertia/composables/link_title.js'
import { emptyFields, emptyOnes } from '../../../inertia/composables/wish_fields.js'
import messages from '../../../resources/lang/fr/wishes.json' with { type: 'json' }

test.group('Texts of a filled form', () => {
  test('The address alone gives a title, or none: {link}')
    .with([
      {
        link: 'https://www.amazon.fr/Antoine-de-Saint-Exupery-Le-Petit-Prince/dp/2070612759/ref=sr_1_1?k=petit-prince',
        title: 'Antoine de Saint Exupery Le Petit Prince',
      },
      {
        link: 'https://boutique.test/a1003286/Une-theiere-en-fonte',
        title: 'Une theiere en fonte',
      },
      { link: 'boutique.test/theiere-en-fonte/a1003286/w-4', title: 'Theiere en fonte' },
      { link: 'https://boutique.test/cuisine-et-table/theiere-noire.html', title: 'Theiere noire' },
      { link: 'https://boutique.test/theiere_noire-p-1234567.php', title: 'Theiere noire' },
      { link: 'https://boutique.test/1234567-th%C3%A9i%C3%A8re-noire', title: 'Théière noire' },
      { link: 'https://boutique.test/console-de-salon-5', title: 'Console de salon 5' },
      { link: 'https://192.168.1.1/theiere-noire', title: 'Theiere noire' },
      { link: 'http://boutique.test/theiere-noire', title: 'Theiere noire' },
      { link: 'https://boutique.test/fr-fr/product/theiere', title: '' },
      { link: 'https://boutique.test/dp/B0ABCD1234', title: '' },
      { link: 'https://boutique.test/fiche-produit/1234567', title: '' },
      { link: 'https://boutique.test/0198c0de-abcd-7abc-8abc-abcdefabcdef', title: '' },
      {
        link: 'https://boutique.test/lampe-noire-0198c0de-abcd-7abc-8abc-abcdefabcdef',
        title: 'Lampe noire',
      },
      {
        link: 'https://boutique.test/0198c0de-abcd-7abc-8abc-abcdefabcdef-lampe-noire',
        title: 'Lampe noire',
      },
      {
        link: 'https://boutique.test/lampe-noire0198c0de-abcd-7abc-8abc-abcdefabcdef',
        title: 'Lampe noire',
      },
      {
        link: 'https://boutique.test/lampe-noire-p-0198C0DE-ABCD-7ABC-8ABC-ABCDEFABCDEF.html',
        title: 'Lampe noire',
      },
      { link: 'https://boutique.test/lampe-0198c0de-abcd-7abc-8abc-abcdefabcdef', title: '' },
      { link: 'https://boutique.test/?titre=theiere-noire#theiere-noire', title: '' },
      { link: 'https://theiere-noire.test/', title: '' },
      { link: 'https://boutique.test/%E0%A4%A-theiere-noire', title: '' },
      { link: 'https://boutique.test/theiere-%00-noire', title: '' },
      { link: 'https://', title: '' },
      { link: '', title: '' },
    ])
    .run(({ assert }, { link, title }) => {
      assert.equal(titleOfLink(link), title)
    })

  test('What was added and what was not found is said, and nothing else: {text}')
    .with([
      { before: 'title price image', after: '', text: 'Titre, prix et photo ajoutés.' },
      {
        before: 'title price image',
        after: 'price',
        text: 'Titre et photo ajoutés. Prix non trouvé.',
      },
      {
        before: 'title price image',
        after: 'price image',
        text: 'Titre ajouté. Prix et photo non trouvés.',
      },
      { before: 'price image', after: 'price', text: 'Photo ajoutée. Prix non trouvé.' },
      { before: 'price image', after: 'image', text: 'Prix ajouté. Photo non trouvée.' },
      { before: 'price', after: 'price', text: 'Prix non trouvé.' },
      { before: '', after: '', text: 'Aucun champ vide à remplir.' },
    ])
    .run(({ assert }, { before, after, text }) => {
      const names = (list: string) =>
        list.split(' ').filter(Boolean) as ReturnType<typeof emptyOnes>
      assert.equal(fillReport(names(before), names(after), 'Titre', messages), text)
    })

  test('The empty fields are named, that of a Variant included', ({ assert }) => {
    const image = { id: 'mine', url: '/images/mine/400' }
    assert.deepEqual(emptyOnes({ ...emptyFields(), name: ' ' }, 'name'), [
      'title',
      'price',
      'image',
    ])
    assert.deepEqual(emptyOnes({ url: '', price: '12', image, title: 'Théière' }, 'title'), [])
  })
})
