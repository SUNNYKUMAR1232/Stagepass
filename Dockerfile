FROM node:24-bookworm-slim AS base
WORKDIR /srv
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/

FROM base AS build
RUN npm ci --no-audit --no-fund
COPY apps apps
COPY deploy/start.cjs deploy/start.cjs
RUN npm run build

FROM build AS migrate
USER node
CMD ["npm", "run", "db"]

FROM base AS production-deps
RUN npm ci --omit=dev --workspace=backend --no-audit --no-fund

FROM debian:bookworm-slim AS api
RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends openssl ca-certificates libstdc++6 && rm -rf /var/lib/apt/lists/*
WORKDIR /srv
ENV NODE_ENV=production HOST=0.0.0.0
COPY --from=base /usr/local/bin/node /usr/local/bin/node
COPY --from=production-deps /srv/node_modules /srv/node_modules
COPY --from=build /srv/node_modules/.prisma /srv/node_modules/.prisma
COPY --from=build /srv/apps/backend/dist apps/backend/dist
USER 1000:1000
EXPOSE 3000
CMD ["node", "apps/backend/dist/main.js"]

# Rebuild Caddy with patched transitive dependencies until the official image includes them.
FROM golang:1-alpine AS proxy-build
WORKDIR /proxy
RUN go mod init stagepass/proxy && \
    go get github.com/caddyserver/caddy/v2/cmd/caddy@v2.11.9 github.com/klauspost/compress@v1.20.2 golang.org/x/net@v0.62.0 && \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /caddy github.com/caddyserver/caddy/v2/cmd/caddy

FROM caddy:2-alpine AS web
RUN apk upgrade --no-cache
COPY --from=proxy-build /caddy /usr/bin/caddy
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /srv/apps/frontend/dist /srv/public

# Keep NanoVercel's single-container image as the default build.
FROM api AS runtime
ENV SERVE_WEB=1
COPY --from=build /srv/apps/frontend/dist apps/frontend/dist
COPY --from=build /srv/deploy/start.cjs deploy/start.cjs
CMD ["node", "deploy/start.cjs"]
