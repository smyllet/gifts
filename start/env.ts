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
  TRUSTED_PROXIES: Env.schema.string.optional(),
  STORAGE_PATH: Env.schema.string.optional(),

  SESSION_DRIVER: Env.schema.enum.optional(['cookie', 'memory', 'database'] as const),
})

const appUrlRaw = env.get('APP_URL')
let parsedAppUrl: URL
try {
  parsedAppUrl = new URL(appUrlRaw)
} catch {
  throw new Error('Invalid environment variable APP_URL: must be a valid URL')
}

if (parsedAppUrl.protocol !== 'https:' && parsedAppUrl.protocol !== 'http:') {
  throw new Error('Invalid environment variable APP_URL: protocol must be http:// or https://')
}

const nodeEnv = env.get('NODE_ENV')
if (nodeEnv === 'production' && parsedAppUrl.protocol !== 'https:') {
  throw new Error('Invalid environment variable APP_URL: production requires an https:// origin')
}

if (parsedAppUrl.protocol === 'http:' && parsedAppUrl.hostname !== 'localhost') {
  throw new Error('Invalid environment variable APP_URL: http:// is only supported on localhost')
}

if (parsedAppUrl.origin === 'null' || appUrlRaw !== parsedAppUrl.origin) {
  throw new Error(
    'Invalid environment variable APP_URL: must be a bare origin without credentials, path, query, hash, or whitespace'
  )
}

export default env
