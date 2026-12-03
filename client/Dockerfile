# Build from the repository root:  docker build -f client/Dockerfile -t saltstone-client .
FROM node:22-alpine AS build
WORKDIR /app/client

# the canvas stub is referenced by package.json overrides, so it must exist before npm ci
COPY client/package.json client/package-lock.json ./
COPY client/stubs stubs
RUN npm ci --no-audit --no-fund

COPY client/ ./
RUN npm run build

FROM nginx:1.27-alpine
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/client/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
