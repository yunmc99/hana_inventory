# One image that runs the server, the web app and the daily backup.
FROM node:22-alpine AS sources
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY server/package.json server/
COPY app/package.json app/

FROM sources AS web
RUN npm ci
COPY packages packages
COPY app app
RUN npm run web -w app

FROM sources AS server
RUN npm ci --omit=dev -w server -w @hana/core
COPY packages packages
COPY server server
COPY --from=web /app/app/dist app/dist

# pg_dump has to be as new as the database, so it comes from the image that also runs the database.
FROM postgres:16-alpine AS tools
RUN mkdir -p /tools/bin /tools/lib \
  && cp /usr/local/bin/pg_dump /usr/local/bin/pg_restore /tools/bin/ \
  && ldd /tools/bin/* | awk '$3 ~ /^\// && $3 !~ /ld-musl/ { print $3 }' | sort -u | xargs -I{} cp {} /tools/lib/

FROM node:22-alpine
COPY --from=tools /tools/ /usr/local/
COPY --from=server /app /app
WORKDIR /app/server
ENV NODE_ENV=production PORT=8080 WEB_DIR=../app/dist
EXPOSE 8080
USER node
HEALTHCHECK CMD wget -qO- http://127.0.0.1:$PORT/health || exit 1
CMD ["node", "--import", "tsx", "src/main.ts"]
