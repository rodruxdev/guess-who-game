# From the root of the repository: docker build -f apps/server/Dockerfile .
FROM node:24-slim AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/

FROM manifests AS build
RUN npm ci --ignore-scripts --workspace=@whox-that/server
COPY packages/core packages/core
COPY apps/server apps/server
RUN npx vite build apps/server

FROM manifests AS packages
RUN npm ci --ignore-scripts --omit=dev --workspace=@whox-that/server

FROM node:24-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=packages /app/node_modules node_modules
COPY --from=build /app/apps/server/package.json apps/server/
COPY --from=build /app/apps/server/dist apps/server/dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --start-interval=500ms \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/health`).then(({ ok }) => process.exit(ok ? 0 : 1), () => process.exit(1))"]
# Without npm, so that Node receives the signal to stop.
CMD ["node", "apps/server/dist/main.js"]
