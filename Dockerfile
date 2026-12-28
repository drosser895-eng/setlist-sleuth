# Build the web app.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY index.html vite.config.js ./
COPY public ./public
COPY shared ./shared
COPY src ./src
RUN npm run build

# Only what the server needs to run.
FROM node:22-slim AS modules
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:22-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production PORT=8080 MEDIA_DIR=/media
COPY --from=modules /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY package.json ./
COPY db ./db
COPY server ./server
COPY shared ./shared
COPY scripts ./scripts
RUN mkdir -p /media && chown node:node /media
VOLUME /media
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=4 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
# Starts as root only to hand the media disk to the "node" user, then drops to it. The app never runs as root.
ENTRYPOINT ["bash", "scripts/container-start.sh"]
# Applies any new database migrations, then serves.
CMD ["node", "server/index.js"]
