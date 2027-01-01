# Build from the repo root: docker build -f url-check/Dockerfile .
FROM node:26.15.1-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY url-check/package.json url-check/check.mjs url-check/server.mjs ./
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
