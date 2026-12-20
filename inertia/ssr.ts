import { client } from '~/client'
import { createInertiaApp } from '@inertiajs/vue3'
import { TuyauProvider } from '@adonisjs/inertia/vue'
import { renderToString } from '@vue/server-renderer'
import { createSSRApp, h, type DefineComponent } from 'vue'
import { resolvePageComponent } from '@adonisjs/inertia/helpers'

export default async function render(page: any) {
  const errors: unknown[] = []
  const rendered = await createInertiaApp({
    page,
    render: renderToString,
    resolve: (name) => {
      return resolvePageComponent(
        `./pages/${name}.vue`,
        import.meta.glob<DefineComponent>('./pages/**/*.vue', { eager: true })
      )
    },
    setup: ({ App, props, plugin }) => {
      const app = createSSRApp({
        render: () => h(TuyauProvider, { client }, { default: () => h(App, props) }),
      }).use(plugin)
      // Throw after rendering. Throwing inside Vue's handler can reject the
      // detached promise Vue uses to observe async component errors.
      app.config.errorHandler = (error) => {
        errors.push(error)
      }
      return app
    },
  })
  if (errors.length) throw errors[0]
  return rendered
}
