# ============================================================
# Dockerfile — UniRide Backend API
# Multi-stage build: builder + production image
# Final image: ~180MB (vs ~900MB without multi-stage)
# ============================================================
FROM node:20-alpine AS builder
WORKDIR /app

# Copy package files first (layer cache — only reinstalls on package changes)
COPY package*.json ./
RUN npm ci --only=production

# ─────────────────────────────────────────────────────────────
FROM node:20-alpine AS production
WORKDIR /app

# Security: run as non-root user
RUN addgroup -g 1001 -S nodejs && adduser -S uniride -u 1001

# Copy only production dependencies from builder
COPY --from=builder /app/node_modules ./node_modules
COPY --chown=uniride:nodejs . .

# Create logs directory
RUN mkdir -p logs && chown uniride:nodejs logs

USER uniride

EXPOSE 3000

# Health check — Railway/Render uses this to detect crashes
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/health || exit 1

CMD ["node", "src/server.js"]
