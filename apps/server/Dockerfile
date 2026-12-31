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
RUN mkdir /data

FROM manifests AS packages
# Better Auth accepts many tools that we only use for development, such as Vitest. The last option leaves them out.
RUN npm ci --ignore-scripts --omit=dev --workspace=@whox-that/server --legacy-peer-deps

# Only Node and what it needs. Without a shell or npm, an attacker who got in would have no tools.
FROM gcr.io/distroless/nodejs24-debian13:nonroot
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=packages /app/node_modules node_modules
COPY --from=build /app/apps/server/package.json apps/server/
COPY --from=build /app/apps/server/dist apps/server/dist
# What creates the tables.
COPY --from=build /app/apps/server/migrations apps/server/migrations
# For a volume with SQLite. A new volume gets the owner of this folder, and the user of this image isn't root.
COPY --from=build --chown=nonroot:nonroot /data /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --start-interval=500ms \
  CMD ["/nodejs/bin/node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/health`).then(({ ok }) => process.exit(ok ? 0 : 1), () => process.exit(1))"]
# The image already runs this with Node, which receives the signal to stop. Alone, Node would let its objects use 259 MB,
# more than the whole container has. The README says how much memory the server needs.
CMD ["--max-old-space-size=128", "apps/server/dist/main.js"]
