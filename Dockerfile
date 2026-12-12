FROM node:24-bookworm-slim AS base
WORKDIR /srv
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/

FROM base AS build
RUN npm ci --no-audit --no-fund
COPY apps apps
RUN npm run build

FROM build AS migrate
USER node
CMD ["npm", "run", "db"]

FROM base AS api
ENV NODE_ENV=production HOST=0.0.0.0
RUN npm ci --omit=dev --workspace=backend --no-audit --no-fund
COPY --from=build /srv/node_modules/.prisma /srv/node_modules/.prisma
COPY --from=build /srv/apps/backend/dist apps/backend/dist
USER node
EXPOSE 3000
CMD ["node", "apps/backend/dist/main.js"]

FROM caddy:2-alpine AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /srv/apps/frontend/dist /srv/public
