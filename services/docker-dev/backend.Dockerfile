FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* && npm install -g pnpm@10
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# Prisma loads its config while generating types. No live connection or real credentials required.
RUN DATABASE_URL=postgresql://local:local@localhost:5432/local DIRECT_URL=postgresql://local:local@localhost:5432/local pnpm exec prisma generate --config prisma7.config.ts
RUN set -eu; for app in auth-service match-service simulator-service realtime-service prediction-service chat-service ai-service api-gateway; do \
    pnpm exec nest build "$app"; \
    mkdir -p "/app/built/$app"; \
    cp -a "dist/apps/$app/." "/app/built/$app/"; \
    test -s "built/$app/main.js"; \
    done
USER node
