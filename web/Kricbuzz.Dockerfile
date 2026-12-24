FROM node:22-bookworm-slim

WORKDIR /app

RUN npm install -g pnpm@10

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

RUN pnpm install --frozen-lockfile

COPY app ./app
COPY public ./public
COPY next.config.mjs tsconfig.json ./

RUN chown -R node:node /app

USER node

EXPOSE 3000

CMD ["pnpm", "dev", "--hostname", "0.0.0.0"]
