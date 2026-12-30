# One image that runs the server, the web app and the daily backup.
# Debian, because the program that reads invoice photos does not run on Alpine.
FROM node:22-bookworm-slim AS sources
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
# Photos are read without a graphics card, and only this kind of computer runs the image.
ENV ONNXRUNTIME_NODE_INSTALL=skip
RUN npm ci --omit=dev -w server -w @hana/core \
  && cd node_modules/onnxruntime-node/bin/napi-v* \
  && rm -r darwin win32 && find linux -mindepth 1 -maxdepth 1 ! -name "$(node -p process.arch)" -exec rm -r {} +
COPY packages packages
COPY server server
COPY --from=web /app/app/dist app/dist

# pg_dump has to be as new as the database, so it comes from the image that also runs the database.
FROM postgres:16-bookworm AS tools
RUN mkdir -p /tools/bin /tools/lib \
  && cp /usr/lib/postgresql/16/bin/pg_dump /usr/lib/postgresql/16/bin/pg_restore /tools/bin/ \
  && ldd /tools/bin/* | awk '$3 ~ /^\// && $3 !~ /\/(libc|libm|libdl|libpthread|librt|libresolv)\.so/ { print $3 }' | sort -u | xargs -I{} cp {} /tools/lib/

FROM node:22-bookworm-slim
COPY --from=tools /tools/ /usr/local/
RUN ldconfig
COPY --from=server /app /app
WORKDIR /app/server
ENV NODE_ENV=production PORT=8080 WEB_DIR=../app/dist NPM_CONFIG_UPDATE_NOTIFIER=false
EXPOSE 8080
USER node
HEALTHCHECK CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "--import", "tsx", "src/main.ts"]
