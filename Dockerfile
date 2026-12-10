# syntax=docker/dockerfile:1

FROM node:22-slim AS builder
WORKDIR /app

# Copy package manifests first for layer caching
COPY package*.json ./
COPY server/package*.json ./server/
COPY client/package*.json ./client/

RUN npm ci --prefix server && npm ci --prefix client

# Copy source and build backend + frontend
COPY server ./server
COPY client ./client

RUN npm --prefix server run build && npm --prefix client run build

# ---- Production Runtime ----
FROM node:22-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY server/package*.json ./server/
RUN npm ci --prefix server --omit=dev

COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist

RUN mkdir -p /app/server/data /app/server/uploads

EXPOSE 8080

CMD ["node", "server/dist/index.js"]
