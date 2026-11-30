# Stage 1: Build with Node.js 22
FROM node:22-alpine AS builder

WORKDIR /app

# Install dependencies deterministically using package-lock.json
COPY package.json package-lock.json ./
RUN npm ci

# Copy application source and build static bundle
COPY . .
RUN npm run build

# Stage 2: Serve static production app with Nginx Alpine on port 8080
FROM nginx:1.27-alpine AS runner

# Remove default nginx config and install SPA config
RUN rm -f /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy compiled production assets
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/health || exit 1

CMD ["nginx", "-g", "daemon off;"]
