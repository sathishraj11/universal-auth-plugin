# Build Stage
FROM node:20.19-alpine AS builder
WORKDIR /app
COPY package*.json ./
COPY tsconfig.json tsconfig.build.json tsup.config.ts ./
COPY prisma ./prisma
COPY web/package*.json ./web/
RUN npm ci
WORKDIR /app/web
RUN npm ci
WORKDIR /app
COPY web ./web
COPY src ./src
RUN npm run build:app

FROM node:20.19-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci --omit=dev
RUN npm install --omit=dev --no-save --package-lock=false express@4.22.3 zod@4.6.7 @prisma/client@6.12.0 prisma@6.12.0
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/web/dist ./web/dist

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
USER node
CMD ["node", "dist/server.js"]
