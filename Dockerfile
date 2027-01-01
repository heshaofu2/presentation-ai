FROM node:24-bookworm-slim AS base

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl libexpat1 \
    && rm -rf /var/lib/apt/lists/*

FROM base AS source

RUN corepack enable pnpm

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
COPY patches ./patches

# Prisma reads a URL when generating the client, without connecting to it.
RUN DATABASE_URL=postgresql://localhost/presentation_ai pnpm install --frozen-lockfile

COPY . .

FROM source AS release-build

RUN node --test tests/*.test.mjs \
    && SKIP_ENV_VALIDATION=1 NEXT_TELEMETRY_DISABLED=1 pnpm build \
    && if [ -d public ]; then cp -a public .next/standalone/public; fi

FROM base AS production

ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000

COPY --from=release-build --chown=node:node /app/.next/standalone ./
COPY --from=release-build --chown=node:node /app/build/copilot.mjs /app/build/plugin.mjs ./build/
COPY --from=release-build --chown=node:node /app/.next/static ./.next/static

COPY --from=release-build --chown=node:node /app/prisma/maintenance ./prisma/maintenance
COPY --from=release-build --chown=node:node /app/prisma/release ./prisma/release
COPY --from=release-build --chown=node:node /app/scripts/release-*.mjs ./scripts/
COPY --from=release-build --chown=node:node /app/src/server/password.js ./src/server/password.js
COPY --from=release-build --chown=node:node /app/scripts/presentation-history.sh ./scripts/presentation-history.sh
COPY --from=release-build --chown=node:node /app/scripts/account.mjs ./scripts/account.mjs

USER node
EXPOSE 3000
CMD ["node", "server.js"]

FROM source AS development

EXPOSE 3000
CMD ["pnpm", "dev", "--hostname", "0.0.0.0"]
