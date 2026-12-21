import { isAbsolute } from 'node:path'
import app from '@adonisjs/core/services/app'
import { defineConfig, services } from '@adonisjs/drive'
import env from '#start/env'

const storagePath = env.get('STORAGE_PATH', 'storage')

const driveConfig = defineConfig({
  default: 'fs',
  services: {
    fs: services.fs({
      location: isAbsolute(storagePath) ? storagePath : app.makePath(storagePath),
      // Files are only served by the routes that check who reads them.
      serveFiles: false,
      visibility: 'private',
    }),
  },
})

export default driveConfig

declare module '@adonisjs/drive/types' {
  export interface DriveDisks extends InferDriveDisks<typeof driveConfig> {}
}
