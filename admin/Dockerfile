FROM node:22-alpine AS builder

WORKDIR /app

# pnpm comes from npm (not corepack, which Node 25+ no longer ships), at the
# version the root package.json pins in packageManager
RUN npm install -g pnpm@10.19.0

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY admin/package.json ./admin/
RUN pnpm install --frozen-lockfile --filter admin

COPY admin ./admin
RUN pnpm --filter admin run build

FROM node:22-alpine

WORKDIR /app

RUN npm install -g pnpm@10.19.0

COPY --from=builder /app/admin/package.json ./admin/
COPY --from=builder /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml ./

RUN pnpm install --prod --frozen-lockfile --filter admin

COPY --from=builder /app/admin/build ./admin/build

WORKDIR /app/admin

ENV NODE_ENV=production
ENV PORT=3000
ENV PROTOCOL_HEADER=x-forwarded-proto
ENV HOST_HEADER=x-forwarded-host

EXPOSE 3000

CMD ["node", "./build/index.js"]
