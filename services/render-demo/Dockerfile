FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* && npm install -g pnpm@10
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY apps ./apps
COPY libs ./libs
COPY nest-cli.json tsconfig*.json prisma7.config.ts ./
COPY render-demo/prepare.cjs render-demo/*.txt ./render-demo/
# Prisma loads its config while generating types. No live connection or real credentials required.
RUN DATABASE_URL=postgresql://local:local@localhost:5432/local DIRECT_URL=postgresql://local:local@localhost:5432/local pnpm exec prisma generate --config prisma7.config.ts
RUN touch .demo-build && node render-demo/prepare.cjs && rm .demo-build && pnpm exec nest build api-gateway && test -s dist/apps/api-gateway/main.js
ENV NODE_ENV=production MATCH_DEMO_ENABLED=false
USER node
CMD ["node","--max-old-space-size=300","dist/apps/api-gateway/main.js"]
