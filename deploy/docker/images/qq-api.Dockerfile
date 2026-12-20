FROM node:24-alpine

WORKDIR /app
ENV PORT=3000
ENV QQ_AUTH_STATE_PATH=/app/.auth-state/qq-device.json

# 後端由 npm 包提供，第三方 MIT 全文隨包安裝在
# node_modules/@yakult-green-tea/qq-music-api/LICENSE，不必再單獨複製一份。
COPY deploy/docker/qq-api/package.json deploy/docker/qq-api/package-lock.json ./
RUN npm ci --omit=dev
RUN mkdir -p /app/.auth-state && chown node:node /app/.auth-state

ENV NODE_ENV=production
USER node
EXPOSE 3000

# kugou 的映象還會跑 patch-music-api-client-ip.mjs；QQ 後端不轉發瀏覽器 IP，不需要這一步。
CMD ["node", "node_modules/@yakult-green-tea/qq-music-api/dist/src/app.js"]
