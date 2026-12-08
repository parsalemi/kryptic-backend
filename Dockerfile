# Build stage
FROM node:22-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci

# Copy source code
COPY . .

# Build TypeScript (compiles src/**/*.ts to dist/src and knexfile.ts to dist/)
RUN npm run build

# Production stage
FROM node:22-alpine

WORKDIR /app

# Install only production dependencies
COPY package*.json ./
RUN npm ci --omit=dev

# Copy built files from builder (dist/src/app.js, dist/src/db/migrations, ...)
COPY --from=builder /app/dist ./dist
# Knex CLI discovers this at /app/knexfile.js and resolves migration paths
# relative to /app.
COPY --from=builder /app/dist/knexfile.js ./knexfile.js

# Entrypoint applies migrations before starting the server
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

# Create uploads directory
RUN mkdir -p uploads/messages uploads/profile

# Set environment variables
ENV NODE_ENV=production
ENV PORT=3000

# Expose ports
EXPOSE 3000

# Start application
CMD ["./docker-entrypoint.sh"]
