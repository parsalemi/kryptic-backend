# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./
COPY knexfile.js ./

# Install dependencies
RUN npm ci
RUN npm install --save-dev typescript ts-node @types/node

# Copy source code
COPY . .

# Build TypeScript
RUN npm run build

# Production stage
FROM node:20-alpine

WORKDIR /app

# Install only production dependencies
COPY package*.json ./
RUN npm ci

# Copy built files from builder
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/knexfile.js ./knexfile.js
COPY --from=builder /app/src/migrations ./dist/migrations
COPY --from=builder /app/src/seeds ./dist/seeds

# Create uploads directory
RUN mkdir -p uploads/messages uploads/profile

# Set environment variables
ENV NODE_ENV=production
ENV PORT=3000

# Expose ports
EXPOSE 3000 3001

# Start application
CMD ["node", "dist/app.js"]