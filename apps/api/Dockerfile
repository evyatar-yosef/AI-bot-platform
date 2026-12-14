# ============================================
# Stage 1: Build TypeScript & Prisma Client
# ============================================
FROM node:22-alpine AS builder

RUN apk add --no-cache openssl
WORKDIR /app

# Copy workspace manifests first for optimal Docker layer caching
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

RUN npm ci --workspace=@ai-bot/shared --workspace=@ai-bot/api

# Copy source code and Prisma schema
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

RUN npm run prisma:generate --workspace=@ai-bot/api \
 && npm run build --workspace=@ai-bot/shared \
 && npm run build --workspace=@ai-bot/api

# ============================================
# Stage 2: Minimal Production Runtime (Node 22 LTS)
# ============================================
FROM node:22-alpine AS runner

RUN apk add --no-cache openssl
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000

COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

RUN npm ci --omit=dev --workspace=@ai-bot/shared --workspace=@ai-bot/api \
 && npm cache clean --force

# Copy compiled artifacts, Prisma CLI (for migrate deploy), and generated Prisma Client
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY --from=builder /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder /app/node_modules/@prisma/engines ./node_modules/@prisma/engines

# Run as non-root user for container security
USER node

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:4000/health || exit 1

# Apply pending Prisma migrations safely before starting the HTTP server
CMD ["sh", "-c", "node node_modules/prisma/build/index.js migrate deploy --schema=apps/api/prisma/schema.prisma && exec node apps/api/dist/server.js"]
