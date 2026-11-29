# syntax=docker/dockerfile:1

# ---------- Afhængigheder ----------
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# Alle native pakker (better-sqlite3, sharp, esbuild, SWC) leveres med færdige binære filer til
# linux x64/arm64, så der er ikke brug for install-scripts eller en compiler i imaget.
RUN npm ci --ignore-scripts

# ---------- Byg ----------
FROM deps AS build
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
# Efter bygget fjernes alt, der kun bruges til at bygge (dev-pakker, bygge-cache og SWC-compileren).
RUN npm run build \
    && npm prune --omit=dev --ignore-scripts \
    && rm -rf .next/cache node_modules/@next/swc-*

# ---------- Kørsel ----------
FROM node:22-bookworm-slim AS run
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    DATA_DIR=/data \
    BACKUP_DIR=/backups \
    TZ=Europe/Copenhagen \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/assets ./assets
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/src ./src
COPY --from=build /app/package.json /app/next.config.mjs /app/tsconfig.json ./
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
    && mkdir -p /data /backups \
    && chown node:node /data /backups

VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Entrypointet sørger for, at datamappen kan skrives, og kører derefter appen som den upriviligerede bruger "node".
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node_modules/.bin/next", "start"]
