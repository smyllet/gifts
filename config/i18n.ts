import { defineConfig, formatters, loaders } from '@adonisjs/i18n'

export default defineConfig({
  defaultLocale: 'fr',
  supportedLocales: ['fr'],
  formatter: formatters.icu(),
  loaders: [loaders.fs({ location: 'resources/lang' })],
})
