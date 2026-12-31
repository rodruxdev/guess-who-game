# From the root of the repository: docker build -f apps/web/Dockerfile .
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
RUN npm ci --ignore-scripts --workspace=@whox-that/web --include-workspace-root
COPY packages/core packages/core
COPY apps/web apps/web
# Where people can write to the owner. Everybody sees it in the pages about privacy and for parents.
ARG VITE_CONTACT_EMAIL
RUN npx vite build apps/web

FROM nginx/nginx-unprivileged:1.30-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html/guess-who-game
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --start-interval=500ms \
  CMD ["wget", "-q", "--spider", "http://127.0.0.1:8080/guess-who-game/"]
