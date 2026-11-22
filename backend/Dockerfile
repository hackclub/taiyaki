FROM node:22-alpine AS base
# pnpm comes from npm (not corepack, which Node 25+ no longer ships), at the
# version the root package.json pins in packageManager
RUN npm install -g pnpm@10.19.0

FROM base AS builder
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY backend/package.json ./backend/
RUN pnpm install --frozen-lockfile --filter backend
COPY backend/prisma ./backend/prisma
COPY backend/prisma.config.ts ./backend/prisma.config.ts
# prisma.config.ts requires DATABASE_URL, but generate never connects: any URL will do.
RUN DATABASE_URL=postgresql://build@localhost/build pnpm --filter backend exec prisma generate
COPY backend/src ./backend/src
COPY backend/tsconfig*.json ./backend/
COPY backend/nest-cli.json ./backend/
RUN pnpm --filter backend run build

FROM base AS deps
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY backend/package.json ./backend/
RUN pnpm install --frozen-lockfile --filter backend --prod
COPY --from=builder /app/backend/generated ./backend/generated

FROM base AS runner
WORKDIR /app/backend
ENV NODE_ENV=production

COPY --from=deps /app/node_modules /app/node_modules
COPY --from=deps /app/backend/node_modules ./node_modules
COPY --from=builder /app/backend/dist ./dist
COPY --from=builder /app/backend/package.json ./package.json
COPY --from=builder /app/backend/prisma ./prisma
COPY --from=builder /app/backend/prisma.config.ts ./prisma.config.ts

EXPOSE 3002

CMD ["sh", "-c", "if [ \"$RUN_MIGRATIONS\" = \"true\" ]; then npx prisma migrate deploy; fi && node dist/main"]
