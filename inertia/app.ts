import './css/app.css'
import { client } from '~/client'
import { createInertiaApp, router } from '@inertiajs/vue3'
import { TuyauProvider } from '@adonisjs/inertia/vue'
import { createApp, createSSRApp, type DefineComponent, h } from 'vue'
import { resolvePageComponent } from '@adonisjs/inertia/helpers'
import { admitPage, reportPage } from '~/account_history'
import { endSharedView, shownEntry } from '~/shared_view'

// Refused by some private windows: the application works without it.
if (import.meta.env.PROD) navigator.serviceWorker?.register('/sw.js').catch(() => {})

if (document.querySelector('meta[name=clear-guest-history]')) {
  router.clearHistory()
  // The missing page is the same for all: the browser alone knows what this address showed it. A
  // missing picture says nothing of its link.
  if (/^\/p\/[^/]+\/?$/.test(location.pathname))
    endSharedView(location.pathname.replace(/\/$/, ''), shownEntry())
} else {
  createInertiaApp({
    progress: false,
    resolve: async (name, page) => {
      const component = await resolvePageComponent(
        `./pages/${name}.vue`,
        import.meta.glob<DefineComponent>('./pages/**/*.vue')
      )
      // Last, because the session can change while the component loads.
      await admitPage(page!)
      return component
    },
    setup({ el, App, props, plugin }) {
      const create = el.hasChildNodes() ? createSSRApp : createApp
      const app = () => h(App, { ...props, ...reportPage })
      create({ render: () => h(TuyauProvider, { client }, { default: app }) })
        .use(plugin)
        .mount(el)
    },
  }).then(() => {
    // The first page's data would stay in the HTML after a sign-out.
    document.querySelector('script[data-page="app"]')?.remove()
  })
}
