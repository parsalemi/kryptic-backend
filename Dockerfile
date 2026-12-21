FROM node:22-alpine AS builder

WORKDIR /app

COPY package*.json ./

RUN npm ci --fetch-retries=5 --fetch-retry-mintimeout=2000 --fetch-retry-maxtimeout=120000 --fetch-timeout=600000

COPY . .

RUN npm run build

FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev --fetch-retries=5 --fetch-retry-mintimeout=2000 --fetch-retry-maxtimeout=120000 --fetch-timeout=600000

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist/knexfile.js ./knexfile.js

COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

RUN mkdir -p uploads/media uploads/messages uploads/profile

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["./docker-entrypoint.sh"]
