FROM node:22-alpine AS builder

WORKDIR /app

# pnpm comes from npm (not corepack, which Node 25+ no longer ships), at the
# version the root package.json pins in packageManager
RUN npm install -g pnpm@10.19.0

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY frontend/package.json ./frontend/
RUN pnpm install --frozen-lockfile --filter frontend

COPY frontend ./frontend
# SvelteKit 3's adapter-node reads the public origin at build time
# (paths.origin in vite.config.ts) instead of from ORIGIN at runtime.
ARG ORIGIN=https://taiyaki.hackclub.com
RUN ORIGIN=$ORIGIN pnpm --filter frontend run build

FROM node:22-alpine

WORKDIR /app

RUN npm install -g pnpm@10.19.0

COPY --from=builder /app/frontend/package.json ./frontend/
COPY --from=builder /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml ./

RUN pnpm install --prod --frozen-lockfile --filter frontend

COPY --from=builder /app/frontend/build ./frontend/build

WORKDIR /app/frontend

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["node", "./build/index.js"]
