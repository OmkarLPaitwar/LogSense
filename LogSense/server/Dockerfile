FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-audit
COPY server server
USER node
EXPOSE 4000
CMD ["node","server"]
