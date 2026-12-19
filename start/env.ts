import { Env } from '@adonisjs/core/env'

const env = await Env.create(new URL('../', import.meta.url), {
  NODE_ENV: Env.schema.enum(['development', 'production', 'test'] as const),
  PORT: Env.schema.number.optional(),
  HOST: Env.schema.string.optional({ format: 'host' }),
  LOG_LEVEL: Env.schema.string.optional(),

  APP_KEY: Env.schema.secret(),
  APP_URL: Env.schema.string(),
  APP_NAME: Env.schema.string.optional(),
  APP_TIMEZONE: Env.schema.string.optional(),
  STORAGE_PATH: Env.schema.string.optional(),

  SESSION_DRIVER: Env.schema.enum.optional(['cookie', 'memory', 'database'] as const),
})

const appUrlRaw = env.get('APP_URL')
let parsedAppUrl: URL
try {
  parsedAppUrl = new URL(appUrlRaw)
} catch {
  throw new Error(`Invalid environment variable APP_URL: "${appUrlRaw}" is not a valid URL`)
}

if (
  parsedAppUrl.username !== '' ||
  parsedAppUrl.password !== '' ||
  appUrlRaw.endsWith('/') ||
  parsedAppUrl.pathname !== '/' ||
  parsedAppUrl.search !== '' ||
  parsedAppUrl.hash !== ''
) {
  throw new Error(
    `Invalid environment variable APP_URL: must be an origin without credentials, path, query, or hash (received "${appUrlRaw}")`
  )
}

const nodeEnv = env.get('NODE_ENV')
if (nodeEnv === 'production' && parsedAppUrl.protocol !== 'https:') {
  throw new Error(
    `Invalid environment variable APP_URL: production requires an https:// URL (received "${appUrlRaw}")`
  )
}

if (parsedAppUrl.protocol !== 'https:' && parsedAppUrl.protocol !== 'http:') {
  throw new Error(
    `Invalid environment variable APP_URL: unsupported protocol "${parsedAppUrl.protocol}"`
  )
}

export default env
