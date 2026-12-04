# syntax=docker/dockerfile:1.7
# LENS API: production image.
#   docker build -t lens-api .
#   docker run --env-file .env.production -p 4000:4000 lens-api
# The container applies migrations on start (RUN_MIGRATIONS=false to skip).
# The same image runs one-off tasks:
#   docker run --rm --env-file .env.production lens-api node dist/scripts/migrate.js

ARG NODE_VERSION=24-alpine

FROM node:${NODE_VERSION} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

FROM deps AS build
COPY . .
RUN npm run build

FROM node:${NODE_VERSION} AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --ignore-scripts

FROM node:${NODE_VERSION} AS runner
RUN apk add --no-cache tini
ENV NODE_ENV=production \
    PORT=4000
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
COPY --chown=node:node src/db/migrations ./src/db/migrations
COPY --chown=node:node --chmod=755 docker-entrypoint.sh ./
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/sbin/tini", "--"]
# Migrates, optionally seeds, then starts the server (see docker-entrypoint.sh).
CMD ["./docker-entrypoint.sh"]
