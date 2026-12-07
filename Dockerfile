# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS base

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.6.1 --activate

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/facilitator/package.json ./packages/facilitator/
COPY packages/merchant-api/package.json ./packages/merchant-api/
COPY packages/agent-harness/package.json ./packages/agent-harness/
COPY apps/web/package.json ./apps/web/

RUN pnpm install --frozen-lockfile

COPY packages ./packages
COPY apps ./apps
COPY scripts/docker-entrypoint.sh ./scripts/docker-entrypoint.sh

ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_PUBLIC_FACILITATOR_URL=/api/facilitator
ENV NEXT_PUBLIC_MERCHANT_URL=/api/merchant
ENV NEXT_PUBLIC_AGENT_URL=/api/agent

RUN pnpm -r build && chmod +x /app/scripts/docker-entrypoint.sh && mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=3000
ENV FACILITATOR_PORT=4020
ENV MERCHANT_PORT=4021
ENV AGENT_PORT=4022
ENV AUDIT_DB_PATH=/app/data/countersign.db

EXPOSE 3000

ENTRYPOINT ["/app/scripts/docker-entrypoint.sh"]
