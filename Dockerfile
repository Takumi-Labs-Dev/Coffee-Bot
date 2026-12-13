FROM node:22-alpine AS deps
RUN apk add --no-cache python3 make g++
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production DB_PATH=/app/data/coffee.sqlite RUNNING_IN_DOCKER=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
EXPOSE 3002
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- "http://127.0.0.1:3002/auth/status" >/dev/null || exit 1
CMD ["node", "index.js"]
