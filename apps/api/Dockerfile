# Se construye desde la raíz del monorepo:  docker build -f apps/api/Dockerfile .
FROM node:22-slim AS build
WORKDIR /repo
RUN corepack enable
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm install --frozen-lockfile --filter @juguemos/api... \
 && pnpm --filter @juguemos/shared build \
 && pnpm --filter @juguemos/api build \
 && pnpm deploy --filter @juguemos/api --prod --legacy /out

FROM gcr.io/distroless/nodejs22-debian12
WORKDIR /app
COPY --from=build /out/node_modules node_modules
COPY --from=build /out/dist dist
# Migraciones: se ejecutan como Cloud Run Job con la misma imagen (args: db/src/migrate.mjs)
COPY packages/db/src db/src
COPY packages/db/migrations db/migrations
COPY packages/db/seeds db/seeds
ENV NODE_ENV=production PORT=8080
USER nonroot
EXPOSE 8080
CMD ["dist/main.js"]
