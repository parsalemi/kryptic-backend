# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci

# Copy source code
COPY . .

# Build TypeScript (compiles src/**/*.ts and knexfile.ts to dist/)
RUN npm run build

# Production stage
FROM node:20-alpine

WORKDIR /app

# Install only production dependencies
COPY package*.json ./
RUN npm ci --omit=dev

# Copy built files from builder
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist/knexfile.js ./knexfile.js
COPY --from=builder /app/dist/db/migrations ./dist/db/migrations
COPY --from=builder /app/dist/db/seeds ./dist/db/seeds

# Create uploads directory
RUN mkdir -p uploads/messages uploads/profile

# Set environment variables
ENV NODE_ENV=production
ENV PORT=3000

# Expose ports
EXPOSE 3000

# Start application
CMD ["node", "dist/app.js"]
