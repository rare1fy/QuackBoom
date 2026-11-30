# 《嘎嘎乱炸 · QuackBoom!》多阶段极简镜像：同时内置 Web 单文件与 Node 权威物理联机服
FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --ignore-scripts
COPY . .
RUN npm run build && npm run server:build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8787
ENV HOST=0.0.0.0
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules/ws ./node_modules/ws
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server
EXPOSE 8787
CMD ["node", "dist-server/index.mjs"]
