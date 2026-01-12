# ===== Base =====
FROM node:20-slim AS base
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
  ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN corepack enable && corepack prepare pnpm@10.26.1 --activate \
  && mkdir -p /pnpm/store /pnpm \
  && pnpm config set store-dir /pnpm/store \
  && pnpm config set global-bin-dir /pnpm \
  && pnpm add -g turbo@2.7.2 \
  && pnpm -v && turbo --version

# ===== Prune (create /app/out) =====
FROM base AS pruner
COPY . .
# pruned monorepo 생성 (out/json, out/full, out/pnpm-lock.yaml)
RUN turbo prune --scope=@hohoshin/gong-gong-rent-mcp --docker

# ===== Deps cache (fetch only, using pruned lock) =====
FROM base AS deps
# 설치 단계 캐시 최적화: out/json + pruned lockfile만 먼저 복사
COPY --from=pruner /app/out/json/ ./
COPY --from=pruner /app/out/pnpm-lock.yaml ./pnpm-lock.yaml

RUN pnpm fetch

# ===== Builder (dev deps 포함해서 빌드) =====
FROM base AS builder
COPY --from=deps /pnpm/store /pnpm/store
COPY --from=pruner /app/out/full/ ./
COPY --from=pruner /app/out/pnpm-lock.yaml ./pnpm-lock.yaml

# offline + frozen 설치
RUN pnpm install --frozen-lockfile --offline

# gong-gong-rent-mcp 빌드
RUN turbo run build --filter=@hohoshin/gong-gong-rent-mcp... --log-order=stream --output-logs=full

# ===== Prod deps only (런타임용 node_modules 만들기) =====
FROM base AS prod-deps
COPY --from=deps /pnpm/store /pnpm/store
COPY --from=pruner /app/out/full/ ./
COPY --from=pruner /app/out/pnpm-lock.yaml ./pnpm-lock.yaml

# prod 의존성만 설치 (빌드는 안 함)
RUN pnpm install --frozen-lockfile --offline --prod

# ===== Runtime =====
FROM node:20-slim AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN useradd -m -u 1001 gonggongrent

# prod-deps로부터 pruned repo + prod node_modules 복사
COPY --from=prod-deps --chown=gonggongrent:gonggongrent /app/ ./

# builder에서 만들어진 dist만 덮어쓰기 (빌드 산출물)
COPY --from=builder --chown=gonggongrent:gonggongrent /app/apps/gong-gong-rent-mcp/dist /app/apps/gong-gong-rent-mcp/dist

USER gonggongrent

EXPOSE 3004

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3004/health', (res) => process.exit(res.statusCode === 200 ? 0 : 1))"

# dist 위치에 맞춰 실행 경로 변경
CMD ["node", "apps/gong-gong-rent-mcp/dist/index.js"]
