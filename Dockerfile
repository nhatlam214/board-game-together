# TableTogether: một tiến trình Node phục vụ cả trang web lẫn máy chủ WebSocket.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY shared ./shared
COPY public ./public
COPY client ./client
COPY scripts ./scripts
ENV PORT=3000
# coins and bought items; mount a volume here to keep them across restarts
ENV DATA_DIR=/data
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:${PORT}/health || exit 1
CMD ["node", "server/index.js"]
