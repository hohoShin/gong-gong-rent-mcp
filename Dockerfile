# ===== Base =====
FROM node:20-slim AS base
WORKDIR /app
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.26.1 --activate

# ===== Builder (install all deps + build) =====
FROM base AS builder
COPY package.json pnpm-lock.yaml* ./
RUN pnpm install --no-frozen-lockfile
COPY . .
RUN pnpm build

# ===== Prod deps only =====
FROM base AS prod-deps
COPY package.json pnpm-lock.yaml* ./
RUN pnpm install --no-frozen-lockfile --prod

# ===== Runtime =====
FROM node:20-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN useradd -m -u 1001 appuser
COPY --from=prod-deps --chown=appuser:appuser /app/node_modules ./node_modules
COPY --from=builder --chown=appuser:appuser /app/dist ./dist
COPY --chown=appuser:appuser package.json ./
USER appuser

EXPOSE 3004

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3004/health', (res) => process.exit(res.statusCode === 200 ? 0 : 1))"

CMD ["node", "dist/index.js"]
