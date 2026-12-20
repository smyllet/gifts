# syntax=docker/dockerfile:1

FROM node:26-alpine@sha256:01355dab29982267565decbea1a3aa4a033dc5ab3452ad4df1fe412562b4bbbf AS builder

RUN apk add --no-cache python3 make g++ \
  && npm install -g pnpm@12.26.0

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY ace.js adonisrc.ts tsconfig.json vite.config.ts ./
COPY .adonisjs ./.adonisjs
COPY app ./app
COPY bin/console.ts bin/server.ts ./bin/
COPY commands ./commands
COPY config ./config
COPY database/migrations ./database/migrations
COPY database/schema_rules.ts ./database/
COPY inertia ./inertia
COPY resources ./resources
COPY public ./public
COPY start ./start

RUN NODE_ENV=production \
  APP_KEY=build_time_placeholder_key_32_characters_min \
  APP_URL=https://build.example.invalid \
  sh -c 'node ace codegen && pnpm build'

WORKDIR /app/build
COPY pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile

FROM node:26-alpine@sha256:01355dab29982267565decbea1a3aa4a033dc5ab3452ad4df1fe412562b4bbbf AS runner

WORKDIR /app

COPY --from=builder --chown=root:root /app/build ./
COPY --chown=root:root docker/entrypoint.sh /usr/local/bin/entrypoint.sh

RUN chmod 755 /usr/local/bin/entrypoint.sh \
  && mkdir -p /app/storage \
  && chown node:node /app/storage

ENV NODE_ENV=production \
  TZ=UTC \
  HOST=0.0.0.0 \
  PORT=3333 \
  LOG_LEVEL=info \
  APP_NAME=Gifts \
  APP_TIMEZONE=Europe/Paris \
  STORAGE_PATH=/app/storage \
  SESSION_DRIVER=cookie

USER node

EXPOSE 3333

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3333) + '/health/live').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
