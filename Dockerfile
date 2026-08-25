# Multi-stage ultra-lightweight Dockerfile using official Bun alpine image
FROM oven/bun:1-alpine AS base
WORKDIR /app

# Install dependencies into temp directory to cache layers
FROM base AS install
RUN mkdir -p /temp/prod
COPY package.json bun.lock /temp/prod/
RUN cd /temp/prod && bun install --frozen-lockfile --production

# Final runtime image (<60MB total)
FROM base AS release
ENV NODE_ENV=production
ENV TZ=Asia/Seoul

# Copy production node_modules and project source files
COPY --from=install /temp/prod/node_modules node_modules
COPY src ./src
COPY index.ts ./
COPY tsconfig.json ./
COPY package.json ./

# Create data directory for SQLite persistence
RUN mkdir -p /app/data

# Run the bot daemon
CMD ["bun", "run", "src/index.ts"]
