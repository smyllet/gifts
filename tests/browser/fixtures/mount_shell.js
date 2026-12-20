import { TuyauProvider } from '@adonisjs/inertia/vue'
import { client } from '../../../inertia/client.ts'
import { Gift, House, List, User } from 'lucide-vue-next'
import { createApp, h } from 'vue'
import AppLayout from '../../../inertia/layouts/app_layout.vue'

export function mountShell(labels) {
  const root = document.createElement('div')
  document.body.replaceChildren(root)
  const icons = [House, List, Gift, User]
  const items = labels.map((label, index) => ({
    href: `/#item-${index}`,
    label,
    icon: icons[index],
    current: index === 0,
  }))
  createApp({
    render: () =>
      h(
        TuyauProvider,
        { client },
        {
          default: () =>
            h(
              AppLayout,
              {
                title: labels[0],
                items,
                navigationLabel: 'Navigation',
                skipLabel: 'Aller au contenu',
              },
              { default: () => h('p', labels[0]) }
            ),
        }
      ),
  }).mount(root)
}
