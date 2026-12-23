FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY . .
RUN npm ci
# the build never connects to a database; the real values are given when the container runs
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm run build
RUN mkdir -p uploads backups .next/cache && chown -R node:node uploads backups .next
USER node
ENV NODE_ENV=production
EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
