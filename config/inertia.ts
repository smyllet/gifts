import { defineConfig } from '@adonisjs/inertia'

const inertiaConfig = defineConfig({
  encryptHistory: true,
  ssr: {
    enabled: true,
    entrypoint: 'inertia/ssr.ts',
  },
})

export default inertiaConfig
