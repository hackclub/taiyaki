FROM node:26.15.1-alpine AS base
# Node 26 dropped corepack, so install the pnpm pinned in package.json directly.
RUN npm install -g pnpm@10.19.0

# Installed from the root lockfile, like the other three services: the gateway
# is the internet-facing one, so it gets the same pinned versions, security
# overrides and minimumReleaseAge (pnpm-workspace.yaml) as everything else.
FROM base AS builder
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY gateway/package.json ./gateway/
RUN pnpm install --frozen-lockfile --filter gateway
COPY gateway/src ./gateway/src
COPY gateway/tsconfig.json ./gateway/
RUN pnpm --filter gateway run build

FROM base AS deps
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY gateway/package.json ./gateway/
RUN pnpm install --frozen-lockfile --filter gateway --prod

FROM base AS runner
WORKDIR /app/gateway
ENV NODE_ENV=production
ENV PORT=3000
ENV USER_SERVICE_URL=http://unified-service:3002
ENV MAIL_SERVICE_URL=http://unified-service:3002
ENV UI_SERVICE_URL=http://lark-ui:5173

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 expressapp

# gateway/node_modules is symlinks into /app/node_modules/.pnpm, so both go.
COPY --from=deps --chown=expressapp:nodejs /app/node_modules /app/node_modules
COPY --from=deps --chown=expressapp:nodejs /app/gateway/node_modules ./node_modules
COPY --from=builder --chown=expressapp:nodejs /app/gateway/dist ./dist
COPY --from=builder --chown=expressapp:nodejs /app/gateway/package.json ./package.json

USER expressapp

EXPOSE 3000

CMD ["node", "dist/main.js"]
